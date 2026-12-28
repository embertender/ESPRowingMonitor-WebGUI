import { signal, WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Subject } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, Mock, vi } from "vitest";

import { createMockMetrics } from "../../app/dashboard/tiles/dashboard-tile.test.helpers";
import { ICalculatedMetrics, SessionState } from "../common.interfaces";
import { IWorkout, IWorkoutStep, WorkoutItem } from "../workout.interfaces";

import { DataRecorderService } from "./data-recorder.service";
import { SessionManagerService } from "./session-manager.service";
import { WorkoutRunnerService } from "./workout-runner.service";

describe("WorkoutRunnerService", (): void => {
    const DRIVE = 0.8;
    let service: WorkoutRunnerService;
    let sessionState: WritableSignal<SessionState>;
    let metrics$: Subject<ICalculatedMetrics>;
    let addLap: Mock;
    let saveSessionWorkout: Mock;
    let suspendAutomation: Mock;
    let sessionStart: number;
    let strokes: number;

    const step = (type: IWorkoutStep["type"], duration?: number): IWorkoutStep => ({
        id: Math.random(),
        type,
        endsBy: duration === undefined ? "lap" : "time",
        duration: duration ?? 0,
        note: "",
    });
    const createWorkout = (...items: Array<WorkoutItem>): IWorkout => ({ id: 7, name: "Test", items });
    const getElapsed = (): number => (Date.now() - sessionStart) / 1000;
    const wait = (seconds: number): void => {
        vi.advanceTimersByTime(seconds * 1000);
    };
    const startSession = (): void => {
        strokes = 0;
        sessionStart = Date.now();
        sessionState.set("running");
        TestBed.tick();
        metrics$.next(createMockMetrics({ strokeCount: 0 }));
    };
    const stroke = (): void => {
        metrics$.next(createMockMetrics({ strokeCount: ++strokes, driveDuration: DRIVE }));
    };
    /** Strokes every 2.5 seconds; the first one at once. */
    const row = (seconds: number): void => {
        for (let time = 0; time < seconds; time += 2.5) {
            stroke();
            wait(2.5);
        }
    };
    const stopSession = (): void => {
        sessionState.set("stopped");
        TestBed.tick();
    };
    const getState = (): string => `${service.run()?.phase} ${service.run()?.stepIndex}`;

    beforeEach((): void => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-28T10:00:00"));
        sessionState = signal<SessionState>("stopped");
        metrics$ = new Subject<ICalculatedMetrics>();
        addLap = vi.fn().mockResolvedValue(1);
        saveSessionWorkout = vi.fn().mockResolvedValue(1);
        suspendAutomation = vi.fn();
        TestBed.configureTestingModule({
            providers: [
                {
                    provide: SessionManagerService,
                    useValue: {
                        sessionState,
                        sessionMetrics$: metrics$,
                        getElapsedSeconds: getElapsed,
                        suspendAutomation,
                    },
                },
                { provide: DataRecorderService, useValue: { addLap, saveSessionWorkout } },
            ],
        });
        service = TestBed.inject(WorkoutRunnerService);
        TestBed.tick();
    });

    afterEach((): void => {
        service.clear();
        vi.useRealTimers();
    });

    describe("before the first stroke", (): void => {
        it("should wait for the session and then for a stroke", (): void => {
            service.load(createWorkout(step("work", 60)));
            wait(30);
            expect(getState()).toBe("armed 0");

            startSession();
            wait(10);
            expect(getState()).toBe("ready 0");

            stroke();
            expect(getState()).toBe("step 0");
            // the stroke is measured when its drive is over
            expect(service.run()!.timings[0].start).toBeCloseTo(10 - DRIVE);
        });

        it("should start at zero when the first stroke starts the session", (): void => {
            service.load(createWorkout(step("work", 60)));
            startSession();
            stroke();

            expect(service.run()!.timings).toEqual([{ start: 0 }]);
        });

        it("should not load an empty workout or one during a session", (): void => {
            service.load(createWorkout());
            expect(service.run()).toBeUndefined();

            startSession();
            service.load(createWorkout(step("work", 60)));
            expect(service.run()).toBeUndefined();
        });

        it("should keep a loaded workout until it is removed", (): void => {
            service.load(createWorkout(step("work", 60)));
            TestBed.tick();
            expect(getState()).toBe("armed 0");

            service.clear();
            expect(service.run()).toBeUndefined();
        });
    });

    describe("steps", (): void => {
        it("should go on to the next rowing step exactly when the time is over", (): void => {
            service.load(createWorkout(step("work", 60), step("recovery", 30)));
            startSession();
            row(65);

            expect(getState()).toBe("step 1");
            expect(service.run()!.timings).toEqual([{ start: 0, end: 60 }, { start: 60 }]);
        });

        it("should end timed steps without any stroke", (): void => {
            service.load(createWorkout(step("work", 60), step("rest", 30), step("work", 60)));
            startSession();
            stroke();
            wait(60);

            expect(getState()).toBe("step 1");
        });

        it("should catch up on several steps after the browser slept", (): void => {
            service.load(createWorkout(step("work", 10), step("recovery", 10), step("work", 100)));
            startSession();
            stroke();
            vi.setSystemTime(Date.now() + 25000);
            wait(0.25);

            expect(service.run()!.timings).toEqual([
                { start: 0, end: 10 },
                { start: 10, end: 20 },
                { start: 20 },
            ]);
            const [first, second]: Array<number> = addLap.mock.calls.map(
                (call: Array<unknown>): number => call[3] as number,
            );
            expect(second - first).toBe(10000);
        });

        it("should end a step by lap", (): void => {
            service.load(createWorkout(step("warmUp"), step("work", 60)));
            startSession();
            row(20);

            expect(service.pressLap()).toBe(true);
            expect(getState()).toBe("step 1");
            expect(service.run()!.timings[1].start).toBeCloseTo(20);
        });

        it("should ignore a second press right after the first one", (): void => {
            service.load(createWorkout(step("warmUp"), step("work", 60), step("work", 60)));
            startSession();
            row(20);
            service.pressLap();
            wait(0.3);

            expect(service.pressLap()).toBe(true);
            expect(getState()).toBe("step 1");
        });
    });

    describe("rests", (): void => {
        const rowToRest = (duration?: number): void => {
            service.load(createWorkout(step("work", 60), step("rest", duration), step("work", 60)));
            startSession();
            row(60);
            wait(0.25);
            expect(getState()).toBe("step 1");
        };

        it("should wait for the first stroke after the countdown and count that as rest", (): void => {
            rowToRest(30);
            wait(37);
            expect(getState()).toBe("ready 2");
            expect(service.run()!.readySince).toBe(90);

            stroke();
            expect(getState()).toBe("step 2");
            const [, rest, work]: ReadonlyArray<{ start: number; end?: number }> = service.run()!.timings;
            expect(rest).toEqual({ start: 60, end: work.start });
            expect(work.start).toBeCloseTo(97.25 - DRIVE);
        });

        it("should not start the next step before the countdown is over", (): void => {
            rowToRest(30);
            row(20);

            expect(getState()).toBe("step 1");
        });

        it("should not date the next step back into the countdown", (): void => {
            rowToRest(30);
            wait(29.75 + 0.25);
            stroke();

            expect(service.run()!.timings[2].start).toBe(90);
        });

        it("should wait for a stroke after lap ended the rest, and start by lap again", (): void => {
            rowToRest(30);
            wait(10);
            service.pressLap();
            expect(getState()).toBe("ready 2");

            wait(3);
            service.pressLap();
            expect(getState()).toBe("step 2");
        });

        it("should end an open rest by the first stroke after standing still", (): void => {
            rowToRest();
            // strokes that are still on their way
            stroke();
            wait(2.5);
            stroke();
            expect(getState()).toBe("step 1");

            wait(40);
            stroke();
            expect(getState()).toBe("step 2");
        });
    });

    describe("laps", (): void => {
        it("should store every step as a lap without marking rests as pauses", (): void => {
            service.load(createWorkout(step("work", 60), step("rest", 30), step("work", 60)));
            startSession();
            row(60);
            wait(40);
            row(65);

            expect(addLap).toHaveBeenCalledTimes(3);
            // 24 strokes in the first work step, none in the rest and 24 in the second one
            expect(addLap.mock.calls.map((call: Array<unknown>): unknown => call[0])).toEqual([24, 24, 48]);
            expect(addLap.mock.calls.every((call: Array<unknown>): boolean => call[2] === false)).toBe(true);
        });

        it("should leave lap to the session without a running step", (): void => {
            startSession();
            expect(service.pressLap()).toBe(false);

            stopSession();
            service.load(createWorkout(step("work", 5)));
            expect(service.pressLap()).toBe(false);

            startSession();
            row(10);
            expect(getState()).toBe("finished 0");
            expect(service.pressLap()).toBe(false);
        });
    });

    describe("session", (): void => {
        it("should turn automatic pauses and laps off until the workout is finished", (): void => {
            service.load(createWorkout(step("work", 5)));
            expect(suspendAutomation).not.toHaveBeenCalledWith(true);

            startSession();
            expect(suspendAutomation).toHaveBeenLastCalledWith(true);

            row(10);
            expect(suspendAutomation).toHaveBeenLastCalledWith(false);
        });

        it("should store the plan and the times whenever a step starts or the workout ends", (): void => {
            service.load(createWorkout(step("work", 60), step("cooldown", 5)));
            startSession();
            row(70);

            expect(saveSessionWorkout).toHaveBeenCalledTimes(3);
            expect(saveSessionWorkout).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    workoutId: 7,
                    name: "Test",
                    signature: "work:60|cooldown:5",
                    timings: [
                        { start: 0, end: 60 },
                        { start: 60, end: 65 },
                    ],
                }),
            );
        });

        it("should remove the workout when the session stops", (): void => {
            service.load(createWorkout(step("work", 60)));
            startSession();
            row(10);
            stopSession();

            expect(service.run()).toBeUndefined();
            expect(suspendAutomation).toHaveBeenLastCalledWith(false);
        });

        it("should start from the beginning in the next session", (): void => {
            service.load(createWorkout(step("work", 60)));
            startSession();
            row(30);
            stopSession();

            service.load(createWorkout(step("work", 60)));
            startSession();
            stroke();
            expect(service.run()!.timings).toEqual([{ start: 0 }]);
        });

        it("should give every step its own key", (): void => {
            service.load(createWorkout(step("work", 10), step("recovery", 10)));
            startSession();
            expect(service.stepKey()).toBe(-1);

            stroke();
            expect(service.stepKey()).toBe(0);

            wait(10);
            expect(service.stepKey()).toBe(1);
        });
    });
});

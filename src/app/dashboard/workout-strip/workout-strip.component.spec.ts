import { signal, WritableSignal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { beforeEach, describe, expect, it, Mock, vi } from "vitest";

import { Config, ITrainingConfig } from "../../../common/common.interfaces";
import { ConfigManagerService } from "../../../common/services/config-manager.service";
import { IWorkoutRun, WorkoutRunnerService } from "../../../common/services/workout-runner.service";
import { IMetricSample, MetricValues } from "../../../common/utils/metric-history";
import { getPlannedSteps } from "../../../common/utils/workout";
import { IRaceSession } from "../../../common/utils/workout-race";
import { IWorkoutStep, WorkoutItem } from "../../../common/workout.interfaces";

import { WorkoutStripComponent } from "./workout-strip.component";

describe("WorkoutStripComponent", (): void => {
    let fixture: ComponentFixture<WorkoutStripComponent>;
    let element: HTMLElement;
    let now: WritableSignal<number>;
    let clear: Mock;
    let config: Config;

    const training: ITrainingConfig = { ...new Config().general.training, ftp: 200 };
    const noValues: MetricValues = {
        power: undefined,
        heartRate: undefined,
        pace: undefined,
        strokeRate: undefined,
        driveRatio: undefined,
        distPerStroke: undefined,
    };
    const step = (id: number, overrides: Partial<IWorkoutStep> = {}): IWorkoutStep => ({
        id,
        type: "work",
        endsBy: "time",
        duration: 60,
        note: "",
        target: { metric: "power", kind: "range", min: 200, max: 220 },
        ...overrides,
    });
    const rest = (overrides: Partial<IWorkoutStep> = {}): IWorkoutStep =>
        step(2, { type: "rest", duration: 30, target: undefined, ...overrides });
    const createRun = (items: Array<WorkoutItem>, overrides: Partial<IWorkoutRun>): IWorkoutRun => ({
        workout: { id: 1, name: "Intervals", items },
        steps: getPlannedSteps(items),
        race: undefined,
        phase: "step",
        stepIndex: 0,
        timings: [{ start: 0 }],
        readySince: 0,
        ...overrides,
    });
    const createSamples = (count: number, power: number, heartRate?: number): Array<IMetricSample> =>
        Array.from({ length: count + 1 }, (_: unknown, time: number): IMetricSample => ({
            ...noValues,
            time,
            power,
            heartRate,
        }));
    const createRace = (power: number): IRaceSession => ({
        sessionId: new Date(2026, 11, 21, 18).getTime(),
        timings: [
            { start: 0, end: 60 },
            { start: 60, end: 90 },
            { start: 90, end: 150 },
        ],
        samples: createSamples(150, power),
    });
    const render = async (
        run: IWorkoutRun,
        time: number,
        values: Partial<MetricValues> = {},
        history: Array<IMetricSample> = [],
    ): Promise<void> => {
        now.set(time);
        fixture = TestBed.createComponent(WorkoutStripComponent);
        element = fixture.nativeElement;
        fixture.componentRef.setInput("run", run);
        fixture.componentRef.setInput("values", { ...noValues, ...values });
        fixture.componentRef.setInput("training", training);
        fixture.componentRef.setInput("history", history);
        await fixture.whenStable();
    };
    const text = (selector: string): string | undefined =>
        element.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();

    beforeEach((): void => {
        now = signal(0);
        clear = vi.fn();
        config = new Config();
        TestBed.configureTestingModule({
            imports: [WorkoutStripComponent],
            providers: [
                { provide: WorkoutRunnerService, useValue: { now, clear } },
                {
                    provide: ConfigManagerService,
                    useValue: { configChanged$: of(config) },
                },
            ],
        });
    });

    describe("time", (): void => {
        it("should count down timed steps", async (): Promise<void> => {
            await render(createRun([step(1), rest(), step(3)], {}), 18.2);

            expect(text(".step-name")).toBe("Work 1 of 2");
            expect(text(".clock")).toBe("0:42");
            expect(text(".time .hint")).toBe("left of 1:00");
        });

        it("should count up steps that end by lap", async (): Promise<void> => {
            await render(createRun([step(1, { endsBy: "lap" })], {}), 75.9);

            expect(text(".clock")).toBe("1:15");
            expect(text(".time .hint")).toBe("until you press Lap");
        });

        it("should count the extra rest", async (): Promise<void> => {
            const timings = [{ start: 0, end: 60 }, { start: 60 }];
            await render(
                createRun([step(1), rest(), step(3)], {
                    phase: "ready",
                    stepIndex: 2,
                    readySince: 90,
                    timings,
                }),
                97.4,
            );

            expect(text(".clock")).toBe("+0:07");
            expect(text(".message .title")).toBe("Row when ready");
            expect(text(".next-title")).toBe("Work 2 of 2");
            expect(text(".next .hint")).toBe("1:00 at 200–220 W");
        });
    });

    describe("target", (): void => {
        const renderPower = (power: number | undefined, note: string = ""): Promise<void> =>
            render(createRun([step(1, { note })], {}), 10, { power });
        const getMarker = (): number => parseFloat(element.querySelector<HTMLElement>(".marker")!.style.left);

        it("should show the same value as the tiles without a note next to it", async (): Promise<void> => {
            await renderPower(210.4);

            expect(text(".current .value")).toBe("210W");
            expect(element.querySelector(".note")).toBeNull();
            expect(getMarker()).toBe(50);
            expect(element.querySelector(".arrow")).toBeNull();
        });

        it.each([
            [188, "up"],
            [235, "down"],
        ] as Array<[number, string]>)(
            "should push the marker back at %i W",
            async (power: number, direction: string): Promise<void> => {
                await renderPower(power);

                expect(element.querySelector(".arrow")?.classList).toContain(direction);
            },
        );

        it.each([196, 200, 220, 225])("should not push at %i W", async (power: number): Promise<void> => {
            await renderPower(power);

            expect(element.querySelector(".arrow")).toBeNull();
        });

        it("should keep the marker within the gauge", async (): Promise<void> => {
            await renderPower(0);
            expect(getMarker()).toBe(14);

            await renderPower(900);
            expect(getMarker()).toBe(86);
        });

        it("should show a placeholder and no marker without a reading", async (): Promise<void> => {
            await renderPower(undefined);

            expect(text(".current .value")).toBe("--W");
            expect(element.querySelector(".marker")).toBeNull();
        });

        it("should show the note of the step", async (): Promise<void> => {
            await renderPower(210, "Long strokes");

            expect(text(".note")).toBe("Long strokes");
        });

        it("should have no upper limit in the hardest zone", async (): Promise<void> => {
            const target = { metric: "power", kind: "zone", zone: 6 } as const;
            await render(createRun([step(1, { target })], {}), 10, { power: 800 });

            expect(element.querySelector(".arrow")).toBeNull();
            expect(element.querySelectorAll(".limit").length).toBe(1);
        });
    });

    describe("race", (): void => {
        const getOrder = (): Array<string> =>
            [...element.querySelectorAll(".readings > *")].map((node: Element): string =>
                node.tagName === "DIV" ? node.classList[0] : node.tagName.toLowerCase(),
            );

        it.each([
            [206, 200, "+6 W", "ahead"],
            [195, 200, "−5 W", "behind"],
            [200, 200, "±0 W", "level"],
        ] as Array<[number, number, string, string]>)(
            "should compare %i W with %i W",
            async (power: number, before: number, expected: string, tone: string): Promise<void> => {
                const run = createRun([step(1), rest(), step(3)], { race: createRace(before) });
                await render(run, 30, { power }, createSamples(30, power));

                expect(text("app-workout-race-value .caption")).toBe("vs 21 Dec");
                expect(text("app-workout-race-value .value")).toBe(expected);
                expect(element.querySelector("app-workout-race-value .value")?.classList).toContain(tone);
            },
        );

        it("should sit between the current value and the note", async (): Promise<void> => {
            const run = createRun([step(1, { note: "Relax" }), rest(), step(3)], { race: createRace(200) });
            await render(run, 30, { power: 206 }, createSamples(30, 206));
            expect(getOrder()).toEqual(["current", "app-workout-race-value", "note"]);
            expect(element.querySelector(".next app-workout-race-value")).toBeNull();
        });

        it("should wait for a few strokes", async (): Promise<void> => {
            const run = createRun([step(1), rest(), step(3)], { race: createRace(200) });
            await render(run, 3, { power: 206 }, createSamples(3, 206));

            expect(text("app-workout-race-value .value")).toBe("--");
        });

        it("should not race the warm-up", async (): Promise<void> => {
            const run = createRun([step(1, { type: "warmUp" }), step(3)], { race: createRace(200) });
            await render(run, 30, { power: 206 }, createSamples(30, 206));

            expect(element.querySelector("app-workout-race-value")).toBeNull();
        });
    });

    describe("rest", (): void => {
        const timings = [{ start: 0, end: 60 }, { start: 60 }];

        it("should show how the last step went", async (): Promise<void> => {
            const run = createRun([step(1), rest({ note: "Drink" }), step(3)], {
                stepIndex: 1,
                timings,
                race: createRace(200),
            });
            await render(run, 65, { power: 0, heartRate: 140 }, createSamples(65, 208, 161));

            expect(text("app-workout-rest")).toContain("208W avg");
            expect(text(".verdict")).toBe("In range 200–220");
            expect(text("app-workout-race-value .value")).toBe("+8 W");
            expect(text("app-workout-rest")).toContain("Down from 161");
            expect(text(".note")).toBe("Drink");
        });

        it.each([
            [190, "Below 200–220"],
            [230, "Above 200–220"],
        ] as Array<[number, string]>)(
            "should tell that %i W missed the target",
            async (power: number, expected: string): Promise<void> => {
                const run = createRun([step(1), rest(), step(3)], { stepIndex: 1, timings });
                await render(run, 65, {}, createSamples(65, power));

                expect(text(".verdict")).toBe(expected);
            },
        );
    });

    describe("next step", (): void => {
        it("should name the rest and what follows", async (): Promise<void> => {
            await render(createRun([step(1), rest(), step(3)], {}), 10);

            expect(text(".next-title")).toBe("Rest 0:30");
            expect(text(".next .hint")).toBe("then Work 2 of 2");
        });

        it("should announce the finish", async (): Promise<void> => {
            await render(createRun([step(1)], {}), 10);

            expect(text(".next-title")).toBe("Finish");
        });
    });

    describe("before and after the workout", (): void => {
        it("should wait for the first stroke and allow to remove the workout", async (): Promise<void> => {
            await render(createRun([step(1)], { phase: "armed", timings: [], race: createRace(200) }), 0);

            expect(text(".step-name")).toBe("Intervals");
            expect(text(".message .title")).toBe("Row to start");
            expect(text(".message .detail")).toContain("Racing 21 Dec");

            element.querySelector<HTMLButtonElement>(".remove")!.click();
            expect(clear).toHaveBeenCalled();
        });

        it("should ask for Start when sessions do not start by themselves", async (): Promise<void> => {
            config.general.session.autoSession = "off";
            await render(createRun([step(1)], { phase: "armed", timings: [] }), 0);

            expect(text(".message .title")).toBe("Press Start");
        });

        it("should sum up the finished workout", async (): Promise<void> => {
            const items = [step(1), rest(), step(3)];
            const run = createRun(items, {
                phase: "finished",
                stepIndex: 2,
                timings: createRace(0).timings,
                race: createRace(200),
            });
            await render(run, 155, {}, createSamples(155, 207));

            expect(text(".message .title")).toBe("Workout complete");
            expect(text(".message .detail")).toBe("2 of 2 work steps, 207 W on average, +7 W vs 21 Dec");
            expect(text(".clock")).toBe("2:30");
            expect(element.querySelector(".next")).toBeNull();
        });
    });
});

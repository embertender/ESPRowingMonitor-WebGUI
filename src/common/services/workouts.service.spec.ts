import { signal, WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionState } from "../common.interfaces";
import { IMetricsEntity } from "../database.interfaces";
import { appDB } from "../utils/app-database";
import { getWorkoutSignature } from "../utils/workout";
import { ISessionWorkoutEntity, IStepTiming, IWorkout, IWorkoutStep } from "../workout.interfaces";

import { DataRecorderService } from "./data-recorder.service";
import { SessionManagerService } from "./session-manager.service";
import { WorkoutsService } from "./workouts.service";

describe("WorkoutsService", (): void => {
    let service: WorkoutsService;
    let sessionState: WritableSignal<SessionState>;

    const step = (id: number, type: IWorkoutStep["type"], duration: number): IWorkoutStep => ({
        id,
        type,
        endsBy: "time",
        duration,
        note: "",
    });
    const workout: IWorkout = {
        id: 1,
        name: "Test",
        items: [step(1, "warmUp", 10), step(2, "work", 20)],
    };
    const createSession = (
        sessionId: number,
        overrides: Partial<ISessionWorkoutEntity> = {},
    ): ISessionWorkoutEntity => ({
        sessionId,
        workoutId: workout.id,
        name: workout.name,
        items: workout.items,
        signature: getWorkoutSignature(workout.items),
        timings: [
            { start: 0, end: 10 },
            { start: 10, end: 30 },
        ] as Array<IStepTiming>,
        ...overrides,
    });
    const addRows = async (...sessionIds: Array<number>): Promise<void> => {
        await appDB.sessionData.bulkPut(
            sessionIds.map(
                (sessionId: number): IMetricsEntity =>
                    ({ sessionId, timeStamp: sessionId, elapsedTime: 0 }) as IMetricsEntity,
            ),
        );
    };
    const getSessionIds = (of: IWorkout = workout): Array<number> =>
        service.getPreviousSessions(of).map((session: ISessionWorkoutEntity): number => session.sessionId);
    const clear = async (): Promise<void> => {
        await Promise.all([appDB.workouts.clear(), appDB.sessionWorkouts.clear(), appDB.sessionData.clear()]);
    };

    beforeEach(async (): Promise<void> => {
        await clear();
        sessionState = signal<SessionState>("stopped");
        TestBed.configureTestingModule({
            providers: [
                { provide: SessionManagerService, useValue: { sessionState } },
                { provide: DataRecorderService, useValue: { currentSessionId: 300 } },
            ],
        });
        service = TestBed.inject(WorkoutsService);
    });

    afterEach(clear);

    it("should list stored workouts with the newest first", async (): Promise<void> => {
        await service.save(workout);
        await service.save({ ...workout, id: 2, name: "Newer" });

        await vi.waitFor((): void =>
            expect(service.workouts()?.map((entry: IWorkout): string => entry.name)).toEqual([
                "Newer",
                "Test",
            ]),
        );

        await service.save({ ...workout, name: "Changed" });
        await service.delete(2);
        await vi.waitFor((): void =>
            expect(service.workouts()?.map((entry: IWorkout): string => entry.name)).toEqual(["Changed"]),
        );
    });

    it("should only offer sessions of the same workout with the same steps", async (): Promise<void> => {
        await appDB.sessionWorkouts.bulkPut([
            createSession(100),
            createSession(200),
            createSession(210, { workoutId: 2 }),
            createSession(220, { signature: "work:99" }),
            // stopped during the warm-up
            createSession(230, { timings: [{ start: 0 }] }),
        ]);
        await addRows(100, 200, 210, 220, 230);

        await vi.waitFor((): void => expect(getSessionIds()).toEqual([200, 100]));

        const retargeted = {
            ...workout,
            items: [workout.items[0], { ...step(2, "work", 20), note: "Harder" }],
        };
        expect(getSessionIds(retargeted)).toEqual([200, 100]);
        expect(getSessionIds({ ...workout, items: [step(1, "work", 20)] })).toEqual([]);
    });

    it("should leave out the session that is still running", async (): Promise<void> => {
        sessionState.set("running");
        await appDB.sessionWorkouts.bulkPut([createSession(200), createSession(300)]);
        await addRows(200, 300);

        await vi.waitFor((): void => expect(getSessionIds()).toEqual([200]));

        sessionState.set("stopped");
        await vi.waitFor((): void => expect(getSessionIds()).toEqual([300, 200]));
    });

    it("should leave out sessions without any rowing, like the logbook", async (): Promise<void> => {
        await appDB.sessionWorkouts.bulkPut([createSession(100), createSession(200)]);
        await addRows(100);
        await vi.waitFor((): void => expect(getSessionIds()).toEqual([100]));

        await addRows(200);
        await vi.waitFor((): void => expect(getSessionIds()).toEqual([200, 100]));
    });

    it("should calculate the result from the recording", async (): Promise<void> => {
        await appDB.sessionData.bulkPut(
            Array.from(
                { length: 31 },
                (_: unknown, time: number): IMetricsEntity =>
                    ({
                        sessionId: 100,
                        timeStamp: time + 1,
                        elapsedTime: time,
                        avgStrokePower: time <= 10 ? 100 : 210,
                        speed: 4,
                        heartRate: { heartRate: 150, contactDetected: true },
                    }) as IMetricsEntity,
            ),
        );

        expect(await service.loadResult(createSession(100))).toEqual({
            power: 210,
            heartRate: 150,
            completed: 1,
            total: 1,
        });
        expect((await service.loadRaceSession(createSession(100))).samples).toHaveLength(31);

        // recorded when a last recovery was never skipped: the signature holds what was rowed
        const items = [
            { id: 3, count: 1, isLastRestSkipped: true, steps: [step(1, "recovery", 10)] },
            step(2, "work", 20),
        ];
        const session = createSession(100, { items, signature: "recovery:10|work:20" });
        expect(await service.loadResult(session)).toMatchObject({ power: 210, completed: 1 });
    });
});

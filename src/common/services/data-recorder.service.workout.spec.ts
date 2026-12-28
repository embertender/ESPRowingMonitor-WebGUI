import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { appDB } from "../utils/app-database";
import { ISessionWorkoutEntity, IWorkout } from "../workout.interfaces";

import { DataRecorderService } from "./data-recorder.service";
import { mockImportData } from "./data-recorder.test.helpers";

describe("DataRecorderService workouts", (): void => {
    let service: DataRecorderService;

    const workout: IWorkout = { id: 1, name: "Test", items: [] };
    const sessionWorkout: Omit<ISessionWorkoutEntity, "sessionId"> = {
        workoutId: 1,
        name: "Test",
        items: [],
        signature: "work:60",
        timings: [{ start: 0 }],
    };
    const clear = async (): Promise<void> => {
        await Promise.all(
            appDB.tables.map((table: { clear: () => Promise<void> }): Promise<void> => table.clear()),
        );
    };
    const createBackup = (databaseVersion: number): Blob =>
        new Blob([JSON.stringify({ ...mockImportData, data: { ...mockImportData.data, databaseVersion } })]);

    beforeEach(async (): Promise<void> => {
        vi.spyOn(console, "log").mockImplementation((): void => undefined);
        await clear();
        service = TestBed.inject(DataRecorderService);
    });

    afterEach(clear);

    it("should keep one entry per session with the latest times", async (): Promise<void> => {
        await service.saveSessionWorkout(sessionWorkout);
        await service.saveSessionWorkout({ ...sessionWorkout, timings: [{ start: 0, end: 60 }] });

        expect(await appDB.sessionWorkouts.toArray()).toEqual([
            { ...sessionWorkout, sessionId: service.currentSessionId, timings: [{ start: 0, end: 60 }] },
        ]);
    });

    it("should delete the times with the session but keep the workout", async (): Promise<void> => {
        await appDB.workouts.put(workout);
        await service.saveSessionWorkout(sessionWorkout);
        await service.deleteSession(service.currentSessionId);

        expect(await appDB.sessionWorkouts.count()).toBe(0);
        expect(await appDB.workouts.count()).toBe(1);
    });

    it("should import backups from before workouts existed and keep the workouts", async (): Promise<void> => {
        await appDB.workouts.put(workout);
        await service.import(createBackup(4));

        expect(await appDB.sessionData.count()).toBe(2);
        expect(await appDB.workouts.toArray()).toEqual([workout]);
    });

    it.each([3, 6])("should refuse a backup of version %i", async (version: number): Promise<void> => {
        await expect(service.import(createBackup(version))).rejects.toThrow(/version/i);
        expect(await appDB.sessionData.count()).toBe(0);
    });
});

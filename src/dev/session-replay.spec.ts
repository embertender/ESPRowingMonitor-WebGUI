import { TestBed } from "@angular/core/testing";
import { MatSnackBar } from "@angular/material/snack-bar";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IBaseMetrics } from "../common/common.interfaces";
import { DataRecorderService } from "../common/services/data-recorder.service";
import { IntervalsIcuService } from "../common/services/intervals-icu.service";

import { ReplayDataRecorderService } from "./replay-data-recorder.service";
import { ReplayIntervalsIcuService } from "./replay-intervals-icu.service";
import { buildReplayFrames, IReplayFrame, IReplaySession, parseReplaySession } from "./session-replay";
import { SessionReplayService } from "./session-replay.service";

describe("session replay", (): void => {
    const createRecord = (
        elapsedTime: number,
        strokeCount: number,
        distance: number,
    ): IReplaySession["records"][0] => ({
        elapsedTime,
        strokeCount,
        distance,
        avgStrokePower: 100 * strokeCount,
        dragFactor: 110,
        driveDuration: 1,
        recoveryDuration: 1.5,
        speed: 4,
        strokeRate: 24,
        distPerStroke: 10,
        totalWork: 0,
        powerBalance: 0.5,
    });
    const session: IReplaySession = {
        records: [
            createRecord(5, 1, 1000),
            createRecord(6, 1, 1000),
            createRecord(7.5, 2, 2000),
            createRecord(8.5, 2, 2000),
        ],
        handleForces: { "2": { handleForces: [1, 2, 3] } },
    };
    const zero: IBaseMetrics = { revTime: 0, distance: 0, strokeTime: 0, strokeCount: 0 };

    describe("frames", (): void => {
        it("should send one measurement per stroke at the recorded time", (): void => {
            const frames = buildReplayFrames(session, zero);

            expect(frames.map((frame: IReplayFrame): number => frame.at)).toEqual([0, 1000, 2500, 3500]);
            expect(
                frames.map((frame: IReplayFrame): number | undefined => frame.measurement?.strokeCount),
            ).toEqual([1, undefined, 2, undefined]);
        });

        it("should reproduce the recorded speed and stroke rate", (): void => {
            const frames = buildReplayFrames(session, zero);
            const first = frames[0].measurement!;
            const second = frames[2].measurement!;

            expect((second.distance - first.distance) / 100 / ((second.revTime - first.revTime) / 1e6)).toBe(
                4,
            );
            expect(60 / ((second.strokeTime - first.strokeTime) / 1e6)).toBe(24);
            expect(frames[2].handleForces).toEqual([1, 2, 3]);
            expect(frames[2].extended?.recoveryDuration).toBe(1.5e6);
        });

        it("should continue the counters of the previous round", (): void => {
            const last = buildReplayFrames(session, zero)[2].measurement!;

            expect(buildReplayFrames(session, last)[0].measurement).toMatchObject({
                strokeCount: 3,
                distance: 3000,
            });
        });

        it.each(["null", "{}", '{"records":[]}'])("should reject %s", (json: string): void => {
            expect((): IReplaySession => parseReplaySession(json)).toThrow("session.json");
        });
    });

    describe("playback", (): void => {
        beforeEach((): void => {
            vi.useFakeTimers();
        });

        afterEach((): void => {
            vi.useRealTimers();
        });

        it("should repeat until it is stopped", (): void => {
            const replay = TestBed.inject(SessionReplayService);
            const strokes: Array<number> = [];
            const subscription = replay.measurement$.subscribe((measurement: IBaseMetrics): void => {
                strokes.push(measurement.strokeCount);
            });

            replay.play(session);
            vi.advanceTimersByTime(3500);
            expect(strokes).toEqual([0, 1, 2, 2]);

            vi.advanceTimersByTime(5001);
            expect(strokes).toEqual([0, 1, 2, 2, 3]);

            replay.stop();
            vi.advanceTimersByTime(60000);
            expect(strokes).toEqual([0, 1, 2, 2, 3, 3]);
            expect(replay.isPlaying()).toBe(false);
            subscription.unsubscribe();
        });
    });

    describe("recording and upload", (): void => {
        let recorder: ReplayDataRecorderService;
        let replay: SessionReplayService;

        beforeEach((): void => {
            TestBed.configureTestingModule({
                providers: [
                    { provide: DataRecorderService, useClass: ReplayDataRecorderService },
                    { provide: IntervalsIcuService, useClass: ReplayIntervalsIcuService },
                    { provide: MatSnackBar, useValue: { open: vi.fn() } },
                ],
            });
            recorder = TestBed.inject(DataRecorderService) as ReplayDataRecorderService;
            replay = TestBed.inject(SessionReplayService);
        });

        afterEach((): void => {
            replay.stop();
            vi.restoreAllMocks();
        });

        it("should neither store nor upload a replayed session, also after the replay ended", async (): Promise<void> => {
            const addSpy = vi.spyOn(DataRecorderService.prototype, "addSessionData").mockResolvedValue();
            const uploadSpy = vi
                .spyOn(IntervalsIcuService.prototype, "uploadSession")
                .mockResolvedValue(true);

            replay.play(session);
            await recorder.reset();
            replay.stop();
            await recorder.addSessionData({} as Parameters<DataRecorderService["addSessionData"]>[0]);

            expect(await TestBed.inject(IntervalsIcuService).uploadSession(recorder.currentSessionId)).toBe(
                false,
            );
            expect(addSpy).not.toHaveBeenCalled();
            expect(uploadSpy).not.toHaveBeenCalled();
        });

        it("should store and upload a real session", async (): Promise<void> => {
            const addSpy = vi.spyOn(DataRecorderService.prototype, "addSessionData").mockResolvedValue();
            const uploadSpy = vi
                .spyOn(IntervalsIcuService.prototype, "uploadSession")
                .mockResolvedValue(true);

            await recorder.reset();
            await recorder.addSessionData({} as Parameters<DataRecorderService["addSessionData"]>[0]);
            await TestBed.inject(IntervalsIcuService).uploadSession(recorder.currentSessionId);

            expect(addSpy).toHaveBeenCalledOnce();
            expect(uploadSpy).toHaveBeenCalledOnce();
        });
    });
});

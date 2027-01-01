import { describe, expect, it } from "vitest";

import { Config, ITrainingConfig } from "../common.interfaces";
import { IPlannedStep, IWorkoutStep, WorkoutItem, WorkoutTarget } from "../workout.interfaces";

import {
    describeWorkout,
    formatSessionDates,
    formatTarget,
    getDeviation,
    getEffort,
    getPlannedSteps,
    getSignatureSteps,
    getTargetRange,
    getTotals,
    getWorkoutSignature,
    parseDuration,
} from "./workout";

describe("workout", (): void => {
    const training: ITrainingConfig = {
        ...new Config().general.training,
        maxHeartRate: 185,
        heartRateZoneLimits: [111, 130, 148, 167],
        ftp: 200,
    };
    const step = (id: number, overrides: Partial<IWorkoutStep> = {}): IWorkoutStep => ({
        id,
        type: "work",
        endsBy: "time",
        duration: 240,
        note: "",
        ...overrides,
    });
    const range: WorkoutTarget = { metric: "power", kind: "range", min: 200, max: 220 };
    const items: Array<WorkoutItem> = [
        step(1, { type: "warmUp", endsBy: "lap" }),
        {
            id: 2,
            count: 3,
            isLastRestSkipped: true,
            steps: [step(3, { target: range }), step(4, { type: "rest", duration: 90 })],
        },
        step(5, { type: "cooldown", duration: 300 }),
    ];
    const getLabels = (list: Array<WorkoutItem>): Array<string> =>
        getPlannedSteps(list).map((planned: IPlannedStep): string => planned.label);

    describe("getPlannedSteps function", (): void => {
        it("should write out the rounds, number the work steps and skip the last rest", (): void => {
            expect(getLabels(items)).toEqual([
                "Warm-up",
                "Work 1 of 3",
                "Rest",
                "Work 2 of 3",
                "Rest",
                "Work 3 of 3",
                "Cooldown",
            ]);
        });

        it("should keep the last rest when it is not skipped", (): void => {
            expect(getLabels([{ ...items[1], isLastRestSkipped: false } as WorkoutItem])).toHaveLength(6);
        });

        it("should also skip the last recovery, but no other last step", (): void => {
            const repeat = { id: 1, count: 2, isLastRestSkipped: true };
            const recovery = step(3, { type: "recovery" });

            expect(getLabels([{ ...repeat, steps: [step(2), recovery] }])).toEqual([
                "Work 1 of 2",
                "Recovery",
                "Work 2 of 2",
            ]);
            expect(getLabels([{ ...repeat, steps: [recovery, step(2)] }])).toHaveLength(4);
        });

        it("should not number a single work step", (): void => {
            expect(getLabels([step(1)])).toEqual(["Work"]);
        });
    });

    describe("getWorkoutSignature function", (): void => {
        it("should contain the type and length of every step", (): void => {
            expect(
                getSignatureSteps(getWorkoutSignature([step(1), step(2, { type: "rest", endsBy: "lap" })])),
            ).toEqual([
                { type: "work", endsBy: "time", duration: 240 },
                { type: "rest", endsBy: "lap", duration: 0 },
            ]);
        });

        it("should ignore targets and notes", (): void => {
            const changed = [step(1, { target: range, note: "Relax" })];

            expect(getWorkoutSignature(changed)).toBe(getWorkoutSignature([step(9)]));
        });

        it("should change with the time, the type and the number of rounds", (): void => {
            const signatures = [
                items,
                [step(1)],
                [step(1, { duration: 60 })],
                [step(1, { type: "recovery" })],
                [step(1, { endsBy: "lap" })],
                [{ ...items[1], count: 4 } as WorkoutItem],
            ].map(getWorkoutSignature);

            expect(new Set(signatures).size).toBe(signatures.length);
        });

        it("should ignore the length of a step that ends by lap", (): void => {
            expect(getWorkoutSignature([step(1, { endsBy: "lap", duration: 1 })])).toBe(
                getWorkoutSignature([step(1, { endsBy: "lap", duration: 2 })]),
            );
        });
    });

    describe("getTargetRange function", (): void => {
        it("should return a typed range as it is", (): void => {
            expect(getTargetRange(range, training)).toMatchObject({ min: 200, max: 220 });
        });

        it("should follow the zones of the settings", (): void => {
            const target: WorkoutTarget = { metric: "power", kind: "zone", zone: 2 };

            expect(getTargetRange(target, training)).toMatchObject({ min: 151, max: 180 });
            expect(getTargetRange(target, { ...training, ftp: 300 })).toMatchObject({ min: 226, max: 270 });
        });

        it("should leave the easiest and the hardest zone open", (): void => {
            expect(getTargetRange({ metric: "heartRate", kind: "zone", zone: 0 }, training)).toMatchObject({
                isOpenBelow: true,
                isOpenAbove: false,
            });
            expect(getTargetRange({ metric: "heartRate", kind: "zone", zone: 4 }, training)).toMatchObject({
                isOpenBelow: false,
                isOpenAbove: true,
            });
        });

        it.each([
            ["the zone is gone", { metric: "heartRate", kind: "zone", zone: 6 }, training],
            ["there is no FTP", { metric: "power", kind: "zone", zone: 1 }, { ...training, ftp: 0 }],
            ["there is no target", undefined, training],
        ] as Array<[string, WorkoutTarget | undefined, ITrainingConfig]>)(
            "should return undefined when %s",
            (_: string, target: WorkoutTarget | undefined, settings: ITrainingConfig): void => {
                expect(getTargetRange(target, settings)).toBeUndefined();
            },
        );
    });

    describe("getDeviation function", (): void => {
        const limits = { min: 200, max: 220, isOpenBelow: false, isOpenAbove: false };

        it("should be negative below, zero within and positive above the range", (): void => {
            expect([188, 200, 220, 235].map((value: number): number => getDeviation(value, limits))).toEqual([
                -12, 0, 0, 15,
            ]);
        });

        it("should accept everything on an open side", (): void => {
            expect(getDeviation(20, { ...limits, isOpenBelow: true })).toBe(0);
            expect(getDeviation(900, { ...limits, isOpenAbove: true })).toBe(0);
        });
    });

    describe("texts", (): void => {
        it("should describe targets", (): void => {
            expect(formatTarget(range, training)).toBe("200–220 W");
            expect(formatTarget({ metric: "heartRate", kind: "zone", zone: 1 }, training)).toBe(
                "Zone 2 · 112–130 bpm",
            );
            expect(formatTarget({ metric: "power", kind: "zone", zone: 6 }, training)).toBe(
                "Zone 7 · 301+ W",
            );
            expect(formatTarget(undefined, training)).toBe("No target");
            expect(formatTarget({ metric: "power", kind: "zone", zone: 2 }, { ...training, ftp: 0 })).toBe(
                "Power zone 3 (not set up)",
            );
        });

        it("should describe a workout by its work and its pause", (): void => {
            expect(describeWorkout({ id: 1, name: "", items }, training)).toBe("200–220 W, 1:30 rest");
            expect(describeWorkout({ id: 1, name: "", items: [] }, training)).toBe("No steps yet");
        });

        it("should add the time to sessions of the same day only", (): void => {
            const ids = [
                new Date(2026, 11, 21, 18, 42),
                new Date(2026, 11, 21, 9, 5),
                new Date(2026, 11, 14, 9, 5),
            ].map((date: Date): number => date.getTime());

            expect(formatSessionDates(ids)).toEqual(["21 Dec, 18:42", "21 Dec, 09:05", "14 Dec"]);
        });
    });

    describe("getTotals function", (): void => {
        it("should add up timed steps and count the open ones", (): void => {
            expect(getTotals(getPlannedSteps(items))).toEqual({
                duration: 3 * 240 + 2 * 90 + 300,
                openSteps: 1,
            });
        });
    });

    describe("getEffort function", (): void => {
        it("should grow with the target and stay between 0 and 1", (): void => {
            const getForPower = (watts: number): number =>
                getEffort(
                    step(1, { target: { metric: "power", kind: "range", min: watts, max: watts } }),
                    training,
                );

            expect(getForPower(150)).toBeLessThan(getForPower(200));
            expect(getForPower(5)).toBeGreaterThan(0);
            expect(getForPower(900)).toBe(1);
        });
    });

    describe("parseDuration function", (): void => {
        it.each([
            ["4:30", 270],
            ["0:45", 45],
            ["4", 240],
            [" 90 ", 5400],
            ["1:00:00", 3600],
            ["", undefined],
            ["abc", undefined],
            ["1:", undefined],
            ["-4", undefined],
        ] as Array<[string, number | undefined]>)(
            "should read %j as %s seconds",
            (text: string, seconds: number | undefined): void => {
                expect(parseDuration(text)).toBe(seconds);
            },
        );
    });
});

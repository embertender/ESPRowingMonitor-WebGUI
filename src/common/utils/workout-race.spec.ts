import { describe, expect, it } from "vitest";

import { IMetricsEntity } from "../database.interfaces";
import { IPlannedStep, IStepTiming } from "../workout.interfaces";

import { IMetricSample } from "./metric-history";
import {
    alignRaceSamples,
    getAverage,
    getLead,
    getWorkoutResult,
    hasStartedWork,
    IRaceSession,
    toSamples,
} from "./workout-race";

describe("workout race", (): void => {
    const createSamples = (
        end: number,
        getPower: (time: number) => number,
        getHeartRate: (time: number) => number | undefined = (): undefined => undefined,
    ): Array<IMetricSample> =>
        Array.from({ length: end + 1 }, (_: unknown, time: number): IMetricSample => ({
            time,
            power: getPower(time),
            heartRate: getHeartRate(time),
            pace: undefined,
            strokeRate: undefined,
            driveRatio: undefined,
            distPerStroke: undefined,
        }));
    const createRow = (elapsedTime: number, avgStrokePower: number, speed: number = 4): IMetricsEntity =>
        ({
            elapsedTime,
            avgStrokePower,
            speed,
            strokeRate: 24,
            driveDuration: 0.8,
            recoveryDuration: 1.7,
            distPerStroke: 10,
            heartRate: { heartRate: 140, contactDetected: true },
        }) as IMetricsEntity;
    const createStep = (type: IPlannedStep["type"], duration: number, id: number): IPlannedStep => ({
        id,
        type,
        duration,
        endsBy: "time",
        note: "",
        label: type,
    });
    const steps = [createStep("work", 60, 1), createStep("rest", 20, 2), createStep("work", 60, 3)];

    describe("toSamples function", (): void => {
        it("should return one sample per second with the latest row", (): void => {
            const samples = toSamples([createRow(0.9, 100), createRow(1.9, 110), createRow(2.4, 200)]);

            expect(
                samples.map((sample: IMetricSample): Array<number | undefined> => [
                    sample.time,
                    sample.power,
                ]),
            ).toEqual([
                [1, 100],
                [2, 110],
                [3, 200],
            ]);
        });

        it("should not weigh seconds with several rows more than others", (): void => {
            const rows = [createRow(1, 100), createRow(2, 200), createRow(2.2, 200), createRow(2.6, 200)];

            expect(getAverage(toSamples(rows).slice(0, 2), "power", 0, 2)).toBe(150);
        });

        it("should count standing still as 0 W and keep the heart rate", (): void => {
            expect(toSamples([createRow(1, 180, 0)])[0]).toMatchObject({ power: 0, heartRate: 140 });
        });

        it("should return nothing for a session without rows", (): void => {
            expect(toSamples([])).toEqual([]);
        });
    });

    describe("getLead function", (): void => {
        const race: IRaceSession = {
            sessionId: 1,
            timings: [{ start: 0, end: 60 }, { start: 60, end: 85 }, { start: 85 }],
            // stopped after 30 seconds of the second work step
            samples: createSamples(115, (time: number): number => (time <= 60 ? 200 : 100 + time)),
        };

        it("should compare the averages up to the same moment of the step", (): void => {
            // this session started the step 10 seconds later than the earlier one did
            const samples = createSamples(40, (): number => 206);

            expect(getLead(race, 0, samples, { start: 10 }, 40)).toBeCloseTo(6);
        });

        it("should use the same part of the step, not the whole one", (): void => {
            const samples = createSamples(100, (): number => 190);

            // the earlier session averaged 100 + (86..95) in its first ten seconds
            expect(getLead(race, 2, samples, { start: 90 }, 100)).toBeCloseTo(190 - 190.5);
        });

        it("should end when the earlier session was stopped", (): void => {
            const samples = createSamples(140, (): number => 190);

            expect(getLead(race, 2, samples, { start: 90 }, 120)).toBeDefined();
            expect(getLead(race, 2, samples, { start: 90 }, 125)).toBeUndefined();
            expect(getLead(race, 3, samples, { start: 130 }, 140)).toBeUndefined();
        });
    });

    describe("alignRaceSamples function", (): void => {
        const race: IRaceSession = {
            sessionId: 1,
            timings: [
                { start: 0, end: 60 },
                { start: 60, end: 85 },
                { start: 85, end: 145 },
            ],
            samples: createSamples(145, (time: number): number => time),
        };
        const getSampleAt = (samples: Array<IMetricSample>, time: number): IMetricSample | undefined =>
            samples.find((sample: IMetricSample): boolean => sample.time === time);

        it("should line up both sessions at every step", (): void => {
            const timings: Array<IStepTiming> = [
                { start: 5, end: 65 },
                { start: 65, end: 100 },
                { start: 100 },
            ];
            const aligned = alignRaceSamples(race, timings, 110);

            expect(getSampleAt(aligned, 15)?.power).toBe(10);
            expect(getSampleAt(aligned, 105)?.power).toBe(90);
            expect(aligned[aligned.length - 1].time).toBe(110);
        });

        it("should break the line where this session took longer", (): void => {
            const timings: Array<IStepTiming> = [
                { start: 0, end: 60 },
                { start: 60, end: 100 },
                { start: 100 },
            ];
            const aligned = alignRaceSamples(race, timings, 110);

            expect(getSampleAt(aligned, 85)?.power).toBe(85);
            expect(getSampleAt(aligned, 86)).toMatchObject({ power: undefined, heartRate: undefined });
            expect(getSampleAt(aligned, 95)).toBeUndefined();
        });

        it("should skip what the earlier session took longer", (): void => {
            const timings: Array<IStepTiming> = [
                { start: 0, end: 60 },
                { start: 60, end: 70 },
                { start: 70 },
            ];
            const times = alignRaceSamples(race, timings, 80).map(
                (sample: IMetricSample): number => sample.time,
            );

            expect(times).toEqual([...times].sort((a: number, b: number): number => a - b));
            expect(new Set(times).size).toBe(times.length);
            expect(getSampleAt(alignRaceSamples(race, timings, 80), 75)?.power).toBe(90);
        });
    });

    describe("getWorkoutResult function", (): void => {
        it("should average the work steps only", (): void => {
            const timings: Array<IStepTiming> = [
                { start: 0, end: 60 },
                { start: 60, end: 80 },
                { start: 80, end: 140 },
            ];
            const samples = createSamples(
                140,
                (time: number): number => (time <= 60 ? 200 : time <= 80 ? 0 : 220),
                (time: number): number => (time > 60 && time <= 80 ? 100 : 150),
            );

            expect(getWorkoutResult(steps, timings, samples)).toEqual({
                power: 210,
                heartRate: 150,
                completed: 2,
                total: 2,
            });
        });

        it("should not count steps that were cut short or never ended", (): void => {
            const timings: Array<IStepTiming> = [
                { start: 0, end: 30 },
                { start: 30, end: 50 },
                { start: 50 },
            ];

            expect(
                getWorkoutResult(
                    steps,
                    timings,
                    createSamples(60, (): number => 200),
                ),
            ).toMatchObject({ completed: 0, total: 2 });
        });
    });

    it("should only allow to race sessions that got to a work step", (): void => {
        const plan = [createStep("warmUp", 60, 1), ...steps];

        expect(hasStartedWork(plan, [{ start: 0 }])).toBe(false);
        expect(hasStartedWork(plan, [{ start: 0, end: 60 }, { start: 60 }])).toBe(true);
    });
});

import { describe, expect, it } from "vitest";

import { IMetricSample } from "./metric-history";
import {
    buildPlotPaths,
    getLinearPosition,
    getPlotSegments,
    getSlidingTimeRange,
    getTimeRange,
    getTimeTicks,
    getValueRange,
    getValueTicks,
    IPlotPoint,
} from "./metric-plot";

describe("metric plot", (): void => {
    const createSample = (time: number, values: Partial<IMetricSample> = {}): IMetricSample => ({
        time,
        power: undefined,
        heartRate: undefined,
        pace: undefined,
        strokeRate: undefined,
        driveRatio: undefined,
        distPerStroke: undefined,
        ...values,
    });
    const createSamples = (
        count: number,
        toPower: (time: number) => number | undefined,
    ): Array<IMetricSample> =>
        Array.from({ length: count }, (_: unknown, time: number): IMetricSample =>
            createSample(time, { power: toPower(time) }),
        );

    describe("time range", (): void => {
        it("should show at least one minute", (): void => {
            expect(getTimeRange([], false)).toEqual({ min: 0, max: 60 });
            expect(
                getTimeRange(
                    createSamples(11, (): number => 1),
                    false,
                ),
            ).toEqual({ min: 0, max: 60 });
        });

        it("should show the last five minutes or the whole session", (): void => {
            const samples = createSamples(1001, (): number => 1);

            expect(getTimeRange(samples, true)).toEqual({ min: 700, max: 1000 });
            expect(getTimeRange(samples, false)).toEqual({ min: 0, max: 1000 });
        });

        it("should end a sliding range at the newest sample from the start", (): void => {
            expect(getSlidingTimeRange(createSamples(11, (): number => 1))).toEqual({ min: -290, max: 10 });
            expect(getSlidingTimeRange(createSamples(1001, (): number => 1))).toEqual({
                min: 700,
                max: 1000,
            });
        });

        it.each([
            [60, [0, 15, 30, 45, 60]],
            [300, [0, 60, 120, 180, 240, 300]],
            [3600, [0, 900, 1800, 2700, 3600]],
        ])("should label %i seconds at round times", (max: number, ticks: Array<number>): void => {
            expect(getTimeTicks({ min: 0, max })).toEqual(ticks);
        });
    });

    describe("segments", (): void => {
        it("should break the line where readings are missing", (): void => {
            const samples = createSamples(9, (time: number): number | undefined =>
                time === 4 ? undefined : 100,
            );

            const segments = getPlotSegments(samples, "power", { min: 0, max: 60 });

            expect(segments.map((segment: Array<IPlotPoint>): number => segment.length)).toEqual([4, 4]);
        });

        it("should leave out samples before the time range", (): void => {
            const samples = createSamples(400, (time: number): number => time);

            const [segment]: Array<Array<IPlotPoint>> = getPlotSegments(samples, "power", {
                min: 99,
                max: 399,
            });

            expect(segment[0].time).toBe(99);
        });

        it("should never move points that are already drawn while the time goes on", (): void => {
            const samples = createSamples(700, (time: number): number => 150 + 40 * Math.sin(time * 1.7));
            const draw = (count: number): Map<number, number> => {
                const visible = samples.slice(0, count);
                const segments = getPlotSegments(visible, "power", getSlidingTimeRange(visible));

                return new Map(
                    segments.flat().map((point: IPlotPoint): [number, number] => [point.time, point.value]),
                );
            };

            for (let count = 2; count < samples.length; count++) {
                const before = draw(count);
                const settled = [...draw(count + 1)].filter(([time]: [number, number]): boolean =>
                    before.has(time),
                );

                expect(
                    settled.every(([time, value]: [number, number]): boolean => before.get(time) === value),
                ).toBe(true);
            }
        });

        it("should limit the points of a long session and still reach both ends", (): void => {
            const [segment]: Array<Array<IPlotPoint>> = getPlotSegments(
                createSamples(7200, (): number => 150),
                "power",
                { min: 0, max: 7199 },
            );

            expect(segment.length).toBeLessThanOrEqual(302);
            expect(segment[0].time).toBe(0);
            expect(segment[segment.length - 1].time).toBe(7199);
            expect(segment.every((point: IPlotPoint): boolean => point.value === 150)).toBe(true);
        });
    });

    describe("value axis", (): void => {
        it("should not blow up a steady value", (): void => {
            expect(getValueRange([[{ time: 0, value: 200 }]], "power")).toEqual({ min: 180, max: 240 });
        });

        it("should keep the scale while the value moves a little", (): void => {
            const ranges = [185, 192, 200, 207].map((value: number): string =>
                JSON.stringify(getValueRange([[{ time: 0, value }]], "power")),
            );

            expect(new Set(ranges).size).toBe(1);
        });

        it("should never go below zero", (): void => {
            expect(getValueRange([[{ time: 0, value: 10 }]], "power")).toEqual({ min: 0, max: 60 });
        });

        it("should cut off the slow pace of the first stroke", (): void => {
            const range = getValueRange(
                [
                    [
                        { time: 0, value: 900 },
                        { time: 1, value: 120 },
                    ],
                ],
                "pace",
            );

            expect(range).toEqual({ min: 120, max: 200 });
            expect(getLinearPosition(900, range, true)).toBe(0);
            expect(getLinearPosition(120, range, true)).toBe(1);
        });

        it("should use round tick values", (): void => {
            expect(getValueTicks({ min: 0, max: 203 }, false)).toEqual([0, 100, 200]);
            expect(getValueTicks({ min: 21, max: 29 }, false)).toEqual([22, 24, 26, 28]);
            expect(getValueTicks({ min: 120, max: 147 }, true)).toEqual([120, 130, 140]);
            expect(getValueTicks({ min: 0.3, max: 1.3 }, false)).toEqual([0.5, 1]);
        });
    });

    describe("paths", (): void => {
        const toPosition = (value: number): number => value / 100;

        it("should map time to the right and values upwards", (): void => {
            const { line, area }: { line: string; area: string } = buildPlotPaths(
                [
                    [
                        { time: 0, value: 0 },
                        { time: 60, value: 100 },
                    ],
                ],
                { min: 0, max: 60 },
                toPosition,
            );

            expect(line).toBe("M0.0,1000.0L1000.0,0.0");
            expect(area).toBe("M0.0,1000.0L1000.0,0.0L1000.0,1000L0.0,1000Z");
        });

        it("should draw a single reading as a dot", (): void => {
            expect(buildPlotPaths([[{ time: 30, value: 50 }]], { min: 0, max: 60 }, toPosition).line).toBe(
                "M500.0,500.0L500.0,500.0",
            );
        });

        it("should be empty without readings", (): void => {
            expect(buildPlotPaths([], { min: 0, max: 60 }, toPosition)).toEqual({ line: "", area: "" });
        });
    });
});

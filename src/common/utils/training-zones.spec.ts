import { describe, expect, it } from "vitest";

import { Config, ITrainingConfig } from "../common.interfaces";

import {
    formatHeartRateIntensity,
    getDefaultHeartRateZoneLimits,
    getHeartRateZoneBounds,
    getPowerZoneBounds,
    getScaledZonePosition,
    getZoneIndex,
    getZonePosition,
} from "./training-zones";

describe("training zones", (): void => {
    const createTraining = (overrides: Partial<ITrainingConfig> = {}): ITrainingConfig => ({
        ...new Config().general.training,
        maxHeartRate: 200,
        heartRateZoneLimits: [120, 140, 160, 180],
        ftp: 200,
        ...overrides,
    });

    it("should derive four limits for the default five heart rate zones", (): void => {
        expect(getDefaultHeartRateZoneLimits(188)).toEqual([113, 132, 150, 169]);
    });

    describe("bounds", (): void => {
        it("should span half of the maximum to the maximum heart rate", (): void => {
            expect(getHeartRateZoneBounds(createTraining())).toEqual([100, 120, 140, 160, 180, 200]);
        });

        it("should work without a maximum heart rate", (): void => {
            expect(getHeartRateZoneBounds(createTraining({ maxHeartRate: 0 }))).toEqual([
                96, 120, 140, 160, 180, 200,
            ]);
        });

        it("should keep the bounds ascending when the first zone ends below half of the maximum", (): void => {
            const bounds = getHeartRateZoneBounds(createTraining({ heartRateZoneLimits: [90, 150] }))!;

            expect([...bounds].sort((a: number, b: number): number => a - b)).toEqual(bounds);
        });

        it("should turn percentages of FTP into watt and leave the top zone as tall as the one below", (): void => {
            expect(getPowerZoneBounds(createTraining())).toEqual([0, 110, 150, 180, 210, 240, 300, 360]);
        });

        it("should be undefined when the values are not set", (): void => {
            expect(getHeartRateZoneBounds(createTraining({ heartRateZoneLimits: [] }))).toBeUndefined();
            expect(getPowerZoneBounds(createTraining({ ftp: 0 }))).toBeUndefined();
            expect(getPowerZoneBounds(createTraining({ powerZoneLimits: [] }))).toBeUndefined();
        });
    });

    it.each([
        [60, 0],
        [120, 0.2],
        [140, 0.4],
        [170, 0.7],
        [230, 1],
    ])("should put %i at %f when the zones are scaled", (value: number, position: number): void => {
        expect(getScaledZonePosition(value, [100, 120, 140, 200])).toBeCloseTo(position);
    });

    describe("zone of a value", (): void => {
        const bounds = [100, 120, 140, 200];

        it.each([
            [60, 0],
            [120, 0],
            [121, 1],
            [140, 1],
            [141, 2],
            [250, 2],
        ])("should put %i into zone index %i", (value: number, index: number): void => {
            expect(getZoneIndex(value, bounds)).toBe(index);
        });

        it("should give every zone the same height", (): void => {
            expect(getZonePosition(100, bounds)).toBe(0);
            expect(getZonePosition(120, bounds)).toBeCloseTo(1 / 3);
            expect(getZonePosition(170, bounds)).toBeCloseTo(2.5 / 3);
        });

        it("should keep values outside the bounds inside the plot", (): void => {
            expect(getZonePosition(40, bounds)).toBe(0);
            expect(getZonePosition(260, bounds)).toBe(1);
        });
    });

    describe("intensity text", (): void => {
        it("should combine zone and percentage", (): void => {
            expect(formatHeartRateIntensity(174, createTraining())).toBe("Z4 · 87%");
        });

        it("should leave out what is not set", (): void => {
            expect(formatHeartRateIntensity(174, createTraining({ heartRateZoneLimits: [] }))).toBe("87%");
            expect(formatHeartRateIntensity(174, createTraining({ maxHeartRate: 0 }))).toBe("Z4");
            expect(
                formatHeartRateIntensity(174, createTraining({ maxHeartRate: 0, heartRateZoneLimits: [] })),
            ).toBeUndefined();
        });

        it("should be undefined without a reading", (): void => {
            expect(formatHeartRateIntensity(0, createTraining())).toBeUndefined();
        });
    });
});

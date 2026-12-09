import { describe, expect, it } from "vitest";

import {
    ChartSeries,
    DARK_SERIES_COLORS,
    getSeriesColors,
    hexWithAlpha,
    LIGHT_SERIES_COLORS,
} from "./chart-palette";

const SERIES: Array<ChartSeries> = [
    "speed",
    "power",
    "strokeRate",
    "heartRate",
    "distPerStroke",
    "driveLength",
    "peakForcePosition",
    "drive",
    "recovery",
];

describe("chart palette", (): void => {
    it("should define a #rrggbb color for every series in both modes", (): void => {
        SERIES.forEach((series: ChartSeries): void => {
            expect(LIGHT_SERIES_COLORS[series]).toMatch(/^#[0-9a-f]{6}$/);
            expect(DARK_SERIES_COLORS[series]).toMatch(/^#[0-9a-f]{6}$/);
        });
    });

    it("should use a separate step of each hue for the dark surface", (): void => {
        SERIES.forEach((series: ChartSeries): void => {
            expect(DARK_SERIES_COLORS[series]).not.toBe(LIGHT_SERIES_COLORS[series]);
        });
    });

    it("should give the series that can share a page distinct colors", (): void => {
        // drive shares the drive length hue on purpose (both describe the drive); everything else differs
        const distinct = SERIES.filter((series: ChartSeries): boolean => series !== "drive");

        [LIGHT_SERIES_COLORS, DARK_SERIES_COLORS].forEach((colors: Record<ChartSeries, string>): void => {
            const values = distinct.map((series: ChartSeries): string => colors[series]);
            expect(new Set(values).size).toBe(values.length);
        });
    });

    it("should color the series that share a chart differently", (): void => {
        expect(LIGHT_SERIES_COLORS.drive).not.toBe(LIGHT_SERIES_COLORS.recovery);
        expect(DARK_SERIES_COLORS.drive).not.toBe(DARK_SERIES_COLORS.recovery);
    });

    describe("getSeriesColors", (): void => {
        it("should return the light colors in light mode", (): void => {
            expect(getSeriesColors(false)).toBe(LIGHT_SERIES_COLORS);
        });

        it("should return the dark colors in dark mode", (): void => {
            expect(getSeriesColors(true)).toBe(DARK_SERIES_COLORS);
        });
    });

    describe("hexWithAlpha", (): void => {
        it("should append the alpha channel as two hex digits", (): void => {
            expect(hexWithAlpha("#257de0", 0.15)).toBe("#257de026");
            expect(hexWithAlpha("#257de0", 1)).toBe("#257de0ff");
        });

        it("should zero pad small alpha values", (): void => {
            expect(hexWithAlpha("#257de0", 0.02)).toBe("#257de005");
        });
    });
});

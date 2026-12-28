import { describe, expect, it } from "vitest";

import { createMockMetrics } from "../../app/dashboard/tiles/dashboard-tile.test.helpers";

import { getDriveRatio, getMetricValues, HISTORY_METRICS } from "./metric-history";

describe("metric history values", (): void => {
    const moving = createMockMetrics({
        speed: 4,
        avgStrokePower: 180,
        strokeRate: 24,
        distPerStroke: 10,
        driveDuration: 1,
        recoveryDuration: 1.8,
    });

    it("should read all metrics while moving", (): void => {
        expect(getMetricValues(moving, { heartRate: 140, contactDetected: true })).toEqual({
            power: 180,
            heartRate: 140,
            pace: 125,
            strokeRate: 24,
            driveRatio: 1.8,
            distPerStroke: 10,
        });
    });

    it("should not repeat the last stroke once the flywheel has stopped", (): void => {
        const values = getMetricValues({ ...moving, speed: 0 }, undefined);

        expect(values.power).toBe(0);
        expect(values.pace).toBeUndefined();
        expect(values.strokeRate).toBeUndefined();
        expect(values.driveRatio).toBeUndefined();
    });

    it("should ignore the heart rate without skin contact", (): void => {
        expect(getMetricValues(moving, { heartRate: 140, contactDetected: false }).heartRate).toBeUndefined();
    });

    it("should have no drive ratio before the first complete stroke", (): void => {
        expect(getDriveRatio({ driveDuration: 0, recoveryDuration: 0 })).toBeUndefined();
        expect(getDriveRatio({ driveDuration: 1.5, recoveryDuration: 0 })).toBeUndefined();
    });

    it("should format values like the tiles do", (): void => {
        expect(HISTORY_METRICS.pace.format(125.4)).toBe("2:05");
        expect(HISTORY_METRICS.driveRatio.format(1.84)).toBe("1:1.8");
        expect(HISTORY_METRICS.power.format(180.6)).toBe("181");
    });
});

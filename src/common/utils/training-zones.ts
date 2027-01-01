import { ITrainingConfig } from "../common.interfaces";

/** Default five zones as upper limits in % of the maximum heart rate. */
const DEFAULT_HEART_RATE_PERCENTAGES: ReadonlyArray<number> = [60, 70, 80, 90];
/** Where the first heart rate zone starts, as a share of the maximum. */
const HEART_RATE_FLOOR = 0.5;

/** Limits of all zones including the bottom of the first and the top of the last one, in bpm or watt. */
export type ZoneBounds = ReadonlyArray<number>;

export const getDefaultHeartRateZoneLimits = (maxHeartRate: number): Array<number> =>
    DEFAULT_HEART_RATE_PERCENTAGES.map((percent: number): number =>
        Math.round((maxHeartRate * percent) / 100),
    );

/** The last zone has no upper limit; for drawing it is as tall as the one below it. */
const getOpenTop = (limits: ReadonlyArray<number>, bottom: number): number => {
    const last = limits[limits.length - 1];

    return last + (last - (limits[limits.length - 2] ?? bottom));
};

/** Bounds of the heart rate zones in bpm; undefined when no zones are set. */
export const getHeartRateZoneBounds = (training: ITrainingConfig): ZoneBounds | undefined => {
    const { maxHeartRate, heartRateZoneLimits: limits }: ITrainingConfig = training;

    if (limits.length === 0) {
        return undefined;
    }

    const halfOfMax = Math.round(maxHeartRate * HEART_RATE_FLOOR);
    const bottom = halfOfMax > 0 && halfOfMax < limits[0] ? halfOfMax : Math.round(limits[0] * 0.8);
    const top = maxHeartRate > limits[limits.length - 1] ? maxHeartRate : getOpenTop(limits, bottom);

    return [bottom, ...limits, top];
};

/** Bounds of the power zones in watt; undefined when there is no FTP or there are no zones. */
export const getPowerZoneBounds = (training: ITrainingConfig): ZoneBounds | undefined => {
    if (training.ftp <= 0 || training.powerZoneLimits.length === 0) {
        return undefined;
    }

    const limits = training.powerZoneLimits.map((percent: number): number =>
        Math.round((training.ftp * percent) / 100),
    );

    return [0, ...limits, getOpenTop(limits, 0)];
};

/** Index of the zone a value belongs to; values outside the bounds belong to the first or last zone. */
export const getZoneIndex = (value: number, bounds: ZoneBounds): number => {
    const index = bounds.slice(1, -1).findIndex((limit: number): boolean => value <= limit);

    return index === -1 ? bounds.length - 2 : index;
};

/** Height of a value from 0 (bottom) to 1 (top) when every zone is drawn equally tall. */
export const getZonePosition = (value: number, bounds: ZoneBounds): number => {
    const zone = getZoneIndex(value, bounds);
    const height = bounds[zone + 1] - bounds[zone];
    const share = height > 0 ? (value - bounds[zone]) / height : 0;

    return (zone + Math.min(1, Math.max(0, share))) / (bounds.length - 1);
};

/** Height of a value from 0 (bottom) to 1 (top) when every zone is as tall as its range. */
export const getScaledZonePosition = (value: number, bounds: ZoneBounds): number => {
    const bottom = bounds[0];
    const range = bounds[bounds.length - 1] - bottom;

    return range > 0 ? Math.min(1, Math.max(0, (value - bottom) / range)) : 0;
};

export const getHeartRatePercent = (heartRate: number, maxHeartRate: number): number | undefined =>
    heartRate > 0 && maxHeartRate > 0 ? Math.round((heartRate / maxHeartRate) * 100) : undefined;

/** Short text next to a heart rate, e.g. "Z4 · 87%"; undefined when there is nothing to say. */
export const formatHeartRateIntensity = (
    heartRate: number,
    training: ITrainingConfig,
): string | undefined => {
    if (heartRate <= 0) {
        return undefined;
    }

    const bounds = getHeartRateZoneBounds(training);
    const percent = getHeartRatePercent(heartRate, training.maxHeartRate);
    const parts = [
        ...(bounds !== undefined ? [`Z${getZoneIndex(heartRate, bounds) + 1}`] : []),
        ...(percent !== undefined ? [`${percent}%`] : []),
    ];

    return parts.length > 0 ? parts.join(" · ") : undefined;
};

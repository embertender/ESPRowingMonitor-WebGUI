import { HistoryMetric, ICalculatedMetrics, IHeartRate } from "../common.interfaces";

import { ChartSeries } from "./chart-palette";
import { SecondsToTimePipe } from "./seconds-to-time.pipe";

/** Values of all history metrics; undefined where there is no meaningful reading. */
export type MetricValues = Readonly<Record<HistoryMetric, number | undefined>>;

export interface IMetricSample extends MetricValues {
    /** Session time in seconds. */
    readonly time: number;
}

export interface IHistoryMetricDefinition {
    readonly label: string;
    readonly icon: string;
    readonly unit: string;
    readonly series: ChartSeries;
    /** Smallest range of the value axis, so small changes of a steady value do not fill the whole plot. */
    readonly minRange: number;
    /** True when a lower value is better and is drawn higher. */
    readonly isInverted: boolean;
    readonly format: (value: number) => string;
}

const formatPace = (secondsPer500m: number): string =>
    new SecondsToTimePipe().transform(secondsPer500m, "pace");
const formatInteger = (value: number): string => String(Math.round(value));
const formatDecimal = (value: number): string => value.toFixed(1);

/** All history metrics in the order in which they are offered and drawn. */
export const HISTORY_METRICS: Readonly<Record<HistoryMetric, IHistoryMetricDefinition>> = {
    power: {
        label: "Power",
        icon: "bolt",
        unit: "W",
        series: "power",
        minRange: 60,
        isInverted: false,
        format: formatInteger,
    },
    heartRate: {
        label: "Heart Rate",
        icon: "ecg_heart",
        unit: "bpm",
        series: "heartRate",
        minRange: 30,
        isInverted: false,
        format: formatInteger,
    },
    pace: {
        label: "Pace",
        icon: "speed",
        unit: "/500m",
        series: "speed",
        minRange: 20,
        isInverted: true,
        format: formatPace,
    },
    strokeRate: {
        label: "Stroke Rate",
        icon: "rowing",
        unit: "stk/min",
        series: "strokeRate",
        minRange: 8,
        isInverted: false,
        format: formatInteger,
    },
    driveRatio: {
        label: "Drive : Recovery",
        icon: "swap_horiz",
        unit: "",
        series: "recovery",
        minRange: 1,
        isInverted: false,
        format: (value: number): string => `1:${formatDecimal(value)}`,
    },
    distPerStroke: {
        label: "Dist / Stroke",
        icon: "route",
        unit: "m/stk",
        series: "distPerStroke",
        minRange: 3,
        isInverted: false,
        format: formatDecimal,
    },
};

export const HISTORY_METRIC_IDS = Object.keys(HISTORY_METRICS) as Array<HistoryMetric>;

const positiveOrUndefined = (value: number): number | undefined =>
    Number.isFinite(value) && value > 0 ? value : undefined;

/** Recovery time per second of drive, e.g. 1.8 for a 1:1.8 ratio. */
export const getDriveRatio = (
    metrics: Pick<ICalculatedMetrics, "driveDuration" | "recoveryDuration">,
): number | undefined => positiveOrUndefined(metrics.recoveryDuration / metrics.driveDuration);

export const getMetricValues = (
    metrics:
        | Pick<
              ICalculatedMetrics,
              | "avgStrokePower"
              | "speed"
              | "strokeRate"
              | "driveDuration"
              | "recoveryDuration"
              | "distPerStroke"
          >
        | undefined,
    heartRate: IHeartRate | undefined,
): MetricValues => {
    const heartRateValue =
        heartRate?.contactDetected === true ? positiveOrUndefined(heartRate.heartRate) : undefined;

    if (metrics === undefined) {
        return {
            power: undefined,
            heartRate: heartRateValue,
            pace: undefined,
            strokeRate: undefined,
            driveRatio: undefined,
            distPerStroke: undefined,
        };
    }

    // without speed the monitor keeps repeating the power and timing of the last stroke
    const isMoving = metrics.speed > 0;

    return {
        power: isMoving ? metrics.avgStrokePower : 0,
        heartRate: heartRateValue,
        pace: isMoving ? 500 / metrics.speed : undefined,
        strokeRate: isMoving ? positiveOrUndefined(metrics.strokeRate) : undefined,
        driveRatio: isMoving ? getDriveRatio(metrics) : undefined,
        distPerStroke: isMoving ? positiveOrUndefined(metrics.distPerStroke) : undefined,
    };
};

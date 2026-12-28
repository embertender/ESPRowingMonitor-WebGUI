import { HistoryMetric } from "../common.interfaces";

import { HISTORY_METRICS, IHistoryMetricDefinition, IMetricSample } from "./metric-history";

/** Seconds shown by background plots and by the "5 min" range of the graph tile. */
export const RECENT_SECONDS = 300;
/** Shortest time axis, so the first strokes are not stretched over the whole plot. */
const MIN_SECONDS = 60;
/** Upper bound for the points of one line; long sessions are averaged down to it. */
const MAX_POINTS = 300;
/**
 * Earlier samples averaged into a point: a value only changes once per stroke, which draws as stairs. Later
 * samples are left out on purpose, so a point never moves again once it is drawn.
 */
const SMOOTHING = 4;
/** A slower pace than this multiple of the fastest one (e.g. the first stroke) is drawn at the bottom. */
const MAX_PACE_FACTOR = 1.6;

/** Size of the coordinate system that plot paths use; the SVG stretches it to the available space. */
export const PLOT_SIZE = 1000;

export interface IAxisRange {
    readonly min: number;
    readonly max: number;
}

export interface IPlotPoint {
    readonly time: number;
    readonly value: number;
}

export interface IPlotPaths {
    readonly line: string;
    /** The line closed along the bottom of the plot. */
    readonly area: string;
}

export const getTimeRange = (samples: ReadonlyArray<IMetricSample>, isRecentOnly: boolean): IAxisRange => {
    const end = samples[samples.length - 1]?.time ?? 0;
    const first = samples[0]?.time ?? 0;
    const min = isRecentOnly ? Math.max(first, end - RECENT_SECONDS) : first;

    return { min, max: Math.max(end, min + MIN_SECONDS) };
};

/** Fixed five minutes that end at the newest sample: the plot grows from the right edge and moves left. */
export const getSlidingTimeRange = (samples: ReadonlyArray<IMetricSample>): IAxisRange => {
    const max = samples[samples.length - 1]?.time ?? 0;

    return { min: max - RECENT_SECONDS, max };
};

const average = (values: ReadonlyArray<number>): number =>
    values.reduce((sum: number, value: number): number => sum + value, 0) / values.length;

/**
 * Points of one metric within the time range, split where readings are missing, smoothed and averaged down
 * to a number of points that is cheap to draw every second.
 */
export const getPlotSegments = (
    samples: ReadonlyArray<IMetricSample>,
    metric: HistoryMetric,
    range: IAxisRange,
): Array<Array<IPlotPoint>> => {
    // groups are tied to the session time, not to the first visible sample, so they stay the same while the
    // time range moves on
    const bucketSeconds = Math.max(1, Math.ceil((range.max - range.min) / MAX_POINTS));
    const smoothing = Math.max(SMOOTHING, bucketSeconds - 1);
    const segments: Array<Array<IPlotPoint>> = [];
    let isGap = true;

    samples.forEach((sample: IMetricSample): void => {
        // samples just before the range still count towards the average of the first visible points
        if (sample.time < range.min - 2 * smoothing || sample.time > range.max) {
            return;
        }

        const value = sample[metric];
        if (value === undefined) {
            isGap = true;

            return;
        }

        if (isGap) {
            segments.push([]);
            isGap = false;
        }
        segments[segments.length - 1].push({ time: sample.time, value });
    });

    return segments
        .map((segment: Array<IPlotPoint>): Array<IPlotPoint> => {
            const smoothed = segment
                .map((point: IPlotPoint, index: number): IPlotPoint => ({
                    time: point.time,
                    value: average(
                        segment
                            .slice(Math.max(0, index - smoothing), index + 1)
                            .map((earlier: IPlotPoint): number => earlier.value),
                    ),
                }))
                .filter((point: IPlotPoint): boolean => point.time >= range.min);

            // the last point of every group, plus the first one so the line starts where the segment does
            return smoothed.filter(
                (point: IPlotPoint, index: number): boolean =>
                    bucketSeconds === 1 ||
                    index === 0 ||
                    index === smoothed.length - 1 ||
                    Math.floor(point.time / bucketSeconds) !==
                        Math.floor(smoothed[index + 1].time / bucketSeconds),
            );
        })
        .filter((segment: Array<IPlotPoint>): boolean => segment.length > 0);
};

/**
 * Value axis that fits the points, at least as tall as the minimum range of the metric. Both ends snap to
 * coarse steps, so the scale stays put while the value moves a little.
 */
export const getValueRange = (
    segments: ReadonlyArray<ReadonlyArray<IPlotPoint>>,
    metric: HistoryMetric,
): IAxisRange => {
    const { minRange, isInverted }: IHistoryMetricDefinition = HISTORY_METRICS[metric];
    const values = segments.flat().map((point: IPlotPoint): number => point.value);

    if (values.length === 0) {
        return { min: 0, max: minRange };
    }

    const lowest = values.reduce((a: number, b: number): number => Math.min(a, b));
    const highest = values.reduce((a: number, b: number): number => Math.max(a, b));
    const step = minRange / 2;
    const min = Math.floor(lowest / step) * step;
    const highestShown = isInverted ? Math.min(highest, min * MAX_PACE_FACTOR) : highest;

    return { min, max: Math.max(Math.ceil(highestShown / step) * step, min + minRange) };
};

const VALUE_STEPS: ReadonlyArray<number> = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const PACE_STEPS: ReadonlyArray<number> = [5, 10, 15, 30, 60, 120, 300, 600];
const MAX_VALUE_STEPS = 4;

/** Round values for the value axis. */
export const getValueTicks = (range: IAxisRange, isPace: boolean): Array<number> => {
    const steps = isPace ? PACE_STEPS : VALUE_STEPS;
    const step =
        steps.find((candidate: number): boolean => (range.max - range.min) / candidate <= MAX_VALUE_STEPS) ??
        steps[steps.length - 1];
    const ticks: Array<number> = [];
    // counting whole steps avoids adding up rounding errors of steps like 0.1
    for (let index = Math.ceil(range.min / step); index * step <= range.max; index++) {
        ticks.push(index * step);
    }

    return ticks;
};

/** Height of a value in the plot from 0 (bottom) to 1 (top). */
export const getLinearPosition = (value: number, range: IAxisRange, isInverted: boolean): number => {
    const share = Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)));

    return isInverted ? 1 - share : share;
};

/** SVG paths in a PLOT_SIZE x PLOT_SIZE coordinate system. */
export const buildPlotPaths = (
    segments: ReadonlyArray<ReadonlyArray<IPlotPoint>>,
    timeRange: IAxisRange,
    toPosition: (value: number) => number,
): IPlotPaths => {
    const toX = (time: number): string =>
        (((time - timeRange.min) / (timeRange.max - timeRange.min)) * PLOT_SIZE).toFixed(1);

    const lines = segments.map((segment: ReadonlyArray<IPlotPoint>): string => {
        const points = segment.map(
            (point: IPlotPoint): string =>
                `${toX(point.time)},${((1 - toPosition(point.value)) * PLOT_SIZE).toFixed(1)}`,
        );

        // a single reading becomes a zero-length line, which round line caps draw as a dot
        return `M${(points.length > 1 ? points : [...points, ...points]).join("L")}`;
    });

    return {
        line: lines.join(""),
        area: segments
            .map(
                (segment: ReadonlyArray<IPlotPoint>, index: number): string =>
                    `${lines[index]}L${toX(segment[segment.length - 1].time)},${PLOT_SIZE}L${toX(segment[0].time)},${PLOT_SIZE}Z`,
            )
            .join(""),
    };
};

const TIME_STEPS: ReadonlyArray<number> = [15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
const MAX_TIME_TICKS = 5;

/** Round session times for the time axis. */
export const getTimeTicks = (range: IAxisRange): Array<number> => {
    const duration = range.max - range.min;
    const step =
        TIME_STEPS.find((candidate: number): boolean => duration / candidate <= MAX_TIME_TICKS) ??
        TIME_STEPS[TIME_STEPS.length - 1];
    const first = Math.ceil(range.min / step) * step;
    const ticks: Array<number> = [];
    for (let time = first; time <= range.max; time += step) {
        ticks.push(time);
    }

    return ticks;
};

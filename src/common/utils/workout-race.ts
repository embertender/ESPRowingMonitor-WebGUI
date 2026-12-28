import { IMetricsEntity } from "../database.interfaces";
import { IPlannedStep, IStepTiming, WorkoutTargetMetric } from "../workout.interfaces";

import { getMetricValues, IMetricSample } from "./metric-history";

/** An earlier session of the same workout. */
export interface IRaceSession {
    readonly sessionId: number;
    readonly timings: ReadonlyArray<IStepTiming>;
    readonly samples: ReadonlyArray<IMetricSample>;
}

/** Result of an earlier session, over its work steps. */
export interface IWorkoutResult {
    readonly power: number | undefined;
    readonly heartRate: number | undefined;
    readonly completed: number;
    readonly total: number;
}

/** Steps that are cut short by less than this still count as completed. */
const COMPLETION_TOLERANCE = 1;

/**
 * Recorded rows as one sample per second, like the history of the running session. The recording holds
 * additional rows for every stroke, which would count twice in an average over time.
 */
export const toSamples = (rows: ReadonlyArray<IMetricsEntity>): Array<IMetricSample> => {
    const sorted = [...rows].sort(
        (a: IMetricsEntity, b: IMetricsEntity): number => a.elapsedTime - b.elapsedTime,
    );
    const samples: Array<IMetricSample> = [];

    sorted.forEach((row: IMetricsEntity, index: number): void => {
        const next = sorted[index + 1]?.elapsedTime ?? row.elapsedTime + 1;
        // the last row before a full second is what was known at that second
        for (let time = Math.ceil(row.elapsedTime); time < next; time++) {
            samples.push({ time, ...getMetricValues(row, row.heartRate) });
        }
    });

    return samples;
};

/** Average over the samples after the start up to and including the end; undefined without any reading. */
export const getAverage = (
    samples: ReadonlyArray<IMetricSample>,
    metric: WorkoutTargetMetric,
    start: number,
    end: number,
): number | undefined => {
    let sum = 0;
    let count = 0;

    for (const sample of samples) {
        const value = sample[metric];
        if (sample.time > start && sample.time <= end && value !== undefined) {
            sum += value;
            count++;
        }
    }

    return count > 0 ? sum / count : undefined;
};

/**
 * Average power of a step so far minus the average of the earlier session up to the same moment of that step.
 * Undefined when the earlier session never got to this step.
 */
export const getLead = (
    race: IRaceSession,
    stepIndex: number,
    samples: ReadonlyArray<IMetricSample>,
    timing: IStepTiming,
    now: number,
): number | undefined => {
    const raceTiming = race.timings[stepIndex] as IStepTiming | undefined;

    if (raceTiming === undefined) {
        return undefined;
    }

    const end = timing.end ?? now;
    const raceNow = raceTiming.start + end - timing.start;
    const raceStop = race.samples[race.samples.length - 1]?.time ?? 0;

    // the earlier session was stopped before this moment of the step
    if (raceTiming.end === undefined && raceNow > raceStop + COMPLETION_TOLERANCE) {
        return undefined;
    }

    const raceEnd = Math.min(raceTiming.end ?? Infinity, raceNow);
    const power = getAverage(samples, "power", timing.start, end);
    const racePower = getAverage(race.samples, "power", raceTiming.start, raceEnd);

    return power !== undefined && racePower !== undefined ? power - racePower : undefined;
};

/**
 * The samples of the earlier session moved to the time axis of the running one. Both start level at every
 * step, so a longer rest does not shift the comparison.
 */
export const alignRaceSamples = (
    race: IRaceSession,
    timings: ReadonlyArray<IStepTiming>,
    now: number,
): Array<IMetricSample> => {
    const aligned: Array<IMetricSample> = [];
    let next = 0;

    timings.forEach((timing: IStepTiming, index: number): void => {
        const raceTiming = race.timings[index] as IStepTiming | undefined;

        if (raceTiming === undefined) {
            return;
        }

        const shift = timing.start - raceTiming.start;
        const end = Math.min(raceTiming.end ?? Infinity, (timing.end ?? now) - shift);
        const last = aligned[aligned.length - 1]?.time;
        let isFirst = true;

        while (next < race.samples.length && race.samples[next].time <= raceTiming.start) {
            next++;
        }
        for (; next < race.samples.length && race.samples[next].time <= end; next++) {
            const time = race.samples[next].time + shift;
            // the line breaks where this session took longer than the earlier one
            if (isFirst && last !== undefined && time - last > 2) {
                aligned.push({
                    ...race.samples[next],
                    time: last + 1,
                    power: undefined,
                    heartRate: undefined,
                });
            }
            isFirst = false;
            aligned.push({ ...race.samples[next], time });
        }
    });

    return aligned;
};

const isCompleted = (step: IPlannedStep, timing: IStepTiming | undefined): boolean =>
    timing?.end !== undefined &&
    (step.endsBy === "lap" || timing.end - timing.start >= step.duration - COMPLETION_TOLERANCE);

export const getWorkoutResult = (
    steps: ReadonlyArray<IPlannedStep>,
    timings: ReadonlyArray<IStepTiming>,
    samples: ReadonlyArray<IMetricSample>,
): IWorkoutResult => {
    const work = steps
        .map(
            (step: IPlannedStep, index: number): { step: IPlannedStep; timing: IStepTiming | undefined } => ({
                step,
                timing: timings[index],
            }),
        )
        .filter(({ step }: { step: IPlannedStep }): boolean => step.type === "work");
    const workSamples = samples.filter((sample: IMetricSample): boolean =>
        work.some(
            ({ timing }: { timing: IStepTiming | undefined }): boolean =>
                timing !== undefined && sample.time > timing.start && sample.time <= (timing.end ?? Infinity),
        ),
    );

    return {
        power: getAverage(workSamples, "power", -Infinity, Infinity),
        heartRate: getAverage(workSamples, "heartRate", -Infinity, Infinity),
        completed: work.filter(
            ({ step, timing }: { step: IPlannedStep; timing: IStepTiming | undefined }): boolean =>
                isCompleted(step, timing),
        ).length,
        total: work.length,
    };
};

/** An earlier session can only be raced when it got as far as the first work step. */
export const hasStartedWork = (
    steps: ReadonlyArray<IPlannedStep>,
    timings: ReadonlyArray<IStepTiming>,
): boolean => timings.some((_: IStepTiming, index: number): boolean => steps[index]?.type === "work");

import { formatDate } from "@angular/common";

import { ITrainingConfig } from "../../../common/common.interfaces";
import { IWorkoutRun } from "../../../common/services/workout-runner.service";
import { IMetricSample } from "../../../common/utils/metric-history";
import {
    formatDuration,
    formatRange,
    getDeviation,
    getTargetRange,
    getTotals,
    ITargetRange,
} from "../../../common/utils/workout";
import { alignRaceSamples, getAverage, getLead, getWorkoutResult } from "../../../common/utils/workout-race";
import { IPlannedStep, IStepTiming, WorkoutTargetMetric } from "../../../common/workout.interfaces";

import { IRaceReading, IStepReading } from "./workout-strip.interfaces";

/** Texts of the left part: which step it is and how long it takes. */
export interface ITimeReading {
    readonly label: string;
    readonly value: string;
    readonly hint: string;
}

export interface INextReading {
    readonly caption: string;
    readonly title: string;
    readonly detail: string;
}

/** Target of one step in the graph, in seconds of session time. */
export interface ITargetBand extends ITargetRange {
    readonly metric: WorkoutTargetMetric;
    readonly start: number;
    readonly end: number;
}

/** What the workout adds to the graph. */
export interface IWorkoutPlot {
    /** Rests, in seconds of session time. */
    readonly rests: ReadonlyArray<{ readonly start: number; readonly end: number }>;
    readonly bands: ReadonlyArray<ITargetBand>;
    readonly race: { readonly label: string; readonly samples: ReadonlyArray<IMetricSample> } | undefined;
}

/** The first strokes of a step say little about the lead. */
const MIN_LEAD_SECONDS = 5;

export const formatRaceDate = (sessionId: number): string => formatDate(sessionId, "d MMM", "en-US");

const describeLength = (step: IPlannedStep): string =>
    step.endsBy === "time" ? formatDuration(step.duration) : "Until lap";

const describeStep = (step: IPlannedStep, training: ITrainingConfig): string => {
    const range = getTargetRange(step.target, training);

    return step.target === undefined || range === undefined
        ? `${describeLength(step)}, no target`
        : `${describeLength(step)} at ${formatRange(range, step.target.metric)}`;
};

export const getTimeReading = (run: IWorkoutRun, now: number): ITimeReading => {
    const step = run.steps[run.stepIndex];

    switch (run.phase) {
        case "armed": {
            const { duration, openSteps }: { duration: number; openSteps: number } = getTotals(run.steps);

            return {
                label: run.workout.name,
                value: formatDuration(duration),
                hint:
                    openSteps > 0
                        ? `+ ${openSteps} ${openSteps === 1 ? "step" : "steps"} until lap`
                        : "in total",
            };
        }
        case "ready":
            return run.stepIndex === 0
                ? {
                      label: step.label,
                      value: step.endsBy === "time" ? formatDuration(step.duration) : "0:00",
                      hint: "waits for you",
                  }
                : {
                      label: "Rest over",
                      value: `+${formatDuration(Math.max(0, Math.floor(now - run.readySince)))}`,
                      hint: "extra rest",
                  };
        case "finished": {
            const last = run.timings[run.timings.length - 1];

            return {
                label: "Done",
                value: formatDuration(Math.round((last.end ?? now) - run.timings[0].start)),
                hint: "Stop ends the recording",
            };
        }
        default: {
            const passed = Math.max(0, now - run.timings[run.stepIndex].start);
            const isBeforeRowing =
                step.type === "rest" && (run.steps[run.stepIndex + 1]?.type ?? "rest") !== "rest";

            if (step.endsBy === "lap") {
                return {
                    label: step.label,
                    value: formatDuration(Math.floor(passed)),
                    hint: isBeforeRowing ? "until you row or press Lap" : "until you press Lap",
                };
            }

            return {
                label: step.label,
                value: formatDuration(Math.max(0, Math.ceil(step.duration - passed))),
                hint: isBeforeRowing ? "then row when ready" : `left of ${formatDuration(step.duration)}`,
            };
        }
    }
};

export const getNextReading = (run: IWorkoutRun, training: ITrainingConfig): INextReading | undefined => {
    if (run.phase === "finished") {
        return undefined;
    }

    const isWaiting = run.phase !== "step";
    const caption = isWaiting && run.stepIndex === 0 ? "First" : "Next";
    const index = isWaiting ? run.stepIndex : run.stepIndex + 1;
    const next = run.steps[index] as IPlannedStep | undefined;

    if (next === undefined) {
        return { caption, title: "Finish", detail: "Last step" };
    }

    if (next.type === "rest") {
        const following = run.steps[index + 1] as IPlannedStep | undefined;

        return {
            caption,
            title: next.endsBy === "time" ? `Rest ${formatDuration(next.duration)}` : "Rest until lap",
            detail: following !== undefined ? `then ${following.label}` : "then finish",
        };
    }

    return { caption, title: next.label, detail: describeStep(next, training) };
};

/** Finished share of the running step; steps without a length slowly fill up without ever being full. */
export const getStepProgress = (run: IWorkoutRun, now: number): number => {
    if (run.phase !== "step") {
        return 0;
    }

    const step = run.steps[run.stepIndex];
    const passed = Math.max(0, now - run.timings[run.stepIndex].start);

    return step.endsBy === "time" ? Math.min(1, passed / step.duration) : passed / (passed + 240);
};

/** Index of the last work step that was started. */
export const getLastWorkIndex = (run: IWorkoutRun): number => {
    for (let index = run.timings.length - 1; index >= 0; index--) {
        if (run.steps[index].type === "work") {
            return index;
        }
    }

    return -1;
};

const toRaceReading = (sessionId: number, lead: number | undefined): IRaceReading => {
    const rounded = lead === undefined ? undefined : Math.round(lead);

    return {
        label: `vs ${formatRaceDate(sessionId)}`,
        value:
            rounded === undefined
                ? "--"
                : `${rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}${Math.abs(rounded)} W`,
        tone: rounded === undefined || rounded === 0 ? "level" : rounded > 0 ? "ahead" : "behind",
    };
};

/** Lead in the running work step, or the result of the last one during a rest. */
export const getRaceReading = (
    run: IWorkoutRun,
    samples: ReadonlyArray<IMetricSample>,
): IRaceReading | undefined => {
    const race = run.race;
    const index = getLastWorkIndex(run);

    // other steps are not raced, only a rest still shows how the work step before it went
    const isRaced =
        run.phase === "ready" ||
        (run.phase === "step" && ["work", "rest"].includes(run.steps[run.stepIndex].type));

    if (race === undefined || index === -1 || !isRaced || race.timings[index] === undefined) {
        return undefined;
    }

    const now = samples[samples.length - 1]?.time ?? 0;
    const timing = run.timings[index];
    const isTooEarly = (timing.end ?? now) - timing.start < MIN_LEAD_SECONDS;

    return toRaceReading(race.sessionId, isTooEarly ? undefined : getLead(race, index, samples, timing, now));
};

/** Average of the last work step in the metric of its target. */
export const getLastWorkReading = (
    run: IWorkoutRun,
    samples: ReadonlyArray<IMetricSample>,
    training: ITrainingConfig,
): IStepReading | undefined => {
    const index = getLastWorkIndex(run);
    const timing = run.timings[index] as IStepTiming | undefined;

    if (timing?.end === undefined) {
        return undefined;
    }

    const step = run.steps[index];
    const metric = step.target?.metric ?? "power";
    const average = getAverage(samples, metric, timing.start, timing.end);
    const range = getTargetRange(step.target, training);

    if (average === undefined) {
        return undefined;
    }

    const value = Math.round(average);
    const deviation = range === undefined ? 0 : getDeviation(value, range);
    const tone = deviation < 0 ? "low" : deviation > 0 ? "high" : "in";
    const prefix = { in: "In range", low: "Below", high: "Above" }[tone];

    return {
        label: step.label,
        metric,
        value: String(value),
        verdict:
            range === undefined
                ? undefined
                : { text: `${prefix} ${range.min}${range.isOpenAbove ? "+" : `–${range.max}`}`, tone },
    };
};

/** Highest heart rate of the step before the rest, as long as the current one is lower. */
export const getPeakHeartRate = (
    run: IWorkoutRun,
    samples: ReadonlyArray<IMetricSample>,
    current: number | undefined,
): number | undefined => {
    const previous = run.timings[run.timings.length - 2] as IStepTiming | undefined;

    if (previous === undefined || current === undefined) {
        return undefined;
    }

    const peak = samples.reduce(
        (highest: number, sample: IMetricSample): number =>
            sample.time > previous.start ? Math.max(highest, sample.heartRate ?? 0) : highest,
        0,
    );

    return peak > current ? Math.round(peak) : undefined;
};

/** Result of the whole workout, e.g. "8 of 8 work steps, 206 W on average, +4 W vs 21 Dec". */
export const getSummary = (run: IWorkoutRun, samples: ReadonlyArray<IMetricSample>): string => {
    const { power, completed, total }: ReturnType<typeof getWorkoutResult> = getWorkoutResult(
        run.steps,
        run.timings,
        samples,
    );

    if (total === 0) {
        return "All steps are done";
    }

    const parts = [`${completed} of ${total} work ${total === 1 ? "step" : "steps"}`];
    if (power !== undefined) {
        parts.push(`${Math.round(power)} W on average`);
    }

    const race = run.race;
    const racePower =
        race === undefined ? undefined : getWorkoutResult(run.steps, race.timings, race.samples);
    if (
        race !== undefined &&
        power !== undefined &&
        racePower?.power !== undefined &&
        racePower.completed === total
    ) {
        const reading = toRaceReading(race.sessionId, power - racePower.power);
        parts.push(`${reading.value} ${reading.label}`);
    }

    return parts.join(", ");
};

export const buildWorkoutPlot = (
    run: IWorkoutRun | undefined,
    samples: ReadonlyArray<IMetricSample>,
    training: ITrainingConfig,
): IWorkoutPlot | undefined => {
    if (run === undefined || run.timings.length === 0) {
        return undefined;
    }

    const now = samples[samples.length - 1]?.time ?? 0;

    return {
        rests: run.timings
            .filter((_: IStepTiming, index: number): boolean => run.steps[index].type === "rest")
            .map(({ start, end }: IStepTiming): { start: number; end: number } => ({
                start,
                end: end ?? now,
            })),
        bands: run.timings.flatMap((timing: IStepTiming, index: number): Array<ITargetBand> => {
            const target = run.steps[index].target;
            const range = getTargetRange(target, training);

            return target === undefined || range === undefined
                ? []
                : [{ ...range, metric: target.metric, start: timing.start, end: timing.end ?? now }];
        }),
        race:
            run.race === undefined
                ? undefined
                : {
                      label: formatRaceDate(run.race.sessionId),
                      samples: alignRaceSamples(run.race, run.timings, now),
                  },
    };
};

import { formatDate } from "@angular/common";

import { ITrainingConfig } from "../common.interfaces";
import {
    IPlannedStep,
    IWorkout,
    IWorkoutRepeat,
    IWorkoutStep,
    WorkoutItem,
    WorkoutStepType,
    WorkoutTarget,
    WorkoutTargetMetric,
} from "../workout.interfaces";

import { SecondsToTimePipe } from "./seconds-to-time.pipe";
import { getHeartRateZoneBounds, getPowerZoneBounds, ZoneBounds } from "./training-zones";

export const STEP_TYPE_LABELS: Readonly<Record<WorkoutStepType, string>> = {
    warmUp: "Warm-up",
    work: "Work",
    recovery: "Recovery",
    rest: "Rest",
    cooldown: "Cooldown",
};
export const STEP_TYPES = Object.keys(STEP_TYPE_LABELS) as Array<WorkoutStepType>;

export const TARGET_UNITS: Readonly<Record<WorkoutTargetMetric, string>> = { power: "W", heartRate: "bpm" };

/** Range of a target in watts or bpm. The easiest and the hardest zone have no limit on their outer side. */
export interface ITargetRange {
    readonly min: number;
    readonly max: number;
    readonly isOpenBelow: boolean;
    readonly isOpenAbove: boolean;
}

export type StepOutline = Pick<IWorkoutStep, "type" | "endsBy" | "duration">;

export const isRepeat = (item: WorkoutItem): item is IWorkoutRepeat => "steps" in item;

export const formatDuration = (seconds: number): string => new SecondsToTimePipe().transform(seconds, "pace");

/** Seconds of a typed time: "4:30", "1:00:00" or whole minutes like "4"; undefined when it is not a time. */
export const parseDuration = (text: string): number | undefined => {
    const parts = text.trim().split(":");

    if (parts.length > 3 || parts.some((part: string): boolean => !/^\d{1,3}$/.test(part))) {
        return undefined;
    }

    const seconds = parts.reduce((sum: number, part: string): number => sum * 60 + Number(part), 0);

    return parts.length === 1 ? seconds * 60 : seconds;
};

/** Type of the rest or recovery at the end of a round, which can be skipped in the last one. */
export const getFinalPause = (repeat: IWorkoutRepeat): "rest" | "recovery" | undefined => {
    const type = (repeat.steps[repeat.steps.length - 1] as IWorkoutStep | undefined)?.type;

    return type === "rest" || type === "recovery" ? type : undefined;
};

/** All steps in the order in which they are rowed. */
export const getPlannedSteps = (items: ReadonlyArray<WorkoutItem>): Array<IPlannedStep> => {
    const steps = items.flatMap((item: WorkoutItem): Array<IWorkoutStep> => {
        if (!isRepeat(item)) {
            return [item];
        }

        const rounds = Array.from({ length: item.count }, (): Array<IWorkoutStep> => item.steps).flat();

        return item.isLastRestSkipped && getFinalPause(item) !== undefined ? rounds.slice(0, -1) : rounds;
    });
    const workCount = steps.filter((step: IWorkoutStep): boolean => step.type === "work").length;
    let workIndex = 0;

    return steps.map((step: IWorkoutStep): IPlannedStep => {
        const label = STEP_TYPE_LABELS[step.type];

        return {
            ...step,
            label: step.type === "work" && workCount > 1 ? `${label} ${++workIndex} of ${workCount}` : label,
        };
    });
};

/** Equal for workouts with the same step types and lengths; targets and notes do not matter. */
export const getWorkoutSignature = (items: ReadonlyArray<WorkoutItem>): string =>
    getPlannedSteps(items)
        .map((step: IPlannedStep): string => `${step.type}:${step.endsBy === "time" ? step.duration : "lap"}`)
        .join("|");

/** The steps a signature was made of, which stay the same when the workout itself is changed later. */
export const getSignatureSteps = (signature: string): Array<StepOutline> =>
    signature.split("|").map((part: string): StepOutline => {
        const [type, length]: Array<string> = part.split(":");

        return {
            type: type as WorkoutStepType,
            endsBy: length === "lap" ? "lap" : "time",
            duration: length === "lap" ? 0 : Number(length),
        };
    });

export const getZoneBounds = (
    metric: WorkoutTargetMetric,
    training: ITrainingConfig,
): ZoneBounds | undefined =>
    metric === "power" ? getPowerZoneBounds(training) : getHeartRateZoneBounds(training);

/** Undefined when there is no target or when its zone does not exist in the settings (any more). */
export const getTargetRange = (
    target: WorkoutTarget | undefined,
    training: ITrainingConfig,
): ITargetRange | undefined => {
    if (target === undefined) {
        return undefined;
    }

    if (target.kind === "range") {
        return { min: target.min, max: target.max, isOpenBelow: false, isOpenAbove: false };
    }

    const bounds = getZoneBounds(target.metric, training);

    if (bounds === undefined || target.zone > bounds.length - 2) {
        return undefined;
    }

    return {
        // the upper limit belongs to the zone below
        min: target.zone === 0 ? bounds[0] : bounds[target.zone] + 1,
        max: bounds[target.zone + 1],
        isOpenBelow: target.zone === 0,
        isOpenAbove: target.zone === bounds.length - 2,
    };
};

/** How far a value is below (negative) or above (positive) the range; 0 within it. */
export const getDeviation = (value: number, range: ITargetRange): number => {
    if (value < range.min) {
        return range.isOpenBelow ? 0 : value - range.min;
    }
    if (value > range.max) {
        return range.isOpenAbove ? 0 : value - range.max;
    }

    return 0;
};

/** For example "200–220 W"; the hardest zone has no upper limit: "301+ W". */
export const formatRange = (range: ITargetRange, metric: WorkoutTargetMetric): string =>
    `${range.isOpenAbove ? `${range.min}+` : `${range.min}–${range.max}`} ${TARGET_UNITS[metric]}`;

export const formatTarget = (target: WorkoutTarget | undefined, training: ITrainingConfig): string => {
    if (target === undefined) {
        return "No target";
    }

    const range = getTargetRange(target, training);
    const zone = target.kind === "zone" ? `Zone ${target.zone + 1}` : undefined;

    if (range === undefined) {
        return `${target.metric === "power" ? "Power" : "Heart rate"} ${zone?.toLowerCase()} (not set up)`;
    }

    return `${zone !== undefined ? `${zone} · ` : ""}${formatRange(range, target.metric)}`;
};

const DEFAULT_EFFORTS: Readonly<Record<WorkoutStepType, number>> = {
    warmUp: 0.35,
    work: 0.8,
    recovery: 0.3,
    rest: 0.12,
    cooldown: 0.3,
};
const MIN_TARGET_EFFORT = 0.2;
const RESTING_HEART_RATE = 80;

/** Height of a step in the drawing of a workout from 0 to 1. */
export const getEffort = (step: IWorkoutStep, training: ITrainingConfig): number => {
    const range = getTargetRange(step.target, training);

    if (step.target === undefined || range === undefined) {
        return DEFAULT_EFFORTS[step.type];
    }

    const middle = (range.min + range.max) / 2;
    const effort =
        step.target.metric === "power"
            ? middle / (1.25 * (training.ftp > 0 ? training.ftp : 210))
            : (middle - RESTING_HEART_RATE) /
              ((training.maxHeartRate > 0 ? training.maxHeartRate : 185) - RESTING_HEART_RATE);

    return Math.min(1, Math.max(MIN_TARGET_EFFORT, effort));
};

/** Seconds of all steps that end by time, and the number of steps that end by a press on Lap. */
export const getTotals = (steps: ReadonlyArray<IPlannedStep>): { duration: number; openSteps: number } => ({
    duration: steps.reduce(
        (sum: number, step: IPlannedStep): number => sum + (step.endsBy === "time" ? step.duration : 0),
        0,
    ),
    openSteps: steps.filter((step: IPlannedStep): boolean => step.endsBy === "lap").length,
});

/** One line about the main part of the workout, e.g. "200–220 W, 1:30 rest". */
export const describeWorkout = (workout: IWorkout, training: ITrainingConfig): string => {
    const steps = getPlannedSteps(workout.items);
    const work = steps.find((step: IPlannedStep): boolean => step.type === "work") ?? steps[0];

    if (work === undefined) {
        return "No steps yet";
    }

    const pause = steps.find(
        (step: IPlannedStep): boolean => step.type === "rest" || step.type === "recovery",
    );
    const parts = [formatTarget(work.target, training)];

    if (pause !== undefined) {
        const label = STEP_TYPE_LABELS[pause.type].toLowerCase();
        parts.push(pause.endsBy === "time" ? `${formatDuration(pause.duration)} ${label}` : label);
    }

    return parts.join(", ");
};

/** Dates like "21 Dec"; sessions of the same day also get their time. */
export const formatSessionDates = (sessionIds: ReadonlyArray<number>): Array<string> => {
    const dates = sessionIds.map((id: number): string => formatDate(id, "d MMM", "en-US"));

    return dates.map((date: string, index: number): string =>
        dates.filter((other: string): boolean => other === date).length > 1
            ? `${date}, ${formatDate(sessionIds[index], "HH:mm", "en-US")}`
            : date,
    );
};

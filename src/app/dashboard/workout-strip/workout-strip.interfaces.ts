import { WorkoutTargetMetric } from "../../../common/workout.interfaces";

/** Comparison with the earlier session, e.g. "vs 21 Dec" and "+6 W". */
export interface IRaceReading {
    readonly label: string;
    readonly value: string;
    readonly tone: "ahead" | "behind" | "level";
}

/** Average of a finished work step. */
export interface IStepReading {
    readonly label: string;
    readonly metric: WorkoutTargetMetric;
    readonly value: string;
    /** Undefined when the step had no target. */
    readonly verdict: { readonly text: string; readonly tone: "in" | "low" | "high" } | undefined;
}

/** From this length on a note is written smaller. */
export const LONG_NOTE = 44;

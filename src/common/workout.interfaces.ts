export type WorkoutStepType = "warmUp" | "work" | "recovery" | "rest" | "cooldown";
export type WorkoutTargetMetric = "power" | "heartRate";

/** A fixed range in watts or bpm that stays as it is when the zones change. */
export interface IWorkoutRangeTarget {
    metric: WorkoutTargetMetric;
    kind: "range";
    min: number;
    max: number;
}

/** A zone of the user, looked up in the settings whenever it is needed. The easiest zone is 0. */
export interface IWorkoutZoneTarget {
    metric: WorkoutTargetMetric;
    kind: "zone";
    zone: number;
}

export type WorkoutTarget = IWorkoutRangeTarget | IWorkoutZoneTarget;

export interface IWorkoutStep {
    /** Unique among the steps and repeat blocks of a workout. */
    id: number;
    type: WorkoutStepType;
    endsBy: "time" | "lap";
    /** Seconds; kept but not used while the step ends by a press on Lap. */
    duration: number;
    target?: WorkoutTarget;
    note: string;
}

export interface IWorkoutRepeat {
    id: number;
    count: number;
    /** Leaves out a rest or recovery at the end of the last round. */
    isLastRestSkipped: boolean;
    steps: Array<IWorkoutStep>;
}

export type WorkoutItem = IWorkoutStep | IWorkoutRepeat;

export interface IWorkout {
    /** Time of creation in ms, which also stays unique when workouts of two devices are merged by an import. */
    id: number;
    name: string;
    items: Array<WorkoutItem>;
}

/** One step of the workout as it is rowed, with all repeats written out. */
export interface IPlannedStep extends IWorkoutStep {
    /** For example "Work 3 of 8". */
    label: string;
}

/** When a step was rowed, in seconds of session time. A step without an end was not finished. */
export interface IStepTiming {
    start: number;
    end?: number;
}

/** The workout of a recorded session: a copy of the plan and the times of the steps that were started. */
export interface ISessionWorkoutEntity {
    sessionId: number;
    workoutId: number;
    name: string;
    items: Array<WorkoutItem>;
    /** Step types and lengths; sessions can only be compared when they match. */
    signature: string;
    timings: Array<IStepTiming>;
}

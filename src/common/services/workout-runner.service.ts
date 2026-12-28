import { computed, effect, Injectable, Signal, signal, untracked, WritableSignal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { interval, Subscription } from "rxjs";

import { ICalculatedMetrics } from "../common.interfaces";
import { getPlannedSteps, getWorkoutSignature } from "../utils/workout";
import { IRaceSession } from "../utils/workout-race";
import { IPlannedStep, IStepTiming, IWorkout } from "../workout.interfaces";

import { DataRecorderService } from "./data-recorder.service";
import { SessionManagerService } from "./session-manager.service";

/**
 * - armed: loaded, waits for the session to start
 * - ready: the step waits for the first stroke
 * - step: the step is running
 * - finished: all steps are done while the session goes on
 */
export type WorkoutPhase = "armed" | "ready" | "step" | "finished";

export interface IWorkoutRun {
    readonly workout: IWorkout;
    readonly steps: ReadonlyArray<IPlannedStep>;
    readonly race: IRaceSession | undefined;
    readonly phase: WorkoutPhase;
    /** The running step, or the one that starts on the next stroke. */
    readonly stepIndex: number;
    /** Steps that were started. A rest goes on until the next step starts. */
    readonly timings: ReadonlyArray<IStepTiming>;
    /** Session time since when the next step waits for a stroke. */
    readonly readySince: number;
}

/** How often the end of a step is checked, in ms. */
const TICK = 250;
/** A rest without a time ends on the first stroke after this many seconds without one. */
const MIN_REST_GAP = 5;
/** Seconds in which a second press on Lap is taken for a bouncing finger. */
const LAP_GUARD = 1;

/** Leads through the steps of a workout while a session is recorded. It never starts or stops the session. */
@Injectable({
    providedIn: "root",
})
export class WorkoutRunnerService {
    readonly run: Signal<IWorkoutRun | undefined>;
    /** Precise session time, updated a few times per second while a workout is running. */
    readonly now: Signal<number>;
    /** Changes with every new step, so values that are averaged over strokes can start again. */
    readonly stepKey: Signal<number> = computed((): number => {
        const run = this._run();

        return run?.phase === "step" ? run.stepIndex : -1;
    });

    private readonly _run: WritableSignal<IWorkoutRun | undefined> = signal<IWorkoutRun | undefined>(
        undefined,
    );
    private readonly _now: WritableSignal<number> = signal<number>(0);
    private ticker: Subscription | undefined;
    private strokeCount: number = 0;
    private lastStrokeAt: number = 0;
    private lastLapAt: number = -Infinity;

    constructor(
        private sessionManager: SessionManagerService,
        private dataRecorder: DataRecorderService,
    ) {
        this.run = this._run.asReadonly();
        this.now = this._now.asReadonly();

        this.sessionManager.sessionMetrics$
            .pipe(takeUntilDestroyed())
            .subscribe((metrics: ICalculatedMetrics): void => this.handleMetrics(metrics));

        effect((): void => {
            if (this.sessionManager.sessionState() === "stopped") {
                untracked((): void => this.handleSessionEnd());
            }
        });
    }

    /** Gets a workout ready for the next session. */
    load(workout: IWorkout, race?: IRaceSession): void {
        const steps = getPlannedSteps(workout.items);

        if (steps.length === 0 || this.sessionManager.sessionState() !== "stopped") {
            return;
        }

        this._run.set({
            workout,
            steps,
            race,
            phase: "armed",
            stepIndex: 0,
            timings: [],
            readySince: 0,
        });
    }

    /** Removes the workout. A running session goes on without it. */
    clear(): void {
        this.stopTicker();
        this._run.set(undefined);
    }

    /** Ends the current step, or starts the next one while it waits. False when no step is there to end. */
    pressLap(): boolean {
        const run = this._run();

        if (
            this.sessionManager.sessionState() !== "running" ||
            (run?.phase !== "step" && run?.phase !== "ready")
        ) {
            return false;
        }

        const now = this.sessionManager.getElapsedSeconds();
        if (now - this.lastLapAt < LAP_GUARD) {
            return true;
        }

        this.lastLapAt = now;
        // steps that ended by time since the last tick must not be ended twice
        this.advance(now);
        if (this._run()?.phase === "ready") {
            this.beginStep(now, this.strokeCount);
        } else if (this._run()?.phase === "step") {
            this.endStep(now);
        }
        this._now.set(now);

        return true;
    }

    private handleMetrics(metrics: ICalculatedMetrics): void {
        const run = this._run();
        const isStroke = metrics.strokeCount > this.strokeCount;
        const previousStrokes = this.strokeCount;
        this.strokeCount = metrics.strokeCount;

        if (run === undefined || run.phase === "finished") {
            return;
        }

        const now = this.sessionManager.getElapsedSeconds();

        if (run.phase === "armed") {
            this.begin();
        } else {
            this.advance(now);
        }

        if (isStroke) {
            this.handleStroke(now, Math.max(0, now - metrics.driveDuration), previousStrokes);
        }
        this._now.set(now);
    }

    private handleStroke(now: number, strokeStart: number, previousStrokes: number): void {
        const run = this._run();
        const hasPaused = strokeStart - this.lastStrokeAt >= MIN_REST_GAP;
        const isOpenRest =
            run?.phase === "step" &&
            run.steps[run.stepIndex].type === "rest" &&
            run.steps[run.stepIndex].endsBy === "lap";
        this.lastStrokeAt = now;

        if (isOpenRest && hasPaused) {
            this.endStep(Math.max(strokeStart, run.timings[run.stepIndex].start), previousStrokes);
        }

        const waiting = this._run();
        if (waiting?.phase === "ready") {
            this.beginStep(Math.max(strokeStart, waiting.readySince), previousStrokes);
        }
    }

    private handleSessionEnd(): void {
        const phase = this._run()?.phase;
        this.strokeCount = 0;
        this.lastStrokeAt = 0;
        this.lastLapAt = -Infinity;

        if (phase !== undefined && phase !== "armed") {
            this.clear();
        }
    }

    private begin(): void {
        this.lastStrokeAt = 0;
        this.lastLapAt = -Infinity;
        this.sessionManager.suspendAutomation(true);
        this.ticker = interval(TICK).subscribe((): void => {
            const now = this.sessionManager.getElapsedSeconds();
            this.advance(now);
            this._now.set(now);
        });
        this.update({ phase: "ready" });

        if (this._run()?.steps[0].type === "rest") {
            this.beginStep(0, 0);
        }
    }

    private stopTicker(): void {
        this.ticker?.unsubscribe();
        this.ticker = undefined;
        this.sessionManager.suspendAutomation(false);
    }

    /** Ends all steps whose time is over: more than one when the browser slept in the background. */
    private advance(now: number): void {
        for (let run = this._run(); run?.phase === "step"; run = this._run()) {
            const step = run.steps[run.stepIndex];
            const end = run.timings[run.stepIndex].start + step.duration;

            if (step.endsBy !== "time" || now < end) {
                return;
            }

            this.endStep(end);
        }
    }

    private endStep(time: number, strokeIndex: number = this.strokeCount): void {
        const run = this._run()!;
        const next = run.steps[run.stepIndex + 1] as IPlannedStep | undefined;

        if (next === undefined) {
            this.closeTiming(time, strokeIndex);
            this.update({ phase: "finished" });
            this.stopTicker();
            this.save();

            return;
        }

        this.update({ stepIndex: run.stepIndex + 1 });

        if (run.steps[run.stepIndex].type === "rest" && next.type !== "rest") {
            this.update({ phase: "ready", readySince: time });

            return;
        }

        this.beginStep(time, strokeIndex);
    }

    private beginStep(time: number, strokeIndex: number): void {
        this.closeTiming(time, strokeIndex);
        this.update({ phase: "step", timings: [...this._run()!.timings, { start: time }] });
        this.save();
    }

    /** Every step becomes a lap of the session. */
    private closeTiming(time: number, strokeIndex: number): void {
        const timings = this._run()!.timings;
        const last = timings[timings.length - 1] as IStepTiming | undefined;

        if (last === undefined) {
            return;
        }

        const age = Math.max(0, this.sessionManager.getElapsedSeconds() - time);
        this.dataRecorder
            .addLap(strokeIndex, "manual", false, Math.round(Date.now() - age * 1000))
            .catch((error: unknown): void => console.error("Failed to store the lap of a step:", error));
        this.update({ timings: [...timings.slice(0, -1), { start: last.start, end: time }] });
    }

    private update(change: Partial<IWorkoutRun>): void {
        this._run.update((run: IWorkoutRun | undefined): IWorkoutRun | undefined =>
            run === undefined ? undefined : { ...run, ...change },
        );
    }

    private save(): void {
        const { workout, timings }: IWorkoutRun = this._run()!;

        this.dataRecorder
            .saveSessionWorkout({
                workoutId: workout.id,
                name: workout.name,
                items: workout.items,
                signature: getWorkoutSignature(workout.items),
                timings: [...timings],
            })
            .catch((error: unknown): void => console.error("Failed to store the workout:", error));
    }
}

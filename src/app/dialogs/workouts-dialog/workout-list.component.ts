import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    input,
    InputSignal,
    output,
    OutputEmitterRef,
    Signal,
    signal,
    WritableSignal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { MatButton, MatIconButton } from "@angular/material/button";
import { MatIcon } from "@angular/material/icon";
import { MatMenu, MatMenuItem, MatMenuTrigger } from "@angular/material/menu";
import { MatSnackBar } from "@angular/material/snack-bar";

import { ITrainingConfig } from "../../../common/common.interfaces";
import { WorkoutsService } from "../../../common/services/workouts.service";
import { SnackBarConfirmComponent } from "../../../common/snack-bar-confirm/snack-bar-confirm.component";
import { describeWorkout, formatDuration, getPlannedSteps, getTotals } from "../../../common/utils/workout";
import { WorkoutProfileComponent } from "../../../common/workout-profile/workout-profile.component";
import { IPlannedStep, ISessionWorkoutEntity, IWorkout } from "../../../common/workout.interfaces";

import { RaceMenuComponent } from "./race-menu.component";

export interface IStartRequest {
    readonly workout: IWorkout;
    /** Session to race against; undefined for no race. */
    readonly race: ISessionWorkoutEntity | undefined;
}

interface IWorkoutRow {
    readonly workout: IWorkout;
    readonly steps: ReadonlyArray<IPlannedStep>;
    readonly description: string;
    readonly duration: string;
    readonly durationHint: string;
    readonly sessions: ReadonlyArray<ISessionWorkoutEntity>;
    readonly race: ISessionWorkoutEntity | undefined;
}

/** Stored workouts with the choice of the session to race against. */
@Component({
    selector: "app-workout-list",
    templateUrl: "./workout-list.component.html",
    styleUrls: ["./workout-list.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButton,
        MatIcon,
        MatIconButton,
        MatMenu,
        MatMenuItem,
        MatMenuTrigger,
        RaceMenuComponent,
        WorkoutProfileComponent,
    ],
})
export class WorkoutListComponent {
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();
    readonly canStart: InputSignal<boolean> = input.required<boolean>();

    readonly closed: OutputEmitterRef<void> = output<void>();
    readonly created: OutputEmitterRef<void> = output<void>();
    readonly edited: OutputEmitterRef<IWorkout> = output<IWorkout>();
    readonly started: OutputEmitterRef<IStartRequest> = output<IStartRequest>();

    readonly rows: Signal<ReadonlyArray<IWorkoutRow> | undefined> = computed(
        (): ReadonlyArray<IWorkoutRow> | undefined =>
            this.workoutsService.workouts()?.map((workout: IWorkout): IWorkoutRow => this.buildRow(workout)),
    );

    /** Choices that differ from the last session, for this visit only; undefined stands for no race. */
    private readonly choices: WritableSignal<ReadonlyMap<number, number | undefined>> = signal<
        ReadonlyMap<number, number | undefined>
    >(new Map());

    constructor(
        private workoutsService: WorkoutsService,
        private snackBar: MatSnackBar,
        private destroyRef: DestroyRef,
    ) {}

    chooseRace(workout: IWorkout, session: ISessionWorkoutEntity | undefined): void {
        this.choices.update(
            (choices: ReadonlyMap<number, number | undefined>): Map<number, number | undefined> =>
                new Map([...choices, [workout.id, session?.sessionId]]),
        );
    }

    duplicate(workout: IWorkout): void {
        void this.workoutsService.save({ ...workout, id: Date.now(), name: `${workout.name} (copy)` });
    }

    delete(workout: IWorkout): void {
        this.snackBar
            .openFromComponent(SnackBarConfirmComponent, {
                duration: undefined,
                data: {
                    text: `Delete "${workout.name}"? Rowed sessions stay in the logbook.`,
                    confirm: "Yes",
                },
            })
            .onAction()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((): void => {
                void this.workoutsService.delete(workout.id);
            });
    }

    private buildRow(workout: IWorkout): IWorkoutRow {
        const steps = getPlannedSteps(workout.items);
        const { duration, openSteps }: { duration: number; openSteps: number } = getTotals(steps);
        const sessions = this.workoutsService.getPreviousSessions(workout);
        const choices = this.choices();

        return {
            workout,
            steps,
            description: describeWorkout(workout, this.training()),
            duration: formatDuration(duration),
            durationHint:
                openSteps > 0 ? `+ ${openSteps} ${openSteps === 1 ? "step" : "steps"} until lap` : "in total",
            sessions,
            race: choices.has(workout.id)
                ? sessions.find(
                      (session: ISessionWorkoutEntity): boolean =>
                          session.sessionId === choices.get(workout.id),
                  )
                : sessions[0],
        };
    }
}

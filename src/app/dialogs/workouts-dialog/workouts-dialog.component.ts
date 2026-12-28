import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    Signal,
    signal,
    viewChild,
    WritableSignal,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { MatDialogRef } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { filter, map } from "rxjs";

import { Config, ITrainingConfig } from "../../../common/common.interfaces";
import { ConfigManagerService } from "../../../common/services/config-manager.service";
import { SessionManagerService } from "../../../common/services/session-manager.service";
import { WorkoutRunnerService } from "../../../common/services/workout-runner.service";
import { WorkoutsService } from "../../../common/services/workouts.service";
import { SnackBarConfirmComponent } from "../../../common/snack-bar-confirm/snack-bar-confirm.component";
import { createWorkout } from "../../../common/utils/workout-editing";
import { IRaceSession } from "../../../common/utils/workout-race";
import { ISessionWorkoutEntity, IWorkout } from "../../../common/workout.interfaces";

import { WorkoutEditorComponent } from "./workout-editor.component";
import { IStartRequest, WorkoutListComponent } from "./workout-list.component";

/** Full screen dialog with the list of workouts and their editor. */
@Component({
    selector: "app-workouts-dialog",
    template: `
        @if (edited(); as workout) {
            <app-workout-editor
                [workout]="workout"
                [training]="training()"
                [canStart]="canStart()"
                (closed)="closeEditor()"
                (started)="startLatest($event)"
            ></app-workout-editor>
        } @else {
            <app-workout-list
                [training]="training()"
                [canStart]="canStart()"
                (closed)="dialogRef.close()"
                (created)="create()"
                (edited)="edited.set($event)"
                (started)="start($event)"
            ></app-workout-list>
        }
    `,
    styles: [
        `
            :host {
                display: block;
                height: 100%;
            }
        `,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [WorkoutEditorComponent, WorkoutListComponent],
})
export class WorkoutsDialogComponent {
    readonly dialogRef: MatDialogRef<WorkoutsDialogComponent> =
        inject<MatDialogRef<WorkoutsDialogComponent>>(MatDialogRef);
    readonly edited: WritableSignal<IWorkout | undefined> = signal<IWorkout | undefined>(undefined);
    readonly training: Signal<ITrainingConfig>;
    readonly canStart: Signal<boolean>;

    private readonly editor: Signal<WorkoutEditorComponent | undefined> = viewChild(WorkoutEditorComponent);

    constructor(
        configManager: ConfigManagerService,
        sessionManager: SessionManagerService,
        private workoutsService: WorkoutsService,
        private runner: WorkoutRunnerService,
        private snackBar: MatSnackBar,
        private destroyRef: DestroyRef,
    ) {
        this.training = toSignal(
            configManager.configChanged$.pipe(
                map((config: Config): ITrainingConfig => config.general.training),
            ),
            { initialValue: new Config().general.training },
        );
        this.canStart = computed((): boolean => sessionManager.sessionState() === "stopped");

        this.dialogRef
            .keydownEvents()
            .pipe(
                filter((event: KeyboardEvent): boolean => event.key === "Escape"),
                takeUntilDestroyed(),
            )
            .subscribe((): void => {
                if (this.edited() === undefined) {
                    this.dialogRef.close();
                } else {
                    this.closeEditor();
                }
            });
    }

    create(): void {
        this.edited.set(createWorkout());
    }

    /** Back to the list; asks first when there are changes that were not saved. */
    closeEditor(): void {
        if (this.editor()?.hasChanges() !== true) {
            this.edited.set(undefined);

            return;
        }

        this.snackBar
            .openFromComponent(SnackBarConfirmComponent, {
                duration: undefined,
                data: { text: "Discard your changes?", confirm: "Discard", cancel: "Keep editing" },
            })
            .onAction()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((): void => this.edited.set(undefined));
    }

    startLatest(workout: IWorkout): void {
        void this.start({ workout, race: this.workoutsService.getPreviousSessions(workout)[0] });
    }

    async start({ workout, race }: IStartRequest): Promise<void> {
        this.runner.load(workout, await this.loadRace(race));
        this.snackBar.dismiss();
        this.dialogRef.close();
    }

    /** The workout can still be rowed when the earlier session cannot be read. */
    private async loadRace(race: ISessionWorkoutEntity | undefined): Promise<IRaceSession | undefined> {
        if (race === undefined) {
            return undefined;
        }

        try {
            return await this.workoutsService.loadRaceSession(race);
        } catch (error) {
            console.error("Failed to load the session to race against:", error);
            this.snackBar.open("The earlier session could not be loaded, starting without a race", "Dismiss");

            return undefined;
        }
    }
}

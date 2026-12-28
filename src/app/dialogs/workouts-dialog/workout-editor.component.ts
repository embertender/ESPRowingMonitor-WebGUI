import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    InputSignal,
    linkedSignal,
    output,
    OutputEmitterRef,
    Signal,
    signal,
    WritableSignal,
} from "@angular/core";
import { MatButton, MatIconButton } from "@angular/material/button";
import { MatIcon } from "@angular/material/icon";
import { MatSnackBar } from "@angular/material/snack-bar";

import { ITrainingConfig } from "../../../common/common.interfaces";
import { WorkoutsService } from "../../../common/services/workouts.service";
import { formatDuration, getPlannedSteps, getTotals } from "../../../common/utils/workout";
import {
    canMove,
    duplicateStep,
    findStep,
    IEditResult,
    MoveDirection,
    moveItem,
    removeItem,
    suggestName,
    updateStep,
} from "../../../common/utils/workout-editing";
import { WorkoutProfileComponent } from "../../../common/workout-profile/workout-profile.component";
import { IPlannedStep, IWorkout, IWorkoutStep, WorkoutItem } from "../../../common/workout.interfaces";

import { WorkoutStepListComponent } from "./workout-step-list.component";
import { WorkoutStepSettingsComponent } from "./workout-step-settings.component";

/** Creates and changes one workout. Nothing is stored before Save or Start. */
@Component({
    selector: "app-workout-editor",
    templateUrl: "./workout-editor.component.html",
    styleUrls: ["./workout-editor.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButton,
        MatIcon,
        MatIconButton,
        WorkoutProfileComponent,
        WorkoutStepListComponent,
        WorkoutStepSettingsComponent,
    ],
})
export class WorkoutEditorComponent {
    readonly workout: InputSignal<IWorkout> = input.required<IWorkout>();
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();
    readonly canStart: InputSignal<boolean> = input.required<boolean>();

    readonly closed: OutputEmitterRef<void> = output<void>();
    readonly started: OutputEmitterRef<IWorkout> = output<IWorkout>();

    readonly draft: WritableSignal<IWorkout> = linkedSignal((): IWorkout => this.workout());
    readonly selectedId: WritableSignal<number | undefined> = signal<number | undefined>(undefined);

    readonly steps: Signal<ReadonlyArray<IPlannedStep>> = computed((): ReadonlyArray<IPlannedStep> =>
        getPlannedSteps(this.draft().items),
    );
    readonly duration: Signal<string> = computed((): string =>
        formatDuration(getTotals(this.steps()).duration),
    );
    readonly durationHint: Signal<string> = computed((): string => {
        const { openSteps }: { openSteps: number } = getTotals(this.steps());

        return openSteps > 0 ? `+ ${openSteps} ${openSteps === 1 ? "step" : "steps"} until lap` : "in total";
    });
    readonly selectedStep: Signal<IWorkoutStep | undefined> = computed((): IWorkoutStep | undefined =>
        findStep(this.draft().items, this.selectedId()),
    );
    readonly canMoveUp: Signal<boolean> = computed((): boolean => this.canMoveSelected(-1));
    readonly canMoveDown: Signal<boolean> = computed((): boolean => this.canMoveSelected(1));
    readonly hasChanges: Signal<boolean> = computed(
        (): boolean => JSON.stringify(this.draft()) !== JSON.stringify(this.saved()),
    );

    private readonly saved: WritableSignal<IWorkout> = linkedSignal((): IWorkout => this.workout());

    constructor(
        private workoutsService: WorkoutsService,
        private snackBar: MatSnackBar,
    ) {}

    rename(name: string): void {
        this.draft.update((draft: IWorkout): IWorkout => ({ ...draft, name }));
    }

    setItems(items: Array<WorkoutItem>): void {
        this.draft.update((draft: IWorkout): IWorkout => ({ ...draft, items }));
    }

    apply({ items, selectedId }: IEditResult): void {
        this.setItems(items);
        this.selectedId.set(selectedId);
    }

    changeStep(change: Partial<IWorkoutStep>): void {
        this.setItems(updateStep(this.draft().items, this.selectedId()!, change));
    }

    move(direction: MoveDirection): void {
        this.setItems(moveItem(this.draft().items, this.selectedId()!, direction));
    }

    duplicate(): void {
        this.apply(duplicateStep(this.draft().items, this.selectedId()!));
    }

    remove(): void {
        this.apply(removeItem(this.draft().items, this.selectedId()!));
    }

    async save(): Promise<boolean> {
        const draft = this.draft();
        const workout = { ...draft, name: draft.name.trim() || suggestName(draft.items) };

        try {
            await this.workoutsService.save(workout);
        } catch (error) {
            console.error("Failed to save the workout:", error);
            this.snackBar.open("The workout could not be saved", "Dismiss");

            return false;
        }

        this.draft.set(workout);
        this.saved.set(workout);

        return true;
    }

    async start(): Promise<void> {
        if (!this.hasChanges() || (await this.save())) {
            this.started.emit(this.draft());
        }
    }

    private canMoveSelected(direction: MoveDirection): boolean {
        const id = this.selectedId();

        return id !== undefined && canMove(this.draft().items, id, direction);
    }
}

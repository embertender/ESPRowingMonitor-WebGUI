import { NgTemplateOutlet } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    input,
    InputSignal,
    output,
    OutputEmitterRef,
} from "@angular/core";
import { MatButton, MatIconButton } from "@angular/material/button";
import { MatCheckbox } from "@angular/material/checkbox";
import { MatIcon } from "@angular/material/icon";

import { ITrainingConfig } from "../../../common/common.interfaces";
import {
    formatDuration,
    formatTarget,
    getEffort,
    getFinalPause,
    isRepeat,
    STEP_TYPE_LABELS,
    STEP_TYPES,
} from "../../../common/utils/workout";
import {
    addRepeat,
    addStep,
    canMove,
    IEditResult,
    MoveDirection,
    moveItem,
    removeItem,
    updateRepeat,
} from "../../../common/utils/workout-editing";
import { ValueStepperComponent } from "../../../common/value-stepper/value-stepper.component";
import {
    IWorkoutRepeat,
    IWorkoutStep,
    WorkoutItem,
    WorkoutStepType,
} from "../../../common/workout.interfaces";

/** Steps and repeat blocks of a workout, with the buttons to add more. */
@Component({
    selector: "app-workout-step-list",
    templateUrl: "./workout-step-list.component.html",
    styleUrls: ["./workout-step-list.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatButton, MatCheckbox, MatIcon, MatIconButton, NgTemplateOutlet, ValueStepperComponent],
})
export class WorkoutStepListComponent {
    readonly items: InputSignal<Array<WorkoutItem>> = input.required<Array<WorkoutItem>>();
    readonly selectedId: InputSignal<number | undefined> = input.required<number | undefined>();
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();

    readonly edited: OutputEmitterRef<IEditResult> = output<IEditResult>();
    readonly selected: OutputEmitterRef<number> = output<number>();

    readonly types: ReadonlyArray<WorkoutStepType> = STEP_TYPES;
    readonly labels: Readonly<Record<WorkoutStepType, string>> = STEP_TYPE_LABELS;

    asRepeat(item: WorkoutItem): IWorkoutRepeat | undefined {
        return isRepeat(item) ? item : undefined;
    }

    getFinalPause(repeat: IWorkoutRepeat): "rest" | "recovery" | undefined {
        return getFinalPause(repeat);
    }

    getLength(step: IWorkoutStep): string {
        return step.endsBy === "time" ? formatDuration(step.duration) : "Until lap";
    }

    getTarget(step: IWorkoutStep): string {
        return step.type === "rest" ? "Not rowing" : formatTarget(step.target, this.training());
    }

    getEffort(step: IWorkoutStep): number {
        return Math.round(getEffort(step, this.training()) * 100);
    }

    addStep(type: WorkoutStepType): void {
        this.edited.emit(addStep(this.items(), this.selectedId(), type));
    }

    addRepeat(): void {
        this.edited.emit(addRepeat(this.items(), this.selectedId()));
    }

    changeRepeat(repeat: IWorkoutRepeat, change: Partial<IWorkoutRepeat>): void {
        this.edited.emit({
            items: updateRepeat(this.items(), repeat.id, change),
            selectedId: this.selectedId(),
        });
    }

    canMove(repeat: IWorkoutRepeat, direction: MoveDirection): boolean {
        return canMove(this.items(), repeat.id, direction);
    }

    move(repeat: IWorkoutRepeat, direction: MoveDirection): void {
        this.edited.emit({
            items: moveItem(this.items(), repeat.id, direction),
            selectedId: this.selectedId(),
        });
    }

    remove(repeat: IWorkoutRepeat): void {
        this.edited.emit(removeItem(this.items(), repeat.id));
    }
}

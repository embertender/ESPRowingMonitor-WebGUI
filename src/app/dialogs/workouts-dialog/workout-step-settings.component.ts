import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    InputSignal,
    output,
    OutputEmitterRef,
    Signal,
} from "@angular/core";
import { MatButtonToggle, MatButtonToggleGroup } from "@angular/material/button-toggle";

import { ITrainingConfig } from "../../../common/common.interfaces";
import {
    formatRange,
    getTargetRange,
    getZoneBounds,
    ITargetRange,
    STEP_TYPE_LABELS,
    STEP_TYPES,
    TARGET_UNITS,
} from "../../../common/utils/workout";
import { ValueStepperComponent } from "../../../common/value-stepper/value-stepper.component";
import {
    IWorkoutStep,
    WorkoutStepType,
    WorkoutTarget,
    WorkoutTargetMetric,
} from "../../../common/workout.interfaces";

const LIMITS: Readonly<Record<WorkoutTargetMetric, { min: number; max: number; step: number }>> = {
    power: { min: 5, max: 1500, step: 5 },
    heartRate: { min: 40, max: 230, step: 1 },
};

/** Type, length, target and note of the selected step. */
@Component({
    selector: "app-workout-step-settings",
    templateUrl: "./workout-step-settings.component.html",
    styleUrls: ["./workout-step-settings.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatButtonToggle, MatButtonToggleGroup, ValueStepperComponent],
})
export class WorkoutStepSettingsComponent {
    readonly step: InputSignal<IWorkoutStep> = input.required<IWorkoutStep>();
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();

    readonly changed: OutputEmitterRef<Partial<IWorkoutStep>> = output<Partial<IWorkoutStep>>();

    readonly types: ReadonlyArray<WorkoutStepType> = STEP_TYPES;
    readonly labels: Readonly<Record<WorkoutStepType, string>> = STEP_TYPE_LABELS;

    readonly target: Signal<WorkoutTarget | undefined> = computed(
        (): WorkoutTarget | undefined => this.step().target,
    );
    readonly unit: Signal<string> = computed((): string => TARGET_UNITS[this.target()?.metric ?? "power"]);
    readonly limits: Signal<{ min: number; max: number; step: number }> = computed(
        (): { min: number; max: number; step: number } => LIMITS[this.target()?.metric ?? "power"],
    );
    /** Limits of the target; also for a zone, so its range can be adjusted from there. */
    readonly range: Signal<ITargetRange | undefined> = computed((): ITargetRange | undefined =>
        getTargetRange(this.target(), this.training()),
    );
    readonly zones: Signal<ReadonlyArray<number>> = computed((): ReadonlyArray<number> => {
        const target = this.target();
        const bounds = target === undefined ? undefined : getZoneBounds(target.metric, this.training());

        return Array.from({ length: (bounds?.length ?? 1) - 1 }, (_: unknown, zone: number): number => zone);
    });
    readonly selectedZone: Signal<number | undefined> = computed((): number | undefined => {
        const target = this.target();

        return target?.kind === "zone" ? target.zone : undefined;
    });
    readonly hint: Signal<string> = computed((): string => {
        const target = this.target();
        const range = this.range();

        if (target === undefined) {
            return "";
        }

        if (target.kind === "zone") {
            return range === undefined
                ? "This zone is not set up in the settings"
                : `${formatRange(range, target.metric)} now, follows your zones when they change`;
        }

        if (this.zones().length === 0) {
            return target.metric === "power"
                ? "Set your FTP in the settings to use zones"
                : "Set your heart rate zones in the settings to use them here";
        }

        return "Stays fixed when your zones change";
    });

    setType(type: WorkoutStepType): void {
        // nobody rows during a rest, so there is nothing to aim for
        this.changed.emit(type === "rest" ? { type, target: undefined } : { type });
    }

    setMetric(metric: WorkoutTargetMetric | "none"): void {
        this.changed.emit({ target: metric === "none" ? undefined : this.getDefaultTarget(metric) });
    }

    setZone(zone: number): void {
        this.changed.emit({ target: { metric: this.target()!.metric, kind: "zone", zone } });
    }

    /** Turns a zone into a fixed range. The other end moves along when they would cross. */
    setLimit(limit: Partial<Pick<ITargetRange, "min" | "max">>): void {
        const { min, max }: ITargetRange = this.range()!;
        const newMin = limit.min ?? Math.min(min, limit.max ?? min);
        const newMax = limit.max ?? Math.max(max, limit.min ?? max);

        this.changed.emit({
            target: { metric: this.target()!.metric, kind: "range", min: newMin, max: newMax },
        });
    }

    private getDefaultTarget(metric: WorkoutTargetMetric): WorkoutTarget {
        const { ftp, maxHeartRate }: ITrainingConfig = this.training();

        if (metric === "power") {
            const min = ftp > 0 ? Math.round((ftp * 0.9) / 5) * 5 : 150;

            return { metric, kind: "range", min, max: min + 20 };
        }

        const min = maxHeartRate > 0 ? Math.round(maxHeartRate * 0.7) : 130;

        return { metric, kind: "range", min, max: min + 15 };
    }
}

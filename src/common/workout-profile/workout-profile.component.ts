import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";

import { ITrainingConfig } from "../common.interfaces";
import { getEffort, getTotals } from "../utils/workout";
import { IPlannedStep } from "../workout.interfaces";

/** A step that ends by a press on Lap is drawn as if it took this share of all timed steps... */
const OPEN_STEP_SHARE = 0.15;
/** ...but not longer than this many seconds. */
const MAX_OPEN_STEP_WIDTH = 300;

interface IProfileBar {
    readonly width: number;
    readonly height: number;
    readonly isOpen: boolean;
    readonly isWork: boolean;
}

/** The whole workout as bars: as wide as the steps are long and as high as they are hard. */
@Component({
    selector: "app-workout-profile",
    template: `
        @for (bar of bars(); track $index) {
            <span
                class="bar"
                [class.open]="bar.isOpen"
                [class.work]="bar.isWork"
                [class.done]="$index < (current() ?? 0)"
                [class.current]="$index === current()"
                [style.flex-grow]="bar.width"
                [style.height.%]="bar.height"
            >
                @if ($index === current()) {
                    <span class="progress" [style.width.%]="progress() * 100"></span>
                }
            </span>
        }
    `,
    styleUrls: ["./workout-profile.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        "aria-hidden": "true",
        "[class.dense]": "bars().length > 40",
        "[class.live]": "current() !== undefined",
    },
})
export class WorkoutProfileComponent {
    readonly steps: InputSignal<ReadonlyArray<IPlannedStep>> = input.required<ReadonlyArray<IPlannedStep>>();
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();
    /** Index of the running step; undefined for a plan that is not being rowed. */
    readonly current: InputSignal<number | undefined> = input<number | undefined>();
    /** Finished share of the running step from 0 to 1. */
    readonly progress: InputSignal<number> = input<number>(0);

    readonly bars: Signal<ReadonlyArray<IProfileBar>> = computed((): ReadonlyArray<IProfileBar> => {
        const steps = this.steps();
        const openWidth = Math.min(
            MAX_OPEN_STEP_WIDTH,
            getTotals(steps).duration * OPEN_STEP_SHARE || MAX_OPEN_STEP_WIDTH,
        );

        return steps.map((step: IPlannedStep): IProfileBar => ({
            width: step.endsBy === "time" ? step.duration : openWidth,
            height: Math.round(getEffort(step, this.training()) * 100),
            isOpen: step.endsBy === "lap",
            isWork: step.type === "work",
        }));
    });
}

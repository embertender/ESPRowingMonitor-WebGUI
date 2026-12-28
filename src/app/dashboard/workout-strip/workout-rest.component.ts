import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";
import { MatIcon } from "@angular/material/icon";

import { HISTORY_METRICS } from "../../../common/utils/metric-history";
import { TARGET_UNITS } from "../../../common/utils/workout";

import { WorkoutRaceValueComponent } from "./workout-race-value.component";
import { IRaceReading, IStepReading, LONG_NOTE } from "./workout-strip.interfaces";

/** Between two work steps: how the last one went and how the heart rate recovers. */
@Component({
    selector: "app-workout-rest",
    template: `
        @if (last(); as step) {
            <div class="reading">
                <span class="caption"
                    ><mat-icon aria-hidden="true">{{ icon() }}</mat-icon
                    >{{ step.label }}</span
                >
                <span class="value"
                    >{{ step.value }}<span class="unit">{{ unit() }} avg</span></span
                >
                @if (step.verdict; as verdict) {
                    <span class="detail verdict" [class]="verdict.tone">{{ verdict.text }}</span>
                }
            </div>
        }
        @if (race(); as reading) {
            <app-workout-race-value [race]="reading"></app-workout-race-value>
        }
        @if (heartRate() !== undefined) {
            <div class="reading">
                <span class="caption"><mat-icon aria-hidden="true">ecg_heart</mat-icon>Recovering</span>
                <span class="value">{{ heartRate() }}<span class="unit">bpm</span></span>
                @if (peakHeartRate() !== undefined) {
                    <span class="detail">Down from {{ peakHeartRate() }}</span>
                }
            </div>
        }
        @if (note()) {
            <div class="note" [class.long]="isLongNote()">
                <span>{{ note() }}</span>
            </div>
        }
    `,
    styleUrls: ["./workout-rest.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatIcon, WorkoutRaceValueComponent],
})
export class WorkoutRestComponent {
    readonly last: InputSignal<IStepReading | undefined> = input.required<IStepReading | undefined>();
    readonly race: InputSignal<IRaceReading | undefined> = input<IRaceReading | undefined>();
    readonly heartRate: InputSignal<number | undefined> = input<number | undefined>();
    /** Highest heart rate of the last step; undefined unless it was higher than the current one. */
    readonly peakHeartRate: InputSignal<number | undefined> = input<number | undefined>();
    readonly note: InputSignal<string> = input<string>("");

    readonly icon: Signal<string> = computed(
        (): string => HISTORY_METRICS[this.last()?.metric ?? "power"].icon,
    );
    readonly unit: Signal<string> = computed((): string => TARGET_UNITS[this.last()?.metric ?? "power"]);
    readonly isLongNote: Signal<boolean> = computed((): boolean => this.note().length > LONG_NOTE);
}

import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";
import { MatIcon } from "@angular/material/icon";

import { HISTORY_METRICS } from "../../../common/utils/metric-history";
import { getDeviation, ITargetRange, TARGET_UNITS } from "../../../common/utils/workout";
import { WorkoutTargetMetric } from "../../../common/workout.interfaces";

import { WorkoutRaceValueComponent } from "./workout-race-value.component";
import { IRaceReading, LONG_NOTE } from "./workout-strip.interfaces";

/** The target covers the middle fifth of the gauge, with twice its width on both sides. */
const TARGET_START = 40;
const TARGET_WIDTH = 20;
/** Keeps the marker away from the ends, where the arrow needs its place. */
const MARKER_LIMITS = [14, 86];
/** Smallest width of the range that the scale is based on. */
const MIN_SPAN: Readonly<Record<WorkoutTargetMetric, number>> = { power: 10, heartRate: 5 };
/** The arrow shows up when the value misses the target by more than this share of its width. */
const PUSH_SHARE = 0.25;

/** Current value above its target range. An arrow pushes the marker back when it is too far off. */
@Component({
    selector: "app-workout-gauge",
    templateUrl: "./workout-gauge.component.html",
    styleUrls: ["./workout-gauge.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatIcon, WorkoutRaceValueComponent],
})
export class WorkoutGaugeComponent {
    readonly metric: InputSignal<WorkoutTargetMetric> = input.required<WorkoutTargetMetric>();
    readonly value: InputSignal<number | undefined> = input.required<number | undefined>();
    readonly range: InputSignal<ITargetRange> = input.required<ITargetRange>();
    readonly race: InputSignal<IRaceReading | undefined> = input<IRaceReading | undefined>();
    readonly note: InputSignal<string> = input<string>("");

    readonly icon: Signal<string> = computed((): string => HISTORY_METRICS[this.metric()].icon);
    readonly name: Signal<string> = computed((): string => HISTORY_METRICS[this.metric()].label);
    readonly unit: Signal<string> = computed((): string => TARGET_UNITS[this.metric()]);
    /** Rounded first, so the marker and the arrow always agree with the number. */
    readonly shownValue: Signal<number | undefined> = computed((): number | undefined => {
        const value = this.value();

        return value === undefined ? undefined : Math.round(value);
    });
    readonly isLongNote: Signal<boolean> = computed((): boolean => this.note().length > LONG_NOTE);

    readonly band: Signal<{ start: number; end: number }> = computed((): { start: number; end: number } => ({
        start: this.range().isOpenBelow ? 0 : TARGET_START,
        end: this.range().isOpenAbove ? 0 : 100 - TARGET_START - TARGET_WIDTH,
    }));
    readonly marker: Signal<number> = computed((): number => {
        const value = this.shownValue() ?? 0;
        const { min, max }: ITargetRange = this.range();
        const inside = Math.min(max, Math.max(min, value));
        const share = max > min ? (inside - min) / (max - min) : 0.5;
        const position =
            TARGET_START + share * TARGET_WIDTH + ((value - inside) / this.span()) * TARGET_WIDTH;

        return Math.min(MARKER_LIMITS[1], Math.max(MARKER_LIMITS[0], position));
    });
    readonly push: Signal<"up" | "down" | undefined> = computed((): "up" | "down" | undefined => {
        const deviation = this.deviation();

        if (Math.abs(deviation) <= this.span() * PUSH_SHARE) {
            return undefined;
        }

        return deviation < 0 ? "up" : "down";
    });
    readonly description: Signal<string> = computed((): string => {
        const { min, max }: ITargetRange = this.range();
        const deviation = this.deviation();
        const verdict = deviation < 0 ? "too low" : deviation > 0 ? "too high" : "in range";
        const value = this.shownValue();

        return `Target ${min} to ${max} ${this.unit()}, ${value === undefined ? "no reading" : verdict}`;
    });

    private readonly span: Signal<number> = computed((): number =>
        Math.max(this.range().max - this.range().min, MIN_SPAN[this.metric()]),
    );
    private readonly deviation: Signal<number> = computed((): number => {
        const value = this.shownValue();

        return value === undefined ? 0 : getDeviation(value, this.range());
    });
}

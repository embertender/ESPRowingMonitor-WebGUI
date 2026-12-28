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
import { MatIcon } from "@angular/material/icon";

import { formatDuration, parseDuration } from "../utils/workout";

/** Longer times change in bigger steps. */
const getTimeStep = (seconds: number): number => (seconds < 60 ? 5 : seconds < 300 ? 15 : 60);

/** A number or a time with large buttons for small changes; the value itself can be typed over. */
@Component({
    selector: "app-value-stepper",
    template: `
        <button
            type="button"
            [attr.aria-label]="'Less ' + label()"
            [disabled]="value() <= min()"
            (click)="change(-1)"
        >
            <mat-icon>remove</mat-icon>
        </button>
        <input
            #field
            type="text"
            autocomplete="off"
            [attr.inputmode]="isTime() ? 'text' : 'numeric'"
            [attr.aria-label]="label()"
            [value]="text()"
            (focus)="field.select()"
            (change)="type(field)"
        />
        <button
            type="button"
            [attr.aria-label]="'More ' + label()"
            [disabled]="value() >= max()"
            (click)="change(1)"
        >
            <mat-icon>add</mat-icon>
        </button>
    `,
    styleUrls: ["./value-stepper.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatIcon],
})
export class ValueStepperComponent {
    readonly value: InputSignal<number> = input.required<number>();
    /** Name of the value for screen readers. */
    readonly label: InputSignal<string> = input.required<string>();
    readonly min: InputSignal<number> = input<number>(1);
    readonly max: InputSignal<number> = input<number>(999);
    readonly step: InputSignal<number> = input<number>(1);
    /** Shows and reads the value as minutes and seconds. */
    readonly isTime: InputSignal<boolean> = input<boolean>(false);

    readonly valueChange: OutputEmitterRef<number> = output<number>();

    readonly text: Signal<string> = computed((): string =>
        this.isTime() ? formatDuration(this.value()) : String(this.value()),
    );

    change(direction: -1 | 1): void {
        const value = this.value();
        // downwards the step of the smaller time counts, so both directions meet the same values
        const step = this.isTime() ? getTimeStep(direction === 1 ? value : value - 1) : this.step();
        const next = direction === 1 ? Math.floor(value / step) + 1 : Math.ceil(value / step) - 1;

        this.emit(next * step);
    }

    type(field: HTMLInputElement): void {
        const text = field.value.trim();
        const value = this.isTime() ? parseDuration(text) : /^\d+$/.test(text) ? Number(text) : undefined;

        if (value !== undefined) {
            this.emit(value);
        }
        // the binding does not update the field when the value stays the same
        field.value = this.text();
    }

    private emit(value: number): void {
        const limited = Math.min(this.max(), Math.max(this.min(), value));

        if (limited !== this.value()) {
            this.valueChange.emit(limited);
        }
    }
}

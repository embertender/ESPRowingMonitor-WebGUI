import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";
import { MatCard } from "@angular/material/card";
import { MatIcon } from "@angular/material/icon";

import { BackgroundPlotComponent, IBackgroundPlot } from "./background-plot.component";

// glyph advance widths in em, measured for the app font (Inter, tabular figures). Unlisted characters use
// DEFAULT_CHAR_EM, which errs on the wide side so the estimate overflows less often than it underflows.
const CHAR_WIDTH_EM: Readonly<Record<string, number>> = {
    ":": 0.27,
    ",": 0.27,
    ".": 0.27,
    " ": 0.27,
    "/": 0.38,
    "%": 1.0,
};
const DIGIT_EM = 0.647;
const UPPERCASE_EM = 0.72;
const DEFAULT_CHAR_EM = 0.6;

/** Values narrower than three digits are sized as three digits, so the font size does not jump at 9 -> 10. */
const MIN_VALUE_WIDTH_EM = 3 * DIGIT_EM;
/** Unit font size relative to the value (keep in sync with `.unit` in metric.component.scss). */
export const UNIT_SCALE = 0.42;
/** Gap between value and unit in value em (keep in sync with `.value` gap in metric.component.scss). */
export const UNIT_GAP_EM = 0.12;

/**
 * Estimates the rendered width of a text in em of its own font size, so tiles can size their value to fit
 * the available width with CSS alone (no layout measurement on every metric update).
 */
export const estimateTextWidthEm = (text: string): number =>
    [...text].reduce((width: number, char: string): number => {
        if (char >= "0" && char <= "9") {
            return width + DIGIT_EM;
        }
        if (char in CHAR_WIDTH_EM) {
            return width + CHAR_WIDTH_EM[char];
        }

        return width + (char >= "A" && char <= "Z" ? UPPERCASE_EM : DEFAULT_CHAR_EM);
    }, 0);

@Component({
    selector: "app-metric",
    templateUrl: "./metric.component.html",
    styleUrls: ["./metric.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatCard, MatIcon, BackgroundPlotComponent],
    host: {
        "[style.--metric-inline-width]": "inlineWidthEm()",
        "[style.--metric-stacked-width]": "stackedWidthEm()",
    },
})
export class MetricComponent {
    readonly icon: InputSignal<string | undefined> = input();
    readonly title: InputSignal<string | undefined> = input();
    readonly unit: InputSignal<string | undefined> = input();
    readonly value: InputSignal<string | number> = input.required<string | number>();
    /** Recent history to draw behind the value. */
    readonly plot: InputSignal<IBackgroundPlot | undefined> = input();

    /** True while there is no reading yet (e.g. "--"): rendered muted. */
    readonly isPlaceholder: Signal<boolean> = computed((): boolean => !/\d/.test(String(this.value())));

    /** Width of value and unit on one line, in em of the value font size. */
    readonly inlineWidthEm: Signal<number> = computed((): number => {
        const unitWidth = this.unitWidthEm();

        return this.valueWidthEm() + (unitWidth > 0 ? UNIT_GAP_EM + unitWidth : 0);
    });

    /** Width of value with the unit stacked below it (narrow, tall tiles), in em of the value font size. */
    readonly stackedWidthEm: Signal<number> = computed((): number =>
        Math.max(this.valueWidthEm(), this.unitWidthEm()),
    );

    private readonly valueWidthEm: Signal<number> = computed((): number =>
        Math.max(estimateTextWidthEm(String(this.value())), MIN_VALUE_WIDTH_EM),
    );

    private readonly unitWidthEm: Signal<number> = computed(
        (): number => estimateTextWidthEm(this.unit() ?? "") * UNIT_SCALE,
    );
}

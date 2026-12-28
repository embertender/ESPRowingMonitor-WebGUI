import { ChangeDetectionStrategy, Component, input, InputSignal } from "@angular/core";

/** Explains what a workout adds to the graph: the target range or the line of an earlier session. */
@Component({
    selector: "app-graph-legend",
    template: `<span>{{ text() }}</span>`,
    styles: [
        `
            :host {
                display: flex;
                align-items: center;
                gap: 0.4em;
                color: var(--mat-sys-on-surface-variant);
                font-weight: 600;

                &::before {
                    width: 1.6em;
                    border-top: 2px dashed;
                    content: "";
                }

                // on one line with the name of the metric
                > span {
                    align-self: baseline;
                }

                &.target {
                    color: var(--mat-sys-primary);

                    &::before {
                        height: 0.7em;
                        border: solid;
                        border-width: 2px 0;
                    }
                }
            }
        `,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { "[class.target]": "kind() === 'target'" },
})
export class GraphLegendComponent {
    readonly kind: InputSignal<"target" | "race"> = input.required<"target" | "race">();
    readonly text: InputSignal<string> = input.required<string>();
}

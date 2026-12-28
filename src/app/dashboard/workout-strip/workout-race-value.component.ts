import { ChangeDetectionStrategy, Component, input, InputSignal } from "@angular/core";

import { IRaceReading } from "./workout-strip.interfaces";

/** Lead over the earlier session, right next to the current value. */
@Component({
    selector: "app-workout-race-value",
    template: `
        <span class="caption">{{ race().label }}</span>
        <span class="value" [class]="race().tone">{{ race().value }}</span>
    `,
    styleUrls: ["./workout-race-value.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutRaceValueComponent {
    readonly race: InputSignal<IRaceReading> = input.required<IRaceReading>();
}

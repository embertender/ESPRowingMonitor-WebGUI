import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";
import { MatIcon } from "@angular/material/icon";

import { IDisplayConfig, IHeartRate, ITrainingConfig } from "../../../common/common.interfaces";
import { BatteryLevelPipe } from "../../../common/utils/battery-level.pipe";
import { getZoneCssColor } from "../../../common/utils/chart-palette";
import { IMetricSample } from "../../../common/utils/metric-history";
import { RoundNumberPipe } from "../../../common/utils/round-number.pipe";
import {
    formatHeartRateIntensity,
    getHeartRateZoneBounds,
    getZoneIndex,
} from "../../../common/utils/training-zones";
import { getBackgroundPlot, IBackgroundPlot } from "../metric/background-plot.component";
import { MetricComponent } from "../metric/metric.component";

@Component({
    selector: "app-heart-rate-tile",
    template: `
        <app-metric
            [title]="label()"
            [icon]="icon()"
            [value]="displayHeartRate() | roundNumber"
            [plot]="plot()"
            unit="bpm"
        >
            @if (batteryLevel(); as batteryLevel) {
                <mat-icon labelSuffix class="battery" [class.corner]="!showsIntensity()">{{
                    batteryLevel | batteryLevel
                }}</mat-icon>
            }
            @if (intensity(); as intensity) {
                <span class="intensity">
                    @if (zoneColor(); as zoneColor) {
                        <span class="zone-dot" [style.background]="zoneColor"></span>
                    }
                    {{ intensity }}
                </span>
            }
        </app-metric>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MetricComponent, MatIcon, RoundNumberPipe, BatteryLevelPipe],
    styles: [
        `
            .battery {
                flex: none;
                width: calc(var(--metric-label-size) * 1.25);
                height: calc(var(--metric-label-size) * 1.25);
                color: var(--mat-sys-on-surface-variant);
                font-size: calc(var(--metric-label-size) * 1.25);

                &.corner {
                    position: absolute;
                    top: var(--metric-pad);
                    right: var(--metric-pad);
                }
            }

            .intensity {
                position: absolute;
                top: var(--metric-pad);
                right: var(--metric-pad);
                z-index: 1;
                display: flex;
                align-items: center;
                gap: 0.35em;
                color: var(--mat-sys-on-surface);
                font-size: calc(var(--metric-label-size) * 1.1);
                font-variant-numeric: tabular-nums;
                font-weight: 700;
                line-height: 1.15;
            }

            // too narrow for label and intensity side by side: use the free space below the value
            @container (max-width: 190px) {
                .intensity {
                    inset: auto 0 var(--metric-pad);
                    justify-content: center;
                }
            }

            .zone-dot {
                width: 0.65em;
                height: 0.65em;
                border-radius: 50%;
            }
        `,
    ],
})
export class HeartRateTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly heartRateData: InputSignal<IHeartRate | undefined> = input.required<IHeartRate | undefined>();
    readonly training: InputSignal<ITrainingConfig | undefined> = input<ITrainingConfig | undefined>();
    readonly displayConfig: InputSignal<IDisplayConfig | undefined> = input<IDisplayConfig | undefined>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> = input<ReadonlyArray<IMetricSample>>([]);

    readonly displayHeartRate: Signal<number> = computed((): number => {
        const data = this.heartRateData();

        return data?.contactDetected === true ? (data?.heartRate ?? 0) : 0;
    });
    readonly batteryLevel: Signal<number | undefined> = computed(
        (): number | undefined => this.heartRateData()?.batteryLevel,
    );

    /** The corner belongs to the intensity once a maximum heart rate is set, also while there is no reading. */
    readonly showsIntensity: Signal<boolean> = computed(
        (): boolean => (this.training()?.maxHeartRate ?? 0) > 0,
    );
    readonly intensity: Signal<string | undefined> = computed((): string | undefined => {
        const training = this.training();

        return this.showsIntensity() && training !== undefined
            ? formatHeartRateIntensity(this.displayHeartRate(), training)
            : undefined;
    });
    readonly zoneColor: Signal<string | undefined> = computed((): string | undefined => {
        const training = this.training();
        const bounds = training !== undefined ? getHeartRateZoneBounds(training) : undefined;

        return bounds !== undefined
            ? getZoneCssColor(getZoneIndex(this.displayHeartRate(), bounds))
            : undefined;
    });

    readonly plot: Signal<IBackgroundPlot | undefined> = computed((): IBackgroundPlot | undefined =>
        getBackgroundPlot("heartRate", this.history(), this.displayConfig()),
    );
}

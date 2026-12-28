import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";

import { ICalculatedMetrics, IDisplayConfig } from "../../../common/common.interfaces";
import { getDriveRatio, HISTORY_METRICS, IMetricSample } from "../../../common/utils/metric-history";
import { getBackgroundPlot, IBackgroundPlot } from "../metric/background-plot.component";
import { MetricComponent } from "../metric/metric.component";

/** Recovery time per second of drive, e.g. "1:1.8". */
@Component({
    selector: "app-drive-ratio-tile",
    template: `
        <app-metric [title]="label()" [icon]="icon()" [value]="ratio()" [plot]="plot()"></app-metric>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MetricComponent],
})
export class DriveRatioTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly rowingData: InputSignal<ICalculatedMetrics> = input.required<ICalculatedMetrics>();
    readonly displayConfig: InputSignal<IDisplayConfig | undefined> = input<IDisplayConfig | undefined>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> = input<ReadonlyArray<IMetricSample>>([]);

    readonly ratio: Signal<string> = computed((): string => {
        const ratio = getDriveRatio(this.rowingData());

        return ratio === undefined ? "--" : HISTORY_METRICS.driveRatio.format(ratio);
    });
    readonly plot: Signal<IBackgroundPlot | undefined> = computed((): IBackgroundPlot | undefined =>
        getBackgroundPlot("driveRatio", this.history(), this.displayConfig()),
    );
}

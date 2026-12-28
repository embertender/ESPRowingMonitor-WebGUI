import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";

import { ICalculatedMetrics, IDisplayConfig } from "../../../common/common.interfaces";
import { IMetricSample } from "../../../common/utils/metric-history";
import { SecondsToTimePipe } from "../../../common/utils/seconds-to-time.pipe";
import { getBackgroundPlot, IBackgroundPlot } from "../metric/background-plot.component";
import { MetricComponent } from "../metric/metric.component";

@Component({
    selector: "app-pace-tile",
    template: `
        <app-metric
            [title]="label()"
            [icon]="icon()"
            [value]="500 / rowingData().speed | secondsToTime: 'pace'"
            [plot]="plot()"
            unit="/500m"
        ></app-metric>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MetricComponent, SecondsToTimePipe],
})
export class PaceTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly rowingData: InputSignal<ICalculatedMetrics> = input.required<ICalculatedMetrics>();
    readonly displayConfig: InputSignal<IDisplayConfig | undefined> = input<IDisplayConfig | undefined>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> = input<ReadonlyArray<IMetricSample>>([]);

    readonly plot: Signal<IBackgroundPlot | undefined> = computed((): IBackgroundPlot | undefined =>
        getBackgroundPlot("pace", this.history(), this.displayConfig()),
    );
}

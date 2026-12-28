import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";

import { ICalculatedMetrics, IDisplayConfig } from "../../../common/common.interfaces";
import { IMetricSample } from "../../../common/utils/metric-history";
import { RoundNumberPipe } from "../../../common/utils/round-number.pipe";
import { getBackgroundPlot, IBackgroundPlot } from "../metric/background-plot.component";
import { MetricComponent } from "../metric/metric.component";

@Component({
    selector: "app-stroke-rate-tile",
    template: `
        <app-metric
            [title]="label()"
            [icon]="icon()"
            [value]="rowingData().strokeRate | roundNumber"
            [plot]="plot()"
            unit="stk/min"
        ></app-metric>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MetricComponent, RoundNumberPipe],
})
export class StrokeRateTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly rowingData: InputSignal<ICalculatedMetrics> = input.required<ICalculatedMetrics>();
    readonly displayConfig: InputSignal<IDisplayConfig | undefined> = input<IDisplayConfig | undefined>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> = input<ReadonlyArray<IMetricSample>>([]);

    readonly plot: Signal<IBackgroundPlot | undefined> = computed((): IBackgroundPlot | undefined =>
        getBackgroundPlot("strokeRate", this.history(), this.displayConfig()),
    );
}

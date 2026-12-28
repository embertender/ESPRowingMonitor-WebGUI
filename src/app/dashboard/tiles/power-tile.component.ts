import { DecimalPipe } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";

import { ICalculatedMetrics, IDisplayConfig } from "../../../common/common.interfaces";
import { IMetricSample } from "../../../common/utils/metric-history";
import { getBackgroundPlot, IBackgroundPlot } from "../metric/background-plot.component";
import { MetricComponent } from "../metric/metric.component";

@Component({
    selector: "app-power-tile",
    template: `
        <app-metric
            [title]="label()"
            [icon]="icon()"
            [value]="(rowingData().avgStrokePower | number: '0.0-0') ?? '--'"
            [plot]="plot()"
            unit="watt"
        ></app-metric>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MetricComponent, DecimalPipe],
})
export class PowerTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly rowingData: InputSignal<ICalculatedMetrics> = input.required<ICalculatedMetrics>();
    readonly displayConfig: InputSignal<IDisplayConfig | undefined> = input<IDisplayConfig | undefined>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> = input<ReadonlyArray<IMetricSample>>([]);

    readonly plot: Signal<IBackgroundPlot | undefined> = computed((): IBackgroundPlot | undefined =>
        getBackgroundPlot("power", this.history(), this.displayConfig()),
    );
}

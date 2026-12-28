import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";

import { BackgroundPlotMetric, IDisplayConfig } from "../../../common/common.interfaces";
import { getSeriesCssColor } from "../../../common/utils/chart-palette";
import { HISTORY_METRICS, IMetricSample } from "../../../common/utils/metric-history";
import {
    buildPlotPaths,
    getLinearPosition,
    getPlotSegments,
    getSlidingTimeRange,
    getValueRange,
    IPlotPaths,
    PLOT_SIZE,
} from "../../../common/utils/metric-plot";

export interface IBackgroundPlot {
    readonly metric: BackgroundPlotMetric;
    readonly samples: ReadonlyArray<IMetricSample>;
}

/** Plot for a tile, or undefined when the user did not turn it on or there is nothing to draw yet. */
export const getBackgroundPlot = (
    metric: BackgroundPlotMetric,
    samples: ReadonlyArray<IMetricSample>,
    displayConfig: IDisplayConfig | undefined,
): IBackgroundPlot | undefined =>
    displayConfig?.backgroundPlots[metric] === true && samples.length > 1 ? { metric, samples } : undefined;

/** The last minutes of a metric, drawn behind the value of its tile. Decorative: the tile states the value. */
@Component({
    selector: "app-background-plot",
    template: `
        <svg [attr.viewBox]="viewBox" preserveAspectRatio="none" aria-hidden="true">
            <path class="area" [attr.d]="paths().area" />
            <path class="line" [attr.d]="paths().line" />
        </svg>
    `,
    styles: [
        `
            :host {
                position: absolute;
                inset: auto 0 0;
                height: 80%;
                pointer-events: none;
            }

            svg {
                display: block;
                width: 100%;
                height: 100%;
            }

            .area {
                fill: var(--plot-color);
                fill-opacity: 0.22;
            }

            .line {
                fill: none;
                stroke: var(--plot-color);
                stroke-linecap: round;
                stroke-linejoin: round;
                stroke-opacity: 0.75;
                stroke-width: 2px;
                vector-effect: non-scaling-stroke;
            }
        `,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { "[style.--plot-color]": "color()" },
})
export class BackgroundPlotComponent {
    readonly plot: InputSignal<IBackgroundPlot> = input.required<IBackgroundPlot>();

    readonly viewBox: string = `0 0 ${PLOT_SIZE} ${PLOT_SIZE}`;
    readonly color: Signal<string> = computed((): string =>
        getSeriesCssColor(HISTORY_METRICS[this.plot().metric].series),
    );
    readonly paths: Signal<IPlotPaths> = computed((): IPlotPaths => {
        const { metric, samples }: IBackgroundPlot = this.plot();
        const timeRange = getSlidingTimeRange(samples);
        const segments = getPlotSegments(samples, metric, timeRange);
        const valueRange = getValueRange(segments, metric);

        return buildPlotPaths(
            segments,
            timeRange,
            // leaves a strip below the lowest value, so the plot does not vanish when the value is steady
            (value: number): number =>
                0.1 + 0.88 * getLinearPosition(value, valueRange, HISTORY_METRICS[metric].isInverted),
        );
    });
}

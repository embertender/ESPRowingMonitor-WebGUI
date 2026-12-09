import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    input,
    InputSignal,
    Signal,
    viewChild,
} from "@angular/core";
import { MatCard } from "@angular/material/card";
import { MatIcon } from "@angular/material/icon";
import {
    CategoryScale,
    ChartConfiguration,
    ChartOptions,
    Filler,
    Legend,
    LinearScale,
    LineController,
    LineElement,
    Point,
    PointElement,
    Title,
} from "chart.js";
import ChartDataLabels, { Context } from "chartjs-plugin-datalabels";
import { BaseChartDirective, provideCharts } from "ng2-charts";

import { ICalculatedMetrics, IDisplayConfig } from "../../../common/common.interfaces";
import { ChartThemeService } from "../../../common/services/chart-theme.service";
import { ThemeService } from "../../../common/services/theme.service";
import { isKayakErgometer } from "../../../common/utils/utility.functions";

@Component({
    selector: "app-force-curve-tile",
    template: `
        <mat-card appearance="filled">
            <div class="label">
                @if (icon(); as icon) {
                    <mat-icon aria-hidden="true">{{ icon }}</mat-icon>
                }
                <span class="title">{{ headerTitle() }}</span>
                @if (peakLabel(); as peakLabel) {
                    <span class="peak">{{ peakLabel }}</span>
                }
            </div>
            <div class="chart">
                <canvas
                    baseChart
                    [data]="handleForcesChart()"
                    [options]="forceChartOptions()"
                    type="line"
                ></canvas>
            </div>
        </mat-card>
    `,
    styleUrls: ["./force-curve-tile.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatCard, MatIcon, BaseChartDirective],
    providers: [
        provideCharts({
            registerables: [
                LineController,
                LineElement,
                PointElement,
                LinearScale,
                CategoryScale,
                Filler,
                Title,
                Legend,
                ChartDataLabels,
            ],
        }),
    ],
})
export class ForceCurveTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly rowingData: InputSignal<ICalculatedMetrics> = input.required<ICalculatedMetrics>();
    readonly displayConfig: InputSignal<IDisplayConfig> = input.required<IDisplayConfig>();
    readonly deviceName: InputSignal<string | undefined> = input<string | undefined>();

    readonly strokeSide: Signal<"A" | "B" | undefined> = computed((): "A" | "B" | undefined =>
        isKayakErgometer(this.deviceName())
            ? this.rowingData().strokeCount % 2 === 1
                ? "A"
                : "B"
            : undefined,
    );

    readonly handleForces: Signal<Array<number>> = computed(
        (): Array<number> => this.rowingData().handleForces,
    );
    readonly showPeakInTitle: Signal<boolean> = computed(
        (): boolean => this.displayConfig().forceCurve.showPeakForceInTitle,
    );
    readonly showGridLines: Signal<boolean> = computed(
        (): boolean => this.displayConfig().forceCurve.showGridLines,
    );
    readonly showAxisLabels: Signal<boolean> = computed(
        (): boolean => this.displayConfig().forceCurve.showAxisLabels,
    );

    /** Tile title, with the kayak stroke side when relevant. */
    readonly headerTitle: Signal<string> = computed((): string => {
        const side = this.strokeSide();

        return side !== undefined ? `${this.label()} (${side})` : this.label();
    });

    /** Peak force of the last stroke for the tile header; undefined when hidden or there is no data. */
    readonly peakLabel: Signal<string | undefined> = computed((): string | undefined => {
        const handleForcesData = this.handleForces();

        return this.showPeakInTitle() && handleForcesData.length > 0
            ? `Peak ${Math.round(Math.max(...handleForcesData))} N`
            : undefined;
    });

    readonly forceChartOptions: Signal<ChartOptions<"line">> = computed((): ChartOptions<"line"> => {
        const shouldShowPeakInTitle = this.showPeakInTitle();
        const handleForcesData = this.handleForces();
        const shouldShowGridLines = this.showGridLines();
        const shouldShowAxisLabels = this.showAxisLabels();
        const textColor = this.themeService.chartColors().text;

        if (
            this._forceChartOptions.plugins?.datalabels === undefined ||
            this._forceChartOptions.scales?.y === undefined
        ) {
            return { ...this._forceChartOptions };
        }

        this._forceChartOptions.plugins.datalabels.color = textColor;
        this._forceChartOptions.scales.y.grid = {
            display: shouldShowGridLines,
        };
        this._forceChartOptions.scales.y.border = {
            display: shouldShowAxisLabels || shouldShowGridLines,
        };
        this._forceChartOptions.scales.y.ticks = {
            display: shouldShowAxisLabels,
        };

        // the peak is shown in the tile header when enabled, otherwise as a label on the curve
        this._forceChartOptions.plugins.datalabels.display =
            handleForcesData.length === 0 || shouldShowPeakInTitle
                ? false
                : (ctx: Context): boolean =>
                      Math.max(
                          ...(ctx.dataset.data as Array<Point>).map((point: Point): number => point.y ?? 0),
                      ) === (ctx.dataset.data[ctx.dataIndex] as Point).y;

        return { ...this._forceChartOptions };
    });

    readonly handleForcesChart: Signal<ChartConfiguration<"line">["data"]> = computed(
        (): ChartConfiguration<"line">["data"] => {
            const colors = this.themeService.chartColors();
            this._handleForcesChart.datasets[0].borderColor = colors.primary;
            this._handleForcesChart.datasets[0].backgroundColor = colors.primaryFill;
            this._handleForcesChart.datasets[0].data = this.handleForces().map(
                (currentForce: number, index: number): Point => ({
                    y: currentForce,
                    x: index,
                }),
            );

            return { ...this._handleForcesChart };
        },
    );

    private _forceChartOptions: ChartOptions<"line"> = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            datalabels: {
                anchor: "center",
                align: "top",
                offset: -2,
                formatter: (value: Point): string => `Peak: ${Math.round(value.y ?? 0)}`,
                display: (ctx: Context): boolean =>
                    Math.max(
                        ...(ctx.dataset.data as Array<Point>).map((point: Point): number => point.y ?? 0),
                    ) === (ctx.dataset.data[ctx.dataIndex] as Point).y,
                font: {
                    size: 16,
                },
            },
            legend: {
                display: false,
            },
        },
        scales: {
            x: {
                type: "linear",
                display: false,
                ticks: { stepSize: 1 },
            },
            y: {},
        },
        animations: {
            tension: {
                duration: 200,
                easing: "linear",
            },
            y: {
                duration: 200,
                easing: "linear",
            },
            x: {
                duration: 200,
                easing: "linear",
            },
        },
    };

    private _handleForcesChart: ChartConfiguration<"line">["data"] = {
        datasets: [
            {
                fill: true,
                label: "",
                data: [],
                borderColor: "",
                backgroundColor: "",
                pointRadius: 0,
            },
        ],
    };

    private readonly chartDirective: Signal<BaseChartDirective | undefined> = viewChild(BaseChartDirective);

    constructor(
        private themeService: ThemeService,
        // injected for its side effect: keeps the Chart.js defaults in sync with the theme
        protected readonly chartThemeService: ChartThemeService,
    ) {
        effect((): void => {
            this.displayConfig();
            this.chartDirective()?.chart?.resize();
        });
    }
}

import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    InputSignal,
    Signal,
} from "@angular/core";
import { MatCard } from "@angular/material/card";
import { MatIcon } from "@angular/material/icon";

import {
    HistoryMetric,
    ICalculatedMetrics,
    IDisplayConfig,
    IDisplayGraphConfig,
    IHeartRate,
    ITrainingConfig,
    UnitSystem,
} from "../../../common/common.interfaces";
import { ConfigManagerService } from "../../../common/services/config-manager.service";
import { getSeriesCssColor, getZoneCssColor } from "../../../common/utils/chart-palette";
import { MetersToFeetPipe } from "../../../common/utils/meters-to-feet.pipe";
import {
    getMetricValues,
    HISTORY_METRIC_IDS,
    HISTORY_METRICS,
    IHistoryMetricDefinition,
    IMetricSample,
    MetricValues,
} from "../../../common/utils/metric-history";
import {
    buildPlotPaths,
    getLinearPosition,
    getPlotSegments,
    getTimeRange,
    getTimeTicks,
    getValueRange,
    getValueTicks,
    IAxisRange,
    PLOT_SIZE,
} from "../../../common/utils/metric-plot";
import { SecondsToTimePipe } from "../../../common/utils/seconds-to-time.pipe";
import {
    formatHeartRateIntensity,
    getHeartRateZoneBounds,
    getPowerZoneBounds,
    getZoneIndex,
    getZonePosition,
    ZoneBounds,
} from "../../../common/utils/training-zones";

interface IGraphTick {
    /** Percent from the bottom (value axis) or from the left (time axis). */
    readonly position: number;
    readonly label: string;
}

interface IGraphZone {
    readonly name: string;
    readonly color: string;
    readonly bottom: number;
    readonly height: number;
    readonly isCurrent: boolean;
}

interface IGraphStrip {
    readonly metric: HistoryMetric;
    readonly label: string;
    readonly color: string;
    readonly value: string;
    readonly unit: string;
    readonly note: string | undefined;
    readonly zoneColor: string | undefined;
    readonly zones: ReadonlyArray<IGraphZone>;
    readonly ticks: ReadonlyArray<IGraphTick>;
    readonly path: string;
}

/**
 * History of up to three metrics on one time axis. Every metric gets its own strip and scale, because values
 * like watt and bpm cannot share an axis. Heart rate and power can be drawn on their zones instead.
 */
@Component({
    selector: "app-graph-tile",
    templateUrl: "./graph-tile.component.html",
    styleUrls: ["./graph-tile.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatCard, MatIcon],
})
export class GraphTileComponent {
    readonly label: InputSignal<string> = input.required<string>();
    readonly icon: InputSignal<string | undefined> = input<string | undefined>();
    readonly rowingData: InputSignal<ICalculatedMetrics> = input.required<ICalculatedMetrics>();
    readonly heartRateData: InputSignal<IHeartRate | undefined> = input.required<IHeartRate | undefined>();
    readonly displayConfig: InputSignal<IDisplayConfig> = input.required<IDisplayConfig>();
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> =
        input.required<ReadonlyArray<IMetricSample>>();

    readonly viewBox: string = `0 0 ${PLOT_SIZE} ${PLOT_SIZE}`;

    readonly isRecentOnly: Signal<boolean> = computed((): boolean => this.config().range === "recent");
    readonly strips: Signal<ReadonlyArray<IGraphStrip>> = computed((): ReadonlyArray<IGraphStrip> =>
        this.metrics().map((metric: HistoryMetric): IGraphStrip => this.buildStrip(metric)),
    );

    /** A graph of one metric is named after it. */
    readonly title: Signal<string> = computed((): string => {
        const strips = this.strips();

        return strips.length === 1 ? strips[0].label : this.label();
    });
    readonly titleIcon: Signal<string | undefined> = computed((): string | undefined => {
        const metrics = this.metrics();

        return metrics.length === 1 ? HISTORY_METRICS[metrics[0]].icon : this.icon();
    });

    readonly timeTicks: Signal<ReadonlyArray<IGraphTick>> = computed((): ReadonlyArray<IGraphTick> => {
        const range = this.timeRange();
        const timePipe = new SecondsToTimePipe();

        return getTimeTicks(range).map((time: number): IGraphTick => ({
            position: ((time - range.min) / (range.max - range.min)) * 100,
            label: timePipe.transform(time, "pace"),
        }));
    });

    private readonly config: Signal<IDisplayGraphConfig> = computed(
        (): IDisplayGraphConfig => this.displayConfig().graph,
    );
    private readonly metrics: Signal<ReadonlyArray<HistoryMetric>> = computed(
        (): ReadonlyArray<HistoryMetric> =>
            HISTORY_METRIC_IDS.filter((metric: HistoryMetric): boolean =>
                this.config().metrics.includes(metric),
            ),
    );
    private readonly timeRange: Signal<IAxisRange> = computed((): IAxisRange =>
        getTimeRange(this.history(), this.isRecentOnly()),
    );
    /** The same readings as the metric tiles show, so both always agree. */
    private readonly currentValues: Signal<MetricValues> = computed((): MetricValues =>
        getMetricValues(this.rowingData(), this.heartRateData()),
    );
    private readonly unitSystem: Signal<UnitSystem> = computed(
        (): UnitSystem => this.displayConfig().general.unitSystem,
    );

    private readonly configManager: ConfigManagerService = inject(ConfigManagerService);

    toggleRange(): void {
        const display = this.configManager.getGroup("display");

        this.configManager.setGroup("display", {
            graph: { ...display.graph, range: this.isRecentOnly() ? "all" : "recent" },
        });
    }

    private buildStrip(metric: HistoryMetric): IGraphStrip {
        const definition = HISTORY_METRICS[metric];
        const bounds = this.getZoneBounds(metric);
        const current = this.currentValues()[metric];
        const isZoneGraph = bounds !== undefined && this.isZoneStyle(metric);
        const segments = getPlotSegments(this.history(), metric, this.timeRange());
        const valueRange = getValueRange(segments, metric);
        const toPosition = isZoneGraph
            ? (value: number): number => getZonePosition(value, bounds)
            : (value: number): number => getLinearPosition(value, valueRange, definition.isInverted);
        const currentZone =
            bounds !== undefined && current !== undefined && current > 0
                ? getZoneIndex(current, bounds)
                : undefined;
        const isImperialDistance = metric === "distPerStroke" && this.unitSystem() === "imperial";
        const unitFactor = isImperialDistance ? new MetersToFeetPipe().transform(1) : 1;

        return {
            metric,
            label: isZoneGraph ? `${definition.label} Zones` : definition.label,
            color: getSeriesCssColor(definition.series),
            value: current === undefined ? "--" : definition.format(current * unitFactor),
            unit: isImperialDistance ? "ft/stk" : definition.unit,
            note: this.getNote(metric, current, currentZone),
            zoneColor: currentZone !== undefined ? getZoneCssColor(currentZone) : undefined,
            zones: isZoneGraph ? GraphTileComponent.buildZones(bounds, currentZone) : [],
            ticks: isZoneGraph
                ? GraphTileComponent.buildZoneTicks(bounds)
                : segments.length > 0
                  ? GraphTileComponent.buildLineTicks(valueRange, definition, unitFactor)
                  : [],
            path: buildPlotPaths(segments, this.timeRange(), toPosition).line,
        };
    }

    private getZoneBounds(metric: HistoryMetric): ZoneBounds | undefined {
        switch (metric) {
            case "heartRate":
                return getHeartRateZoneBounds(this.training());
            case "power":
                return getPowerZoneBounds(this.training());
            default:
                return undefined;
        }
    }

    private isZoneStyle(metric: HistoryMetric): boolean {
        return (
            (metric === "heartRate" && this.config().heartRateStyle === "zones") ||
            (metric === "power" && this.config().powerStyle === "zones")
        );
    }

    private getNote(
        metric: HistoryMetric,
        current: number | undefined,
        zone: number | undefined,
    ): string | undefined {
        if (metric === "heartRate") {
            return formatHeartRateIntensity(current ?? 0, this.training());
        }

        return zone !== undefined ? `Z${zone + 1}` : undefined;
    }

    private static buildZones(
        bounds: ZoneBounds,
        currentZone: number | undefined,
    ): ReadonlyArray<IGraphZone> {
        const height = 100 / (bounds.length - 1);

        return bounds.slice(1).map((_: number, index: number): IGraphZone => ({
            name: `Z${index + 1}`,
            color: getZoneCssColor(index),
            bottom: index * height,
            height,
            isCurrent: index === currentZone,
        }));
    }

    /** Limits between the zones; the outer bounds only exist for drawing. */
    private static buildZoneTicks(bounds: ZoneBounds): ReadonlyArray<IGraphTick> {
        return bounds.slice(1, -1).map((limit: number, index: number): IGraphTick => ({
            position: ((index + 1) / (bounds.length - 1)) * 100,
            label: String(limit),
        }));
    }

    private static buildLineTicks(
        range: IAxisRange,
        definition: IHistoryMetricDefinition,
        unitFactor: number,
    ): ReadonlyArray<IGraphTick> {
        const displayRange = { min: range.min * unitFactor, max: range.max * unitFactor };

        return getValueTicks(displayRange, definition.isInverted).map((value: number): IGraphTick => ({
            position: getLinearPosition(value, displayRange, definition.isInverted) * 100,
            label: definition.format(value),
        }));
    }
}

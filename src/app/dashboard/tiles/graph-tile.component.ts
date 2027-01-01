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
    GraphStyle,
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
    IPlotPoint,
    PLOT_SIZE,
} from "../../../common/utils/metric-plot";
import { SecondsToTimePipe } from "../../../common/utils/seconds-to-time.pipe";
import {
    formatHeartRateIntensity,
    getHeartRateZoneBounds,
    getPowerZoneBounds,
    getScaledZonePosition,
    getZoneIndex,
    getZonePosition,
    ZoneBounds,
} from "../../../common/utils/training-zones";
import { formatRange } from "../../../common/utils/workout";
import { ITargetBand, IWorkoutPlot } from "../workout-strip/workout-strip.view";

import { GraphLegendComponent } from "./graph-legend.component";

/** Labels that are closer together, in percent of the plot, would overlap. */
const MIN_LABEL_DISTANCE = 8;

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
    /** False for a zone that is too low for its name. */
    readonly isNamed: boolean;
    readonly isCurrent: boolean;
}

/** Target of a workout step, in percent of the plot. */
interface IGraphBand {
    readonly left: number;
    readonly width: number;
    readonly bottom: number;
    readonly height: number;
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
    readonly bands: ReadonlyArray<IGraphBand>;
    readonly target: string | undefined;
    /** Line of the raced session. */
    readonly racePath: string;
}

/**
 * History of up to three metrics on one time axis. Every metric gets its own strip and scale, because values
 * like watts and bpm cannot share an axis. Heart rate and power can be drawn on their zones instead.
 */
@Component({
    selector: "app-graph-tile",
    templateUrl: "./graph-tile.component.html",
    styleUrls: ["./graph-tile.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [GraphLegendComponent, MatCard, MatIcon],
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
    readonly workoutPlot: InputSignal<IWorkoutPlot | undefined> = input<IWorkoutPlot | undefined>();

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
    private readonly shownHistory: Signal<ReadonlyArray<IMetricSample>> = computed(
        (): ReadonlyArray<IMetricSample> => this.withoutRestPower(this.history()),
    );
    private readonly shownRace: Signal<ReadonlyArray<IMetricSample>> = computed(
        (): ReadonlyArray<IMetricSample> => this.withoutRestPower(this.workoutPlot()?.race?.samples ?? []),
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
        const style = this.getStyle(metric);
        const isZoneGraph = bounds !== undefined && style !== "line";
        const toZonePosition = style === "scaledZones" ? getScaledZonePosition : getZonePosition;
        const segments = getPlotSegments(this.shownHistory(), metric, this.timeRange());
        const raceSegments = getPlotSegments(this.shownRace(), metric, this.timeRange());
        const targets = this.getTargets(metric);
        const lastTarget = targets[targets.length - 1] as ITargetBand | undefined;
        const allSegments = [...segments, ...raceSegments, ...GraphTileComponent.toPoints(targets)];
        const valueRange = getValueRange(allSegments, metric);
        const toPosition = isZoneGraph
            ? (value: number): number => toZonePosition(value, bounds)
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
            zones: isZoneGraph ? GraphTileComponent.buildZones(bounds, currentZone, toPosition) : [],
            ticks: isZoneGraph
                ? GraphTileComponent.buildZoneTicks(bounds, toPosition)
                : allSegments.length > 0
                  ? GraphTileComponent.buildLineTicks(valueRange, definition, unitFactor)
                  : [],
            path: buildPlotPaths(segments, this.timeRange(), toPosition).line,
            bands: targets.map((target: ITargetBand): IGraphBand => this.buildBand(target, toPosition)),
            target:
                lastTarget !== undefined
                    ? formatRange(lastTarget, lastTarget.metric).replace(/ \w+$/, "")
                    : undefined,
            racePath: buildPlotPaths(raceSegments, this.timeRange(), toPosition).line,
        };
    }

    /** Standing still during a rest is no reading: 0 W would squeeze the target into a thin line. */
    private withoutRestPower(samples: ReadonlyArray<IMetricSample>): ReadonlyArray<IMetricSample> {
        const rests = this.workoutPlot()?.rests ?? [];

        if (rests.length === 0) {
            return samples;
        }

        return samples.map((sample: IMetricSample): IMetricSample =>
            sample.power === 0 &&
            rests.some(
                (rest: { start: number; end: number }): boolean =>
                    // the first stroke is only measured after the rest is over
                    sample.time > rest.start && sample.time <= rest.end + 2,
            )
                ? { ...sample, power: undefined }
                : sample,
        );
    }

    /** Targets of the metric that are at least partly within the shown time. */
    private getTargets(metric: HistoryMetric): ReadonlyArray<ITargetBand> {
        const { min, max }: IAxisRange = this.timeRange();

        return (this.workoutPlot()?.bands ?? []).filter(
            (band: ITargetBand): boolean => band.metric === metric && band.end > min && band.start < max,
        );
    }

    private buildBand(target: ITargetBand, toPosition: (value: number) => number): IGraphBand {
        const { min, max }: IAxisRange = this.timeRange();
        const toX = (time: number): number => Math.min(1, Math.max(0, (time - min) / (max - min))) * 100;
        const bottom = target.isOpenBelow ? 0 : toPosition(target.min) * 100;
        const top = target.isOpenAbove ? 100 : toPosition(target.max) * 100;

        return {
            left: toX(target.start),
            width: toX(target.end) - toX(target.start),
            bottom,
            height: top - bottom,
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

    private getStyle(metric: HistoryMetric): GraphStyle {
        switch (metric) {
            case "heartRate":
                return this.config().heartRateStyle;
            case "power":
                return this.config().powerStyle;
            default:
                return "line";
        }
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

    /** Corners of the targets, so the value axis has room for them. */
    private static toPoints(targets: ReadonlyArray<ITargetBand>): Array<Array<IPlotPoint>> {
        return targets.map((target: ITargetBand): Array<IPlotPoint> => [
            { time: target.start, value: target.isOpenBelow ? target.max : target.min },
            { time: target.end, value: target.isOpenAbove ? target.min : target.max },
        ]);
    }

    private static buildZones(
        bounds: ZoneBounds,
        currentZone: number | undefined,
        toPosition: (value: number) => number,
    ): ReadonlyArray<IGraphZone> {
        return bounds.slice(1).map((limit: number, index: number): IGraphZone => {
            const bottom = toPosition(bounds[index]) * 100;
            const height = toPosition(limit) * 100 - bottom;

            return {
                name: `Z${index + 1}`,
                color: getZoneCssColor(index),
                bottom,
                height,
                isNamed: height >= MIN_LABEL_DISTANCE,
                isCurrent: index === currentZone,
            };
        });
    }

    /** Limits between the zones; the outer bounds only exist for drawing. */
    private static buildZoneTicks(
        bounds: ZoneBounds,
        toPosition: (value: number) => number,
    ): ReadonlyArray<IGraphTick> {
        const ticks: Array<IGraphTick> = [];

        for (const limit of bounds.slice(1, -1)) {
            const position = toPosition(limit) * 100;
            const last = ticks[ticks.length - 1] as IGraphTick | undefined;

            if (last === undefined || position - last.position >= MIN_LABEL_DISTANCE) {
                ticks.push({ position, label: String(limit) });
            }
        }

        return ticks;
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

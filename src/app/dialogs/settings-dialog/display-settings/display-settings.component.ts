import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    output,
    OutputEmitterRef,
    Signal,
    signal,
    WritableSignal,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import {
    AbstractControl,
    FormControl,
    FormGroup,
    NonNullableFormBuilder,
    ReactiveFormsModule,
    ValidationErrors,
} from "@angular/forms";
import { MatButton } from "@angular/material/button";
import { MatButtonToggle, MatButtonToggleGroup } from "@angular/material/button-toggle";
import { MatCheckbox } from "@angular/material/checkbox";
import { MatDivider } from "@angular/material/divider";
import { MatIcon } from "@angular/material/icon";
import { MatSliderModule } from "@angular/material/slider";
import { MatTooltip } from "@angular/material/tooltip";
import { startWith } from "rxjs";

import {
    AveragingMode,
    BackgroundPlotMetric,
    GraphStyle,
    HistoryMetric,
    IDashboardLayoutConfig,
    IDisplayAveragingConfig,
    IDisplayBackgroundPlotsConfig,
    IDisplayGraphConfig,
    IDisplayLayoutConfig,
    OrientationLock,
    ThemeMode,
    UnitSystem,
} from "../../../../common/common.interfaces";
import { ConfigManagerService } from "../../../../common/services/config-manager.service";
import { HISTORY_METRIC_IDS, HISTORY_METRICS } from "../../../../common/utils/metric-history";
import {
    LANDSCAPE_GRID_COLUMNS,
    LANDSCAPE_GRID_ROWS,
    PORTRAIT_GRID_COLUMNS,
    PORTRAIT_GRID_ROWS,
} from "../../../dashboard/dashboard-tile-definitions";
import { TileLayoutEditorComponent } from "../tile-layout-editor/tile-layout-editor.component";

type EditOrientation = Exclude<OrientationLock, "auto">;

type DisplaySettingsFormGroup = FormGroup<{
    showPeakForceInTitle: FormControl<boolean>;
    showGridLines: FormControl<boolean>;
    showAxisLabels: FormControl<boolean>;
    unitSystem: FormControl<UnitSystem>;
    theme: FormControl<ThemeMode>;
    averagingMode: FormControl<AveragingMode>;
    averagingWindowSize: FormControl<number>;
    graphMetrics: FormGroup<Record<HistoryMetric, FormControl<boolean>>>;
    heartRateStyle: FormControl<GraphStyle>;
    powerStyle: FormControl<GraphStyle>;
    backgroundPlots: FormGroup<Record<BackgroundPlotMetric, FormControl<boolean>>>;
}>;

interface IMetricOption<T extends HistoryMetric> {
    id: T;
    label: string;
}

/** More strips would be too flat to read on the rower. */
const MAX_GRAPH_METRICS = 3;

const validateGraphMetrics = (control: AbstractControl): ValidationErrors | null =>
    Object.values(control.value as Record<string, boolean>).some(Boolean) ? null : { noMetric: true };

interface IEditorLayout {
    tileLayout: IDashboardLayoutConfig;
    rows: number;
    columns: number;
}

@Component({
    selector: "app-display-settings",
    templateUrl: "./display-settings.component.html",
    styleUrls: ["./display-settings.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        MatButton,
        MatButtonToggle,
        MatButtonToggleGroup,
        MatCheckbox,
        MatDivider,
        MatIcon,
        MatSliderModule,
        MatTooltip,
        TileLayoutEditorComponent,
    ],
})
export class DisplaySettingsComponent {
    readonly isFormValidChange: OutputEmitterRef<boolean> = output<boolean>();
    readonly settingsForm: DisplaySettingsFormGroup;
    readonly isLayoutDirty: WritableSignal<boolean> = signal<boolean>(false);
    readonly isAveragingSliderDisabled: Signal<boolean>;
    readonly maxGraphMetrics: number = MAX_GRAPH_METRICS;
    readonly historyMetrics: ReadonlyArray<IMetricOption<HistoryMetric>> = HISTORY_METRIC_IDS.map(
        (id: HistoryMetric): IMetricOption<HistoryMetric> => ({ id, label: HISTORY_METRICS[id].label }),
    );
    readonly backgroundPlotMetrics: ReadonlyArray<IMetricOption<HistoryMetric>> = this.historyMetrics.filter(
        (option: IMetricOption<HistoryMetric>): boolean => option.id !== "distPerStroke",
    );

    readonly landscapeLayout: WritableSignal<IDashboardLayoutConfig>;
    readonly portraitLayout: WritableSignal<IDashboardLayoutConfig>;
    readonly currentEditorLayout: Signal<IEditorLayout> = computed((): IEditorLayout => {
        const isEditorPortrait = this.isEditorPortraitMode();
        const currentLayout = this.isEditorPortraitMode() ? this.portraitLayout() : this.landscapeLayout();

        return {
            tileLayout: currentLayout,
            rows: isEditorPortrait ? PORTRAIT_GRID_ROWS : LANDSCAPE_GRID_ROWS,
            columns: isEditorPortrait ? PORTRAIT_GRID_COLUMNS : LANDSCAPE_GRID_COLUMNS,
        };
    });

    readonly orientationLock: WritableSignal<OrientationLock>;
    readonly editorOrientationSelection: WritableSignal<EditOrientation> =
        signal<EditOrientation>("landscape");
    readonly isEditorPortraitMode: Signal<boolean> = computed((): boolean => {
        const lock = this.orientationLock();
        const editorSelection = this.editorOrientationSelection();

        return lock !== "auto" ? lock === "portrait" : editorSelection === "portrait";
    });

    private initialLandscapeLayout: IDashboardLayoutConfig;
    private initialPortraitLayout: IDashboardLayoutConfig;

    private readonly formValueChanged: Signal<DisplaySettingsFormGroup["value"]>;

    private readonly averagingMode: Signal<AveragingMode>;

    constructor(
        private formBuilder: NonNullableFormBuilder,
        private configManager: ConfigManagerService,
    ) {
        const config = this.configManager.getConfig();

        this.settingsForm = this.formBuilder.group({
            showPeakForceInTitle: [config.display.forceCurve.showPeakForceInTitle],
            showGridLines: [config.display.forceCurve.showGridLines],
            showAxisLabels: [config.display.forceCurve.showAxisLabels],
            unitSystem: [config.display.general.unitSystem],
            theme: [config.display.general.theme],
            averagingMode: [config.display.averaging.mode],
            averagingWindowSize: [config.display.averaging.windowSize],
            graphMetrics: this.formBuilder.group(
                Object.fromEntries(
                    HISTORY_METRIC_IDS.map((id: HistoryMetric): [HistoryMetric, FormControl<boolean>] => [
                        id,
                        this.formBuilder.control(config.display.graph.metrics.includes(id)),
                    ]),
                ) as Record<HistoryMetric, FormControl<boolean>>,
                { validators: validateGraphMetrics },
            ),
            heartRateStyle: [config.display.graph.heartRateStyle],
            powerStyle: [config.display.graph.powerStyle],
            backgroundPlots: this.formBuilder.group(config.display.backgroundPlots),
        });

        this.limitGraphMetrics();
        this.settingsForm.controls.graphMetrics.valueChanges
            .pipe(takeUntilDestroyed())
            .subscribe((): void => this.limitGraphMetrics());

        this.isAveragingSliderDisabled = computed((): boolean => this.averagingMode() === "off");

        this.landscapeLayout = signal<IDashboardLayoutConfig>(config.display.layout.landscape);
        this.portraitLayout = signal<IDashboardLayoutConfig>(config.display.layout.portrait);
        this.orientationLock = signal<OrientationLock>(config.display.layout.orientationLock);

        this.initialLandscapeLayout = structuredClone(config.display.layout.landscape);
        this.initialPortraitLayout = structuredClone(config.display.layout.portrait);

        this.formValueChanged = toSignal(
            this.settingsForm.valueChanges.pipe(startWith(this.settingsForm.value)),
            { requireSync: true },
        );

        this.averagingMode = toSignal(
            this.settingsForm.controls.averagingMode.valueChanges.pipe(
                startWith(this.settingsForm.controls.averagingMode.value),
            ),
            { requireSync: true },
        );

        effect((): void => {
            this.formValueChanged();
            this.isFormValidChange.emit(this.settingsForm.valid);
        });
    }

    getForm(): DisplaySettingsFormGroup {
        return this.settingsForm;
    }

    getLayoutConfig(): IDisplayLayoutConfig {
        return {
            landscape: this.landscapeLayout(),
            portrait: this.portraitLayout(),
            orientationLock: this.orientationLock(),
        };
    }

    getAveragingConfig(): IDisplayAveragingConfig {
        return {
            mode: this.settingsForm.controls.averagingMode.value,
            windowSize: this.settingsForm.controls.averagingWindowSize.value,
        };
    }

    getGraphConfig(): IDisplayGraphConfig {
        const { graphMetrics, heartRateStyle, powerStyle }: DisplaySettingsFormGroup["controls"] =
            this.settingsForm.controls;

        return {
            // the time range is switched on the tile itself
            ...this.configManager.getConfig().display.graph,
            metrics: HISTORY_METRIC_IDS.filter(
                (id: HistoryMetric): boolean => graphMetrics.getRawValue()[id],
            ),
            heartRateStyle: heartRateStyle.value,
            powerStyle: powerStyle.value,
        };
    }

    getBackgroundPlotsConfig(): IDisplayBackgroundPlotsConfig {
        return this.settingsForm.controls.backgroundPlots.getRawValue();
    }

    onOrientationLockChange(lock: OrientationLock): void {
        this.orientationLock.set(lock);
        if (lock !== "auto") {
            this.editorOrientationSelection.set(lock);
        }
        this.isLayoutDirty.set(true);
        this.isFormValidChange.emit(this.settingsForm.valid);
    }

    onEditOrientationChange(showPortrait: EditOrientation): void {
        this.editorOrientationSelection.set(showPortrait);
    }

    onResetLayout(): void {
        const initial = this.isEditorPortraitMode()
            ? this.initialPortraitLayout
            : this.initialLandscapeLayout;
        this.setCurrentLayout(initial);
    }

    onClearLayout(): void {
        this.setCurrentLayout({ tiles: [] });
    }

    onLayoutChange(layout: IDashboardLayoutConfig): void {
        this.setCurrentLayout(layout);
    }

    /** Disables the unchecked metrics once the maximum is reached. */
    private limitGraphMetrics(): void {
        const controls = Object.values(this.settingsForm.controls.graphMetrics.controls);
        const isFull =
            controls.filter((control: FormControl<boolean>): boolean => control.value).length >=
            MAX_GRAPH_METRICS;

        controls.forEach((control: FormControl<boolean>): void => {
            const shouldDisable = isFull && !control.value;
            if (control.disabled !== shouldDisable) {
                control[shouldDisable ? "disable" : "enable"]({ emitEvent: false });
            }
        });
    }

    private setCurrentLayout(layout: IDashboardLayoutConfig): void {
        this.isEditorPortraitMode() ? this.portraitLayout.set(layout) : this.landscapeLayout.set(layout);

        this.isLayoutDirty.set(true);
        this.isFormValidChange.emit(this.settingsForm.valid);
    }
}

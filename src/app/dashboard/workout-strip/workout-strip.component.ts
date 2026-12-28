import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    InputSignal,
    Signal,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatIconButton } from "@angular/material/button";
import { MatIcon } from "@angular/material/icon";
import { map } from "rxjs";

import { Config, ITrainingConfig } from "../../../common/common.interfaces";
import { ConfigManagerService } from "../../../common/services/config-manager.service";
import { IWorkoutRun, WorkoutRunnerService } from "../../../common/services/workout-runner.service";
import { IMetricSample, MetricValues } from "../../../common/utils/metric-history";
import { getTargetRange, ITargetRange } from "../../../common/utils/workout";
import { WorkoutProfileComponent } from "../../../common/workout-profile/workout-profile.component";
import { IPlannedStep, WorkoutTargetMetric } from "../../../common/workout.interfaces";

import { WorkoutGaugeComponent } from "./workout-gauge.component";
import { WorkoutRaceValueComponent } from "./workout-race-value.component";
import { WorkoutRestComponent } from "./workout-rest.component";
import { IRaceReading, IStepReading, LONG_NOTE } from "./workout-strip.interfaces";
import {
    formatRaceDate,
    getLastWorkReading,
    getNextReading,
    getPeakHeartRate,
    getRaceReading,
    getStepProgress,
    getSummary,
    getTimeReading,
    INextReading,
    ITimeReading,
} from "./workout-strip.view";

interface IWaitingText {
    readonly title: string;
    readonly detail: string;
}

/** The workout above the tiles: the current step, its target and what comes next. */
@Component({
    selector: "app-workout-strip",
    templateUrl: "./workout-strip.component.html",
    styleUrls: ["./workout-strip.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatIcon,
        MatIconButton,
        WorkoutGaugeComponent,
        WorkoutProfileComponent,
        WorkoutRaceValueComponent,
        WorkoutRestComponent,
    ],
    host: {
        role: "region",
        "aria-label": "Workout",
        "[class.portrait]": "isPortrait()",
        "[class.waiting]": "waitingText() !== undefined",
    },
})
export class WorkoutStripComponent {
    readonly run: InputSignal<IWorkoutRun> = input.required<IWorkoutRun>();
    /** The same readings as the tiles show. */
    readonly values: InputSignal<MetricValues> = input.required<MetricValues>();
    readonly training: InputSignal<ITrainingConfig> = input.required<ITrainingConfig>();
    readonly history: InputSignal<ReadonlyArray<IMetricSample>> =
        input.required<ReadonlyArray<IMetricSample>>();
    readonly isPortrait: InputSignal<boolean> = input<boolean>(false);

    readonly time: Signal<ITimeReading> = computed((): ITimeReading =>
        getTimeReading(this.run(), this.runner.now()),
    );
    readonly next: Signal<INextReading | undefined> = computed((): INextReading | undefined =>
        getNextReading(this.run(), this.training()),
    );
    readonly current: Signal<number> = computed((): number =>
        this.run().phase === "finished" ? this.run().steps.length : this.run().stepIndex,
    );
    readonly progress: Signal<number> = computed(
        (): number => Math.round(getStepProgress(this.run(), this.runner.now()) * 200) / 200,
    );

    /** The running step; undefined while the workout waits or when it is done. */
    readonly step: Signal<IPlannedStep | undefined> = computed((): IPlannedStep | undefined =>
        this.run().phase === "step" ? this.run().steps[this.run().stepIndex] : undefined,
    );
    readonly isLongNote: Signal<boolean> = computed(
        (): boolean => (this.step()?.note.length ?? 0) > LONG_NOTE,
    );
    readonly target: Signal<{ metric: WorkoutTargetMetric; range: ITargetRange } | undefined> = computed(
        (): { metric: WorkoutTargetMetric; range: ITargetRange } | undefined => {
            const target = this.step()?.target;
            const range = getTargetRange(target, this.training());

            return target !== undefined && range !== undefined ? { metric: target.metric, range } : undefined;
        },
    );
    readonly race: Signal<IRaceReading | undefined> = computed((): IRaceReading | undefined =>
        getRaceReading(this.run(), this.history()),
    );

    readonly lastWork: Signal<IStepReading | undefined> = computed((): IStepReading | undefined =>
        getLastWorkReading(this.run(), this.history(), this.training()),
    );
    readonly heartRate: Signal<number | undefined> = computed((): number | undefined => {
        const heartRate = this.values().heartRate;

        return heartRate === undefined ? undefined : Math.round(heartRate);
    });
    readonly peakHeartRate: Signal<number | undefined> = computed((): number | undefined =>
        getPeakHeartRate(this.run(), this.history(), this.heartRate()),
    );

    readonly waitingText: Signal<IWaitingText | undefined> = computed((): IWaitingText | undefined => {
        const { phase, race }: IWorkoutRun = this.run();

        if (phase === "ready") {
            return { title: "Row when ready", detail: "The step starts on your first stroke" };
        }

        if (phase !== "armed") {
            return undefined;
        }

        const raceText = race !== undefined ? ` · Racing ${formatRaceDate(race.sessionId)}` : "";

        return this.isAutoStart()
            ? { title: "Row to start", detail: `The workout starts on your first stroke${raceText}` }
            : { title: "Press Start", detail: `Then the workout starts on your first stroke${raceText}` };
    });
    readonly summary: Signal<string> = computed((): string =>
        this.run().phase === "finished" ? getSummary(this.run(), this.history()) : "",
    );

    private readonly runner: WorkoutRunnerService = inject(WorkoutRunnerService);
    private readonly isAutoStart: Signal<boolean> = toSignal(
        inject(ConfigManagerService).configChanged$.pipe(
            map((config: Config): boolean => config.general.session.autoSession !== "off"),
        ),
        { initialValue: true },
    );

    remove(): void {
        this.runner.clear();
    }
}

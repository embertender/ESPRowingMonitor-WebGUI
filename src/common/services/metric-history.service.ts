import { effect, Injectable, Signal, signal, untracked, WritableSignal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";

import { ICalculatedMetrics, IHeartRate, SessionState } from "../common.interfaces";
import { getMetricValues, IMetricSample } from "../utils/metric-history";

import { MetricsService } from "./metrics.service";
import { SessionManagerService } from "./session-manager.service";

/**
 * Keeps the metrics of the current session, one sample per second while it is running. It lives as long as
 * the app, so graphs survive leaving the dashboard and rotating the device. The samples of a finished session
 * stay until the next one starts.
 */
@Injectable({
    providedIn: "root",
})
export class MetricHistoryService {
    readonly samples: Signal<ReadonlyArray<IMetricSample>>;

    private readonly _samples: WritableSignal<ReadonlyArray<IMetricSample>> = signal<
        ReadonlyArray<IMetricSample>
    >([]);
    private readonly metrics: Signal<ICalculatedMetrics | undefined>;
    private readonly heartRate: Signal<IHeartRate | undefined>;
    private previousState: SessionState = "stopped";

    constructor(
        private sessionManager: SessionManagerService,
        private metricsService: MetricsService,
    ) {
        this.samples = this._samples.asReadonly();
        this.metrics = toSignal(this.sessionManager.sessionMetrics$, { initialValue: undefined });
        this.heartRate = toSignal(this.metricsService.heartRateData$, { initialValue: undefined });

        // the session updates its elapsed time once per second while it is running
        effect((): void => {
            const state = this.sessionManager.sessionState();
            const time = this.sessionManager.elapsedTime();

            untracked((): void => this.update(state, time));
        });
    }

    private update(state: SessionState, time: number): void {
        const isNewSession = state === "running" && this.previousState === "stopped";
        this.previousState = state;

        if (state !== "running") {
            return;
        }

        const samples = isNewSession ? [] : this._samples();

        if (samples.length > 0 && time <= samples[samples.length - 1].time) {
            return;
        }

        this._samples.set([...samples, { time, ...getMetricValues(this.metrics(), this.heartRate()) }]);
    }
}

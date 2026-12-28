import { signal, WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { BehaviorSubject } from "rxjs";
import { beforeEach, describe, expect, it } from "vitest";

import { createMockMetrics } from "../../app/dashboard/tiles/dashboard-tile.test.helpers";
import { ICalculatedMetrics, IHeartRate, SessionState } from "../common.interfaces";
import { IMetricSample } from "../utils/metric-history";

import { MetricHistoryService } from "./metric-history.service";
import { MetricsService } from "./metrics.service";
import { SessionManagerService } from "./session-manager.service";

describe("MetricHistoryService", (): void => {
    let service: MetricHistoryService;
    let sessionState: WritableSignal<SessionState>;
    let elapsedTime: WritableSignal<number>;
    let metrics$: BehaviorSubject<ICalculatedMetrics>;
    let heartRate$: BehaviorSubject<IHeartRate | undefined>;

    const update = (state: SessionState, time: number): void => {
        sessionState.set(state);
        elapsedTime.set(time);
        TestBed.tick();
    };
    const getTimes = (): Array<number> =>
        service.samples().map((sample: IMetricSample): number => sample.time);

    beforeEach((): void => {
        sessionState = signal<SessionState>("stopped");
        elapsedTime = signal(0);
        metrics$ = new BehaviorSubject(createMockMetrics({ speed: 4, avgStrokePower: 150 }));
        heartRate$ = new BehaviorSubject<IHeartRate | undefined>(undefined);
        TestBed.configureTestingModule({
            providers: [
                {
                    provide: SessionManagerService,
                    useValue: { sessionState, elapsedTime, sessionMetrics$: metrics$ },
                },
                { provide: MetricsService, useValue: { heartRateData$: heartRate$ } },
            ],
        });
        service = TestBed.inject(MetricHistoryService);
        TestBed.tick();
    });

    it("should be empty before a session starts", (): void => {
        expect(service.samples()).toEqual([]);
    });

    it("should add one sample per second with the latest values", (): void => {
        update("running", 1);
        heartRate$.next({ heartRate: 120, contactDetected: true });
        metrics$.next(createMockMetrics({ speed: 5, avgStrokePower: 210 }));
        update("running", 2);

        expect(getTimes()).toEqual([1, 2]);
        expect(service.samples()[0]).toMatchObject({ power: 150, heartRate: undefined });
        expect(service.samples()[1]).toMatchObject({ power: 210, heartRate: 120, pace: 100 });
    });

    it("should not add samples when only the metrics change", (): void => {
        update("running", 1);
        metrics$.next(createMockMetrics({ speed: 5 }));
        TestBed.tick();

        expect(getTimes()).toEqual([1]);
    });

    it("should continue after a pause", (): void => {
        update("running", 1);
        update("paused", 1);
        update("running", 2);

        expect(getTimes()).toEqual([1, 2]);
    });

    it("should keep the finished session until the next one starts", (): void => {
        update("running", 1);
        update("running", 2);
        update("stopped", 2);

        expect(getTimes()).toEqual([1, 2]);

        update("running", 3);

        expect(getTimes()).toEqual([3]);
    });
});

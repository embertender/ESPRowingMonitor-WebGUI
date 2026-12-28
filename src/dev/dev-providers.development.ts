import {
    APP_BOOTSTRAP_LISTENER,
    ApplicationRef,
    createComponent,
    EnvironmentInjector,
    EnvironmentProviders,
    inject,
    Provider,
} from "@angular/core";

import { DataRecorderService } from "../common/services/data-recorder.service";
import { ErgMetricsService } from "../common/services/ergometer/erg-metric-data.service";
import { HeartRateService } from "../common/services/heart-rate/heart-rate.service";
import { IntervalsIcuService } from "../common/services/intervals-icu.service";

import { ReplayDataRecorderService } from "./replay-data-recorder.service";
import { ReplayErgMetricsService } from "./replay-erg-metrics.service";
import { ReplayHeartRateService } from "./replay-heart-rate.service";
import { ReplayIntervalsIcuService } from "./replay-intervals-icu.service";
import { ReplayPanelComponent } from "./replay-panel.component";

export const devProviders: Array<Provider | EnvironmentProviders> = [
    { provide: ErgMetricsService, useClass: ReplayErgMetricsService },
    { provide: HeartRateService, useClass: ReplayHeartRateService },
    { provide: DataRecorderService, useClass: ReplayDataRecorderService },
    { provide: IntervalsIcuService, useClass: ReplayIntervalsIcuService },
    {
        provide: APP_BOOTSTRAP_LISTENER,
        multi: true,
        useFactory: (): (() => void) => {
            const appRef = inject(ApplicationRef);
            const environmentInjector = inject(EnvironmentInjector);

            return (): void => {
                const panel = createComponent(ReplayPanelComponent, { environmentInjector });
                document.body.appendChild(panel.location.nativeElement);
                appRef.attachView(panel.hostView);
            };
        },
    },
];

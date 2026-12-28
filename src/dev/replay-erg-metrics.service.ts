import { inject, Injectable } from "@angular/core";
import { merge, Observable } from "rxjs";

import { IBaseMetrics, IExtendedMetrics } from "../common/common.interfaces";
import { ErgMetricsService } from "../common/services/ergometer/erg-metric-data.service";

import { SessionReplayService } from "./session-replay.service";

/** Adds the replayed messages to the ones of a connected monitor. */
@Injectable()
export class ReplayErgMetricsService extends ErgMetricsService {
    private readonly replay: SessionReplayService = inject(SessionReplayService);

    override streamMeasurement$(): Observable<IBaseMetrics> {
        return merge(super.streamMeasurement$(), this.replay.measurement$);
    }

    override streamExtended$(): Observable<IExtendedMetrics> {
        return merge(super.streamExtended$(), this.replay.extended$);
    }

    override streamHandleForces$(): Observable<Array<number>> {
        return merge(super.streamHandleForces$(), this.replay.handleForces$);
    }
}

import { inject, Injectable } from "@angular/core";
import { merge, Observable } from "rxjs";

import { IHeartRate } from "../common/common.interfaces";
import { HeartRateService } from "../common/services/heart-rate/heart-rate.service";

import { SessionReplayService } from "./session-replay.service";

/** Adds the replayed heart rate to the one of a connected monitor. */
@Injectable()
export class ReplayHeartRateService extends HeartRateService {
    private readonly replay: SessionReplayService = inject(SessionReplayService);

    override streamHeartRate$(): Observable<IHeartRate | undefined> {
        return merge(super.streamHeartRate$(), this.replay.heartRate$);
    }
}

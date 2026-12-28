import { inject, Injectable } from "@angular/core";

import { IIntervalsIcuConfig } from "../common/common.interfaces";
import { DataRecorderService } from "../common/services/data-recorder.service";
import { IntervalsIcuService } from "../common/services/intervals-icu.service";

import { ReplayDataRecorderService } from "./replay-data-recorder.service";

/** Never uploads a replayed session, even when auto upload is on. */
@Injectable()
export class ReplayIntervalsIcuService extends IntervalsIcuService {
    private readonly recorder: DataRecorderService = inject(DataRecorderService);

    override async uploadSession(sessionId: number, config?: IIntervalsIcuConfig): Promise<boolean> {
        if ((this.recorder as ReplayDataRecorderService).isReplayed(sessionId)) {
            return false;
        }

        return super.uploadSession(sessionId, config);
    }
}

import { inject, Injectable } from "@angular/core";

import { ISessionData } from "../common/common.interfaces";
import { DataRecorderService } from "../common/services/data-recorder.service";

import { SessionReplayService } from "./session-replay.service";

/** Keeps replayed sessions out of the logbook. */
@Injectable()
export class ReplayDataRecorderService extends DataRecorderService {
    private readonly replay: SessionReplayService = inject(SessionReplayService);
    private readonly replayedSessionIds: Set<number> = new Set<number>();

    isReplayed(sessionId: number): boolean {
        return this.replayedSessionIds.has(sessionId);
    }

    override addSessionData(rowingData: ISessionData): Promise<void> {
        return this.isReplaySession() ? Promise.resolve() : super.addSessionData(rowingData);
    }

    override addLap(...args: Parameters<DataRecorderService["addLap"]>): Promise<number> {
        return this.isReplaySession() ? Promise.resolve(0) : super.addLap(...args);
    }

    override saveSessionWorkout(
        ...args: Parameters<DataRecorderService["saveSessionWorkout"]>
    ): Promise<number> {
        return this.isReplaySession() ? Promise.resolve(0) : super.saveSessionWorkout(...args);
    }

    override async reset(connectedDeviceName?: string): Promise<void> {
        const reset = super.reset(this.replay.isPlaying() ? undefined : connectedDeviceName);
        // the new session id is set synchronously, so mark it before the first row arrives
        this.isReplaySession();

        await reset;
    }

    /** A session counts as replayed from the first replayed message until the session ends. */
    private isReplaySession(): boolean {
        if (this.replay.isPlaying()) {
            this.replayedSessionIds.add(this.currentSessionId);
        }

        return this.isReplayed(this.currentSessionId);
    }
}

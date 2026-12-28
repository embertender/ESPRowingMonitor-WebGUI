import { Injectable, Signal, signal, WritableSignal } from "@angular/core";
import {
    concat,
    concatMap,
    defer,
    delay,
    from,
    Observable,
    of,
    repeat,
    Subject,
    Subscription,
    tap,
    timer,
} from "rxjs";

import { IBaseMetrics, IExtendedMetrics, IHeartRate } from "../common/common.interfaces";

import { buildReplayFrames, IReplayFrame, IReplaySession } from "./session-replay";

/** Time without strokes between two rounds; the monitor also repeats its last message when rowing stops. */
const PAUSE_BETWEEN_ROUNDS = 5000;

/** Plays a recorded session in real time, again and again, until it is stopped. */
@Injectable({ providedIn: "root" })
export class SessionReplayService {
    readonly isPlaying: Signal<boolean>;

    readonly measurement$: Observable<IBaseMetrics>;
    readonly extended$: Observable<IExtendedMetrics>;
    readonly handleForces$: Observable<Array<number>>;
    readonly heartRate$: Observable<IHeartRate | undefined>;

    private readonly _isPlaying: WritableSignal<boolean> = signal(false);
    private readonly measurement: Subject<IBaseMetrics> = new Subject<IBaseMetrics>();
    private readonly extended: Subject<IExtendedMetrics> = new Subject<IExtendedMetrics>();
    private readonly handleForces: Subject<Array<number>> = new Subject<Array<number>>();
    private readonly heartRate: Subject<IHeartRate | undefined> = new Subject<IHeartRate | undefined>();

    private lastMeasurement: IBaseMetrics = { revTime: 0, distance: 0, strokeTime: 0, strokeCount: 0 };
    private playback: Subscription | undefined;

    constructor() {
        this.isPlaying = this._isPlaying.asReadonly();
        this.measurement$ = this.measurement.asObservable();
        this.extended$ = this.extended.asObservable();
        this.handleForces$ = this.handleForces.asObservable();
        this.heartRate$ = this.heartRate.asObservable();
    }

    play(session: IReplaySession): void {
        this.playback?.unsubscribe();
        this._isPlaying.set(true);
        // speed and stroke rate are differences, so the first stroke needs a message to compare with
        this.measurement.next(this.lastMeasurement);
        this.playback = defer((): Observable<unknown> => this.playRound$(session))
            .pipe(repeat())
            .subscribe();
    }

    stop(): void {
        if (!this._isPlaying()) {
            return;
        }

        this.playback?.unsubscribe();
        this.measurement.next(this.lastMeasurement);
        this.heartRate.next(undefined);
        this._isPlaying.set(false);
    }

    private playRound$(session: IReplaySession): Observable<unknown> {
        const frames = buildReplayFrames(session, this.lastMeasurement);
        const round$ = from(frames).pipe(
            concatMap((frame: IReplayFrame, index: number): Observable<IReplayFrame> =>
                of(frame).pipe(delay(frame.at - (frames[index - 1]?.at ?? 0))),
            ),
            tap({
                next: (frame: IReplayFrame): void => this.send(frame),
                complete: (): void => this.measurement.next(this.lastMeasurement),
            }),
        );

        return concat(round$, timer(PAUSE_BETWEEN_ROUNDS));
    }

    private send(frame: IReplayFrame): void {
        this.heartRate.next(frame.heartRate);

        if (frame.measurement === undefined) {
            return;
        }

        // the measurement goes last: the session only updates when distance, strokes or speed change
        this.extended.next(frame.extended!);
        this.handleForces.next(frame.handleForces!);
        this.lastMeasurement = frame.measurement;
        this.measurement.next(frame.measurement);
    }
}

import { Injectable, Signal } from "@angular/core";
import { toObservable, toSignal } from "@angular/core/rxjs-interop";
import { liveQuery } from "dexie";
import { catchError, distinctUntilChanged, from, map, Observable, of, switchMap } from "rxjs";

import { SessionState } from "../common.interfaces";
import { appDB } from "../utils/app-database";
import { getPlannedSteps, getSignatureSteps, getWorkoutSignature } from "../utils/workout";
import {
    getWorkoutResult,
    hasStartedWork,
    IRaceSession,
    IWorkoutResult,
    toSamples,
} from "../utils/workout-race";
import { ISessionWorkoutEntity, IWorkout } from "../workout.interfaces";

import { DataRecorderService } from "./data-recorder.service";
import { SessionManagerService } from "./session-manager.service";

/** Stored workouts and the recorded sessions they were rowed in. */
@Injectable({
    providedIn: "root",
})
export class WorkoutsService {
    /** Newest first; undefined until they are loaded. */
    readonly workouts: Signal<ReadonlyArray<IWorkout> | undefined> = toSignal(
        WorkoutsService.watch$((): Promise<Array<IWorkout>> => appDB.workouts.reverse().toArray()),
    );

    /** Only finished sessions: the running one changes every second. */
    private readonly sessions: Signal<ReadonlyArray<ISessionWorkoutEntity>> = toSignal(
        toObservable(this.sessionManager.sessionState).pipe(
            map((state: SessionState): boolean => state === "stopped"),
            distinctUntilChanged(),
            switchMap((isStopped: boolean): Observable<Array<ISessionWorkoutEntity>> =>
                WorkoutsService.watch$((): Promise<Array<ISessionWorkoutEntity>> =>
                    WorkoutsService.getRowedSessions(
                        isStopped ? undefined : this.dataRecorder.currentSessionId,
                    ),
                ),
            ),
        ),
        { initialValue: [] },
    );

    constructor(
        private sessionManager: SessionManagerService,
        private dataRecorder: DataRecorderService,
    ) {}

    save(workout: IWorkout): Promise<number> {
        return appDB.workouts.put(workout);
    }

    delete(workoutId: number): Promise<void> {
        return appDB.workouts.delete(workoutId);
    }

    /** Finished sessions with the same steps and times that can be raced, newest first. */
    getPreviousSessions(workout: IWorkout): Array<ISessionWorkoutEntity> {
        const signature = getWorkoutSignature(workout.items);
        const steps = getPlannedSteps(workout.items);

        return this.sessions().filter(
            (session: ISessionWorkoutEntity): boolean =>
                session.workoutId === workout.id &&
                session.signature === signature &&
                hasStartedWork(steps, session.timings),
        );
    }

    async loadRaceSession(session: ISessionWorkoutEntity): Promise<IRaceSession> {
        const rows = await appDB.sessionData.where({ sessionId: session.sessionId }).toArray();

        return { sessionId: session.sessionId, timings: session.timings, samples: toSamples(rows) };
    }

    async loadResult(session: ISessionWorkoutEntity): Promise<IWorkoutResult> {
        const { timings, samples }: IRaceSession = await this.loadRaceSession(session);

        return getWorkoutResult(getSignatureSteps(session.signature), timings, samples);
    }

    /** Like the logbook, leaves out sessions without recorded rowing: steps can start without any stroke. */
    private static async getRowedSessions(
        runningId: number | undefined,
    ): Promise<Array<ISessionWorkoutEntity>> {
        const sessions = (await appDB.sessionWorkouts.reverse().toArray()).filter(
            (session: ISessionWorkoutEntity): boolean => session.sessionId !== runningId,
        );
        const rows = await Promise.all(
            sessions.map(({ sessionId }: ISessionWorkoutEntity): Promise<number> =>
                appDB.sessionData.where({ sessionId }).limit(1).count(),
            ),
        );

        return sessions.filter((_: ISessionWorkoutEntity, index: number): boolean => rows[index] > 0);
    }

    private static watch$<T>(query: () => Promise<Array<T>>): Observable<Array<T>> {
        return from(liveQuery(query)).pipe(
            catchError((error: unknown): Observable<Array<T>> => {
                console.error("Failed to load workouts:", error);

                return of([]);
            }),
        );
    }
}

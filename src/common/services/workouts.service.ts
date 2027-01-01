import { Injectable, Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { liveQuery } from "dexie";
import { catchError, from, Observable, of } from "rxjs";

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

    private readonly sessions: Signal<ReadonlyArray<ISessionWorkoutEntity>> = toSignal(
        WorkoutsService.watch$((): Promise<Array<ISessionWorkoutEntity>> =>
            appDB.sessionWorkouts.reverse().toArray(),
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
        const runningId =
            this.sessionManager.sessionState() === "stopped" ? undefined : this.dataRecorder.currentSessionId;

        return this.sessions().filter(
            (session: ISessionWorkoutEntity): boolean =>
                session.workoutId === workout.id &&
                session.signature === signature &&
                session.sessionId !== runningId &&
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

    private static watch$<T>(query: () => Promise<Array<T>>): Observable<Array<T>> {
        return from(liveQuery(query)).pipe(
            catchError((error: unknown): Observable<Array<T>> => {
                console.error("Failed to load workouts:", error);

                return of([]);
            }),
        );
    }
}

import { IBaseMetrics, IExtendedMetrics, IHeartRate, ISessionData } from "../common/common.interfaces";

type ReplayRecord = Omit<
    ISessionData,
    "handleForces" | "peakForce" | "peakForcePositionNorm" | "driveLength"
>;

/** The parts of an exported `session.json` that the replay needs. */
export interface IReplaySession {
    records: Array<ReplayRecord>;
    handleForces: Record<string, { handleForces: Array<number> }>;
}

/** Everything the rower or the heart rate monitor sent at one moment of the recording. */
export interface IReplayFrame {
    /** Milliseconds since the start of the recording. */
    at: number;
    measurement?: IBaseMetrics;
    extended?: IExtendedMetrics;
    handleForces?: Array<number>;
    heartRate?: IHeartRate;
}

const MICROSECONDS = 1e6;

export const parseReplaySession = (json: string): IReplaySession => {
    const parsed = JSON.parse(json) as Partial<IReplaySession> | null;

    if (!Array.isArray(parsed?.records) || parsed.records.length === 0) {
        throw new Error("This file has no session records. Choose a session.json exported from the logbook.");
    }

    return { records: parsed.records, handleForces: parsed.handleForces ?? {} };
};

/**
 * Turns a recorded session back into the messages the monitor sent. The recording has one row per second but
 * the monitor sends one measurement per stroke, so only rows with a new distance or stroke count become one.
 * The revolution and stroke times are derived from the recorded speed and stroke rate, which makes
 * `MetricsService` calculate the recorded values again.
 *
 * @param offset last measurement already sent, so counters keep growing when a recording is played repeatedly
 */
export const buildReplayFrames = (session: IReplaySession, offset: IBaseMetrics): Array<IReplayFrame> => {
    const start = session.records[0].elapsedTime;
    let previous: IBaseMetrics = offset;
    let previousRecord: Pick<ReplayRecord, "distance" | "strokeCount"> = { distance: 0, strokeCount: 0 };

    return session.records.map((record: ReplayRecord): IReplayFrame => {
        const frame: IReplayFrame = {
            at: Math.max(0, record.elapsedTime - start) * 1000,
            heartRate: record.heartRate,
        };
        const distance = record.distance - previousRecord.distance;
        const strokes = record.strokeCount - previousRecord.strokeCount;

        if (distance === 0 && strokes === 0) {
            return frame;
        }

        previousRecord = record;
        previous = {
            distance: previous.distance + distance,
            strokeCount: previous.strokeCount + strokes,
            revTime:
                previous.revTime + (record.speed > 0 ? (distance / 100 / record.speed) * MICROSECONDS : 0),
            strokeTime:
                previous.strokeTime +
                (record.strokeRate > 0 ? ((strokes * 60) / record.strokeRate) * MICROSECONDS : 0),
        };

        return {
            ...frame,
            measurement: previous,
            extended: {
                avgStrokePower: record.avgStrokePower,
                dragFactor: record.dragFactor,
                driveDuration: record.driveDuration * MICROSECONDS,
                recoveryDuration: record.recoveryDuration * MICROSECONDS,
            },
            handleForces: session.handleForces[record.strokeCount]?.handleForces ?? [],
        };
    });
};

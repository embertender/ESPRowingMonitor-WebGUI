import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, Signal, signal, WritableSignal } from "@angular/core";
import { MatSnackBar } from "@angular/material/snack-bar";
import { liveQuery } from "dexie";
import { firstValueFrom, from, Observable } from "rxjs";
import { map } from "rxjs/operators";

import { IIntervalsIcuConfig, ITrainingConfig } from "../common.interfaces";
import { ISessionUploadEntity } from "../database.interfaces";
import { appDB } from "../utils/app-database";
import { getSportConfig } from "../utils/fit-file/fit-file.utils";
import { withDelay } from "../utils/utility.functions";

import { ConfigManagerService } from "./config-manager.service";
import { DataRecorderService } from "./data-recorder.service";

export interface BulkUploadResult {
    uploaded: number;
    failed: number;
    cancelled: boolean;
}

/** The fields of a sport settings group that the import reads. */
interface ISportSettings {
    types?: Array<string> | null;
    ftp?: number | null;
    indoor_ftp?: number | null;
    /** Upper limits in % of FTP; the last one is a placeholder for "no limit". */
    power_zones?: Array<number> | null;
    max_hr?: number | null;
    /** Upper limits in bpm; the last one is the maximum heart rate. */
    hr_zones?: Array<number> | null;
}

/** Values found for a sport; undefined where the user has not set them in Intervals.icu. */
export interface IImportedTraining extends Partial<
    Pick<ITrainingConfig, "maxHeartRate" | "heartRateZoneLimits" | "ftp" | "powerZoneLimits">
> {
    sport: string;
}

/** Sports to take the zones from, best match first. */
const ZONE_SPORTS: ReadonlyArray<string> = ["Rowing", "VirtualRow", "Other"];

@Injectable({ providedIn: "root" })
export class IntervalsIcuService {
    private static readonly BASE_URL: string = "https://intervals.icu/api/v1";

    readonly isUploading: Signal<boolean>;

    private _isUploading: WritableSignal<boolean> = signal(false);
    private _abortController: AbortController = new AbortController();

    constructor(
        private http: HttpClient,
        private dataRecorder: DataRecorderService,
        private configManager: ConfigManagerService,
        private snackBar: MatSnackBar,
    ) {
        this.isUploading = this._isUploading.asReadonly();
    }

    getUploadedSessionIds$(): Observable<Array<number>> {
        return from(
            liveQuery((): Promise<Array<ISessionUploadEntity>> => appDB.sessionUploads.toArray()),
        ).pipe(
            map((uploads: Array<ISessionUploadEntity>): Array<number> =>
                uploads.map((upload: ISessionUploadEntity): number => upload.sessionId),
            ),
        );
    }

    async runBulkUpload(
        resetTracking: boolean,
        onProgress?: (uploaded: number, failed: number, total: number) => void,
    ): Promise<BulkUploadResult> {
        if (this._isUploading()) {
            return { uploaded: 0, failed: 0, cancelled: false };
        }

        this._abortController = new AbortController();

        try {
            this._isUploading.set(true);

            if (resetTracking) {
                await appDB.sessionUploads.clear();
            }

            const { intervalsIcu }: { intervalsIcu: IIntervalsIcuConfig } =
                this.configManager.getGroup("general");

            const allSessionIds = (await appDB.sessionData
                .orderBy("sessionId")
                .uniqueKeys()) as Array<number>;

            const uploadedIds = new Set(
                (await appDB.sessionUploads.toArray()).map(
                    (upload: ISessionUploadEntity): number => upload.sessionId,
                ),
            );

            const toUpload = allSessionIds.filter((id: number): boolean => !uploadedIds.has(id));

            let uploaded = 0;
            let failed = 0;

            for (const sessionId of toUpload) {
                if (this._abortController.signal.aborted) {
                    return { uploaded, failed, cancelled: true };
                }

                (await this.uploadSession(sessionId, intervalsIcu)) ? uploaded++ : failed++;

                onProgress?.(uploaded, failed, toUpload.length);

                if (!this._abortController.signal.aborted) {
                    await withDelay(300);
                }
            }

            return { uploaded, failed, cancelled: this._abortController.signal.aborted };
        } finally {
            this._isUploading.set(false);
        }
    }

    cancelBulkUpload(): void {
        this._abortController.abort();
    }

    async uploadSession(sessionId: number, config?: IIntervalsIcuConfig): Promise<boolean> {
        const { apiKey, athleteId }: IIntervalsIcuConfig =
            config ?? this.configManager.getGroup("general").intervalsIcu;

        const connectedDevice = await appDB.connectedDevice.get(sessionId);
        const { sport }: { sport: string } = getSportConfig(connectedDevice?.deviceName);
        const activityType = sport.toFirstUpperCase();

        try {
            const fitBlob = await this.dataRecorder.generateFitFile(sessionId);
            await firstValueFrom(
                this.buildUploadRequest(athleteId, apiKey, fitBlob, sessionId, activityType),
            );

            await appDB.sessionUploads.put({ sessionId, uploadedAt: Date.now() });

            return true;
        } catch (error: unknown) {
            if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
                this.snackBar.open("Invalid Intervals.icu API key", "Dismiss");
            }

            return false;
        }
    }

    /**
     * Reads maximum heart rate, FTP and zones of the rowing sport from Intervals.icu.
     *
     * @throws Error with a message for the user when the settings cannot be read
     */
    async importTraining({
        apiKey,
        athleteId,
    }: Pick<IIntervalsIcuConfig, "apiKey" | "athleteId">): Promise<IImportedTraining> {
        const allSettings = await this.fetchSportSettings(athleteId, apiKey);

        for (const sport of ZONE_SPORTS) {
            const settings = allSettings.find(
                (candidate: ISportSettings): boolean => candidate.types?.includes(sport) === true,
            );

            if (settings !== undefined) {
                return {
                    sport,
                    maxHeartRate: settings.max_hr || undefined,
                    heartRateZoneLimits: IntervalsIcuService.toZoneLimits(settings.hr_zones),
                    ftp: settings.indoor_ftp || settings.ftp || undefined,
                    powerZoneLimits: IntervalsIcuService.toZoneLimits(settings.power_zones),
                };
            }
        }

        throw new Error("Intervals.icu has no sport settings for rowing.");
    }

    private async fetchSportSettings(athleteId: string, apiKey: string): Promise<Array<ISportSettings>> {
        const url = `${IntervalsIcuService.BASE_URL}/athlete/${athleteId || "0"}/sport-settings`;

        try {
            return await firstValueFrom(
                this.http.get<Array<ISportSettings>>(url, {
                    headers: { Authorization: `Basic ${btoa("API_KEY:" + apiKey)}` },
                }),
            );
        } catch (error: unknown) {
            const isKeyRejected =
                error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);

            throw new Error(
                isKeyRejected ? "Invalid Intervals.icu API key" : "Intervals.icu could not be reached.",
                { cause: error },
            );
        }
    }

    private buildUploadRequest(
        athleteId: string,
        apiKey: string,
        fitData: Blob,
        sessionId: number,
        activityType: string,
    ): Observable<unknown> {
        const url = `${IntervalsIcuService.BASE_URL}/athlete/${athleteId || "0"}/activities`;

        const formData = new FormData();
        formData.append("file", fitData, `session-${sessionId}.fit`);
        formData.append("external_id", String(sessionId));
        formData.append("type", activityType);
        formData.append("trainer", "1");
        formData.append("indoor", "1");

        return this.http.post<unknown>(url, formData, {
            headers: { Authorization: `Basic ${btoa("API_KEY:" + apiKey)}` },
        });
    }

    /** The last zone is open in this app, so its upper limit is dropped. */
    private static toZoneLimits(upperLimits: Array<number> | null | undefined): Array<number> | undefined {
        return upperLimits && upperLimits.length > 1 ? upperLimits.slice(0, -1) : undefined;
    }
}

import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IExportRecord, IExportSession, IMetricsEntity } from "../database.interfaces";
import { appDB } from "../utils/app-database";

import { DataRecorderService } from "./data-recorder.service";

describe("DataRecorderService total work export", (): void => {
    const sessionId = 1700000000000;
    let service: DataRecorderService;
    let createdBlobs: Array<Blob>;

    const createRow = (second: number, strokeCount: number, avgStrokePower: number): IMetricsEntity => ({
        sessionId,
        timeStamp: sessionId + second * 1000,
        avgStrokePower,
        distance: second * 400,
        distPerStroke: 8,
        dragFactor: 110,
        driveDuration: 0.8,
        recoveryDuration: 1.2,
        speed: 4.2,
        strokeCount,
        strokeRate: 24,
        elapsedTime: second,
    });

    const exportTotalWork = async (rows: Array<IMetricsEntity>): Promise<Array<number>> => {
        await appDB.sessionData.bulkAdd(rows);
        await service.exportSessionToJson(sessionId);

        const exportData = JSON.parse(await createdBlobs[0].text()) as IExportSession;

        return exportData.records.map((record: IExportRecord): number => record.totalWork);
    };

    beforeEach(async (): Promise<void> => {
        createdBlobs = [];
        vi.spyOn(document, "createElement").mockReturnValue({
            href: "",
            download: "",
            click: vi.fn(),
        } as unknown as HTMLAnchorElement);
        vi.spyOn(window.URL, "createObjectURL").mockImplementation((blob: Blob | MediaSource): string => {
            createdBlobs.push(blob as Blob);

            return "blob:test-url";
        });
        vi.spyOn(window.URL, "revokeObjectURL").mockImplementation((): void => undefined);
        Object.defineProperty(navigator, "canShare", {
            value: undefined,
            writable: true,
            configurable: true,
        });

        TestBed.configureTestingModule({ providers: [DataRecorderService] });
        service = TestBed.inject(DataRecorderService);
        await appDB.sessionData.clear();
    });

    afterEach(async (): Promise<void> => {
        vi.restoreAllMocks();
        await appDB.sessionData.clear();
    });

    it("should count the work of a stroke once when it is recorded in several rows", async (): Promise<void> => {
        const totalWork = await exportTotalWork([
            createRow(1, 1, 150),
            createRow(2, 1, 150),
            createRow(3, 2, 200),
            createRow(4, 2, 200),
        ]);

        // stroke 1: 150 W * 2 s, stroke 2: 200 W * 2 s
        expect(totalWork).toEqual([300, 300, 700, 700]);
    });

    it("should not count work for rows recorded before the first stroke", async (): Promise<void> => {
        const totalWork = await exportTotalWork([createRow(1, 0, 150), createRow(2, 1, 150)]);

        expect(totalWork).toEqual([0, 300]);
    });
});

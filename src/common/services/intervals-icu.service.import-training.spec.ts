import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { MatSnackBar } from "@angular/material/snack-bar";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfigManagerService } from "./config-manager.service";
import { DataRecorderService } from "./data-recorder.service";
import { IImportedTraining, IntervalsIcuService } from "./intervals-icu.service";

describe("IntervalsIcuService importTraining method", (): void => {
    let service: IntervalsIcuService;
    let httpTesting: HttpTestingController;

    const url = "https://intervals.icu/api/v1/athlete/i1/sport-settings";
    const importWith = (settings: unknown): Promise<IImportedTraining> => {
        const result = service.importTraining({ apiKey: "key", athleteId: "i1" });
        httpTesting.expectOne(url).flush(settings as Array<object>);

        return result;
    };

    beforeEach((): void => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClientTesting(),
                { provide: DataRecorderService, useValue: {} },
                { provide: ConfigManagerService, useValue: {} },
                { provide: MatSnackBar, useValue: { open: vi.fn() } },
            ],
        });
        service = TestBed.inject(IntervalsIcuService);
        httpTesting = TestBed.inject(HttpTestingController);
    });

    afterEach((): void => {
        httpTesting.verify();
    });

    it("should take the rowing settings and drop the limit of the open last zone", async (): Promise<void> => {
        const imported = await importWith([
            { types: ["Ride", "VirtualRide"], ftp: 280, max_hr: 185 },
            {
                types: ["Rowing", "VirtualRow"],
                ftp: 200,
                indoor_ftp: 205,
                power_zones: [55, 75, 90, 105, 120, 150, 999],
                max_hr: 192,
                hr_zones: [147, 156, 165, 174, 192],
            },
        ]);

        expect(imported).toEqual({
            sport: "Rowing",
            maxHeartRate: 192,
            heartRateZoneLimits: [147, 156, 165, 174],
            ftp: 205,
            powerZoneLimits: [55, 75, 90, 105, 120, 150],
        });
    });

    it("should fall back to the settings for other sports and report missing values", async (): Promise<void> => {
        const imported = await importWith([
            { types: ["Ride"], ftp: 280 },
            { types: ["Other"], ftp: null, max_hr: 190, hr_zones: null },
        ]);

        expect(imported).toEqual({
            sport: "Other",
            maxHeartRate: 190,
            heartRateZoneLimits: undefined,
            ftp: undefined,
            powerZoneLimits: undefined,
        });
    });

    it("should not use the zones of an unrelated sport", async (): Promise<void> => {
        await expect(importWith([{ types: ["Ride"], ftp: 280 }])).rejects.toThrow(
            "no sport settings for rowing",
        );
    });

    it("should authenticate and use the athlete of the key when no id is set", async (): Promise<void> => {
        const result = service.importTraining({ apiKey: "key", athleteId: "" });
        const request = httpTesting.expectOne("https://intervals.icu/api/v1/athlete/0/sport-settings");
        request.flush([{ types: ["Rowing"] }]);
        await result;

        expect(request.request.method).toBe("GET");
        expect(request.request.headers.get("Authorization")).toBe(`Basic ${btoa("API_KEY:key")}`);
    });

    it.each([
        [401, "Invalid Intervals.icu API key"],
        [403, "Invalid Intervals.icu API key"],
        [500, "Intervals.icu could not be reached."],
    ])("should explain status %i", async (status: number, message: string): Promise<void> => {
        const result = service.importTraining({ apiKey: "key", athleteId: "i1" });
        httpTesting.expectOne(url).flush(null, { status, statusText: "Error" });

        await expect(result).rejects.toThrow(message);
    });
});

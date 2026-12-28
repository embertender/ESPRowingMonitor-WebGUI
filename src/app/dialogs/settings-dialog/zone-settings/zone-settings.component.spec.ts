import { ComponentFixture, TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, Mock, vi } from "vitest";

import { Config, ITrainingConfig } from "../../../../common/common.interfaces";
import { ConfigManagerService } from "../../../../common/services/config-manager.service";
import { IntervalsIcuService } from "../../../../common/services/intervals-icu.service";

import { ZoneSettingsComponent } from "./zone-settings.component";

describe("ZoneSettingsComponent", (): void => {
    let component: ZoneSettingsComponent;
    let fixture: ComponentFixture<ZoneSettingsComponent>;
    let importTraining: Mock;
    let training: ITrainingConfig;
    let apiKey: string;

    const create = async (overrides: Partial<ITrainingConfig> = {}): Promise<void> => {
        training = { ...new Config().general.training, ...overrides };
        fixture = TestBed.createComponent(ZoneSettingsComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput("readCredentials", (): { apiKey: string; athleteId: string } => ({
            apiKey,
            athleteId: "i1",
        }));
        fixture.detectChanges();
        await fixture.whenStable();
    };

    beforeEach((): void => {
        apiKey = "key";
        importTraining = vi.fn();
        TestBed.configureTestingModule({
            imports: [ZoneSettingsComponent],
            providers: [
                {
                    provide: ConfigManagerService,
                    useValue: {
                        getConfig: (): Config => {
                            const config = new Config();
                            config.general.training = training;

                            return config;
                        },
                    },
                },
                { provide: IntervalsIcuService, useValue: { importTraining } },
            ],
        });
    });

    it("should return the stored values unchanged", async (): Promise<void> => {
        await create({ maxHeartRate: 190, heartRateZoneLimits: [120, 150], ftp: 210, importedAt: 5 });

        expect(component.getTrainingConfig()).toEqual(training);
        expect(component.getForm().dirty).toBe(false);
    });

    describe("default heart rate zones", (): void => {
        it("should follow the maximum heart rate while no zones are set", async (): Promise<void> => {
            await create();

            component.settingsForm.controls.maxHeartRate.setValue(200);
            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([120, 140, 160, 180]);

            component.settingsForm.controls.maxHeartRate.setValue(190);
            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([114, 133, 152, 171]);
        });

        it("should still follow it after the dialog was reopened", async (): Promise<void> => {
            await create({ maxHeartRate: 200, heartRateZoneLimits: [120, 140, 160, 180] });

            component.settingsForm.controls.maxHeartRate.setValue(190);

            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([114, 133, 152, 171]);
        });

        it("should never replace zones the user has set", async (): Promise<void> => {
            await create({ maxHeartRate: 200, heartRateZoneLimits: [110, 150] });

            component.settingsForm.controls.maxHeartRate.setValue(190);

            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([110, 150]);
        });
    });

    describe("number of zones", (): void => {
        it("should add, remove and reset zones", async (): Promise<void> => {
            await create({ maxHeartRate: 200, heartRateZoneLimits: [120, 150] });

            component.addZone("heartRate");
            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([120, 150, 160]);

            component.removeZone("heartRate");
            component.removeZone("heartRate");
            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([120]);

            component.resetZones("heartRate");
            component.resetZones("power");
            expect(component.getTrainingConfig().heartRateZoneLimits).toHaveLength(4);
            expect(component.getTrainingConfig().powerZoneLimits).toHaveLength(6);
            expect(component.getForm().dirty).toBe(true);
        });

        it("should keep a new heart rate zone below the maximum", async (): Promise<void> => {
            await create({ maxHeartRate: 200, heartRateZoneLimits: [120, 194] });

            component.addZone("heartRate");

            expect(component.getTrainingConfig().heartRateZoneLimits).toEqual([120, 194, 197]);
            expect(component.getForm().valid).toBe(true);
        });
    });

    describe("validation", (): void => {
        it("should reject limits that do not increase", async (): Promise<void> => {
            await create({ heartRateZoneLimits: [120, 150] });

            component.settingsForm.controls.heartRateZoneLimits.at(1).setValue(110);
            fixture.detectChanges();

            expect(component.getForm().valid).toBe(false);
            expect(fixture.nativeElement.querySelector(".error").textContent).toContain(
                "above the one before",
            );
        });

        it("should reject limits above the maximum heart rate", async (): Promise<void> => {
            await create({ maxHeartRate: 200, heartRateZoneLimits: [120, 190] });

            component.settingsForm.controls.maxHeartRate.setValue(180);

            expect(component.settingsForm.controls.heartRateZoneLimits.hasError("aboveMaximum")).toBe(true);
        });
    });

    describe("import", (): void => {
        it("should fill the form, mark it as changed and wait for Save", async (): Promise<void> => {
            await create();
            const validity = vi.fn();
            component.isFormValidChange.subscribe(validity);
            importTraining.mockResolvedValue({
                sport: "Rowing",
                maxHeartRate: 192,
                heartRateZoneLimits: [147, 156, 165, 174, 179, 184],
                ftp: 205,
                powerZoneLimits: [55, 75, 90],
            });

            await component.importZones();

            expect(importTraining).toHaveBeenCalledWith({ apiKey: "key", athleteId: "i1" });
            expect(component.getTrainingConfig()).toMatchObject({
                maxHeartRate: 192,
                heartRateZoneLimits: [147, 156, 165, 174, 179, 184],
                ftp: 205,
                powerZoneLimits: [55, 75, 90],
            });
            expect(component.importedAt()).toBeGreaterThan(0);
            expect(component.getForm().dirty).toBe(true);
            expect(validity).toHaveBeenLastCalledWith(true);
            expect(component.importMessage()).toContain("Press Save");
        });

        it("should keep values that Intervals.icu does not have and say so", async (): Promise<void> => {
            await create({ maxHeartRate: 190, heartRateZoneLimits: [120, 150], ftp: 180 });
            importTraining.mockResolvedValue({ sport: "Rowing", maxHeartRate: 192 });

            await component.importZones();

            expect(component.getTrainingConfig()).toMatchObject({
                maxHeartRate: 192,
                heartRateZoneLimits: [120, 150],
                ftp: 180,
            });
            expect(component.importMessage()).toContain("unchanged: heart rate zones, FTP, power zones");
        });

        it("should ask for the API key first", async (): Promise<void> => {
            apiKey = "";
            await create();

            await component.importZones();

            expect(importTraining).not.toHaveBeenCalled();
            expect(component.importMessage()).toContain("API key");
        });

        it("should show why an import failed and change nothing", async (): Promise<void> => {
            await create({ maxHeartRate: 190 });
            importTraining.mockRejectedValue(new Error("Invalid Intervals.icu API key"));

            await component.importZones();

            expect(component.importMessage()).toBe("Invalid Intervals.icu API key");
            expect(component.getTrainingConfig()).toEqual(training);
            expect(component.isImporting()).toBe(false);
        });
    });
});

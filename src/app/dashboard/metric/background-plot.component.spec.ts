import { ComponentFixture, TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { Config, IDisplayConfig } from "../../../common/common.interfaces";
import { IMetricSample } from "../../../common/utils/metric-history";
import { createMockMetrics } from "../tiles/dashboard-tile.test.helpers";
import { DriveRatioTileComponent } from "../tiles/drive-ratio-tile.component";

describe("background plot of a tile", (): void => {
    let fixture: ComponentFixture<DriveRatioTileComponent>;

    const samples = [1, 2, 3].map((time: number): IMetricSample => ({
        time,
        power: 100,
        heartRate: 120,
        pace: 120,
        strokeRate: 24,
        driveRatio: 1.5 + time / 10,
        distPerStroke: 10,
    }));
    const createDisplay = (isEnabled: boolean): IDisplayConfig => {
        const display = new Config().display;

        return { ...display, backgroundPlots: { ...display.backgroundPlots, driveRatio: isEnabled } };
    };
    const render = async (history: Array<IMetricSample>, isEnabled: boolean): Promise<Element | null> => {
        fixture.componentRef.setInput("history", history);
        fixture.componentRef.setInput("displayConfig", createDisplay(isEnabled));
        await fixture.whenStable();
        fixture.detectChanges();

        return fixture.nativeElement.querySelector("app-background-plot");
    };

    beforeEach((): void => {
        fixture = TestBed.createComponent(DriveRatioTileComponent);
        fixture.componentRef.setInput("label", "Drive : Recovery");
        fixture.componentRef.setInput(
            "rowingData",
            createMockMetrics({ driveDuration: 1, recoveryDuration: 1.8 }),
        );
    });

    it("should show recovery per second of drive as the value", async (): Promise<void> => {
        await render([], false);

        expect(fixture.nativeElement.querySelector(".number").textContent.trim()).toBe("1:1.8");
    });

    it("should show a placeholder before the first complete stroke", async (): Promise<void> => {
        fixture.componentRef.setInput("rowingData", createMockMetrics());
        await render([], false);

        expect(fixture.nativeElement.querySelector(".number").textContent.trim()).toBe("--");
    });

    it("should only draw a plot when it is turned on", async (): Promise<void> => {
        expect(await render(samples, false)).toBeNull();

        const plot = await render(samples, true);

        expect(plot?.querySelector(".line")?.getAttribute("d")).toMatch(/^M/);
        expect(plot?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    });

    it("should not draw a plot before there is history", async (): Promise<void> => {
        expect(await render([], true)).toBeNull();
    });
});

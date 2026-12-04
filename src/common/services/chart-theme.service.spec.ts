import { provideZonelessChangeDetection, signal, WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Chart } from "chart.js";
import { afterEach, beforeEach, describe, expect, it, Mock, vi } from "vitest";

import { ChartThemeService } from "./chart-theme.service";
import { IChartThemeColors, ThemeService } from "./theme.service";

describe("ChartThemeService", (): void => {
    const lightColors: IChartThemeColors = {
        text: "rgb(25, 28, 32)",
        mutedText: "rgb(67, 71, 78)",
        grid: "rgb(195, 199, 207)",
        primary: "rgb(0, 99, 155)",
        primaryFill: "rgba(0, 99, 155, 0.5)",
    };
    const darkColors: IChartThemeColors = {
        text: "rgb(226, 226, 233)",
        mutedText: "rgb(195, 199, 207)",
        grid: "rgb(67, 71, 78)",
        primary: "rgb(151, 203, 255)",
        primaryFill: "rgba(151, 203, 255, 0.5)",
    };
    const fakeChartId = "chart-theme-service-spec";

    let chartColors: WritableSignal<IChartThemeColors>;
    let chartUpdateSpy: Mock;
    let originalColor: typeof Chart.defaults.color;
    let originalBorderColor: typeof Chart.defaults.borderColor;
    let originalFontFamily: typeof Chart.defaults.font.family;

    beforeEach((): void => {
        originalColor = Chart.defaults.color;
        originalBorderColor = Chart.defaults.borderColor;
        originalFontFamily = Chart.defaults.font.family;
        chartColors = signal(lightColors);
        chartUpdateSpy = vi.fn();
        (Chart.instances as Record<string, unknown>)[fakeChartId] = { update: chartUpdateSpy };

        TestBed.configureTestingModule({
            providers: [
                provideZonelessChangeDetection(),
                { provide: ThemeService, useValue: { chartColors, isDarkMode: signal(false) } },
            ],
        });
    });

    afterEach((): void => {
        delete (Chart.instances as Record<string, unknown>)[fakeChartId];
        Chart.defaults.color = originalColor;
        Chart.defaults.borderColor = originalBorderColor;
        Chart.defaults.font.family = originalFontFamily;
        document.body.style.removeProperty("font-family");
    });

    it("should use the app font family for chart text", (): void => {
        document.body.style.fontFamily = '"Test Font", sans-serif';

        TestBed.inject(ChartThemeService);

        expect(Chart.defaults.font.family).toBe('"Test Font", sans-serif');
    });

    it("should apply the current theme colors to the Chart.js defaults on creation", (): void => {
        TestBed.inject(ChartThemeService);

        expect(Chart.defaults.color).toBe(lightColors.mutedText);
        expect(Chart.defaults.borderColor).toBe(lightColors.grid);
    });

    it("should update the defaults and redraw live charts when the theme changes", (): void => {
        TestBed.inject(ChartThemeService);
        TestBed.tick();
        chartUpdateSpy.mockClear();

        chartColors.set(darkColors);
        TestBed.tick();

        expect(Chart.defaults.color).toBe(darkColors.mutedText);
        expect(Chart.defaults.borderColor).toBe(darkColors.grid);
        expect(chartUpdateSpy).toHaveBeenCalledExactlyOnceWith("none");
    });

    it("should not redraw charts when the colors did not change", (): void => {
        TestBed.inject(ChartThemeService);
        TestBed.tick();
        chartUpdateSpy.mockClear();

        chartColors.set({ ...lightColors });
        TestBed.tick();

        expect(chartUpdateSpy).not.toHaveBeenCalled();
    });
});

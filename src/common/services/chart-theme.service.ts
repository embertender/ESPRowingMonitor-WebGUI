import { DOCUMENT } from "@angular/common";
import { effect, inject, Injectable } from "@angular/core";
import { Chart } from "chart.js";

import { IChartThemeColors, ThemeService } from "./theme.service";

/**
 * Pushes the app font and the current theme colors into the Chart.js global defaults and redraws every
 * live chart when they change. Inject it in components that render charts: it lives in its own service so
 * Chart.js is only loaded together with those (lazy) components.
 */
@Injectable({
    providedIn: "root",
})
export class ChartThemeService {
    // inject() instead of an @Inject() parameter decorator: tools/tsconfig.json compiles this file without
    // experimentalDecorators (via common.interfaces -> dashboard tiles), where parameter decorators are invalid
    private readonly document: Document = inject(DOCUMENT);

    constructor(private themeService: ThemeService) {
        this.applyFontFamily();

        effect((): void => {
            this.applyChartColors(this.themeService.chartColors());
        });

        // apply synchronously so charts created before the effect first runs start with the right colors
        this.applyChartColors(this.themeService.chartColors());
    }

    private applyChartColors(colors: IChartThemeColors): void {
        if (Chart.defaults.color === colors.mutedText && Chart.defaults.borderColor === colors.grid) {
            return;
        }

        Chart.defaults.color = colors.mutedText;
        Chart.defaults.borderColor = colors.grid;
        this.redrawCharts();
    }

    private applyFontFamily(): void {
        const body = this.document.body as HTMLElement | null;
        const fontFamily = body === null ? "" : getComputedStyle(body).fontFamily;

        if (fontFamily === "") {
            return;
        }

        Chart.defaults.font.family = fontFamily;
        // canvas text drawn before the web font finished loading uses a fallback font until the next redraw
        void this.document.fonts?.ready.then((): void => {
            this.redrawCharts();
        });
    }

    private redrawCharts(): void {
        Object.values(Chart.instances).forEach((chart: Chart): void => {
            chart.update("none");
        });
    }
}

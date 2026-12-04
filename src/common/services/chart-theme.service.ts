import { effect, Injectable } from "@angular/core";
import { Chart } from "chart.js";

import { IChartThemeColors, ThemeService } from "./theme.service";

/**
 * Pushes the current theme colors into the Chart.js global defaults and redraws every live chart
 * when the theme changes. Inject it in components that render charts: it lives in its own service so
 * Chart.js is only loaded together with those (lazy) components.
 */
@Injectable({
    providedIn: "root",
})
export class ChartThemeService {
    constructor(private themeService: ThemeService) {
        effect((): void => {
            this.applyChartDefaults(this.themeService.chartColors());
        });

        // apply synchronously so charts created before the effect first runs start with the right colors
        this.applyChartDefaults(this.themeService.chartColors());
    }

    private applyChartDefaults(colors: IChartThemeColors): void {
        if (Chart.defaults.color === colors.mutedText && Chart.defaults.borderColor === colors.grid) {
            return;
        }

        Chart.defaults.color = colors.mutedText;
        Chart.defaults.borderColor = colors.grid;
        Object.values(Chart.instances).forEach((chart: Chart): void => {
            chart.update("none");
        });
    }
}

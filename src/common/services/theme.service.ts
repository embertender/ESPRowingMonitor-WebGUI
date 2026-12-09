import { MediaMatcher } from "@angular/cdk/layout";
import { DOCUMENT } from "@angular/common";
import { inject, Injectable, signal, Signal, WritableSignal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { combineLatest, distinctUntilChanged, fromEvent, map, Observable, startWith } from "rxjs";

import { Config, ThemeMode } from "../common.interfaces";

import { ConfigManagerService } from "./config-manager.service";

export interface IChartThemeColors {
    /** Emphasised text such as chart titles and value labels. */
    text: string;
    /** Secondary text such as axis ticks; used as the Chart.js default color. */
    mutedText: string;
    grid: string;
    primary: string;
    primaryFill: string;
}

/**
 * Turns an `rgb(r, g, b)` / `rgba(r, g, b, a)` string into `rgba(r, g, b, alpha)`.
 */
export const withAlpha = (rgb: string, alpha: number): string => {
    const channels = rgb.match(/[\d.]+/g)?.slice(0, 3);

    return channels?.length === 3 ? `rgba(${channels.join(", ")}, ${alpha})` : rgb;
};

const PREFERS_DARK_QUERY = "(prefers-color-scheme: dark)";

// fallbacks mirror the light/dark system roles of the palettes in theme.scss
const FALLBACK_LIGHT_COLORS: IChartThemeColors = {
    text: "rgb(23, 29, 25)",
    mutedText: "rgb(62, 73, 65)",
    grid: "rgb(189, 202, 191)",
    primary: "rgb(0, 109, 68)",
    primaryFill: "rgba(0, 109, 68, 0.5)",
};

const FALLBACK_DARK_COLORS: IChartThemeColors = {
    text: "rgb(223, 228, 221)",
    mutedText: "rgb(189, 202, 191)",
    grid: "rgb(62, 73, 65)",
    primary: "rgb(118, 218, 163)",
    primaryFill: "rgba(118, 218, 163, 0.5)",
};

/**
 * Applies the light / dark color scheme selected in the display settings.
 *
 * The Material theme is emitted with `light-dark()` tokens, so switching the `color-scheme`
 * of the root element is enough to restyle every component. Canvas based charts cannot read
 * CSS variables, so the resolved token colors are exposed via `chartColors` (applied to
 * Chart.js by `ChartThemeService`, which is kept separate so Chart.js stays out of the
 * initial bundle).
 */
@Injectable({
    providedIn: "root",
})
export class ThemeService {
    readonly isDarkMode: Signal<boolean>;
    readonly chartColors: Signal<IChartThemeColors>;

    private readonly _isDarkMode: WritableSignal<boolean> = signal(false);
    private readonly _chartColors: WritableSignal<IChartThemeColors> = signal(FALLBACK_LIGHT_COLORS);
    // inject() instead of an @Inject() parameter decorator: tools/tsconfig.json compiles this file without
    // experimentalDecorators (via common.interfaces -> dashboard tiles), where parameter decorators are invalid
    private readonly document: Document = inject(DOCUMENT);

    constructor(
        private configManager: ConfigManagerService,
        private mediaMatcher: MediaMatcher,
    ) {
        this.isDarkMode = this._isDarkMode.asReadonly();
        this.chartColors = this._chartColors.asReadonly();

        const themeMode$ = this.configManager.configChanged$.pipe(
            map((config: Config): ThemeMode => config.display.general.theme),
            distinctUntilChanged(),
        );

        combineLatest([themeMode$, this.prefersDarkScheme$()])
            .pipe(
                map(
                    ([mode, prefersDark]: [ThemeMode, boolean]): boolean =>
                        mode === "dark" || (mode === "system" && prefersDark),
                ),
                distinctUntilChanged(),
                takeUntilDestroyed(),
            )
            .subscribe((isDark: boolean): void => {
                this.applyColorScheme(isDark);
            });
    }

    private applyColorScheme(isDark: boolean): void {
        this.document.documentElement.style.colorScheme = isDark ? "dark" : "light";
        this._isDarkMode.set(isDark);

        this._chartColors.set(this.resolveChartColors(isDark));

        const toolbarColor = this.resolveCssColor("--app-toolbar-background");
        if (toolbarColor !== undefined) {
            // index.html has one tag per OS scheme for before boot; the user's choice may differ from the OS
            this.document.querySelectorAll('meta[name="theme-color"]').forEach((meta: Element): void => {
                meta.setAttribute("content", toolbarColor);
            });
        }
    }

    private prefersDarkScheme$(): Observable<boolean> {
        const query = this.mediaMatcher.matchMedia(PREFERS_DARK_QUERY);

        return fromEvent<MediaQueryListEvent>(query, "change").pipe(
            map((event: MediaQueryListEvent): boolean => event.matches),
            startWith(query.matches),
        );
    }

    private resolveChartColors(isDark: boolean): IChartThemeColors {
        const fallback = isDark ? FALLBACK_DARK_COLORS : FALLBACK_LIGHT_COLORS;
        const primary = this.resolveCssColor("--mat-sys-primary") ?? fallback.primary;

        return {
            text: this.resolveCssColor("--mat-sys-on-surface") ?? fallback.text,
            mutedText: this.resolveCssColor("--mat-sys-on-surface-variant") ?? fallback.mutedText,
            grid: this.resolveCssColor("--mat-sys-outline-variant") ?? fallback.grid,
            primary,
            primaryFill: withAlpha(primary, 0.5),
        };
    }

    /**
     * Resolves a CSS color custom property (e.g. a `light-dark()` based theme token) to a concrete
     * `rgb()` value by letting the browser compute it on a hidden probe element. Returns undefined
     * when the property is not defined (e.g. styles not loaded) so callers can fall back.
     */
    private resolveCssColor(customProperty: `--${string}`): string | undefined {
        const body = this.document.body as HTMLElement | null;
        const root = this.document.documentElement;
        if (body === null || getComputedStyle(root).getPropertyValue(customProperty).trim() === "") {
            return undefined;
        }

        const probe = this.document.createElement("span");
        probe.style.display = "none";
        probe.style.color = `var(${customProperty})`;
        body.appendChild(probe);
        const resolved = getComputedStyle(probe).color;
        probe.remove();

        return /^rgba?\(/.test(resolved) ? resolved : undefined;
    }
}

import { MediaMatcher } from "@angular/cdk/layout";
import { provideZonelessChangeDetection } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { BehaviorSubject } from "rxjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Config, ThemeMode } from "../common.interfaces";

import { ConfigManagerService } from "./config-manager.service";
import { ThemeService, withAlpha } from "./theme.service";

class FakeMediaQueryList extends EventTarget {
    constructor(public matches: boolean) {
        super();
    }

    setMatches(matches: boolean): void {
        this.matches = matches;
        const event = new Event("change") as Event & { matches: boolean };
        Object.defineProperty(event, "matches", { value: matches });
        this.dispatchEvent(event);
    }
}

describe("ThemeService", (): void => {
    let configSubject: BehaviorSubject<Config>;
    let prefersDarkQuery: FakeMediaQueryList;
    let themeColorMeta: HTMLMetaElement;

    const createConfig = (theme: ThemeMode): Config => {
        const config = new Config();
        config.display.general.theme = theme;

        return config;
    };

    const createService = (theme: ThemeMode, prefersDark: boolean): ThemeService => {
        configSubject = new BehaviorSubject<Config>(createConfig(theme));
        prefersDarkQuery = new FakeMediaQueryList(prefersDark);

        TestBed.configureTestingModule({
            providers: [
                provideZonelessChangeDetection(),
                {
                    provide: ConfigManagerService,
                    useValue: { configChanged$: configSubject.asObservable() },
                },
                {
                    provide: MediaMatcher,
                    useValue: {
                        matchMedia: (): MediaQueryList => prefersDarkQuery as unknown as MediaQueryList,
                    },
                },
            ],
        });

        return TestBed.inject(ThemeService);
    };

    const rootColorScheme = (): string => document.documentElement.style.colorScheme;

    beforeEach((): void => {
        themeColorMeta = document.createElement("meta");
        themeColorMeta.name = "theme-color";
        themeColorMeta.content = "initial";
        document.head.appendChild(themeColorMeta);
    });

    afterEach((): void => {
        themeColorMeta.remove();
        document.documentElement.style.removeProperty("color-scheme");
        document.documentElement.style.removeProperty("--app-toolbar-background");
        document.documentElement.style.removeProperty("--mat-sys-primary");
    });

    describe("when theme is system", (): void => {
        it("should apply the light scheme when the device prefers light", (): void => {
            const service = createService("system", false);

            expect(rootColorScheme()).toBe("light");
            expect(service.isDarkMode()).toBe(false);
        });

        it("should apply the dark scheme when the device prefers dark", (): void => {
            const service = createService("system", true);

            expect(rootColorScheme()).toBe("dark");
            expect(service.isDarkMode()).toBe(true);
        });

        it("should follow device preference changes", (): void => {
            const service = createService("system", false);

            prefersDarkQuery.setMatches(true);

            expect(rootColorScheme()).toBe("dark");
            expect(service.isDarkMode()).toBe(true);

            prefersDarkQuery.setMatches(false);

            expect(rootColorScheme()).toBe("light");
            expect(service.isDarkMode()).toBe(false);
        });
    });

    describe("when theme is explicit", (): void => {
        it("should apply dark even when the device prefers light", (): void => {
            const service = createService("dark", false);

            expect(rootColorScheme()).toBe("dark");
            expect(service.isDarkMode()).toBe(true);
        });

        it("should apply light even when the device prefers dark", (): void => {
            const service = createService("light", true);

            expect(rootColorScheme()).toBe("light");
            expect(service.isDarkMode()).toBe(false);
        });

        it("should ignore device preference changes", (): void => {
            const service = createService("light", false);

            prefersDarkQuery.setMatches(true);

            expect(rootColorScheme()).toBe("light");
            expect(service.isDarkMode()).toBe(false);
        });
    });

    describe("when the theme setting changes", (): void => {
        it("should switch the applied scheme", (): void => {
            const service = createService("light", false);

            configSubject.next(createConfig("dark"));

            expect(rootColorScheme()).toBe("dark");
            expect(service.isDarkMode()).toBe(true);

            configSubject.next(createConfig("system"));

            expect(rootColorScheme()).toBe("light");
            expect(service.isDarkMode()).toBe(false);
        });
    });

    describe("chartColors", (): void => {
        it("should provide different colors for light and dark schemes", (): void => {
            const service = createService("light", false);
            const lightColors = service.chartColors();

            configSubject.next(createConfig("dark"));

            expect(service.chartColors()).not.toEqual(lightColors);
        });

        it("should derive the fill from the primary color with transparency", (): void => {
            const service = createService("dark", false);
            const colors = service.chartColors();

            expect(colors.primaryFill).toBe(withAlpha(colors.primary, 0.5));
        });

        it("should resolve the primary color from the theme token when it is defined", (): void => {
            document.documentElement.style.setProperty("--mat-sys-primary", "rgb(10, 20, 30)");

            const service = createService("light", false);

            expect(service.chartColors().primary).toBe("rgb(10, 20, 30)");
            expect(service.chartColors().primaryFill).toBe("rgba(10, 20, 30, 0.5)");
        });

        it("should only contain concrete rgb colors usable by canvas", (): void => {
            const service = createService("dark", false);

            Object.values(service.chartColors()).forEach((value: string): void => {
                expect(value).toMatch(/^rgba?\(/);
            });
        });
    });

    describe("theme-color meta tag", (): void => {
        it("should be set to the resolved toolbar background color", (): void => {
            document.documentElement.style.setProperty("--app-toolbar-background", "rgb(1, 2, 3)");

            createService("light", false);

            expect(themeColorMeta.content).toBe("rgb(1, 2, 3)");
        });

        it("should update every theme-color tag, including the per-scheme ones from index.html", (): void => {
            const darkSchemeMeta = document.createElement("meta");
            darkSchemeMeta.name = "theme-color";
            darkSchemeMeta.media = "(prefers-color-scheme: dark)";
            darkSchemeMeta.content = "initial";
            document.head.appendChild(darkSchemeMeta);
            document.documentElement.style.setProperty("--app-toolbar-background", "rgb(4, 5, 6)");

            createService("light", false);

            expect(themeColorMeta.content).toBe("rgb(4, 5, 6)");
            expect(darkSchemeMeta.content).toBe("rgb(4, 5, 6)");
            darkSchemeMeta.remove();
        });
    });
});

describe("withAlpha", (): void => {
    it("should convert an rgb color to rgba with the given alpha", (): void => {
        expect(withAlpha("rgb(0, 99, 155)", 0.5)).toBe("rgba(0, 99, 155, 0.5)");
    });

    it("should replace an existing alpha channel", (): void => {
        expect(withAlpha("rgba(0, 99, 155, 0.2)", 0.5)).toBe("rgba(0, 99, 155, 0.5)");
    });

    it("should return the input unchanged when it cannot be parsed", (): void => {
        expect(withAlpha("transparent", 0.5)).toBe("transparent");
    });
});

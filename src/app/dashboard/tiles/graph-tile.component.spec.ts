import { ComponentFixture, TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, Mock, vi } from "vitest";

import {
    Config,
    IDisplayConfig,
    IDisplayGraphConfig,
    ITrainingConfig,
} from "../../../common/common.interfaces";
import { ConfigManagerService } from "../../../common/services/config-manager.service";
import { IMetricSample } from "../../../common/utils/metric-history";

import { createMockMetrics } from "./dashboard-tile.test.helpers";
import { GraphTileComponent } from "./graph-tile.component";

describe("GraphTileComponent", (): void => {
    let component: GraphTileComponent;
    let fixture: ComponentFixture<GraphTileComponent>;
    let setGroup: Mock;
    let element: HTMLElement;

    const training: ITrainingConfig = {
        ...new Config().general.training,
        maxHeartRate: 200,
        heartRateZoneLimits: [120, 140, 160, 180],
        ftp: 200,
    };
    const history = Array.from({ length: 120 }, (_: unknown, time: number): IMetricSample => ({
        time,
        power: 150 + (time % 10),
        heartRate: 130 + time / 4,
        pace: 120,
        strokeRate: 24,
        driveRatio: 1.8,
        distPerStroke: 10,
    }));

    const createDisplay = (
        graph: Partial<IDisplayGraphConfig>,
        unitSystem: "metric" | "imperial" = "metric",
    ): IDisplayConfig => {
        const display = new Config().display;

        return {
            ...display,
            general: { ...display.general, unitSystem },
            graph: { ...display.graph, ...graph },
        };
    };
    const render = async (graph: Partial<IDisplayGraphConfig>): Promise<void> => {
        fixture.componentRef.setInput("displayConfig", createDisplay(graph));
        await fixture.whenStable();
        fixture.detectChanges();
    };
    const text = (selector: string): Array<string> =>
        [...element.querySelectorAll(selector)].map((node: Element): string =>
            (node.textContent ?? "").replace(/\s+/g, " ").trim(),
        );

    beforeEach((): void => {
        setGroup = vi.fn();
        TestBed.configureTestingModule({
            imports: [GraphTileComponent],
            providers: [
                {
                    provide: ConfigManagerService,
                    useValue: { getGroup: (): IDisplayConfig => component.displayConfig(), setGroup },
                },
            ],
        });
        fixture = TestBed.createComponent(GraphTileComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        fixture.componentRef.setInput("label", "Graph");
        fixture.componentRef.setInput("icon", "monitoring");
        fixture.componentRef.setInput(
            "rowingData",
            createMockMetrics({ speed: 4, avgStrokePower: 155, strokeRate: 24, distPerStroke: 10 }),
        );
        fixture.componentRef.setInput("heartRateData", { heartRate: 174, contactDetected: true });
        fixture.componentRef.setInput("displayConfig", createDisplay({}));
        fixture.componentRef.setInput("training", training);
        fixture.componentRef.setInput("history", history);
    });

    it("should be called Graph and name every strip when it shows several metrics", async (): Promise<void> => {
        await render({ metrics: ["power", "heartRate"] });

        expect(text(".title")).toEqual(["Graph"]);
        expect(text(".name")).toEqual(["Power", "Heart Rate"]);
    });

    it.each([
        ["Power", { metrics: ["power"] }],
        ["Power Zones", { metrics: ["power"], powerStyle: "zones" }],
        ["Heart Rate Zones", { metrics: ["heartRate"], heartRateStyle: "zones" }],
    ] as Array<[string, Partial<IDisplayGraphConfig>]>)(
        "should be named %s when that is the only metric",
        async (title: string, graph: Partial<IDisplayGraphConfig>): Promise<void> => {
            await render(graph);

            expect(text(".title")).toEqual([title]);
            expect(text(".name")).toEqual([]);
        },
    );

    it("should show the current values with zone and percentage", async (): Promise<void> => {
        await render({ metrics: ["heartRate"], heartRateStyle: "zones" });

        expect(text(".value")).toEqual(["174 bpm"]);
        expect(text(".note")).toEqual(["Z4 · 87%"]);
    });

    it("should draw equally tall zones, label their limits and emphasize the current one", async (): Promise<void> => {
        await render({ metrics: ["heartRate"], heartRateStyle: "zones" });

        const zones = [...element.querySelectorAll<HTMLElement>(".zone")];

        expect(new Set(zones.map((zone: HTMLElement): string => zone.style.height))).toEqual(
            new Set(["20%"]),
        );
        expect(text(".zone-name")).toEqual(["Z1", "Z2", "Z3", "Z4", "Z5"]);
        expect(text(".zone.current")).toEqual(["Z4"]);
        expect(text(".tick-label")).toEqual(["120", "140", "160", "180"]);
    });

    it("should fall back to a line while no zones are set", async (): Promise<void> => {
        fixture.componentRef.setInput("training", new Config().general.training);
        await render({ metrics: ["heartRate"], heartRateStyle: "zones" });

        expect(text(".title")).toEqual(["Heart Rate"]);
        expect(element.querySelectorAll(".zone").length).toBe(0);
        expect(element.querySelector("path")?.getAttribute("d")).toMatch(/^M/);
    });

    it("should show placeholders without data", async (): Promise<void> => {
        fixture.componentRef.setInput("history", []);
        fixture.componentRef.setInput("heartRateData", undefined);
        await render({ metrics: ["heartRate"] });

        expect(text(".value")).toEqual(["-- bpm"]);
        expect(element.querySelector("path")?.getAttribute("d")).toBe("");
    });

    it("should convert the stroke distance to feet", async (): Promise<void> => {
        await render({ metrics: ["distPerStroke"] });
        expect(text(".value")).toEqual(["10.0 m/stk"]);

        fixture.componentRef.setInput(
            "displayConfig",
            createDisplay({ metrics: ["distPerStroke"] }, "imperial"),
        );
        await fixture.whenStable();
        fixture.detectChanges();

        expect(text(".value")).toEqual(["32.8 ft/stk"]);
    });

    it("should store the other time range on click and keep the rest of the settings", async (): Promise<void> => {
        await render({ metrics: ["pace"], range: "all" });

        element.querySelector<HTMLButtonElement>(".range")?.click();

        expect(setGroup).toHaveBeenCalledWith("display", {
            graph: { metrics: ["pace"], heartRateStyle: "line", powerStyle: "line", range: "recent" },
        });
    });
});

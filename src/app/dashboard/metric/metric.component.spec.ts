import { HarnessLoader } from "@angular/cdk/testing";
import { TestbedHarnessEnvironment } from "@angular/cdk/testing/testbed";
import { provideZonelessChangeDetection } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { MatCardHarness } from "@angular/material/card/testing";
import { MatIconHarness } from "@angular/material/icon/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { estimateTextWidthEm, MetricComponent, UNIT_GAP_EM, UNIT_SCALE } from "./metric.component";

describe("estimateTextWidthEm", (): void => {
    it("should return 0 for an empty string", (): void => {
        expect(estimateTextWidthEm("")).toBe(0);
    });

    it("should give every digit the same (tabular) width", (): void => {
        expect(estimateTextWidthEm("111")).toBeCloseTo(estimateTextWidthEm("888"));
    });

    it("should size separators narrower than digits", (): void => {
        expect(estimateTextWidthEm(":")).toBeLessThan(estimateTextWidthEm("0"));
        expect(estimateTextWidthEm(".")).toBeLessThan(estimateTextWidthEm("0"));
        expect(estimateTextWidthEm(",")).toBeLessThan(estimateTextWidthEm("0"));
    });

    it("should size percent and uppercase letters wider than digits", (): void => {
        expect(estimateTextWidthEm("%")).toBeGreaterThan(estimateTextWidthEm("0"));
        expect(estimateTextWidthEm("W")).toBeGreaterThan(estimateTextWidthEm("0"));
    });

    it("should add up the widths of all characters", (): void => {
        expect(estimateTextWidthEm("1:23.4")).toBeCloseTo(
            4 * estimateTextWidthEm("0") + estimateTextWidthEm(":") + estimateTextWidthEm("."),
        );
    });
});

describe("MetricComponent", (): void => {
    let component: MetricComponent;
    let fixture: ComponentFixture<MetricComponent>;
    let loader: HarnessLoader;

    const setInputs = async (inputs: Record<string, unknown>): Promise<void> => {
        Object.entries(inputs).forEach(([name, value]: [string, unknown]): void => {
            fixture.componentRef.setInput(name, value);
        });
        await fixture.whenStable();
    };

    const query = (selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);

    beforeEach(async (): Promise<void> => {
        await TestBed.configureTestingModule({
            imports: [MetricComponent],
            providers: [provideZonelessChangeDetection()],
        }).compileComponents();

        fixture = TestBed.createComponent(MetricComponent);
        component = fixture.componentInstance;
        loader = TestbedHarnessEnvironment.loader(fixture);
    });

    describe("as part of component creation", (): void => {
        it("should create the component", (): void => {
            expect(component).toBeTruthy();
        });

        it("should leave optional inputs undefined", (): void => {
            expect(component.icon()).toBeUndefined();
            expect(component.title()).toBeUndefined();
            expect(component.unit()).toBeUndefined();
        });
    });

    describe("card", (): void => {
        it("should render a filled mat-card", async (): Promise<void> => {
            await setInputs({ value: "1" });

            const card = await loader.getHarness(MatCardHarness);

            expect(card).toBeTruthy();
            expect(query("mat-card")?.getAttribute("appearance")).toBe("filled");
        });

        it("should project content into the card", async (): Promise<void> => {
            await setInputs({ value: "1" });

            expect(query("mat-card .metric")).toBeTruthy();
        });
    });

    describe("label", (): void => {
        it("should render both the icon and the title", async (): Promise<void> => {
            await setInputs({ icon: "speed", title: "Speed", value: "1" });

            const icon = await loader.getHarness(MatIconHarness);

            expect(await icon.getName()).toBe("speed");
            expect(query(".label .title")?.textContent?.trim()).toBe("Speed");
        });

        it("should hide the decorative icon from assistive technology", async (): Promise<void> => {
            await setInputs({ icon: "speed", title: "Speed", value: "1" });

            expect(query(".label mat-icon")?.getAttribute("aria-hidden")).toBe("true");
        });

        it("should render only the title when no icon is set", async (): Promise<void> => {
            await setInputs({ title: "Speed", value: "1" });

            expect(query(".label mat-icon")).toBeNull();
            expect(query(".label .title")?.textContent?.trim()).toBe("Speed");
        });

        it("should render only the icon when no title is set", async (): Promise<void> => {
            await setInputs({ icon: "speed", value: "1" });

            expect(query(".label mat-icon")).toBeTruthy();
            expect(query(".label .title")).toBeNull();
        });

        it("should not render an icon for an empty icon name", async (): Promise<void> => {
            await setInputs({ icon: "", title: "Speed", value: "1" });

            expect(query(".label mat-icon")).toBeNull();
        });

        it("should escape special characters in the title", async (): Promise<void> => {
            const title = "Test & Title <script>alert('xss')</script> €";
            await setInputs({ title, value: "1" });

            const titleSpan = query(".label .title");

            expect(titleSpan?.textContent?.trim()).toBe(title);
            expect(titleSpan?.innerHTML).not.toContain("<script>");
        });
    });

    describe("value", (): void => {
        it.each([
            ["string", "1:59.3", "1:59.3"],
            ["integer", 42, "42"],
            ["decimal", 42.5, "42.5"],
            ["zero", 0, "0"],
            ["negative", -42.5, "-42.5"],
        ])(
            "should render a %s value",
            async (_: string, value: string | number, text: string): Promise<void> => {
                await setInputs({ value });

                expect(query(".value .number")?.textContent?.trim()).toBe(text);
            },
        );

        it("should render the unit next to the value", async (): Promise<void> => {
            await setInputs({ value: "42", unit: "kg" });

            expect(query(".value .unit")?.textContent?.trim()).toBe("kg");
        });

        it.each([undefined, ""])(
            "should not render a unit element for unit %j",
            async (unit: string | undefined): Promise<void> => {
                await setInputs({ value: "42", unit });

                expect(query(".value .unit")).toBeNull();
            },
        );

        it("should escape special characters in the value", async (): Promise<void> => {
            await setInputs({ value: "< 0.01% & > 99%" });

            expect(query(".value .number")?.innerHTML).toContain("&lt;");
        });
    });

    describe("placeholder state", (): void => {
        it.each(["--", "-", "—"])("should mark %j as a placeholder", async (value: string): Promise<void> => {
            await setInputs({ value });

            expect(component.isPlaceholder()).toBe(true);
            expect(query(".value")?.classList).toContain("placeholder");
        });

        it.each([0, "0", "1:59.3", "--:12"])(
            "should not mark %j as a placeholder",
            async (value: string | number): Promise<void> => {
                await setInputs({ value });

                expect(component.isPlaceholder()).toBe(false);
                expect(query(".value")?.classList).not.toContain("placeholder");
            },
        );
    });

    describe("width-fit sizing", (): void => {
        const minimumWidthEm = 3 * estimateTextWidthEm("0");

        it("should size short values as at least three digits", async (): Promise<void> => {
            await setInputs({ value: "7" });

            expect(component.inlineWidthEm()).toBeCloseTo(minimumWidthEm);
            expect(component.stackedWidthEm()).toBeCloseTo(minimumWidthEm);
        });

        it("should use the estimated value width for long values", async (): Promise<void> => {
            await setInputs({ value: "12345" });

            expect(component.inlineWidthEm()).toBeCloseTo(estimateTextWidthEm("12345"));
        });

        it("should add the gap and the scaled unit width to the inline width", async (): Promise<void> => {
            await setInputs({ value: "12345", unit: "kcal" });

            expect(component.inlineWidthEm()).toBeCloseTo(
                estimateTextWidthEm("12345") + UNIT_GAP_EM + estimateTextWidthEm("kcal") * UNIT_SCALE,
            );
        });

        it("should use the wider of value and unit for the stacked width", async (): Promise<void> => {
            await setInputs({ value: "1", unit: "strokes per minute" });

            expect(component.stackedWidthEm()).toBeCloseTo(
                estimateTextWidthEm("strokes per minute") * UNIT_SCALE,
            );
        });

        it("should expose the widths as CSS custom properties on the host", async (): Promise<void> => {
            await setInputs({ value: "12345", unit: "m" });

            const style = (fixture.nativeElement as HTMLElement).style;

            expect(Number(style.getPropertyValue("--metric-inline-width"))).toBeCloseTo(
                component.inlineWidthEm(),
            );
            expect(Number(style.getPropertyValue("--metric-stacked-width"))).toBeCloseTo(
                component.stackedWidthEm(),
            );
        });

        it("should update the widths when the value grows", async (): Promise<void> => {
            await setInputs({ value: "999" });
            const before = component.inlineWidthEm();

            await setInputs({ value: "1000" });

            expect(component.inlineWidthEm()).toBeGreaterThan(before);
        });
    });
});

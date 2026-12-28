import { ComponentFixture, TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { ValueStepperComponent } from "./value-stepper.component";

describe("ValueStepperComponent", (): void => {
    let fixture: ComponentFixture<ValueStepperComponent>;
    let element: HTMLElement;
    let emitted: Array<number>;

    const render = async (inputs: Record<string, unknown>): Promise<void> => {
        Object.entries({ label: "value", ...inputs }).forEach(([name, value]: [string, unknown]): void =>
            fixture.componentRef.setInput(name, value),
        );
        await fixture.whenStable();
    };
    const type = (text: string): HTMLInputElement => {
        const field = element.querySelector("input")!;
        field.value = text;
        field.dispatchEvent(new Event("change"));

        return field;
    };

    beforeEach((): void => {
        fixture = TestBed.createComponent(ValueStepperComponent);
        element = fixture.nativeElement;
        emitted = [];
        fixture.componentInstance.valueChange.subscribe((value: number): void => {
            emitted.push(value);
        });
    });

    it.each([
        [30, 1, 35],
        [60, -1, 55],
        [60, 1, 75],
        [240, 1, 255],
        [300, -1, 285],
        [300, 1, 360],
        [270, 1, 285],
    ] as Array<[number, -1 | 1, number]>)(
        "should change a time of %i seconds in direction %i to %i",
        async (value: number, direction: -1 | 1, expected: number): Promise<void> => {
            await render({ value, isTime: true, max: 36000 });
            fixture.componentInstance.change(direction);

            expect(emitted).toEqual([expected]);
        },
    );

    it("should snap numbers to the step", async (): Promise<void> => {
        await render({ value: 203, step: 5 });
        fixture.componentInstance.change(1);
        fixture.componentInstance.change(-1);

        expect(emitted).toEqual([205, 200]);
    });

    it("should read typed values within the limits", async (): Promise<void> => {
        await render({ value: 200, min: 5, max: 1500 });
        type("212");
        type("9000");

        expect(emitted).toEqual([212, 1500]);
    });

    it("should restore the value after a typing mistake", async (): Promise<void> => {
        await render({ value: 90, isTime: true });

        expect(type("abc").value).toBe("1:30");
        expect(emitted).toEqual([]);
    });

    it("should disable the buttons at the limits", async (): Promise<void> => {
        await render({ value: 1, min: 1, max: 1 });

        expect(
            [...element.querySelectorAll("button")].every(
                (button: HTMLButtonElement): boolean => button.disabled,
            ),
        ).toBe(true);
    });
});

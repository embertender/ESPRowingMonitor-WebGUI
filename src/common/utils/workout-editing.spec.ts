import { describe, expect, it } from "vitest";

import { IWorkoutRepeat, IWorkoutStep, WorkoutItem } from "../workout.interfaces";

import {
    addRepeat,
    addStep,
    canMove,
    duplicateStep,
    findStep,
    MoveDirection,
    moveItem,
    removeItem,
    suggestName,
    updateRepeat,
    updateStep,
} from "./workout-editing";

describe("workout editing", (): void => {
    const step = (id: number, overrides: Partial<IWorkoutStep> = {}): IWorkoutStep => ({
        id,
        type: "work",
        endsBy: "time",
        duration: 240,
        note: "",
        ...overrides,
    });
    const repeat: IWorkoutRepeat = {
        id: 2,
        count: 3,
        isLastRestSkipped: true,
        steps: [step(3), step(4, { type: "rest" })],
    };
    const items: Array<WorkoutItem> = [step(1, { type: "warmUp" }), repeat, step(5, { type: "cooldown" })];

    /** Ids in their order, with the steps of a repeat block in brackets. */
    const getOrder = (list: ReadonlyArray<WorkoutItem>): string =>
        list
            .map((item: WorkoutItem): string =>
                "steps" in item
                    ? `${item.id}[${item.steps.map((inner: IWorkoutStep): number => inner.id).join(" ")}]`
                    : String(item.id),
            )
            .join(" ");

    it("should add steps after the selected one", (): void => {
        const result = addStep(items, 1, "work");

        expect(getOrder(result.items)).toBe("1 6 2[3 4] 5");
        expect(result.selectedId).toBe(6);
    });

    it("should add steps at the end without a selection", (): void => {
        expect(getOrder(addStep(items, undefined, "rest").items)).toBe("1 2[3 4] 5 6");
        expect(getOrder(addStep([], undefined, "work").items)).toBe("1");
    });

    it("should add steps into a repeat block, but not a warm-up or cooldown", (): void => {
        expect(getOrder(addStep(items, 3, "recovery").items)).toBe("1 2[3 6 4] 5");
        expect(getOrder(addStep(items, 3, "cooldown").items)).toBe("1 2[3 4] 6 5");
    });

    it("should add a repeat block after the selected block and select its work step", (): void => {
        const result = addRepeat(items, 4);

        expect(getOrder(result.items)).toBe("1 2[3 4] 6[7 8] 5");
        expect(findStep(result.items, result.selectedId)?.type).toBe("work");
    });

    it("should change steps and repeat blocks without touching the original", (): void => {
        expect(findStep(updateStep(items, 4, { duration: 30 }), 4)?.duration).toBe(30);
        expect((updateRepeat(items, 2, { count: 8 })[1] as IWorkoutRepeat).count).toBe(8);
        expect(findStep(items, 4)?.duration).toBe(240);
        expect(repeat.count).toBe(3);
    });

    it("should remove steps and select a neighbour", (): void => {
        expect(getOrder(removeItem(items, 4).items)).toBe("1 2[3] 5");
        expect(removeItem(items, 4).selectedId).toBe(3);
        expect(removeItem(items, 5).selectedId).toBe(3);
        expect(removeItem([step(1)], 1)).toEqual({ items: [], selectedId: undefined });
    });

    it("should remove a repeat block together with its last step", (): void => {
        const single: Array<WorkoutItem> = [{ ...repeat, steps: [step(3)] }, step(5)];

        expect(getOrder(removeItem(single, 3).items)).toBe("5");
        expect(getOrder(removeItem(items, 2).items)).toBe("1 5");
    });

    it("should duplicate steps right behind the original", (): void => {
        expect(getOrder(duplicateStep(items, 3).items)).toBe("1 2[3 6 4] 5");
        expect(getOrder(duplicateStep(items, 1).items)).toBe("1 6 2[3 4] 5");
    });

    it.each([
        ["within a block", 4, -1, "1 2[4 3] 5"],
        ["out of a block at its start", 3, -1, "1 3 2[4] 5"],
        ["out of a block at its end", 4, 1, "1 2[3] 4 5"],
        ["into a block from above", 1, 1, "2[1 3 4] 5"],
        ["into a block from below", 5, -1, "1 2[3 4 5]"],
        ["together with the block", 2, -1, "2[3 4] 1 5"],
        ["not beyond the start", 1, -1, "1 2[3 4] 5"],
        ["not beyond the end", 5, 1, "1 2[3 4] 5"],
    ] as Array<[string, number, MoveDirection, string]>)(
        "should move %s",
        (_: string, id: number, direction: MoveDirection, expected: string): void => {
            expect(getOrder(moveItem(items, id, direction))).toBe(expected);
        },
    );

    it.each([-1, 1] as Array<MoveDirection>)(
        "should drop a block when its only step moves out in direction %s",
        (direction: MoveDirection): void => {
            const single: Array<WorkoutItem> = [step(1), { ...repeat, steps: [step(3)] }, step(5)];

            expect(getOrder(moveItem(single, 3, direction))).toBe("1 3 5");
        },
    );

    it("should know the ends of the workout", (): void => {
        expect(canMove(items, 1, -1)).toBe(false);
        expect(canMove(items, 5, 1)).toBe(false);
        expect(canMove(items, 3, -1)).toBe(true);
        expect(canMove(items, 99, 1)).toBe(false);
    });

    it("should suggest a name from the work steps", (): void => {
        expect(suggestName(items)).toBe("3 × 4:00");
        expect(suggestName([step(1, { duration: 2400 })])).toBe("Work 40:00");
        expect(suggestName([step(1), step(2, { duration: 60 })])).toBe("2 work steps");
        expect(suggestName([step(1, { type: "recovery" })])).toBe("Workout");
    });
});

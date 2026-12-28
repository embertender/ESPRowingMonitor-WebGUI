import { IWorkout, IWorkoutRepeat, IWorkoutStep, WorkoutItem, WorkoutStepType } from "../workout.interfaces";

import { formatDuration, getPlannedSteps, isRepeat } from "./workout";

const DEFAULT_DURATIONS: Readonly<Record<WorkoutStepType, number>> = {
    warmUp: 600,
    work: 240,
    recovery: 120,
    rest: 90,
    cooldown: 300,
};
const DEFAULT_ROUNDS = 4;

/** Changed items and the step or repeat block that is selected afterwards. */
export interface IEditResult {
    readonly items: Array<WorkoutItem>;
    readonly selectedId: number | undefined;
}

export const createWorkout = (): IWorkout => ({ id: Date.now(), name: "", items: [] });

const getNextId = (items: ReadonlyArray<WorkoutItem>): number =>
    1 +
    Math.max(
        0,
        ...items.flatMap((item: WorkoutItem): Array<number> =>
            isRepeat(item)
                ? [item.id, ...item.steps.map((step: IWorkoutStep): number => step.id)]
                : [item.id],
        ),
    );

const createStep = (id: number, type: WorkoutStepType): IWorkoutStep => ({
    id,
    type,
    endsBy: "time",
    duration: DEFAULT_DURATIONS[type],
    note: "",
});

/** Position of the item, and of the step within it when it belongs to a repeat block. */
const locate = (
    items: ReadonlyArray<WorkoutItem>,
    id: number | undefined,
): { index: number; stepIndex: number } => {
    for (let index = 0; index < items.length; index++) {
        const item = items[index];
        if (item.id === id) {
            return { index, stepIndex: -1 };
        }

        const stepIndex = isRepeat(item)
            ? item.steps.findIndex((step: IWorkoutStep): boolean => step.id === id)
            : -1;
        if (stepIndex >= 0) {
            return { index, stepIndex };
        }
    }

    return { index: -1, stepIndex: -1 };
};

const insertAt = <T>(list: ReadonlyArray<T>, index: number, ...entries: Array<T>): Array<T> => [
    ...list.slice(0, index),
    ...entries,
    ...list.slice(index),
];

const removeAt = <T>(list: ReadonlyArray<T>, index: number): Array<T> =>
    list.filter((_: T, position: number): boolean => position !== index);

const swap = <T>(list: ReadonlyArray<T>, a: number, b: number): Array<T> => {
    const swapped = [...list];
    [swapped[a], swapped[b]] = [swapped[b], swapped[a]];

    return swapped;
};

const replaceSteps = (
    items: ReadonlyArray<WorkoutItem>,
    index: number,
    steps: Array<IWorkoutStep>,
): Array<WorkoutItem> =>
    // a repeat block without steps would do nothing
    steps.length === 0
        ? removeAt(items, index)
        : items.map((item: WorkoutItem, position: number): WorkoutItem =>
              position === index ? { ...(item as IWorkoutRepeat), steps } : item,
          );

export const findStep = (
    items: ReadonlyArray<WorkoutItem>,
    id: number | undefined,
): IWorkoutStep | undefined => {
    const { index, stepIndex }: { index: number; stepIndex: number } = locate(items, id);
    const item = items[index] as WorkoutItem | undefined;

    if (item === undefined) {
        return undefined;
    }

    if (isRepeat(item)) {
        return item.steps[stepIndex];
    }

    return item;
};

/** Adds a step after the selected one, or at the end. A warm-up or cooldown never goes into a repeat block. */
export const addStep = (
    items: ReadonlyArray<WorkoutItem>,
    selectedId: number | undefined,
    type: WorkoutStepType,
): IEditResult => {
    const { index, stepIndex }: { index: number; stepIndex: number } = locate(items, selectedId);
    const step = createStep(getNextId(items), type);
    const selected = items[index] as WorkoutItem | undefined;

    if (
        selected !== undefined &&
        isRepeat(selected) &&
        stepIndex >= 0 &&
        type !== "warmUp" &&
        type !== "cooldown"
    ) {
        return {
            items: replaceSteps(items, index, insertAt(selected.steps, stepIndex + 1, step)),
            selectedId: step.id,
        };
    }

    return { items: insertAt(items, index === -1 ? items.length : index + 1, step), selectedId: step.id };
};

/** Adds a block with a work step and a rest after the selected step or its block; selects the work step. */
export const addRepeat = (items: ReadonlyArray<WorkoutItem>, selectedId: number | undefined): IEditResult => {
    const { index }: { index: number } = locate(items, selectedId);
    const id = getNextId(items);
    const repeat: IWorkoutRepeat = {
        id,
        count: DEFAULT_ROUNDS,
        isLastRestSkipped: true,
        steps: [createStep(id + 1, "work"), createStep(id + 2, "rest")],
    };

    return { items: insertAt(items, index === -1 ? items.length : index + 1, repeat), selectedId: id + 1 };
};

export const updateStep = (
    items: ReadonlyArray<WorkoutItem>,
    id: number,
    change: Partial<Omit<IWorkoutStep, "id">>,
): Array<WorkoutItem> => {
    const patch = (step: IWorkoutStep): IWorkoutStep => (step.id === id ? { ...step, ...change } : step);

    return items.map((item: WorkoutItem): WorkoutItem =>
        isRepeat(item) ? { ...item, steps: item.steps.map(patch) } : patch(item),
    );
};

export const updateRepeat = (
    items: ReadonlyArray<WorkoutItem>,
    id: number,
    change: Partial<Pick<IWorkoutRepeat, "count" | "isLastRestSkipped">>,
): Array<WorkoutItem> =>
    items.map((item: WorkoutItem): WorkoutItem =>
        isRepeat(item) && item.id === id ? { ...item, ...change } : item,
    );

export const removeItem = (items: ReadonlyArray<WorkoutItem>, id: number): IEditResult => {
    const { index, stepIndex }: { index: number; stepIndex: number } = locate(items, id);

    if (index === -1) {
        return { items: [...items], selectedId: undefined };
    }

    if (stepIndex >= 0) {
        const steps = removeAt((items[index] as IWorkoutRepeat).steps, stepIndex);

        return {
            items: replaceSteps(items, index, steps),
            selectedId: steps[Math.min(stepIndex, steps.length - 1)]?.id,
        };
    }

    const remaining = removeAt(items, index);
    const neighbour = remaining[Math.min(index, remaining.length - 1)] as WorkoutItem | undefined;

    return {
        items: remaining,
        selectedId: neighbour !== undefined && isRepeat(neighbour) ? neighbour.steps[0].id : neighbour?.id,
    };
};

export const duplicateStep = (items: ReadonlyArray<WorkoutItem>, id: number): IEditResult => {
    const { index, stepIndex }: { index: number; stepIndex: number } = locate(items, id);
    const step = findStep(items, id);

    if (step === undefined) {
        return { items: [...items], selectedId: id };
    }

    const copy = { ...step, id: getNextId(items) };

    return {
        items:
            stepIndex >= 0
                ? replaceSteps(
                      items,
                      index,
                      insertAt((items[index] as IWorkoutRepeat).steps, stepIndex + 1, copy),
                  )
                : insertAt(items, index + 1, copy),
        selectedId: copy.id,
    };
};

export type MoveDirection = -1 | 1;

/** Whether the item is not yet the first or the last one of the workout. */
export const canMove = (items: ReadonlyArray<WorkoutItem>, id: number, direction: MoveDirection): boolean => {
    const { index, stepIndex }: { index: number; stepIndex: number } = locate(items, id);

    return stepIndex >= 0 || (index >= 0 && index + direction >= 0 && index + direction < items.length);
};

/** Moves an item by one place. Steps move into and out of repeat blocks on their way. */
export const moveItem = (
    items: ReadonlyArray<WorkoutItem>,
    id: number,
    direction: MoveDirection,
): Array<WorkoutItem> => {
    if (!canMove(items, id, direction)) {
        return [...items];
    }

    const { index, stepIndex }: { index: number; stepIndex: number } = locate(items, id);
    const item = items[index];

    if (stepIndex >= 0) {
        const steps = (item as IWorkoutRepeat).steps;
        const target = stepIndex + direction;

        if (target >= 0 && target < steps.length) {
            return replaceSteps(items, index, swap(steps, stepIndex, target));
        }

        // insert first: removing the last step also removes the block
        const inserted = insertAt<WorkoutItem>(items, direction === -1 ? index : index + 1, steps[stepIndex]);

        return replaceSteps(inserted, direction === -1 ? index + 1 : index, removeAt(steps, stepIndex));
    }

    const neighbour = items[index + direction];

    if (!isRepeat(item) && isRepeat(neighbour)) {
        const steps = direction === -1 ? [...neighbour.steps, item] : [item, ...neighbour.steps];

        return removeAt(replaceSteps(items, index + direction, steps), index);
    }

    return swap(items, index, index + direction);
};

/** Name for a workout that was saved without one, e.g. "8 × 4:00". */
export const suggestName = (items: ReadonlyArray<WorkoutItem>): string => {
    const steps = getPlannedSteps(items);
    const work = steps.filter((step: IWorkoutStep): boolean => step.type === "work");

    if (work.length === 0) {
        return "Workout";
    }

    const isUniform = work.every(
        (step: IWorkoutStep): boolean => step.endsBy === "time" && step.duration === work[0].duration,
    );

    if (!isUniform) {
        return `${work.length} work steps`;
    }

    return work.length === 1
        ? `Work ${formatDuration(work[0].duration)}`
        : `${work.length} × ${formatDuration(work[0].duration)}`;
};

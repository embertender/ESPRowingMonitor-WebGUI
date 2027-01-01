import { signal, WritableSignal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { MatDialogRef } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { of, Subject } from "rxjs";
import { beforeEach, describe, expect, it, Mock, vi } from "vitest";

import { Config, SessionState } from "../../../common/common.interfaces";
import { ConfigManagerService } from "../../../common/services/config-manager.service";
import { SessionManagerService } from "../../../common/services/session-manager.service";
import { WorkoutRunnerService } from "../../../common/services/workout-runner.service";
import { WorkoutsService } from "../../../common/services/workouts.service";
import {
    ISessionWorkoutEntity,
    IWorkout,
    IWorkoutRepeat,
    IWorkoutStep,
} from "../../../common/workout.interfaces";

import { WorkoutsDialogComponent } from "./workouts-dialog.component";

describe("WorkoutsDialogComponent", (): void => {
    let fixture: ComponentFixture<WorkoutsDialogComponent>;
    let element: HTMLElement;
    let workouts: WritableSignal<Array<IWorkout>>;
    let sessionState: WritableSignal<SessionState>;
    let sessions: Array<ISessionWorkoutEntity>;
    let save: Mock;
    let deleteWorkout: Mock;
    let load: Mock;
    let close: Mock;
    let openConfirm: Mock;
    let loadRaceSession: Mock;
    let confirmed$: Subject<void>;
    let keydown$: Subject<KeyboardEvent>;

    const workout: IWorkout = {
        id: 1,
        name: "4 × 4 min",
        items: [
            {
                id: 1,
                count: 4,
                isLastRestSkipped: true,
                steps: [
                    {
                        id: 2,
                        type: "work",
                        endsBy: "time",
                        duration: 240,
                        note: "",
                        target: { metric: "power", kind: "range", min: 200, max: 220 },
                    },
                    { id: 3, type: "rest", endsBy: "time", duration: 90, note: "" },
                ],
            },
        ],
    };
    const session = { sessionId: new Date(2026, 11, 21).getTime() } as ISessionWorkoutEntity;
    const older = { sessionId: new Date(2026, 11, 14).getTime() } as ISessionWorkoutEntity;

    const settle = async (): Promise<void> => {
        await fixture.whenStable();
        fixture.detectChanges();
    };
    const findButton = (name: string, root: ParentNode = element): HTMLButtonElement => {
        const button = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
            (candidate: HTMLButtonElement): boolean => {
                const icon = candidate.querySelector("mat-icon")?.textContent ?? "";
                const label = (candidate.textContent ?? "").replace(icon, "").trim();

                return candidate.getAttribute("aria-label") === name || label === name;
            },
        );
        if (button === undefined) {
            throw new Error(`There is no button "${name}"`);
        }

        return button;
    };
    const click = async (name: string, root?: ParentNode): Promise<void> => {
        findButton(name, root).click();
        await settle();
    };
    const type = async (label: string, value: string, event: "input" | "change"): Promise<void> => {
        const field = element.querySelector<HTMLInputElement>(`input[aria-label="${label}"], #${label}`)!;
        field.value = value;
        field.dispatchEvent(new Event(event));
        await settle();
    };
    const getSaved = (): IWorkout => save.mock.lastCall![0] as IWorkout;

    beforeEach(async (): Promise<void> => {
        workouts = signal([workout]);
        sessionState = signal<SessionState>("stopped");
        sessions = [];
        save = vi.fn().mockResolvedValue(1);
        deleteWorkout = vi.fn().mockResolvedValue(undefined);
        load = vi.fn();
        close = vi.fn();
        confirmed$ = new Subject<void>();
        keydown$ = new Subject<KeyboardEvent>();
        openConfirm = vi.fn().mockReturnValue({ onAction: (): Subject<void> => confirmed$ });
        loadRaceSession = vi.fn((race: ISessionWorkoutEntity): Promise<unknown> =>
            Promise.resolve({ sessionId: race.sessionId }),
        );
        const config = new Config();
        config.general.training = { ...config.general.training, ftp: 240 };

        TestBed.configureTestingModule({
            imports: [WorkoutsDialogComponent],
            providers: [
                {
                    provide: WorkoutsService,
                    useValue: {
                        workouts,
                        save,
                        delete: deleteWorkout,
                        getPreviousSessions: (): Array<ISessionWorkoutEntity> => sessions,
                        loadRaceSession,
                        loadResult: vi
                            .fn()
                            .mockResolvedValue({ power: 206, heartRate: 158, completed: 4, total: 4 }),
                    },
                },
                { provide: WorkoutRunnerService, useValue: { load } },
                { provide: SessionManagerService, useValue: { sessionState } },
                { provide: ConfigManagerService, useValue: { configChanged$: of(config) } },
                {
                    provide: MatDialogRef,
                    useValue: { close, keydownEvents: (): typeof keydown$ => keydown$ },
                },
                {
                    provide: MatSnackBar,
                    useValue: { openFromComponent: openConfirm, open: vi.fn(), dismiss: vi.fn() },
                },
            ],
        });
        fixture = TestBed.createComponent(WorkoutsDialogComponent);
        element = fixture.nativeElement;
        await settle();
    });

    describe("list", (): void => {
        it("should show every workout with its length and target", (): void => {
            expect(element.querySelector("h3")?.textContent).toBe("4 × 4 min");
            expect(element.querySelector(".duration")?.textContent).toBe("20:30");
            expect(element.querySelector(".name .soft")?.textContent).toBe("200–220 W, 1:30 rest");
            expect(element.querySelector(".none")?.textContent).toBe("Not rowed yet");
        });

        it("should explain an empty list", async (): Promise<void> => {
            workouts.set([]);
            await settle();

            expect(element.querySelector(".empty h3")?.textContent).toBe("No workouts yet");
        });

        it("should start without a race when the workout was never rowed", async (): Promise<void> => {
            await click("Start");

            expect(load).toHaveBeenCalledWith(workout, undefined);
            expect(close).toHaveBeenCalled();
        });

        it("should not start during a session", async (): Promise<void> => {
            sessionState.set("running");
            await settle();

            expect(findButton("Start").disabled).toBe(true);
        });

        it("should delete only after a confirmation", async (): Promise<void> => {
            await click("More for 4 × 4 min");
            await click("Delete", document);
            expect(deleteWorkout).not.toHaveBeenCalled();

            confirmed$.next();
            expect(deleteWorkout).toHaveBeenCalledWith(1);
        });
    });

    describe("race", (): void => {
        beforeEach(async (): Promise<void> => {
            sessions = [session, older];
            workouts.set([{ ...workout }]);
            await settle();
        });

        const choose = async (index: number): Promise<void> => {
            element.querySelector<HTMLButtonElement>(".trigger")!.click();
            await settle();
            document.querySelectorAll<HTMLButtonElement>(".race-menu button")[index].click();
            await settle();
        };

        it("should race the last session unless told otherwise", async (): Promise<void> => {
            expect(element.querySelector(".trigger")?.textContent).toContain("Last, 21 Dec");

            await click("Start");
            expect(load).toHaveBeenCalledWith(expect.anything(), { sessionId: session.sessionId });
        });

        it("should list the results of earlier sessions", async (): Promise<void> => {
            element.querySelector<HTMLButtonElement>(".trigger")!.click();
            await settle();
            await settle();

            const option = document.querySelector(".race-menu button")?.textContent;
            expect(option).toContain("206 W · 158 bpm");
            expect(option).toContain("4 of 4 intervals");
        });

        it("should race the chosen session", async (): Promise<void> => {
            await choose(1);
            expect(element.querySelector(".trigger")?.textContent).toContain("14 Dec");

            await click("Start");
            expect(load).toHaveBeenCalledWith(expect.anything(), { sessionId: older.sessionId });
        });

        it("should start without a race when that was chosen", async (): Promise<void> => {
            await choose(2);
            expect(element.querySelector(".trigger")?.textContent).toContain("No race");

            await click("Start");
            expect(load).toHaveBeenCalledWith(expect.anything(), undefined);
        });

        it("should start without a race when the session cannot be read", async (): Promise<void> => {
            vi.spyOn(console, "error").mockImplementation((): void => undefined);
            loadRaceSession.mockRejectedValue(new Error("broken"));
            await click("Start");
            await settle();

            expect(load).toHaveBeenCalledWith(expect.anything(), undefined);
            expect(close).toHaveBeenCalled();
        });
    });

    describe("editor", (): void => {
        it("should create a workout from a repeat block", async (): Promise<void> => {
            await click("New workout");
            expect(findButton("Start").disabled).toBe(true);

            await click("Repeat block");
            await click("More rounds");
            await type("time", "2:30", "change");
            await click("Power");
            await type("from", "210", "change");
            await type("workout-step-note", "Relax", "input");
            await click("Save");

            const { name, items }: IWorkout = getSaved();
            const repeat = items[0] as IWorkoutRepeat;
            expect(name).toBe("5 × 2:30");
            expect(repeat.count).toBe(5);
            // 90 % of the FTP rounded to 5 W, plus 20 W
            expect(repeat.steps[0]).toMatchObject({
                type: "work",
                duration: 150,
                note: "Relax",
                target: { metric: "power", kind: "range", min: 210, max: 235 },
            });
            expect(findButton("Saved").disabled).toBe(true);
        });

        it("should offer to skip the last rest or recovery of a block", async (): Promise<void> => {
            const getOption = (): string | undefined =>
                element.querySelector("app-workout-step-list mat-checkbox")?.textContent?.trim();

            await click("New workout");
            await click("Repeat block");
            expect(getOption()).toBe("Skip the last rest");

            element.querySelectorAll<HTMLButtonElement>("button.step")[1].click();
            await settle();
            await click("Recovery", element.querySelector("app-workout-step-settings")!);
            expect(getOption()).toBe("Skip the last recovery");

            await click("Work", element.querySelector("app-workout-step-settings")!);
            expect(getOption()).toBeUndefined();
        });

        it("should move the other limit along when they would cross", async (): Promise<void> => {
            await click("Edit");
            element.querySelector<HTMLButtonElement>(".step")!.click();
            await settle();
            await type("from", "260", "change");
            await click("Save");

            expect((getSaved().items[0] as IWorkoutRepeat).steps[0].target).toMatchObject({
                min: 260,
                max: 260,
            });
        });

        it("should store a zone, not its current limits", async (): Promise<void> => {
            await click("Edit");
            element.querySelector<HTMLButtonElement>(".step")!.click();
            await settle();
            await click("Z4");
            await click("Save");

            expect((getSaved().items[0] as IWorkoutRepeat).steps[0].target).toEqual({
                metric: "power",
                kind: "zone",
                zone: 3,
            });
        });

        it("should drop the target of a step that becomes a rest", async (): Promise<void> => {
            await click("Edit");
            element.querySelector<HTMLButtonElement>(".step")!.click();
            await settle();
            await click("Rest", element.querySelector("app-workout-step-settings")!);
            await click("Save");

            const changed: IWorkoutStep = (getSaved().items[0] as IWorkoutRepeat).steps[0];
            expect(changed.type).toBe("rest");
            expect(changed.target).toBeUndefined();
        });

        it("should save changes before it starts", async (): Promise<void> => {
            await click("Edit");
            await type("Name of the workout", "Renamed", "input");
            await click("Start");
            await settle();

            expect(getSaved().name).toBe("Renamed");
            expect(load).toHaveBeenCalledWith(expect.objectContaining({ name: "Renamed" }), undefined);
        });

        it("should stay open when saving fails", async (): Promise<void> => {
            vi.spyOn(console, "error").mockImplementation((): void => undefined);
            save.mockRejectedValue(new Error("full"));
            await click("Edit");
            await type("Name of the workout", "Renamed", "input");
            await click("Start");
            await settle();

            expect(load).not.toHaveBeenCalled();
            expect(findButton("Save").disabled).toBe(false);
        });

        it("should go back without a question when nothing changed", async (): Promise<void> => {
            await click("Edit");
            await click("Back to the workouts");

            expect(openConfirm).not.toHaveBeenCalled();
            expect(element.querySelector("app-workout-list")).not.toBeNull();
        });

        it("should ask before it drops changes, also on Escape", async (): Promise<void> => {
            await click("Edit");
            await type("Name of the workout", "Renamed", "input");
            keydown$.next(new KeyboardEvent("keydown", { key: "Escape" }));
            await settle();
            expect(element.querySelector("app-workout-editor")).not.toBeNull();

            confirmed$.next();
            await settle();
            expect(element.querySelector("app-workout-list")).not.toBeNull();
            expect(save).not.toHaveBeenCalled();
        });
    });
});

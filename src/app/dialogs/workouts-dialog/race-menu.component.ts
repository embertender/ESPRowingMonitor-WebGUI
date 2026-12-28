import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    InputSignal,
    output,
    OutputEmitterRef,
    signal,
    Signal,
    WritableSignal,
} from "@angular/core";
import { MatIcon } from "@angular/material/icon";
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from "@angular/material/menu";

import { WorkoutsService } from "../../../common/services/workouts.service";
import { formatSessionDates } from "../../../common/utils/workout";
import { IWorkoutResult } from "../../../common/utils/workout-race";
import { ISessionWorkoutEntity } from "../../../common/workout.interfaces";

interface IRaceOption {
    readonly session: ISessionWorkoutEntity;
    readonly label: string;
    readonly power: string;
    readonly completed: string;
}

/** Choice of the earlier session to race against. */
@Component({
    selector: "app-race-menu",
    template: `
        <span class="caption">Race against</span>
        @if (sessions().length > 0) {
            <button type="button" class="trigger" [matMenuTriggerFor]="menu" (menuOpened)="loadResults()">
                {{ selectedLabel() }}
                <mat-icon>expand_more</mat-icon>
            </button>
        } @else {
            <span class="none">Not rowed yet</span>
        }
        <mat-menu #menu="matMenu" xPosition="before" class="race-menu">
            <ng-template matMenuContent>
                @for (option of options(); track option.session.sessionId) {
                    <button
                        mat-menu-item
                        [class.selected]="option.session === selected()"
                        (click)="selectedChange.emit(option.session)"
                    >
                        <mat-icon>{{ option.session === selected() ? "check" : "" }}</mat-icon>
                        <span class="option">
                            <span class="date">{{ option.label }}</span>
                            <span class="result">
                                <span class="power">{{ option.power }}</span>
                                <span class="completed">{{ option.completed }}</span>
                            </span>
                        </span>
                    </button>
                }
                <button
                    mat-menu-item
                    [class.selected]="selected() === undefined"
                    (click)="selectedChange.emit(undefined)"
                >
                    <mat-icon>{{ selected() === undefined ? "check" : "" }}</mat-icon>
                    No race
                </button>
            </ng-template>
        </mat-menu>
    `,
    styleUrls: ["./race-menu.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatIcon, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger],
})
export class RaceMenuComponent {
    /** Newest first. */
    readonly sessions: InputSignal<ReadonlyArray<ISessionWorkoutEntity>> =
        input.required<ReadonlyArray<ISessionWorkoutEntity>>();
    readonly selected: InputSignal<ISessionWorkoutEntity | undefined> = input.required<
        ISessionWorkoutEntity | undefined
    >();
    readonly selectedChange: OutputEmitterRef<ISessionWorkoutEntity | undefined> = output<
        ISessionWorkoutEntity | undefined
    >();

    readonly options: Signal<ReadonlyArray<IRaceOption>> = computed((): ReadonlyArray<IRaceOption> => {
        const sessions = this.sessions();
        const dates = formatSessionDates(
            sessions.map((session: ISessionWorkoutEntity): number => session.sessionId),
        );

        return sessions.map((session: ISessionWorkoutEntity, index: number): IRaceOption => ({
            session,
            label: index === 0 ? `Last, ${dates[index]}` : dates[index],
            ...RaceMenuComponent.describe(this.results().get(session.sessionId)),
        }));
    });
    readonly selectedLabel: Signal<string> = computed(
        (): string =>
            this.options().find((option: IRaceOption): boolean => option.session === this.selected())
                ?.label ?? "No race",
    );

    private readonly results: WritableSignal<ReadonlyMap<number, IWorkoutResult>> = signal<
        ReadonlyMap<number, IWorkoutResult>
    >(new Map());

    constructor(private workoutsService: WorkoutsService) {}

    /** Reads the recordings only when somebody looks at the results. */
    loadResults(): void {
        this.sessions()
            .filter((session: ISessionWorkoutEntity): boolean => !this.results().has(session.sessionId))
            .forEach((session: ISessionWorkoutEntity): void => {
                this.workoutsService
                    .loadResult(session)
                    .then((result: IWorkoutResult): void =>
                        this.results.update(
                            (results: ReadonlyMap<number, IWorkoutResult>): Map<number, IWorkoutResult> =>
                                new Map([...results, [session.sessionId, result]]),
                        ),
                    )
                    .catch((error: unknown): void => console.error("Failed to load a session:", error));
            });
    }

    private static describe(result: IWorkoutResult | undefined): Pick<IRaceOption, "power" | "completed"> {
        if (result === undefined) {
            return { power: "", completed: "" };
        }

        const readings = [
            ...(result.power !== undefined ? [`${Math.round(result.power)} W`] : []),
            ...(result.heartRate !== undefined ? [`${Math.round(result.heartRate)} bpm`] : []),
        ];

        return {
            power: readings.join(" · "),
            completed: `${result.completed} of ${result.total} ${result.total === 1 ? "interval" : "intervals"}`,
        };
    }
}

import { ChangeDetectionStrategy, Component, inject, signal, WritableSignal } from "@angular/core";

import { SessionManagerService } from "../common/services/session-manager.service";

import { IReplaySession, parseReplaySession } from "./session-replay";
import { SessionReplayService } from "./session-replay.service";

/** Small floating control of the session replay; exists in development builds only. */
@Component({
    selector: "app-replay-panel",
    template: `
        @if (replay.isPlaying()) {
            <button type="button" (click)="stop()">Stop replay</button>
        } @else {
            <button type="button" (click)="fileInput.click()">Replay session.json</button>
            @if (session(); as loaded) {
                <button type="button" (click)="replay.play(loaded)">Play again</button>
            }
        }
        <input #fileInput type="file" accept=".json" hidden (change)="load($event)" />
        @if (error(); as message) {
            <span role="alert">{{ message }}</span>
        }
    `,
    styles: [
        `
            :host {
                position: fixed;
                bottom: 4px;
                left: 50%;
                z-index: 900;
                display: flex;
                gap: 8px;
                align-items: center;
                padding: 4px;
                border-radius: 8px;
                background: var(--mat-sys-inverse-surface);
                color: var(--mat-sys-inverse-on-surface);
                font-size: 12px;
                opacity: 0.85;
                transform: translateX(-50%);
            }
        `,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplayPanelComponent {
    readonly replay: SessionReplayService = inject(SessionReplayService);
    readonly session: WritableSignal<IReplaySession | undefined> = signal<IReplaySession | undefined>(
        undefined,
    );
    readonly error: WritableSignal<string | undefined> = signal<string | undefined>(undefined);

    private readonly sessionManager: SessionManagerService = inject(SessionManagerService);

    async load(event: Event): Promise<void> {
        const fileInput = event.target as HTMLInputElement;
        const file = fileInput.files?.[0];
        fileInput.value = "";

        if (file === undefined) {
            return;
        }

        try {
            const session = parseReplaySession(await file.text());
            this.session.set(session);
            this.error.set(undefined);
            this.replay.play(session);
        } catch (error) {
            this.error.set(error instanceof Error ? error.message : String(error));
        }
    }

    /** Also ends the session, so the next real stroke starts a new one that is recorded again. */
    stop(): void {
        this.replay.stop();
        this.sessionManager.stop();
    }
}

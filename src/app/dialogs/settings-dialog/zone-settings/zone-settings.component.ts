import { DatePipe, DecimalPipe, NgTemplateOutlet } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    effect,
    input,
    InputSignal,
    output,
    OutputEmitterRef,
    signal,
    Signal,
    WritableSignal,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import {
    AbstractControl,
    FormArray,
    FormControl,
    FormGroup,
    NonNullableFormBuilder,
    ReactiveFormsModule,
    ValidationErrors,
    Validators,
} from "@angular/forms";
import { MatButton } from "@angular/material/button";
import { MatDivider } from "@angular/material/divider";
import { MatError, MatFormField, MatLabel, MatSuffix } from "@angular/material/form-field";
import { MatIcon } from "@angular/material/icon";
import { MatInput } from "@angular/material/input";
import { startWith } from "rxjs";

import { Config, IIntervalsIcuConfig, ITrainingConfig } from "../../../../common/common.interfaces";
import { ConfigManagerService } from "../../../../common/services/config-manager.service";
import { IImportedTraining, IntervalsIcuService } from "../../../../common/services/intervals-icu.service";
import { getZoneCssColor } from "../../../../common/utils/chart-palette";
import { getDefaultHeartRateZoneLimits } from "../../../../common/utils/training-zones";

type ZoneKind = "heartRate" | "power";

export type ZoneSettingsFormGroup = FormGroup<{
    maxHeartRate: FormControl<number | null>;
    heartRateZoneLimits: FormArray<FormControl<number>>;
    ftp: FormControl<number | null>;
    powerZoneLimits: FormArray<FormControl<number>>;
}>;

const validateLimits = (control: AbstractControl): ValidationErrors | null => {
    const limits = control.value as Array<number | null>;
    const isAscending = limits.every(
        (limit: number | null, index: number): boolean =>
            Number.isInteger(limit) && (limit as number) > (limits[index - 1] ?? 0),
    );

    return isAscending ? null : { notAscending: true };
};

const validateBelowMaximum = (control: AbstractControl): ValidationErrors | null => {
    const maxHeartRate = control.parent?.get("maxHeartRate")?.value as number | null | undefined;
    const limits = control.value as Array<number>;

    return maxHeartRate && limits.length > 0 && limits[limits.length - 1] >= maxHeartRate
        ? { aboveMaximum: true }
        : null;
};

@Component({
    selector: "app-zone-settings",
    templateUrl: "./zone-settings.component.html",
    styleUrls: ["./zone-settings.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        NgTemplateOutlet,
        DatePipe,
        DecimalPipe,
        MatButton,
        MatDivider,
        MatError,
        MatFormField,
        MatIcon,
        MatInput,
        MatLabel,
        MatSuffix,
    ],
})
export class ZoneSettingsComponent {
    /** Reads the credentials typed in the General tab, so they do not have to be saved before importing. */
    readonly readCredentials: InputSignal<() => Pick<IIntervalsIcuConfig, "apiKey" | "athleteId">> =
        input.required<() => Pick<IIntervalsIcuConfig, "apiKey" | "athleteId">>();
    readonly isFormValidChange: OutputEmitterRef<boolean> = output<boolean>();

    readonly settingsForm: ZoneSettingsFormGroup;
    readonly importedAt: WritableSignal<number>;
    readonly isImporting: WritableSignal<boolean> = signal<boolean>(false);
    readonly importMessage: WritableSignal<string | undefined> = signal<string | undefined>(undefined);

    /** True while the heart rate zones are the default ones, which follow the maximum heart rate. */
    private hasDerivedZones: boolean;
    private readonly formValueChanged: Signal<unknown>;

    constructor(
        private formBuilder: NonNullableFormBuilder,
        private configManager: ConfigManagerService,
        private intervalsIcu: IntervalsIcuService,
    ) {
        const training: ITrainingConfig = this.configManager.getConfig().general.training;

        this.importedAt = signal<number>(training.importedAt);
        this.hasDerivedZones =
            training.heartRateZoneLimits.length === 0 ||
            training.heartRateZoneLimits.join() ===
                getDefaultHeartRateZoneLimits(training.maxHeartRate).join();
        this.settingsForm = this.formBuilder.group({
            maxHeartRate: this.formBuilder.control<number | null>(training.maxHeartRate || null, [
                Validators.min(100),
                Validators.max(250),
            ]),
            heartRateZoneLimits: this.formBuilder.array(training.heartRateZoneLimits, [
                validateLimits,
                validateBelowMaximum,
            ]),
            ftp: this.formBuilder.control<number | null>(training.ftp || null, [
                Validators.min(1),
                Validators.max(1000),
            ]),
            powerZoneLimits: this.formBuilder.array(training.powerZoneLimits, [validateLimits]),
        });

        this.settingsForm.controls.maxHeartRate.valueChanges
            .pipe(takeUntilDestroyed())
            .subscribe((maxHeartRate: number | null): void => this.onMaxHeartRateChange(maxHeartRate));

        this.formValueChanged = toSignal(
            this.settingsForm.valueChanges.pipe(startWith(this.settingsForm.value)),
            { requireSync: true },
        );

        effect((): void => {
            this.formValueChanged();
            this.isFormValidChange.emit(this.settingsForm.valid);
        });
    }

    getForm(): ZoneSettingsFormGroup {
        return this.settingsForm;
    }

    getTrainingConfig(): Config["general"]["training"] {
        const value = this.settingsForm.getRawValue();

        return {
            maxHeartRate: Math.round(value.maxHeartRate ?? 0),
            heartRateZoneLimits: value.heartRateZoneLimits,
            ftp: Math.round(value.ftp ?? 0),
            powerZoneLimits: value.powerZoneLimits,
            importedAt: this.importedAt(),
        };
    }

    getZoneColor(index: number): string {
        return getZoneCssColor(index);
    }

    addZone(kind: ZoneKind): void {
        const limits = this.getLimits(kind).getRawValue();
        const last = limits[limits.length - 1] ?? (kind === "heartRate" ? 110 : 40);
        const maxHeartRate = this.settingsForm.controls.maxHeartRate.value;
        // heart rate zones have to stay below the maximum, so a new one takes half of the remaining range
        const next =
            kind === "heartRate" && maxHeartRate && last + 10 >= maxHeartRate
                ? Math.ceil((last + maxHeartRate) / 2)
                : last + 10;

        this.setLimits(kind, [...limits, next]);
    }

    removeZone(kind: ZoneKind): void {
        this.setLimits(kind, this.getLimits(kind).getRawValue().slice(0, -1));
    }

    resetZones(kind: ZoneKind): void {
        this.setLimits(
            kind,
            kind === "heartRate"
                ? getDefaultHeartRateZoneLimits(this.settingsForm.controls.maxHeartRate.value ?? 0)
                : new Config().general.training.powerZoneLimits,
        );
    }

    /** Fills the form; nothing is stored until the user saves. */
    async importZones(): Promise<void> {
        const credentials = this.readCredentials()();

        if (credentials.apiKey === "") {
            this.importMessage.set("Enter your Intervals.icu API key in the General tab first.");

            return;
        }

        this.isImporting.set(true);
        this.importMessage.set("Importing…");

        try {
            const imported = await this.intervalsIcu.importTraining(credentials);
            this.importMessage.set(this.applyImport(imported));
        } catch (error: unknown) {
            this.importMessage.set(error instanceof Error ? error.message : "The import failed.");
        } finally {
            this.isImporting.set(false);
        }
    }

    private applyImport(imported: IImportedTraining): string {
        const { maxHeartRate, ftp }: ZoneSettingsFormGroup["controls"] = this.settingsForm.controls;
        const missing: Array<string> = [];

        if (imported.maxHeartRate !== undefined) {
            maxHeartRate.setValue(imported.maxHeartRate);
        } else {
            missing.push("maximum heart rate");
        }
        if (imported.heartRateZoneLimits !== undefined) {
            this.setLimits("heartRate", imported.heartRateZoneLimits);
        } else {
            missing.push("heart rate zones");
        }
        if (imported.ftp !== undefined) {
            ftp.setValue(imported.ftp);
        } else {
            missing.push("FTP");
        }
        if (imported.powerZoneLimits !== undefined) {
            this.setLimits("power", imported.powerZoneLimits);
        } else {
            missing.push("power zones");
        }

        if (missing.length === 4) {
            return `Intervals.icu has no zones for ${imported.sport}.`;
        }

        this.importedAt.set(Date.now());
        this.settingsForm.markAsDirty();
        // the dirty flag is not part of the form value, so report again after setting it
        this.isFormValidChange.emit(this.settingsForm.valid);

        const kept = missing.length > 0 ? ` Not set there, so unchanged: ${missing.join(", ")}.` : "";

        return `Imported the ${imported.sport} settings. Press Save to use them.${kept}`;
    }

    private getLimits(kind: ZoneKind): FormArray<FormControl<number>> {
        return this.settingsForm.controls[kind === "heartRate" ? "heartRateZoneLimits" : "powerZoneLimits"];
    }

    private setLimits(kind: ZoneKind, limits: ReadonlyArray<number>, isDerived: boolean = false): void {
        if (kind === "heartRate") {
            this.hasDerivedZones = isDerived || limits.length === 0;
        }

        const controls = this.getLimits(kind);
        controls.clear({ emitEvent: false });
        limits.forEach((limit: number): void => {
            controls.push(this.formBuilder.control(limit), { emitEvent: false });
        });
        controls.markAsDirty();
        controls.updateValueAndValidity();
    }

    private onMaxHeartRateChange(maxHeartRate: number | null): void {
        const limits = this.settingsForm.controls.heartRateZoneLimits;

        if (
            this.hasDerivedZones &&
            !limits.controls.some((limit: FormControl<number>): boolean => limit.dirty)
        ) {
            if (this.settingsForm.controls.maxHeartRate.valid) {
                this.setLimits(
                    "heartRate",
                    maxHeartRate ? getDefaultHeartRateZoneLimits(maxHeartRate) : [],
                    true,
                );
            }

            return;
        }

        limits.updateValueAndValidity();
    }
}

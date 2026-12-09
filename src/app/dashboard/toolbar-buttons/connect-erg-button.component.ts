import { ChangeDetectionStrategy, Component, computed, input, InputSignal, Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatButton } from "@angular/material/button";
import { MatIcon } from "@angular/material/icon";
import { MatTooltip } from "@angular/material/tooltip";

import { BleServiceNames } from "../../../common/ble.interfaces";
import { IErgConnectionStatus } from "../../../common/common.interfaces";
import { ErgConnectionService } from "../../../common/services/ergometer/erg-connection.service";

@Component({
    selector: "app-connect-erg-button",
    templateUrl: "./connect-erg-button.component.html",
    styleUrls: ["./connect-erg-button.component.scss"],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatIcon, MatTooltip, MatButton],
})
export class ConnectErgButtonComponent {
    readonly BleConnectionStatusIcons: {
        connected: string;
        connecting: string;
        searching: string;
        disconnected: string;
    } = {
        connected: "bluetooth_connected",
        connecting: "bluetooth_connected",
        searching: "bluetooth_searching",
        disconnected: "bluetooth",
    };
    readonly BleServiceNames: typeof BleServiceNames = BleServiceNames;

    /** Short name of the active BLE profile (e.g. "CPS"), shown next to the device name when connected. */
    readonly serviceName: InputSignal<string | undefined> = input<string | undefined>();

    readonly ergConnectionStatus: Signal<IErgConnectionStatus> = toSignal(
        this.ergConnectionService.connectionStatus$(),
        {
            requireSync: true,
        },
    );

    readonly isBleAvailable: boolean = isSecureContext === true && navigator.bluetooth !== undefined;

    readonly tooltip: Signal<string> = computed((): string => {
        const connection = this.ergConnectionStatus();

        return connection.deviceName ?? (connection.status === "searching" ? "Searching" : "Connect ESPRM");
    });

    readonly statusText: Signal<string> = computed((): string => {
        const connection = this.ergConnectionStatus();

        switch (connection.status) {
            case "connected":
                return connection.deviceName ?? "Connected";
            case "connecting":
                return "Connecting…";
            case "searching":
                return "Searching…";
            default:
                return "Connect";
        }
    });

    constructor(private ergConnectionService: ErgConnectionService) {}

    async ergoMonitorDiscovery(): Promise<void> {
        await this.ergConnectionService.discover();
    }
}

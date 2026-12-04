import { vi } from "vitest";

export function stubBluetooth(): void {
    if (Object.hasOwn(navigator, "bluetooth") === false) {
        // define an own property: browsers with Web Bluetooth expose a getter-only
        // `bluetooth` on Navigator.prototype, so plain assignment throws in strict mode
        Object.defineProperty(navigator, "bluetooth", {
            value: {} as Bluetooth,
            configurable: true,
            writable: true,
        });

        vi.stubGlobal("BluetoothUUID", {
            getCharacteristic: (uuid: BluetoothCharacteristicUUID): string => uuid.toString(),
        });
    }
}

stubBluetooth();

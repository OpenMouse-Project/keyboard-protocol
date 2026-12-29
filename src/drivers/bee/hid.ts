import type { KeyboardLightingEffect, KeyboardStatus } from "../keyboard-types.ts";
import {
  BEE_CMD,
  BEE_FEATURE_REPORT_ID,
  BEE_MAIN_LED_MODES,
  BEE_POLLING_RATES,
  BEE_VENDOR_ID,
  BEE_X80_MAX_DEVICE_ID,
  BEE_X80_MAX_DONGLE_PID,
  BEE_X80_MAX_WIRED_PID,
  buildBeeFrame,
  decodeBeeDeviceInfo,
  decodeBeeDongleStatus,
  decodeBeeMainLed,
  decodeBeePollingRate,
  decodeBeeSideLed,
  decodeBeeSleepTimers,
  encodeBeeDongleFetch,
  encodeBeeDongleStatus,
  encodeBeeMainLed,
  encodeBeePollingRate,
  encodeBeeSelectKeyboard,
  encodeBeeSideLed,
  encodeBeeSingleKey,
  encodeBeeSleepTimers,
  hasBeeConfigCollection,
  normalizeBeeReport,
  type BeeChecksumMode,
  type BeeDongleStatus,
  type BeeLedState,
  type BeeSleepTimers,
} from "../../bee/index.js";

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function cloneLedState(led: BeeLedState): BeeLedState {
  return {
    mode: led.mode,
    brightness: led.brightness,
    speed: led.speed,
    dazzling: led.dazzling,
    direction: led.direction,
    r: led.r,
    g: led.g,
    b: led.b,
  };
}

const X80_LIGHTING_EFFECTS: readonly KeyboardLightingEffect[] = BEE_MAIN_LED_MODES.map((m) => ({
  id: String(m.id),
  label: m.name,
}));

/**
 * WebHID / Bridge client for the Mechanical Bee X80 MAX (`yc3121_x80_soc`).
 *
 * - Over 2.4 GHz (`0x3151:0x4011`), selects the keyboard RF channel (`[0xF6, 0x0A]`),
 *   polls dongle readiness (`0xF7`), and issues the 1-byte fetch command (`0xFC`)
 *   before `receiveFeatureReport(0)`.
 * - Over wired USB (`0x3151:0x4015`, shared with other RongYuan boards), verifies
 *   internal `deviceId === 1668` (`0x0684`) via `GET_DEVICE_INFO (0x8F)`.
 */
export class BeeX80MaxHidClient {
  readonly device: HIDDevice;
  readonly isDongle: boolean;
  private identityVerified = false;
  private activeProfile: number | null = null;
  private lastMainLed: BeeLedState | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(device: HIDDevice) {
    this.device = device;
    this.isDongle = device.productId === BEE_X80_MAX_DONGLE_PID;
  }

  static isSupported(device: HIDDevice): boolean {
    if (device.vendorId !== BEE_VENDOR_ID) return false;
    if (!hasBeeConfigCollection(device.collections)) return false;
    if (device.productId === BEE_X80_MAX_DONGLE_PID) return true;
    // 0x4015 is shared with Attack Shark K85 (deviceId 1466); only claim wired
    // 0x4015 automatically when productName identifies X80 / Bee.
    if (device.productId === BEE_X80_MAX_WIRED_PID) {
      return /\bx80\b|bee/i.test(device.productName ?? "");
    }
    return false;
  }

  private serialized<T>(op: () => Promise<T>): Promise<T> {
    const next = this.queue.then(op, op);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    return this.serialized(async () => {
      this.identityVerified = false;
      this.activeProfile = null;
      this.lastMainLed = null;
      if (this.device.opened) await this.device.close();
    });
  }

  private async getFeature(): Promise<Uint8Array> {
    const view = await this.device.receiveFeatureReport(BEE_FEATURE_REPORT_ID);
    return normalizeBeeReport(view);
  }

  private async pollDongleStatus(): Promise<BeeDongleStatus> {
    await this.device.sendFeatureReport(BEE_FEATURE_REPORT_ID, encodeBeeDongleStatus());
    await wait(12);
    let report: Uint8Array = new Uint8Array(64);
    for (let i = 0; i < 5; i += 1) {
      report = await this.getFeature();
      if (report.subarray(0, 7).some((b) => b !== 0)) break;
      await wait(10);
    }
    return decodeBeeDongleStatus(report);
  }

  private async waitDongleReady(): Promise<BeeDongleStatus | null> {
    if (!this.isDongle) return null;
    for (let i = 0; i < 20; i += 1) {
      const st = await this.pollDongleStatus();
      if (!st.online) {
        throw new Error("Mechanical Bee X80 MAX is asleep or out of range; press any key to wake it.");
      }
      if (st.ready) return st;
      await wait(60);
    }
    throw new Error("Timed out waiting for the 2.4 GHz receiver to become ready.");
  }

  private async selectKeyboardChannel(): Promise<void> {
    if (!this.isDongle) return;
    await this.device.sendFeatureReport(BEE_FEATURE_REPORT_ID, encodeBeeSelectKeyboard());
    await wait(12);
  }

  private async readCommand(payload: readonly number[]): Promise<Uint8Array> {
    const cmd = payload[0] ?? 0;
    await this.waitDongleReady();
    await this.selectKeyboardChannel();
    await this.device.sendFeatureReport(BEE_FEATURE_REPORT_ID, buildBeeFrame(payload, "bit7"));

    if (this.isDongle) {
      await wait(20);
      await this.waitDongleReady();
      await wait(10);
      await this.device.sendFeatureReport(BEE_FEATURE_REPORT_ID, encodeBeeDongleFetch());
      await wait(20);
    } else {
      await wait(15);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const rx = await this.getFeature();
      if (rx[0] === cmd) return rx;
      await wait(15);
    }
    throw new Error(`Mechanical Bee X80 MAX did not answer command 0x${cmd.toString(16)}.`);
  }

  private async writeCommand(
    frame: Uint8Array<ArrayBuffer>,
    _checksum?: BeeChecksumMode,
  ): Promise<void> {
    await this.waitDongleReady();
    await this.selectKeyboardChannel();
    try {
      await this.device.sendFeatureReport(BEE_FEATURE_REPORT_ID, frame);
      if (this.isDongle) {
        await wait(25);
        await this.waitDongleReady();
      } else {
        await wait(15);
      }
    } catch (err) {
      // Once a write may have reached the keyboard, cached profile/LED state is uncertain.
      this.activeProfile = null;
      this.lastMainLed = null;
      throw err;
    }
  }

  readStatus(): Promise<KeyboardStatus> {
    return this.serialized(() => this.readStatusInternal());
  }

  private async readStatusInternal(): Promise<KeyboardStatus> {
    await this.open();
    const dongle = this.isDongle ? await this.pollDongleStatus() : null;
    if (dongle && !dongle.online) {
      return {
        brand: "Mechanical Bee",
        name: "Mechanical Bee X80 MAX",
        ui: {
          family: "bee",
          settingsReady: false,
          defaultDisplayName: "Mechanical Bee X80 MAX",
          statusNote: "Keyboard is asleep on 2.4 GHz; press any key to wake it.",
        },
        connectionType: "Wireless",
        connectionDetail: "2.4 GHz receiver",
        firmware: [],
        firmwareVersion: null,
        layout: "75% (83-key)",
        serial: null,
        activeProfile: null,
        profileCount: 3,
        profileNames: ["Profile 1", "Profile 2", "Profile 3"],
        batteryPercent: dongle.paired ? dongle.batteryPercent : null,
        batteryState: dongle.charging ? "Charging" : "Discharging",
      };
    }

    const info = decodeBeeDeviceInfo(await this.readCommand([BEE_CMD.getDeviceInfo]));
    if (!info || info.deviceId !== BEE_X80_MAX_DEVICE_ID) {
      throw new Error(
        `Unexpected YC3121 keyboard device id (${info?.deviceId ?? "none"}); expected ${BEE_X80_MAX_DEVICE_ID} (X80 MAX).`,
      );
    }
    this.identityVerified = true;

    const profRx = await this.readCommand([BEE_CMD.getProfile]).catch(() => null);
    const profile = profRx && profRx[1] !== undefined && profRx[1] <= 2 ? profRx[1] : null;
    this.activeProfile = profile;

    const pollRx = profile !== null
      ? await this.readCommand([BEE_CMD.getPollingRate, profile]).catch(() => null)
      : null;
    const pollingRateHz = pollRx ? decodeBeePollingRate(pollRx) : null;

    const ledRx = await this.readCommand([BEE_CMD.getMainLed]).catch(() => null);
    const mainLed = ledRx ? decodeBeeMainLed(ledRx) : null;
    this.lastMainLed = mainLed ? cloneLedState(mainLed) : null;

    return {
      brand: "Mechanical Bee",
      name: "Mechanical Bee X80 MAX",
      ui: {
        family: "bee",
        settingsReady: true,
        defaultDisplayName: "Mechanical Bee X80 MAX",
      },
      connectionType: this.isDongle ? "Wireless" : "Wired",
      connectionDetail: this.isDongle ? "2.4 GHz receiver (3151:4011)" : "USB (3151:4015)",
      firmware: [info.firmwareVersion],
      firmwareVersion: info.firmwareVersion,
      layout: "75% (83-key)",
      serial: null,
      activeProfile: profile,
      profileCount: 3,
      profileNames: ["Profile 1", "Profile 2", "Profile 3"],
      pollingRateHz,
      supportedPollingRates: BEE_POLLING_RATES,
      batteryPercent: dongle ? dongle.batteryPercent : null,
      batteryState: dongle ? (dongle.charging ? "Charging" : "Discharging") : "Unknown",
      brightness: mainLed ? { value: mainLed.brightness, min: 0, max: 4 } : null,
      lightingEffects: X80_LIGHTING_EFFECTS,
      lightingEffect: mainLed ? String(mainLed.mode) : null,
    };
  }

  private async ensureVerified(): Promise<void> {
    await this.open();
    if (!this.identityVerified) {
      await this.readStatusInternal();
      if (!this.identityVerified) {
        throw new Error("Unable to verify Mechanical Bee X80 MAX identity; wake the keyboard and retry.");
      }
    }
  }

  private async requireActiveProfile(): Promise<number> {
    if (this.activeProfile !== null) return this.activeProfile;
    const profRx = await this.readCommand([BEE_CMD.getProfile]);
    if (profRx[1] === undefined || profRx[1] > 2) {
      throw new Error(`Mechanical Bee X80 MAX returned an invalid active profile (${profRx[1] ?? "none"}).`);
    }
    this.activeProfile = profRx[1];
    return this.activeProfile;
  }

  async setActiveProfile(slot: number): Promise<number> {
    if (!Number.isInteger(slot) || slot < 0 || slot > 2) {
      throw new RangeError(`Unsupported Bee X80 MAX profile slot: ${slot} (expected 0..2).`);
    }
    return this.serialized(async () => {
      await this.ensureVerified();
      await this.writeCommand(buildBeeFrame([BEE_CMD.setProfile, slot], "bit7"));
      this.activeProfile = slot;
      return slot;
    });
  }

  async setPollingRate(hz: number): Promise<number> {
    return this.serialized(async () => {
      await this.ensureVerified();
      const profile = await this.requireActiveProfile();
      await this.writeCommand(encodeBeePollingRate(profile, hz));
      return hz;
    });
  }

  async setMainLed(led: BeeLedState): Promise<BeeLedState> {
    const snapshot = cloneLedState(led);
    return this.serialized(async () => {
      await this.ensureVerified();
      await this.writeCommand(encodeBeeMainLed(snapshot), "bit8");
      this.lastMainLed = cloneLedState(snapshot);
      return cloneLedState(snapshot);
    });
  }

  async setSideLed(led: BeeLedState): Promise<BeeLedState> {
    const snapshot = cloneLedState(led);
    return this.serialized(async () => {
      await this.ensureVerified();
      await this.writeCommand(encodeBeeSideLed(snapshot), "bit8");
      return cloneLedState(snapshot);
    });
  }

  async readSideLed(): Promise<BeeLedState | null> {
    return this.serialized(async () => {
      await this.ensureVerified();
      return decodeBeeSideLed(await this.readCommand([BEE_CMD.getSideLed]));
    });
  }

  async setBrightness(value: number): Promise<number> {
    return this.serialized(async () => {
      await this.ensureVerified();
      const base = this.lastMainLed ?? decodeBeeMainLed(await this.readCommand([BEE_CMD.getMainLed]));
      if (!base) throw new Error("Unable to read current X80 MAX lighting before changing brightness.");
      const clamped = Math.max(0, Math.min(4, Math.round(value)));
      const next: BeeLedState = { ...base, brightness: clamped };
      await this.writeCommand(encodeBeeMainLed(next), "bit8");
      this.lastMainLed = cloneLedState(next);
      return clamped;
    });
  }

  async setLightingEffect(id: string): Promise<void> {
    const mode = Number(id);
    if (!BEE_MAIN_LED_MODES.some((m) => m.id === mode)) {
      throw new RangeError(`Unknown Bee X80 MAX lighting effect "${id}".`);
    }
    await this.serialized(async () => {
      await this.ensureVerified();
      const base = this.lastMainLed ?? decodeBeeMainLed(await this.readCommand([BEE_CMD.getMainLed]));
      if (!base) throw new Error("Unable to read current X80 MAX lighting before changing effect.");
      const next: BeeLedState = { ...base, mode };
      await this.writeCommand(encodeBeeMainLed(next), "bit8");
      this.lastMainLed = cloneLedState(next);
    });
  }

  async setDebounceMs(ms: number): Promise<number> {
    const clamped = Math.max(0, Math.min(10, Math.round(ms)));
    return this.serialized(async () => {
      await this.ensureVerified();
      await this.writeCommand(buildBeeFrame([BEE_CMD.setDebounce, clamped], "bit7"));
      return clamped;
    });
  }

  async readSleepTimers(): Promise<BeeSleepTimers | null> {
    return this.serialized(async () => {
      await this.ensureVerified();
      return decodeBeeSleepTimers(await this.readCommand([BEE_CMD.getSleepTimers]));
    });
  }

  async setSleepTimers(timers: BeeSleepTimers): Promise<void> {
    await this.serialized(async () => {
      await this.ensureVerified();
      await this.writeCommand(encodeBeeSleepTimers(timers));
    });
  }

  async setSingleKey(
    isFn: boolean,
    matrixIndex: number,
    code: readonly [number, number, number, number],
  ): Promise<void> {
    await this.serialized(async () => {
      await this.ensureVerified();
      const profile = await this.requireActiveProfile();
      await this.writeCommand(encodeBeeSingleKey(profile, isFn, matrixIndex, code));
    });
  }
}

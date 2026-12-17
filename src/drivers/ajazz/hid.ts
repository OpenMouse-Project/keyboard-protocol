import type { KeyboardLightingEffect, KeyboardStatus } from "../keyboard-types.ts";
import {
  AJAZZ_AK820_PRO_BRIGHTNESS_MAX,
  AJAZZ_AK820_PRO_BRIGHTNESS_MIN,
  AJAZZ_AK820_PRO_DEFAULT_LIGHTING,
  AJAZZ_AK820_PRO_DEFAULT_SYSTEM,
  AJAZZ_AK820_PRO_DONGLE_ALT_PID,
  AJAZZ_AK820_PRO_DONGLE_PID,
  AJAZZ_AK820_PRO_EFFECTS,
  AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE,
  AJAZZ_AK820_PRO_PRODUCTS,
  AJAZZ_AK820_PRO_REPORT_ID,
  AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE,
  AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH,
  AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE,
  AJAZZ_LEGACY_CMD,
  AJAZZ_VENDOR_CMD,
  AJAZZ_WIRELESS_CMD,
  ajazzColorTable,
  ajazzEncodeMacroBlock,
  ajazzKeyTable,
  ajazzLegacyBeginPacket,
  ajazzLegacyClockCmdPacket,
  ajazzLegacyClockDataPacket,
  ajazzLegacyCommitPacket,
  ajazzLegacyControlPacket,
  ajazzLegacyLightingCmdPacket,
  ajazzLegacyLightingDataPacket,
  ajazzLegacySavePacket,
  ajazzLegacySleepCmdPacket,
  ajazzLegacySleepDataPacket,
  ajazzScreenBlocks,
  ajazzSplitPackets,
  ajazzSystemDataPacket,
  ajazzVendorFrame,
  ajazzVendorLightingPayload,
  ajazzWirelessClockPayload,
  ajazzWirelessFrame,
  ajazzWirelessFrames,
  ajazzWirelessLightingPayload,
  ajazzWirelessSleepPayload,
  ajazzWirelessSystemPayload,
  isAjazzWirelessReply,
  parseAjazzWirelessBattery,
  type AjazzAk820ProLighting,
  type AjazzAk820ProProduct,
  type AjazzAk820ProState,
  type AjazzAk820ProTransport,
  type AjazzKeyBinding,
  type AjazzMacroDef,
  type AjazzScreenFrame,
  type AjazzSystemSettings,
} from "../../ajazz/index.js";

const AJAZZ_LIGHTING_EFFECTS: readonly KeyboardLightingEffect[] = AJAZZ_AK820_PRO_EFFECTS.map(
  ({ id, name }) => ({ id: String(id), label: name }),
);

const LEGACY_PACE_MS = 35;
const WIRELESS_REPLY_TIMEOUT_MS = 450;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function hasUsagePage(collections: readonly HIDCollectionInfo[] | undefined, usagePage: number): boolean {
  for (const collection of collections ?? []) {
    if (collection.usagePage === usagePage) return true;
    if (hasUsagePage(collection.children, usagePage)) return true;
  }
  return false;
}

function maxOutputReportLength(collections: readonly HIDCollectionInfo[] | undefined, usagePage: number): number {
  let max = 0;
  for (const collection of collections ?? []) {
    if (collection.usagePage === usagePage) {
      for (const report of collection.outputReports ?? []) {
        let totalBits = 0;
        for (const item of report.items ?? []) {
          totalBits += (item.reportCount ?? 0) * (item.reportSize ?? 0);
        }
        const bytes = Math.ceil(totalBits / 8);
        if (bytes > max) max = bytes;
      }
    }
    const nested = maxOutputReportLength(collection.children, usagePage);
    if (nested > max) max = nested;
  }
  return max;
}

function hasFeatureReports(collections: readonly HIDCollectionInfo[] | undefined, usagePage: number): boolean {
  for (const collection of collections ?? []) {
    if (collection.usagePage === usagePage && (collection.featureReports?.length ?? 0) > 0) return true;
    if (hasFeatureReports(collection.children, usagePage)) return true;
  }
  return false;
}

export class AjazzAk820ProHidClient {
  readonly device: HIDDevice;
  readonly product: AjazzAk820ProProduct;
  readonly transport: AjazzAk820ProTransport;
  private readonly outputLen: number;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly wait: (ms: number) => Promise<void>;
  private lighting: AjazzAk820ProLighting = { ...AJAZZ_AK820_PRO_DEFAULT_LIGHTING };
  private perKeyColors: Record<number, string> = {};
  private keymapNormal: Record<number, AjazzKeyBinding> = {};
  private keymapFn: Record<number, AjazzKeyBinding> = {};
  private macros: AjazzMacroDef[] = [];
  private sleepTimer = 2; // 5 min default
  private system: AjazzSystemSettings = { ...AJAZZ_AK820_PRO_DEFAULT_SYSTEM };
  private batteryPercent: number | null = null;

  constructor(device: HIDDevice, wait: (ms: number) => Promise<void> = sleep) {
    const match = AjazzAk820ProHidClient.matchDevice(device);
    if (!match) throw new Error("Not a supported AJAZZ AK820 Pro settings interface.");
    this.device = device;
    this.product = match.product;
    this.transport = match.transport;
    this.outputLen = match.outputLen;
    this.wait = wait;
  }

  static matchDevice(device: HIDDevice): {
    product: AjazzAk820ProProduct;
    transport: AjazzAk820ProTransport;
    outputLen: number;
  } | undefined {
    const product = AJAZZ_AK820_PRO_PRODUCTS.find(
      (entry) => entry.vendorId === device.vendorId && entry.productId === device.productId,
    );
    if (!product) return undefined;

    if (product.productId === AJAZZ_AK820_PRO_DONGLE_PID || product.productId === AJAZZ_AK820_PRO_DONGLE_ALT_PID) {
      if (!hasUsagePage(device.collections, AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE)) return undefined;
      const len = maxOutputReportLength(device.collections, AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE);
      // Only claim the 32-byte MI_03 control interface (not the 64-byte MI_04 node).
      if (len > 0 && len !== AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH) return undefined;
      return { product, transport: "wireless", outputLen: AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH };
    }

    if (hasUsagePage(device.collections, AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE)
      && hasFeatureReports(device.collections, AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE)) {
      return { product, transport: "legacy", outputLen: 64 };
    }

    if (hasUsagePage(device.collections, AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE)) {
      const len = maxOutputReportLength(device.collections, AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE);
      // Stock 0xFF13 firmware exposes a 4096-byte 0xFF68 interface for TFT screen
      // block uploads — never claim that as the 64-byte 0xAA vendor control channel.
      if (len === 64) {
        return { product, transport: "vendor", outputLen: len };
      }
    }

    return undefined;
  }

  static isSupported(device: HIDDevice): boolean {
    return AjazzAk820ProHidClient.matchDevice(device) !== undefined;
  }

  get name(): string {
    return this.product.name;
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    await this.queue;
    if (this.device.opened) await this.device.close();
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async sendLegacyCommand(packet: Uint8Array<ArrayBuffer>, readReply = true): Promise<Uint8Array | null> {
    await this.wait(LEGACY_PACE_MS);
    await this.device.sendFeatureReport(AJAZZ_AK820_PRO_REPORT_ID, packet as BufferSource);
    await this.wait(LEGACY_PACE_MS);
    if (!readReply) return null;
    try {
      const view = await this.device.receiveFeatureReport(AJAZZ_AK820_PRO_REPORT_ID);
      return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    } catch {
      return null;
    }
  }

  private async sendWirelessAndWait(cmd: number, payload: Uint8Array = new Uint8Array(0)): Promise<Uint8Array | null> {
    await this.open();
    const frame = ajazzWirelessFrame(cmd, payload, 0, this.outputLen);
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (reply: Uint8Array | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener("inputreport", onReport);
        resolve(reply);
      };
      const onReport = (event: HIDInputReportEvent) => {
        const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
        if (isAjazzWirelessReply(data, cmd)) finish(data);
      };
      const timer = setTimeout(() => finish(null), WIRELESS_REPLY_TIMEOUT_MS);
      this.device.addEventListener("inputreport", onReport);
      this.device.sendReport(AJAZZ_AK820_PRO_REPORT_ID, frame as BufferSource).catch((error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener("inputreport", onReport);
        reject(error);
      });
    });
  }

  async readState(): Promise<AjazzAk820ProState> {
    return this.enqueue(async () => {
      await this.open();
      if (this.transport === "wireless") {
        const reply = await this.sendWirelessAndWait(AJAZZ_WIRELESS_CMD.PING);
        if (reply) {
          const pct = parseAjazzWirelessBattery(reply);
          if (pct !== null) this.batteryPercent = pct;
        }
      }
      return {
        transport: this.transport,
        lighting: { ...this.lighting },
        perKeyColors: { ...this.perKeyColors },
        keymapNormal: { ...this.keymapNormal },
        keymapFn: { ...this.keymapFn },
        macros: this.macros.map((m) => ({ ...m, events: [...m.events] })),
        sleepTimer: this.sleepTimer,
        system: { ...this.system },
        batteryPercent: this.batteryPercent,
        writeOnly: true,
      };
    });
  }

  async readStatus(): Promise<KeyboardStatus> {
    const state = await this.readState();
    const transportLabel = this.transport === "wireless"
      ? "2.4 GHz receiver · 0xFF60"
      : this.transport === "legacy"
        ? "USB · 0xFF13 feature reports"
        : "USB · 0xFF68 vendor reports";
    return {
      brand: "AJAZZ",
      name: this.product.name,
      ui: {
        family: "ajazz",
        settingsReady: true,
        defaultDisplayName: this.product.name,
      },
      connectionType: this.product.connectionType,
      connectionDetail: transportLabel,
      firmware: [],
      firmwareVersion: null,
      layout: "75% (82-key)",
      serial: null,
      activeProfile: null,
      profileCount: null,
      profileNames: [],
      batteryPercent: state.batteryPercent,
      batteryState: state.batteryPercent !== null ? "Discharging" : "Unknown",
      brightness: {
        value: state.lighting.brightness,
        min: AJAZZ_AK820_PRO_BRIGHTNESS_MIN,
        max: AJAZZ_AK820_PRO_BRIGHTNESS_MAX,
      },
      lightingEffects: AJAZZ_LIGHTING_EFFECTS,
      lightingEffect: AJAZZ_LIGHTING_EFFECTS.some((e) => e.id === String(state.lighting.effect))
        ? String(state.lighting.effect)
        : null,
      ajazz: state,
    };
  }

  async setLighting(lighting: AjazzAk820ProLighting): Promise<AjazzAk820ProLighting> {
    const next: AjazzAk820ProLighting = { ...lighting };
    await this.enqueue(async () => {
      await this.open();
      if (this.transport === "legacy") {
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(1));
        await this.sendLegacyCommand(ajazzLegacyLightingCmdPacket());
        await this.sendLegacyCommand(ajazzLegacyLightingDataPacket(next), false);
        await this.sendLegacyCommand(ajazzLegacyCommitPacket());
        await this.sendLegacyCommand(ajazzLegacySavePacket());
      } else if (this.transport === "vendor") {
        const frame = ajazzVendorFrame(
          AJAZZ_VENDOR_CMD.SET_LED_EFFECT,
          ajazzVendorLightingPayload(next),
          this.outputLen,
        );
        await this.device.sendReport(AJAZZ_AK820_PRO_REPORT_ID, frame as BufferSource);
      } else {
        await this.sendWirelessAndWait(
          AJAZZ_WIRELESS_CMD.SET_LED_EFFECT,
          ajazzWirelessLightingPayload(next),
        );
      }
      this.lighting = next;
    });
    return { ...this.lighting };
  }

  async setBrightness(value: number): Promise<number> {
    if (!Number.isInteger(value) || value < AJAZZ_AK820_PRO_BRIGHTNESS_MIN || value > AJAZZ_AK820_PRO_BRIGHTNESS_MAX) {
      throw new RangeError(`AJAZZ AK820 Pro brightness must be ${AJAZZ_AK820_PRO_BRIGHTNESS_MIN}-${AJAZZ_AK820_PRO_BRIGHTNESS_MAX}.`);
    }
    return (await this.setLighting({ ...this.lighting, brightness: value })).brightness;
  }

  async setLightingEffect(id: string): Promise<void> {
    if (!AJAZZ_LIGHTING_EFFECTS.some((effect) => effect.id === id)) {
      throw new RangeError(`Unknown AJAZZ AK820 Pro lighting effect "${id}".`);
    }
    await this.setLighting({ ...this.lighting, effect: Number(id) });
  }

  async setSleepTimer(timer: number): Promise<number> {
    if (!Number.isInteger(timer) || timer < 0 || timer > 3) {
      throw new RangeError("AJAZZ AK820 Pro sleep timer must be 0..3.");
    }
    await this.enqueue(async () => {
      await this.open();
      if (this.transport === "legacy") {
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
        await this.sendLegacyCommand(ajazzLegacySleepCmdPacket());
        await this.sendLegacyCommand(ajazzLegacySleepDataPacket(timer), false);
        await this.sendLegacyCommand(ajazzLegacyCommitPacket());
      } else if (this.transport === "wireless") {
        await this.sendWirelessAndWait(AJAZZ_WIRELESS_CMD.SET_SLEEP, ajazzWirelessSleepPayload(timer));
      } else {
        throw new Error("Sleep timer is not supported on the 0xFF68 vendor interface.");
      }
      this.sleepTimer = timer;
      this.system = { ...this.system, sleep: timer };
    });
    return this.sleepTimer;
  }

  async setSystemSettings(settings: AjazzSystemSettings): Promise<AjazzSystemSettings> {
    const next: AjazzSystemSettings = { ...settings };
    await this.enqueue(async () => {
      await this.open();
      if (this.transport === "legacy") {
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
        await this.sendLegacyCommand(ajazzLegacySleepCmdPacket());
        await this.sendLegacyCommand(ajazzSystemDataPacket(next), false);
        await this.sendLegacyCommand(ajazzLegacyCommitPacket());
      } else if (this.transport === "wireless") {
        await this.sendWirelessAndWait(AJAZZ_WIRELESS_CMD.SET_SLEEP, ajazzWirelessSystemPayload(next));
      } else {
        throw new Error("System settings are not supported on the 0xFF68 vendor interface.");
      }
      this.system = next;
      this.sleepTimer = next.sleep;
    });
    return { ...this.system };
  }

  /**
   * Upload per-key RGB colors (Custom mode `0x80`, wired `0xFF13` only).
   * Switches to Custom mode `0x80`, writes the 576-byte color table via `0x23`,
   * commits, and saves to flash.
   */
  async setPerKeyColors(colors: Readonly<Record<number, string>>): Promise<Record<number, string>> {
    if (this.transport !== "legacy") {
      throw new Error("Per-key RGB colors are only supported over the wired USB connection (0xFF13).");
    }
    const nextColors: Record<number, string> = { ...colors };
    const table = ajazzColorTable(nextColors);
    const packets = ajazzSplitPackets(table);
    await this.enqueue(async () => {
      await this.open();
      const customLighting: AjazzAk820ProLighting = { ...this.lighting, effect: 0x80 };
      await this.sendLegacyCommand(ajazzLegacyBeginPacket(1));
      await this.sendLegacyCommand(ajazzLegacyLightingCmdPacket());
      await this.sendLegacyCommand(ajazzLegacyLightingDataPacket(customLighting), false);
      await this.sendLegacyCommand(ajazzLegacyCommitPacket());

      await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
      await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.PER_KEY_RGB, 0, packets.length));
      for (const packet of packets) {
        await this.sendLegacyCommand(packet, false);
      }
      await this.sendLegacyCommand(ajazzLegacyCommitPacket());
      await this.sendLegacyCommand(ajazzLegacySavePacket());

      this.lighting = customLighting;
      this.perKeyColors = nextColors;
    });
    return { ...this.perKeyColors };
  }

  /**
   * Upload macros and Normal/Fn keymap tables (supported on both wired `0xFF13`
   * and 2.4 GHz wireless `0xFF60`). Macros are written first, then keymaps.
   */
  async setKeymapAndMacros(
    normalBindings: Readonly<Record<number, AjazzKeyBinding>>,
    fnBindings: Readonly<Record<number, AjazzKeyBinding>>,
    macros: readonly AjazzMacroDef[],
  ): Promise<void> {
    const nextNormal = { ...normalBindings };
    const nextFn = { ...fnBindings };
    const nextMacros = macros.map((m) => ({ ...m, events: [...m.events] }));
    const normalTable = ajazzKeyTable(nextNormal);
    const fnTable = ajazzKeyTable(nextFn);

    await this.enqueue(async () => {
      await this.open();
      if (this.transport === "legacy") {
        if (nextMacros.length > 0) {
          const macroBlock = ajazzEncodeMacroBlock(nextMacros, 64);
          const macroPackets = ajazzSplitPackets(macroBlock);
          await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.MACRO_ERASE, 0, 0));
          await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.MACRO_WRITE, 0, macroPackets.length));
          for (const packet of macroPackets) {
            await this.sendLegacyCommand(packet, false);
          }
          await this.sendLegacyCommand(ajazzLegacyCommitPacket());
        }
        const normalPackets = ajazzSplitPackets(normalTable);
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
        await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.KEYMAP, 0, normalPackets.length));
        for (const packet of normalPackets) {
          await this.sendLegacyCommand(packet, false);
        }
        await this.sendLegacyCommand(ajazzLegacyCommitPacket());

        const fnPackets = ajazzSplitPackets(fnTable);
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
        await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.KEYMAP_FN, 0, fnPackets.length));
        for (const packet of fnPackets) {
          await this.sendLegacyCommand(packet, false);
        }
        await this.sendLegacyCommand(ajazzLegacyCommitPacket());
        await this.sendLegacyCommand(ajazzLegacySavePacket());
      } else if (this.transport === "wireless") {
        if (nextMacros.length > 0) {
          const macroBlock = ajazzEncodeMacroBlock(nextMacros, 28);
          const lastLen = macroBlock.length % 28 || 28;
          for (const frame of ajazzWirelessFrames(AJAZZ_WIRELESS_CMD.MACROS, macroBlock, lastLen)) {
            await this.sendWirelessFrameRaw(frame, AJAZZ_WIRELESS_CMD.MACROS);
          }
        }
        for (const frame of ajazzWirelessFrames(AJAZZ_WIRELESS_CMD.KEYMAP, normalTable)) {
          await this.sendWirelessFrameRaw(frame, AJAZZ_WIRELESS_CMD.KEYMAP);
        }
        for (const frame of ajazzWirelessFrames(AJAZZ_WIRELESS_CMD.KEYMAP_FN, fnTable)) {
          await this.sendWirelessFrameRaw(frame, AJAZZ_WIRELESS_CMD.KEYMAP_FN);
        }
      } else {
        throw new Error("Keymap and macros are not supported on the 0xFF68 vendor interface.");
      }
      this.keymapNormal = nextNormal;
      this.keymapFn = nextFn;
      this.macros = nextMacros;
    });
  }

  private async sendWirelessFrameRaw(frame: Uint8Array<ArrayBuffer>, cmd: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener("inputreport", onReport);
        resolve();
      };
      const onReport = (event: HIDInputReportEvent) => {
        const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
        if (isAjazzWirelessReply(data, cmd)) finish();
      };
      const timer = setTimeout(() => finish(), WIRELESS_REPLY_TIMEOUT_MS);
      this.device.addEventListener("inputreport", onReport);
      this.device.sendReport(AJAZZ_AK820_PRO_REPORT_ID, frame as BufferSource).catch((error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener("inputreport", onReport);
        reject(error);
      });
    });
  }

  /**
   * Upload a still image or animated GIF to the 1.14" 128×128 TFT screen.
   * Requires wired USB (`0xFF13` control interface + `0xFF68` 4096-byte data interface).
   */
  async uploadScreen(
    frames: readonly AjazzScreenFrame[],
    screenDevice: HIDDevice,
    onProgress?: (sentBlocks: number, totalBlocks: number) => void,
  ): Promise<void> {
    if (this.transport !== "legacy") {
      throw new Error("TFT screen upload is only supported over the wired USB connection (0xFF13 + 0xFF68).");
    }
    const blocks = ajazzScreenBlocks(frames);
    await this.enqueue(async () => {
      await this.open();
      if (!screenDevice.opened) await screenDevice.open();

      await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
      await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.SCREEN, 1, blocks.length));

      for (let i = 0; i < blocks.length; i += 1) {
        const block = blocks[i]!;
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            screenDevice.removeEventListener("inputreport", onAck);
            resolve();
          };
          const onAck = (event: HIDInputReportEvent) => {
            const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
            if (data.length >= 3 && data[0] === 0x01 && data[1] === 0x5a && data[2] === 0x02) {
              finish();
            }
          };
          const timer = setTimeout(() => finish(), 1500);
          screenDevice.addEventListener("inputreport", onAck);
          screenDevice.sendReport(AJAZZ_AK820_PRO_REPORT_ID, block as BufferSource).catch((error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            screenDevice.removeEventListener("inputreport", onAck);
            reject(error);
          });
        });
        onProgress?.(i + 1, blocks.length);
      }

      await this.sendLegacyCommand(ajazzLegacyCommitPacket());
    });
  }

  async syncClock(date: Date = new Date()): Promise<void> {
    await this.enqueue(async () => {
      await this.open();
      if (this.transport === "legacy") {
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(1));
        await this.sendLegacyCommand(ajazzLegacyClockCmdPacket());
        await this.sendLegacyCommand(ajazzLegacyClockDataPacket(date), false);
        await this.sendLegacyCommand(ajazzLegacyCommitPacket());
      } else if (this.transport === "wireless") {
        await this.sendWirelessAndWait(AJAZZ_WIRELESS_CMD.SYNC_TIME, ajazzWirelessClockPayload(date));
      } else {
        throw new Error("Clock sync is not supported on the 0xFF68 vendor interface.");
      }
    });
  }
}

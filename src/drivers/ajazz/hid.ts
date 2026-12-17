import type { KeyboardLightingEffect, KeyboardStatus } from "../keyboard-types.ts";
import {
  AJAZZ_AK820_PRO_BRIGHTNESS_MAX,
  AJAZZ_AK820_PRO_BRIGHTNESS_MIN,
  AJAZZ_AK820_PRO_DEFAULT_LIGHTING,
  AJAZZ_AK820_PRO_DEFAULT_SYSTEM,
  AJAZZ_AK820_PRO_DIRECTIONS,
  AJAZZ_AK820_PRO_DONGLE_ALT_PID,
  AJAZZ_AK820_PRO_DONGLE_PID,
  AJAZZ_AK820_PRO_EFFECTS,
  AJAZZ_AK820_PRO_LEGACY_PACKET_LENGTH,
  AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE,
  AJAZZ_AK820_PRO_PRODUCTS,
  AJAZZ_AK820_PRO_REPORT_ID,
  AJAZZ_AK820_PRO_SPEED_MAX,
  AJAZZ_AK820_PRO_SPEED_MIN,
  AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE,
  AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH,
  AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE,
  AJAZZ_LEGACY_CMD,
  AJAZZ_SCREEN_BLOCK_BYTES,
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
  ajazzMacroDataLength,
  ajazzScreenBlocks,
  ajazzSplitPackets,
  ajazzSum16,
  ajazzSystemDataPacket,
  ajazzVendorFrame,
  ajazzVendorLightingPayload,
  ajazzWirelessClockPayload,
  ajazzWirelessFrame,
  ajazzWirelessFrames,
  ajazzWirelessLightingPayload,
  ajazzWirelessSystemPayload,
  isAjazzWirelessEcho,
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
const SCREEN_ACK_TIMEOUT_MS = 3000;
const RETRIES = 3;
const MACRO_CHUNK = 28;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const isIntIn = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

function validateLighting(lighting: AjazzAk820ProLighting): void {
  if (!AJAZZ_AK820_PRO_EFFECTS.some((effect) => effect.id === lighting.effect)) {
    throw new RangeError(`Unknown AJAZZ AK820 Pro lighting effect ${lighting.effect}.`);
  }
  if (typeof lighting.color !== "string" || !/^#?[0-9a-f]{6}$/i.test(lighting.color.trim())) {
    throw new RangeError(`AJAZZ AK820 Pro colour "${lighting.color}" must be #rrggbb.`);
  }
  if (typeof lighting.rainbow !== "boolean") throw new RangeError("AJAZZ AK820 Pro rainbow must be a boolean.");
  if (!isIntIn(lighting.brightness, AJAZZ_AK820_PRO_BRIGHTNESS_MIN, AJAZZ_AK820_PRO_BRIGHTNESS_MAX)) {
    throw new RangeError(`AJAZZ AK820 Pro brightness must be ${AJAZZ_AK820_PRO_BRIGHTNESS_MIN}-${AJAZZ_AK820_PRO_BRIGHTNESS_MAX}.`);
  }
  if (!isIntIn(lighting.speed, AJAZZ_AK820_PRO_SPEED_MIN, AJAZZ_AK820_PRO_SPEED_MAX)) {
    throw new RangeError(`AJAZZ AK820 Pro speed must be ${AJAZZ_AK820_PRO_SPEED_MIN}-${AJAZZ_AK820_PRO_SPEED_MAX}.`);
  }
  if (!AJAZZ_AK820_PRO_DIRECTIONS.some((direction) => direction.id === lighting.direction)) {
    throw new RangeError("AJAZZ AK820 Pro direction must be 0 (right / down) or 1 (left / up).");
  }
}

function validateSystem(settings: AjazzSystemSettings): void {
  for (const key of ["blockWin", "blockAltF4", "blockAltTab", "fnToggle"] as const) {
    if (typeof settings[key] !== "boolean") throw new RangeError(`AJAZZ AK820 Pro ${key} must be a boolean.`);
  }
  if (!isIntIn(settings.sleep, 0, 3)) throw new RangeError("AJAZZ AK820 Pro sleep timer must be 0..3.");
  if (!isIntIn(settings.response, 1, 5)) throw new RangeError("AJAZZ AK820 Pro response level must be 1..5.");
}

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

function reportBytes(event: HIDInputReportEvent): Uint8Array {
  return new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength).slice();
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
  private system: AjazzSystemSettings = { ...AJAZZ_AK820_PRO_DEFAULT_SYSTEM };
  private systemKnown = false;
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
      // Only claim the 32-byte MI_03 control interface (not the 64-byte MI_04 node).
      if (maxOutputReportLength(device.collections, AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE) !== AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH) {
        return undefined;
      }
      return { product, transport: "wireless", outputLen: AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH };
    }

    if (hasUsagePage(device.collections, AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE)
      && hasFeatureReports(device.collections, AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE)) {
      return { product, transport: "legacy", outputLen: 64 };
    }

    if (hasUsagePage(device.collections, AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE)) {
      const len = maxOutputReportLength(device.collections, AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE);
      // Stock 0xFF13 firmware exposes a 4096-byte 0xFF68 interface for TFT screen
      // block uploads - never claim that as the 64-byte 0xAA vendor control channel.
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

  private async legacyUpload(
    commands: (packetCount: number) => readonly Uint8Array<ArrayBuffer>[],
    data: Uint8Array,
    what: string,
  ): Promise<void> {
    const packets = ajazzSplitPackets(data);
    const expected = ajazzSum16(data);
    for (let attempt = 0; attempt < RETRIES; attempt += 1) {
      for (const command of commands(packets.length)) await this.sendLegacyCommand(command);
      for (const packet of packets) await this.sendLegacyCommand(packet, false);
      const reply = await this.sendLegacyCommand(ajazzLegacyCommitPacket());
      if (reply && reply.length >= 6 && (reply[4]! | (reply[5]! << 8)) === expected) return;
    }
    throw new Error(`The AJAZZ AK820 Pro did not accept the ${what}.`);
  }

  private async legacyTable(command: number, table: Uint8Array, what: string): Promise<void> {
    await this.legacyUpload(
      (count) => [ajazzLegacyBeginPacket(0), ajazzLegacyControlPacket(command, 0, count)],
      table,
      what,
    );
    await this.sendLegacyCommand(ajazzLegacySavePacket());
  }

  private async legacyLighting(lighting: AjazzAk820ProLighting): Promise<void> {
    await this.sendLegacyCommand(ajazzLegacyBeginPacket(1));
    await this.sendLegacyCommand(ajazzLegacyLightingCmdPacket());
    await this.sendLegacyCommand(ajazzLegacyLightingDataPacket(lighting), false);
    await this.sendLegacyCommand(ajazzLegacyCommitPacket());
    await this.sendLegacyCommand(ajazzLegacySavePacket());
  }

  private async wirelessAttempt(frame: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
    let onReport: (event: HIDInputReportEvent) => void = () => {};
    const echo = new Promise<Uint8Array>((resolve) => {
      onReport = (event) => {
        const data = reportBytes(event);
        if (isAjazzWirelessEcho(data, frame)) resolve(data);
      };
    });
    this.device.addEventListener("inputreport", onReport);
    try {
      await this.device.sendReport(AJAZZ_AK820_PRO_REPORT_ID, frame as BufferSource);
      return await Promise.race([echo, this.wait(WIRELESS_REPLY_TIMEOUT_MS).then(() => null)]);
    } finally {
      this.device.removeEventListener("inputreport", onReport);
    }
  }

  private async wirelessSend(frames: readonly Uint8Array<ArrayBuffer>[]): Promise<void> {
    await this.open();
    for (const frame of frames) {
      let reply: Uint8Array | null = null;
      for (let attempt = 0; attempt < RETRIES && !reply; attempt += 1) reply = await this.wirelessAttempt(frame);
      if (!reply) {
        throw new Error("The AJAZZ 2.4 GHz receiver did not answer. Wake the keyboard with a key press and try again.");
      }
    }
  }

  private wirelessCommand(cmd: number, payload: Uint8Array): Promise<void> {
    return this.wirelessSend([ajazzWirelessFrame(cmd, payload, 0, this.outputLen)]);
  }

  async readState(): Promise<AjazzAk820ProState> {
    return this.enqueue(async () => {
      await this.open();
      if (this.transport === "wireless") {
        const ping = ajazzWirelessFrame(AJAZZ_WIRELESS_CMD.PING, new Uint8Array(0), 0, this.outputLen);
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const reply = await this.wirelessAttempt(ping);
          if (!reply) continue;
          const pct = parseAjazzWirelessBattery(reply);
          if (pct !== null) this.batteryPercent = pct;
          break;
        }
      }
      return structuredClone({
        transport: this.transport,
        lighting: this.lighting,
        perKeyColors: this.perKeyColors,
        keymapNormal: this.keymapNormal,
        keymapFn: this.keymapFn,
        macros: this.macros,
        sleepTimer: this.system.sleep,
        system: this.system,
        batteryPercent: this.batteryPercent,
        writeOnly: true,
      });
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
      layout: "75% (81-key)",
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

  private updateLighting(patch: Partial<AjazzAk820ProLighting>): Promise<AjazzAk820ProLighting> {
    return this.enqueue(async () => {
      const next: AjazzAk820ProLighting = { ...this.lighting, ...patch };
      validateLighting(next);
      await this.open();
      if (this.transport === "legacy") {
        await this.legacyLighting(next);
      } else if (this.transport === "vendor") {
        const frame = ajazzVendorFrame(
          AJAZZ_VENDOR_CMD.SET_LED_EFFECT,
          ajazzVendorLightingPayload(next),
          this.outputLen,
        );
        await this.device.sendReport(AJAZZ_AK820_PRO_REPORT_ID, frame as BufferSource);
      } else {
        await this.wirelessCommand(AJAZZ_WIRELESS_CMD.SET_LED_EFFECT, ajazzWirelessLightingPayload(next));
      }
      this.lighting = next;
      return { ...next };
    });
  }

  async setLighting(lighting: AjazzAk820ProLighting): Promise<AjazzAk820ProLighting> {
    validateLighting(lighting);
    return this.updateLighting({ ...lighting });
  }

  async setBrightness(value: number): Promise<number> {
    if (!isIntIn(value, AJAZZ_AK820_PRO_BRIGHTNESS_MIN, AJAZZ_AK820_PRO_BRIGHTNESS_MAX)) {
      throw new RangeError(`AJAZZ AK820 Pro brightness must be ${AJAZZ_AK820_PRO_BRIGHTNESS_MIN}-${AJAZZ_AK820_PRO_BRIGHTNESS_MAX}.`);
    }
    return (await this.updateLighting({ brightness: value })).brightness;
  }

  async setLightingEffect(id: string): Promise<void> {
    if (!AJAZZ_LIGHTING_EFFECTS.some((effect) => effect.id === id)) {
      throw new RangeError(`Unknown AJAZZ AK820 Pro lighting effect "${id}".`);
    }
    await this.updateLighting({ effect: Number(id) });
  }

  private async writeSystem(next: AjazzSystemSettings): Promise<void> {
    await this.open();
    if (this.transport === "legacy") {
      await this.legacyUpload(
        () => [ajazzLegacyBeginPacket(0), ajazzLegacySleepCmdPacket()],
        ajazzSystemDataPacket(next),
        "system settings",
      );
    } else if (this.transport === "wireless") {
      await this.wirelessCommand(AJAZZ_WIRELESS_CMD.SET_SLEEP, ajazzWirelessSystemPayload(next));
    } else {
      throw new Error("System settings are not supported on the 0xFF68 vendor interface.");
    }
    this.system = next;
  }

  async setSleepTimer(timer: number): Promise<number> {
    if (!isIntIn(timer, 0, 3)) {
      throw new RangeError("AJAZZ AK820 Pro sleep timer must be 0..3.");
    }
    return this.enqueue(async () => {
      if (!this.systemKnown) {
        throw new Error("The AJAZZ AK820 Pro cannot report its system settings. Send all of them with setSystemSettings before changing only the sleep timer.");
      }
      await this.writeSystem({ ...this.system, sleep: timer });
      return this.system.sleep;
    });
  }

  async setSystemSettings(settings: AjazzSystemSettings): Promise<AjazzSystemSettings> {
    const next: AjazzSystemSettings = { ...settings };
    validateSystem(next);
    return this.enqueue(async () => {
      await this.writeSystem(next);
      this.systemKnown = true;
      return { ...this.system };
    });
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
    return this.enqueue(async () => {
      await this.open();
      const customLighting: AjazzAk820ProLighting = { ...this.lighting, effect: 0x80 };
      await this.legacyLighting(customLighting);
      this.lighting = customLighting;
      await this.legacyTable(AJAZZ_LEGACY_CMD.PER_KEY_RGB, table, "key colours");
      this.perKeyColors = nextColors;
      return { ...nextColors };
    });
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
    if (this.transport === "vendor") {
      throw new Error("Keymap and macros are not supported on the 0xFF68 vendor interface.");
    }
    const nextNormal = structuredClone(normalBindings) as Record<number, AjazzKeyBinding>;
    const nextFn = structuredClone(fnBindings) as Record<number, AjazzKeyBinding>;
    const nextMacros = structuredClone(macros) as AjazzMacroDef[];
    const macroIds = new Set(nextMacros.map((macro) => macro.id));
    for (const binding of [...Object.values(nextNormal), ...Object.values(nextFn)]) {
      if (binding.kind === "macro" && !macroIds.has(binding.macroId)) {
        throw new RangeError(`AJAZZ AK820 Pro key binding uses macro ${binding.macroId}, which is not in the macro list.`);
      }
    }
    const normalTable = ajazzKeyTable(nextNormal);
    const fnTable = ajazzKeyTable(nextFn);
    const macroBlock = ajazzEncodeMacroBlock(
      nextMacros,
      this.transport === "legacy" ? AJAZZ_AK820_PRO_LEGACY_PACKET_LENGTH : MACRO_CHUNK,
    );

    await this.enqueue(async () => {
      await this.open();
      if (this.transport === "legacy") {
        await this.legacyUpload(
          (count) => [
            ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.MACRO_ERASE, 0, 0),
            ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.MACRO_WRITE, 0, count),
          ],
          macroBlock,
          "macros",
        );
        this.macros = nextMacros;
        await this.legacyTable(AJAZZ_LEGACY_CMD.KEYMAP, normalTable, "key table");
        this.keymapNormal = nextNormal;
        await this.legacyTable(AJAZZ_LEGACY_CMD.KEYMAP_FN, fnTable, "Fn key table");
        this.keymapFn = nextFn;
      } else {
        await this.wirelessSend(
          ajazzWirelessFrames(AJAZZ_WIRELESS_CMD.MACROS, macroBlock, ajazzMacroDataLength(nextMacros) % MACRO_CHUNK),
        );
        this.macros = nextMacros;
        await this.wirelessSend(ajazzWirelessFrames(AJAZZ_WIRELESS_CMD.KEYMAP, normalTable));
        this.keymapNormal = nextNormal;
        await this.wirelessSend(ajazzWirelessFrames(AJAZZ_WIRELESS_CMD.KEYMAP_FN, fnTable));
        this.keymapFn = nextFn;
      }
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
    if (screenDevice === this.device
      || screenDevice.vendorId !== this.device.vendorId
      || screenDevice.productId !== this.device.productId
      || maxOutputReportLength(screenDevice.collections, AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE) !== AJAZZ_SCREEN_BLOCK_BYTES) {
      throw new Error("The screen upload needs the keyboard's 4096-byte 0xFF68 data interface.");
    }
    const blocks = ajazzScreenBlocks(frames);
    await this.enqueue(async () => {
      await this.open();
      const openedHere = !screenDevice.opened;
      if (openedHere) await screenDevice.open();
      try {
        await this.sendLegacyCommand(ajazzLegacyBeginPacket(0));
        await this.sendLegacyCommand(ajazzLegacyControlPacket(AJAZZ_LEGACY_CMD.SCREEN, 1, blocks.length));

        for (let i = 0; i < blocks.length; i += 1) {
          let onAck: (event: HIDInputReportEvent) => void = () => {};
          const ack = new Promise<true>((resolve) => {
            onAck = (event) => {
              const data = reportBytes(event);
              if (data[0] === 0x01 && data[1] === 0x5a && data[2] === 0x02) resolve(true);
            };
          });
          screenDevice.addEventListener("inputreport", onAck);
          try {
            await screenDevice.sendReport(AJAZZ_AK820_PRO_REPORT_ID, blocks[i]! as BufferSource);
            const acked = await Promise.race([ack, this.wait(SCREEN_ACK_TIMEOUT_MS).then(() => false)]);
            if (!acked) throw new Error(`No acknowledgement for screen block ${i + 1}/${blocks.length}.`);
          } finally {
            screenDevice.removeEventListener("inputreport", onAck);
          }
          onProgress?.(i + 1, blocks.length);
        }

        await this.sendLegacyCommand(ajazzLegacyCommitPacket());
      } finally {
        if (openedHere && screenDevice.opened) await screenDevice.close();
      }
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
        await this.wirelessCommand(AJAZZ_WIRELESS_CMD.SYNC_TIME, ajazzWirelessClockPayload(date));
      } else {
        throw new Error("Clock sync is not supported on the 0xFF68 vendor interface.");
      }
    });
  }
}

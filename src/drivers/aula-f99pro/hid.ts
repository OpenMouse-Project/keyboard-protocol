import type { KeyboardStatus } from "../keyboard-types.ts";
import {
  AULA_F99_PRO_COMMAND,
  AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX,
  AULA_F99_PRO_LIGHTING_EFFECTS,
  AULA_F99_PRO_LIGHTING_EFFECT_OFFSET,
  AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET,
  AULA_F99_PRO_LIGHTING_CUSTOM_BRIGHTNESS_OFFSET,
  AULA_F99_PRO_LIGHTING_TABLE_OFFSET,
  AULA_F99_PRO_LIGHTING_PAGE_SIZE,
  AULA_F99_PRO_RECEIVER_PID,
  AULA_F99_PRO_REPORT_ID,
  AULA_F99_PRO_USAGE,
  AULA_F99_PRO_USAGE_PAGE,
  AULA_F99_PRO_VENDOR_ID,
  applyAulaF99ProLightingPatch,
  decodeAulaF99ProFrame,
  decodeAulaF99ProLightingPage,
  encodeAulaF99ProReadRequest,
  fragmentAulaF99ProWrite,
  type AulaF99ProLightingPatch,
  type AulaF99ProState,
} from "@openmouse/keyboard-protocol/aula-f99pro";

const READ_TIMEOUT_MS = 1800;
const WRITE_FRAGMENT_DELAY_MS = 20;
const WRITE_SETTLE_DELAY_MS = 50;

function hasReceiverCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(
    (collection) =>
      (collection.usagePage === AULA_F99_PRO_USAGE_PAGE && collection.usage === AULA_F99_PRO_USAGE)
      || hasReceiverCollection(collection.children),
  );
}

interface PendingRead {
  command: number;
  total: number | null;
  chunks: Map<number, Uint8Array>;
  timer: ReturnType<typeof setTimeout>;
  resolve(value: Uint8Array): void;
  reject(error: Error): void;
}

/**
 * WebHID client for an AULA F99 Pro paired through its 2.4 GHz receiver.
 * The receiver's 0x13 protocol is distinct from both the wired protocol and
 * AULA Wireless8K. Only lighting-page writes are exposed here.
 */
export class AulaF99ProHidClient {
  readonly device: HIDDevice;
  private queue: Promise<unknown> = Promise.resolve();
  private listening = false;
  private pendingRead: PendingRead | null = null;
  private readonly onInputReport = (event: HIDInputReportEvent) => this.handleInputReport(event);

  constructor(device: HIDDevice) {
    this.device = device;
  }

  static isSupported(device: HIDDevice): boolean {
    if (device.vendorId !== AULA_F99_PRO_VENDOR_ID || device.productId !== AULA_F99_PRO_RECEIVER_PID) return false;
    return device.collections.length === 0 || hasReceiverCollection(device.collections);
  }

  get name(): string {
    return "AULA F99 Pro";
  }

  async open(): Promise<void> {
    if (!AulaF99ProHidClient.isSupported(this.device)) throw new Error("Not an AULA F99 Pro 2.4 GHz receiver.");
    if (!this.device.opened) await this.device.open();
    if (!this.listening) {
      this.device.addEventListener("inputreport", this.onInputReport);
      this.listening = true;
    }
  }

  async close(): Promise<void> {
    await this.run(async () => {
      if (this.listening) {
        this.device.removeEventListener("inputreport", this.onInputReport);
        this.listening = false;
      }
      if (this.pendingRead) this.failPendingRead(this.pendingRead, new Error("AULA F99 Pro receiver closed."));
      if (this.device.opened) await this.device.close();
    });
  }

  async readState(): Promise<AulaF99ProState> {
    return this.run(() => this.readStateInternal());
  }

  async readStatus(): Promise<KeyboardStatus> {
    return this.run(async () => {
      const state = await this.readStateInternal();
      return {
        brand: "AULA",
        name: this.name,
        ui: { family: "aula-f99pro", settingsReady: true, defaultDisplayName: this.name },
        connectionType: "Wireless",
        connectionDetail: "2.4 GHz receiver",
        firmware: [],
        firmwareVersion: null,
        layout: null,
        serial: null,
        activeProfile: null,
        profileCount: null,
        profileNames: [],
        batteryPercent: state.batteryPercent,
        batteryState: state.charging === null
          ? "Unknown"
          : state.charging ? "Charging" : state.batteryPercent === 100 ? "Full" : "Discharging",
        brightness: { value: state.brightness, min: 0, max: AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX },
        lightingEffects: AULA_F99_PRO_LIGHTING_EFFECTS.map((label, index) => ({ id: String(index), label })),
        lightingEffect: String(state.effect),
        aulaF99Pro: state,
      };
    });
  }

  async setLighting(patch: AulaF99ProLightingPatch): Promise<AulaF99ProState> {
    return this.run(async () => {
      await this.open();
      const current = await this.readLightingPage();
      const next = applyAulaF99ProLightingPatch(current, patch);
      await this.writeLightingPage(next);
      await this.delay(WRITE_SETTLE_DELAY_MS);
      const confirmed = await this.readLightingPage();
      if (!lightingPageMatches(next, confirmed)) throw new Error("AULA F99 Pro did not confirm the lighting change.");
      return this.readStateInternal();
    });
  }

  private async readStateInternal(): Promise<AulaF99ProState> {
    await this.open();
    const identity = await this.exchangeRead(AULA_F99_PRO_COMMAND.readIdentity);
    if (identity.length < 6 || identity[5] !== 0x58) {
      const code = identity[5] === undefined ? "unknown" : `0x${identity[5]!.toString(16).padStart(2, "0")}`;
      throw new Error(`The paired AULA receiver did not identify an F99 Pro keyboard (${code}).`);
    }

    let batteryPercent: number | null = null;
    let charging: boolean | null = null;
    try {
      const battery = await this.exchangeRead(AULA_F99_PRO_COMMAND.readBattery);
      if (battery.length >= 2 && battery[0]! <= 100) {
        batteryPercent = battery[0]!;
        charging = (battery[1]! & 0x10) !== 0;
      }
    } catch {
      // Some receiver/firmware revisions do not answer power while the board sleeps.
    }

    const lighting = decodeAulaF99ProLightingPage(await this.readLightingPage());
    return { modelCode: identity[5]!, batteryPercent, charging, ...lighting };
  }

  private async readLightingPage(): Promise<Uint8Array> {
    const page = await this.exchangeRead(AULA_F99_PRO_COMMAND.readLightingPage);
    if (page.length < AULA_F99_PRO_LIGHTING_PAGE_SIZE) {
      throw new Error(`AULA F99 Pro returned an incomplete lighting page (${page.length} bytes).`);
    }
    return page.slice(0, AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  }

  private async writeLightingPage(page: Uint8Array): Promise<void> {
    const frames = fragmentAulaF99ProWrite(AULA_F99_PRO_COMMAND.writeLightingPage, page);
    for (let index = 0; index < frames.length; index += 1) {
      await this.sendFrame(frames[index]!);
      if (index + 1 < frames.length) await this.delay(WRITE_FRAGMENT_DELAY_MS);
    }
  }

  private exchangeRead(command: number): Promise<Uint8Array> {
    if (this.pendingRead) return Promise.reject(new Error("An AULA F99 Pro read is already in progress."));
    return new Promise<Uint8Array>((resolve, reject) => {
      const pending: PendingRead = {
        command,
        total: null,
        chunks: new Map(),
        timer: setTimeout(() => this.failPendingRead(pending, new Error("AULA F99 Pro receiver did not answer.")), READ_TIMEOUT_MS),
        resolve,
        reject,
      };
      this.pendingRead = pending;
      void this.sendFrame(encodeAulaF99ProReadRequest(command)).catch((error: unknown) => {
        this.failPendingRead(pending, asError(error));
      });
    });
  }

  private handleInputReport(event: HIDInputReportEvent): void {
    if (event.reportId !== AULA_F99_PRO_REPORT_ID) return;
    const packet = decodeAulaF99ProFrame(event.data);
    const pending = this.pendingRead;
    if (!packet || !pending || packet.command !== pending.command || packet.operation !== "read") return;
    if (packet.rejected) {
      this.failPendingRead(pending, new Error(`AULA F99 Pro rejected read command 0x${packet.command.toString(16)}.`));
      return;
    }
    if (pending.total !== null && pending.total !== packet.total) return;
    pending.total = packet.total;
    pending.chunks.set(packet.index, packet.payload);
    if (pending.chunks.size !== pending.total) return;

    const length = Array.from(pending.chunks.values()).reduce((sum, chunk) => sum + chunk.length, 0);
    const result = new Uint8Array(length);
    let offset = 0;
    for (let index = 0; index < pending.total; index += 1) {
      const chunk = pending.chunks.get(index);
      if (!chunk) return;
      result.set(chunk, offset);
      offset += chunk.length;
    }
    this.pendingRead = null;
    clearTimeout(pending.timer);
    pending.resolve(result);
  }

  private failPendingRead(pending: PendingRead, error: Error): void {
    if (this.pendingRead !== pending) return;
    this.pendingRead = null;
    clearTimeout(pending.timer);
    pending.reject(error);
  }

  private async sendFrame(frame: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.device.sendReport(AULA_F99_PRO_REPORT_ID, frame.subarray(1));
  }

  private run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

function lightingPageMatches(expected: Uint8Array, actual: Uint8Array): boolean {
  const effect = expected[AULA_F99_PRO_LIGHTING_EFFECT_OFFSET]!;
  if (
    actual[AULA_F99_PRO_LIGHTING_EFFECT_OFFSET] !== effect
    || actual[AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET] !== expected[AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET]
  ) return false;
  if (effect === 19) {
    return actual[AULA_F99_PRO_LIGHTING_CUSTOM_BRIGHTNESS_OFFSET]
      === expected[AULA_F99_PRO_LIGHTING_CUSTOM_BRIGHTNESS_OFFSET];
  }
  const slot = AULA_F99_PRO_LIGHTING_TABLE_OFFSET + Math.max(0, effect - 1) * 2;
  return actual[slot] === expected[slot] && actual[slot + 1] === expected[slot + 1];
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

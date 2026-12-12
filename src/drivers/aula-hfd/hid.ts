import type { KeyboardCommonControls, KeyboardStatus } from "../keyboard-types.ts";
import {
  AULA_HFD_BLOCK_SIZE,
  AULA_HFD_COMMAND,
  AULA_HFD_CUSTOM_LIGHTING_MODE,
  AULA_HFD_LIGHTING_MAX_BRIGHTNESS,
  AULA_HFD_LIGHTING_MODES,
  AULA_HFD_POLLING_RATES,
  AULA_HFD_REPORT_ID,
  applyAulaHfdSocdPair,
  assembleAulaHfdBlock,
  aulaHfdProduct,
  clearAulaHfdSocd,
  decodeAulaHfdCustomLed,
  decodeAulaHfdDeviceInfo,
  decodeAulaHfdGameMode,
  decodeAulaHfdKeyMatrix,
  decodeAulaHfdLighting,
  decodeAulaHfdMagneticRt,
  decodeAulaHfdReply,
  encodeAulaHfdCustomLed,
  encodeAulaHfdGameMode,
  encodeAulaHfdKeyMatrix,
  encodeAulaHfdLighting,
  encodeAulaHfdMagneticRt,
  encodeAulaHfdTransfer,
  reportSizeForTransport,
  type AulaHfdAckReply,
  type AulaHfdCustomLedEntry,
  type AulaHfdDeviceInfo,
  type AulaHfdGameModePatch,
  type AulaHfdGameModeSettings,
  type AulaHfdKeyBinding,
  type AulaHfdKeyboardState,
  type AulaHfdLightingPatch,
  type AulaHfdLightingState,
  type AulaHfdMagneticRtEntry,
  type AulaHfdProduct,
  type AulaHfdSocdPair,
} from "@openmouse/keyboard-protocol/aula-hfd";

const CHUNK_TIMEOUT_MS = 1200;
const CHUNK_MAX_RETRIES = 2;
const RECEIVER_INTER_CHUNK_DELAY_MS = 25;
const RECEIVER_BLOCK_SETTLE_DELAY_MS = 180;
const RECEIVER_CUSTOM_LED_COMMIT_DELAY_MS = 300;
const USB_BLOCK_SETTLE_DELAY_MS = 20;

const AULA_HFD_LIGHTING_EFFECTS = AULA_HFD_LIGHTING_MODES
  .map((label, mode) => ({ id: String(mode), label }))
  .filter((entry) => Number(entry.id) >= 1 && Number(entry.id) < AULA_HFD_CUSTOM_LIGHTING_MODE);

function hasExpectedCollection(collections: readonly HIDCollectionInfo[], usagePage: number, usage: number): boolean {
  return collections.some(
    (collection) =>
      (collection.usagePage === usagePage && collection.usage === usage)
      || hasExpectedCollection(collection.children, usagePage, usage),
  );
}

interface PendingChunkReply {
  cmd: number;
  addr: number;
  timer: ReturnType<typeof setTimeout>;
  resolve(reply: AulaHfdAckReply): void;
  reject(error: Error): void;
}

/**
 * WebHID client for AULA / SONiX HFD (`0xAA`/`0x55`) Hall-effect keyboards
 * such as the AULA MINI60HE MAX over USB wired (`0x0C45:0x80A1`) or its
 * 2.4 GHz wireless receiver (`0x0C45:0xFEFC`).
 */
export class AulaHfdKeyboardHidClient implements KeyboardCommonControls {
  readonly device: HIDDevice;
  private queue: Promise<unknown> = Promise.resolve();
  private listening = false;
  private pendingChunk: PendingChunkReply | null = null;
  private readonly onInputReport = (event: HIDInputReportEvent) => this.handleInputReport(event);

  constructor(device: HIDDevice) {
    this.device = device;
  }

  static productFor(device: HIDDevice): AulaHfdProduct | undefined {
    const product = aulaHfdProduct(device.vendorId, device.productId);
    if (!product) return undefined;
    if (device.collections.length === 0) return product;
    return hasExpectedCollection(device.collections, product.usagePage, product.usage) ? product : undefined;
  }

  static isSupported(device: HIDDevice): boolean {
    return AulaHfdKeyboardHidClient.productFor(device) !== undefined;
  }

  private requireProduct(): AulaHfdProduct {
    const product = AulaHfdKeyboardHidClient.productFor(this.device);
    if (!product) throw new Error("Not a supported AULA HFD (`0xAA`/`0x55`) keyboard interface.");
    return product;
  }

  async open(): Promise<void> {
    this.requireProduct();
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
      if (this.pendingChunk) {
        this.failPendingChunk(this.pendingChunk, new Error("AULA HFD device closed."));
      }
      if (this.device.opened) await this.device.close();
    });
  }

  async readStatus(): Promise<KeyboardStatus> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();

      const infoRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getDeviceInfo, AULA_HFD_BLOCK_SIZE.deviceInfo, null);
      const deviceInfo: AulaHfdDeviceInfo = decodeAulaHfdDeviceInfo(infoRaw);
      await this.settle(product);

      const gameRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getGameMode, AULA_HFD_BLOCK_SIZE.gameMode, null);
      const gameMode: AulaHfdGameModeSettings = decodeAulaHfdGameMode(gameRaw);
      await this.settle(product);

      const lightRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const lighting: AulaHfdLightingState = decodeAulaHfdLighting(lightRaw);

      const state: AulaHfdKeyboardState = {
        deviceInfo,
        gameMode,
        lighting,
        verified: product.verified,
      };

      const isCustom = lighting.mode === AULA_HFD_CUSTOM_LIGHTING_MODE;
      return {
        brand: "AULA",
        name: product.name,
        connectionType: product.transport === "receiver" ? "Wireless" : "Wired",
        connectionDetail: product.transport === "receiver" ? "2.4 GHz receiver" : "USB wired",
        firmware: [deviceInfo.firmwareVersion],
        firmwareVersion: deviceInfo.firmwareVersion,
        layout: "61-key 60% ANSI",
        serial: null,
        activeProfile: null,
        profileCount: 1,
        profileNames: [null],
        pollingRateHz: gameMode.pollingRateHz,
        supportedPollingRates: [...AULA_HFD_POLLING_RATES],
        batteryPercent: deviceInfo.batteryPercent,
        batteryState: deviceInfo.charging
          ? "Charging"
          : deviceInfo.batteryPercent === 100 ? "Full" : "Discharging",
        brightness: {
          value: lighting.brightness,
          min: 0,
          max: AULA_HFD_LIGHTING_MAX_BRIGHTNESS,
        },
        lightingEffects: AULA_HFD_LIGHTING_EFFECTS,
        lightingEffect: !isCustom && lighting.mode >= 1 ? String(lighting.mode) : null,
        aulaHfd: state,
        ui: {
          family: "aula-hfd",
          settingsReady: true,
          defaultDisplayName: product.name,
        },
      };
    });
  }

  async setPollingRate(hz: number): Promise<number> {
    const updated = await this.setGameMode({ pollingRateHz: hz });
    if (updated.pollingRateHz !== hz) {
      throw new Error(`AULA HFD polling rate write did not persist (expected ${hz}, read ${updated.pollingRateHz}).`);
    }
    return updated.pollingRateHz;
  }

  async setGameMode(patch: AulaHfdGameModePatch): Promise<AulaHfdGameModeSettings> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getGameMode, AULA_HFD_BLOCK_SIZE.gameMode, null);
      const next = encodeAulaHfdGameMode(patch, base);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setGameMode, AULA_HFD_BLOCK_SIZE.gameMode, next);
      await this.settle(product);
      const confirmed = await this.transferBlock(product, AULA_HFD_COMMAND.getGameMode, AULA_HFD_BLOCK_SIZE.gameMode, null);
      const decoded = decodeAulaHfdGameMode(confirmed);
      if (patch.pollingRateHz !== undefined && decoded.pollingRateHz !== patch.pollingRateHz) {
        throw new Error(`AULA HFD polling rate did not persist (expected ${patch.pollingRateHz}, read ${decoded.pollingRateHz}).`);
      }
      if (patch.disableWinKey !== undefined && decoded.disableWinKey !== patch.disableWinKey) {
        throw new Error("AULA HFD game-mode lock write did not persist.");
      }
      return decoded;
    });
  }

  async setBrightness(value: number): Promise<number> {
    const updated = await this.setLighting({ brightness: value });
    if (updated.brightness !== value) {
      throw new Error(`AULA HFD brightness write did not persist (expected ${value}, read ${updated.brightness}).`);
    }
    return updated.brightness;
  }

  async setLightingEffect(id: string): Promise<void> {
    if (!AULA_HFD_LIGHTING_EFFECTS.some((effect) => effect.id === id)) {
      throw new RangeError(`Unknown AULA HFD lighting effect "${id}".`);
    }
    await this.setLighting({ mode: Number(id) });
  }

  async setLighting(patch: AulaHfdLightingPatch): Promise<AulaHfdLightingState> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const next = encodeAulaHfdLighting(patch, base);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const confirmed = decodeAulaHfdLighting(confirmedRaw);
      if (patch.mode !== undefined && confirmed.mode !== patch.mode) {
        throw new Error(`AULA HFD lighting mode did not persist (expected ${patch.mode}, read ${confirmed.mode}).`);
      }
      return confirmed;
    });
  }

  async readCustomLed(): Promise<AulaHfdCustomLedEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const raw = await this.transferBlock(product, AULA_HFD_COMMAND.getCustomLed, AULA_HFD_BLOCK_SIZE.customLed, null);
      return decodeAulaHfdCustomLed(raw);
    });
  }

  /**
   * Writes per-key RGB (`0x24`), waits for flash commit (`300ms` required over
   * 2.4 GHz), and switches the lighting mode to Custom (`0x23`, mode `20`).
   */
  async setCustomLed(
    entries: readonly AulaHfdCustomLedEntry[],
    lightingPatch: Omit<AulaHfdLightingPatch, "mode"> = { brightness: AULA_HFD_LIGHTING_MAX_BRIGHTNESS },
  ): Promise<AulaHfdCustomLedEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const baseCustom = await this.transferBlock(product, AULA_HFD_COMMAND.getCustomLed, AULA_HFD_BLOCK_SIZE.customLed, null);
      const nextCustom = encodeAulaHfdCustomLed(entries, baseCustom);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setCustomLed, AULA_HFD_BLOCK_SIZE.customLed, nextCustom);

      await this.delay(product.transport === "receiver" ? RECEIVER_CUSTOM_LED_COMMIT_DELAY_MS : USB_BLOCK_SETTLE_DELAY_MS);
      const baseLight = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const nextLight = encodeAulaHfdLighting({ ...lightingPatch, mode: AULA_HFD_CUSTOM_LIGHTING_MODE }, baseLight);
      await this.transferBlock(product, AULA_HFD_COMMAND.setLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, nextLight);

      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getCustomLed, AULA_HFD_BLOCK_SIZE.customLed, null);
      return decodeAulaHfdCustomLed(confirmedRaw);
    });
  }

  async readMagneticRt(): Promise<AulaHfdMagneticRtEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const raw = await this.transferBlock(product, AULA_HFD_COMMAND.getMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, null);
      return decodeAulaHfdMagneticRt(raw);
    });
  }

  async setMagneticRt(updates: readonly Partial<AulaHfdMagneticRtEntry>[]): Promise<AulaHfdMagneticRtEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, null);
      const next = encodeAulaHfdMagneticRt(updates, base);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, null);
      const confirmed = decodeAulaHfdMagneticRt(confirmedRaw);
      for (const patch of updates) {
        const entry = confirmed[patch.slot!];
        if (!entry) continue;
        if (patch.actuationMm !== undefined && Math.abs(entry.actuationMm - patch.actuationMm) > 0.011) {
          throw new Error(`AULA HFD actuation for slot ${patch.slot} did not persist.`);
        }
      }
      return confirmed;
    });
  }

  async readKeyMatrix(layer: "main" | "fn" = "main"): Promise<AulaHfdKeyBinding[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const cmd = layer === "fn" ? AULA_HFD_COMMAND.getFnKey : AULA_HFD_COMMAND.getKey;
      const raw = await this.transferBlock(product, cmd, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      return decodeAulaHfdKeyMatrix(raw);
    });
  }

  async setKeyMatrix(bindings: readonly AulaHfdKeyBinding[], layer: "main" | "fn" = "main"): Promise<AulaHfdKeyBinding[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const readCmd = layer === "fn" ? AULA_HFD_COMMAND.getFnKey : AULA_HFD_COMMAND.getKey;
      const writeCmd = layer === "fn" ? AULA_HFD_COMMAND.setFnKey : AULA_HFD_COMMAND.setKey;
      const base = await this.transferBlock(product, readCmd, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      const next = encodeAulaHfdKeyMatrix(bindings, base);
      await this.settle(product);
      await this.transferBlock(product, writeCmd, AULA_HFD_BLOCK_SIZE.keyMatrix, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, readCmd, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      if (!bytesEqual(next, confirmedRaw, AULA_HFD_BLOCK_SIZE.keyMatrix)) {
        throw new Error(`AULA HFD ${layer} keymap write did not persist on read-back.`);
      }
      return decodeAulaHfdKeyMatrix(confirmedRaw);
    });
  }

  async setSocdPair(pair: AulaHfdSocdPair): Promise<AulaHfdKeyBinding[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getKey, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      const next = applyAulaHfdSocdPair(base, pair);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setKey, AULA_HFD_BLOCK_SIZE.keyMatrix, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getKey, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      if (!bytesEqual(next, confirmedRaw, AULA_HFD_BLOCK_SIZE.keyMatrix)) {
        throw new Error("AULA HFD SOCD pair write did not persist on read-back.");
      }
      return decodeAulaHfdKeyMatrix(confirmedRaw);
    });
  }

  async clearSocd(): Promise<AulaHfdKeyBinding[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.open();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getKey, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      const next = clearAulaHfdSocd(base);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setKey, AULA_HFD_BLOCK_SIZE.keyMatrix, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getKey, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      if (!bytesEqual(next, confirmedRaw, AULA_HFD_BLOCK_SIZE.keyMatrix)) {
        throw new Error("AULA HFD clear SOCD write did not persist on read-back.");
      }
      return decodeAulaHfdKeyMatrix(confirmedRaw);
    });
  }

  private async transferBlock(
    product: AulaHfdProduct,
    cmd: number,
    totalSize: number,
    txData: Uint8Array | null,
  ): Promise<Uint8Array> {
    const reportSize = reportSizeForTransport(product.transport);
    const chunks = encodeAulaHfdTransfer({ cmd, totalSize, data: txData, reportSize });
    const replies: AulaHfdAckReply[] = [];

    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index]!;
      let reply: AulaHfdAckReply | null = null;
      let lastError: Error | null = null;

      for (let attempt = 0; attempt <= CHUNK_MAX_RETRIES; attempt += 1) {
        try {
          reply = await this.sendChunkAndAwaitReply(cmd, chunk.addr, chunk.packet);
          break;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));
          if (attempt < CHUNK_MAX_RETRIES && product.transport === "receiver") {
            await this.delay(40);
          }
        }
      }

      if (!reply) {
        throw lastError ?? new Error(`AULA HFD command 0x${cmd.toString(16)} addr ${chunk.addr} timed out.`);
      }
      replies.push(reply);

      if (index + 1 < chunks.length && product.transport === "receiver") {
        await this.delay(RECEIVER_INTER_CHUNK_DELAY_MS);
      }
    }

    return assembleAulaHfdBlock(replies, totalSize);
  }

  private sendChunkAndAwaitReply(
    cmd: number,
    addr: number,
    packet: Uint8Array<ArrayBuffer>,
  ): Promise<AulaHfdAckReply> {
    if (this.pendingChunk) {
      return Promise.reject(new Error("An AULA HFD chunk transfer is already in progress."));
    }
    return new Promise<AulaHfdAckReply>((resolve, reject) => {
      const pending: PendingChunkReply = {
        cmd,
        addr,
        timer: setTimeout(
          () => this.failPendingChunk(pending, new Error(`AULA HFD command 0x${cmd.toString(16)} addr ${addr} timed out.`)),
          CHUNK_TIMEOUT_MS,
        ),
        resolve,
        reject,
      };
      this.pendingChunk = pending;
      void this.device.sendReport(AULA_HFD_REPORT_ID, packet).catch((error: unknown) => {
        this.failPendingChunk(pending, error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  private handleInputReport(event: HIDInputReportEvent): void {
    if (event.reportId !== AULA_HFD_REPORT_ID) return;
    const reply = decodeAulaHfdReply(event.data);
    if (!reply || reply.kind === "notify") return;

    const pending = this.pendingChunk;
    if (!pending || reply.cmd !== pending.cmd || reply.addr !== pending.addr) return;
    this.pendingChunk = null;
    clearTimeout(pending.timer);
    pending.resolve(reply);
  }

  private failPendingChunk(pending: PendingChunkReply, error: Error): void {
    if (this.pendingChunk !== pending) return;
    this.pendingChunk = null;
    clearTimeout(pending.timer);
    pending.reject(error);
  }

  private async settle(product: AulaHfdProduct): Promise<void> {
    await this.delay(product.transport === "receiver" ? RECEIVER_BLOCK_SETTLE_DELAY_MS : USB_BLOCK_SETTLE_DELAY_MS);
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
}

function bytesEqual(a: Uint8Array, b: Uint8Array, length: number): boolean {
  if (a.length < length || b.length < length) return false;
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

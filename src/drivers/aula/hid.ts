import type {
  KeyboardStatus,
  KeyboardCommonControls,
} from "../keyboard-types.ts";
import {
  AULA_COMMAND,
  AULA_MAIN_LIGHTING_MAX_BRIGHTNESS,
  AULA_MAIN_LIGHTING_MODES,
  AULA_POLLING_RATES,
  AULA_CONFIG_USAGE,
  AULA_CONFIG_USAGE_PAGE,
  AULA_HERO_68_XS_KEYS,
  AULA_HERO_68_XS_USB_PID,
  AULA_INFO_PARAM,
  AULA_PARAM,
  AULA_REPORT_ID,
  aulaCodeToPollingRate,
  aulaLayerSystem,
  aulaPollingRateToCode,
  aulaProduct,
  decodeAulaAdvancedKey,
  decodeAulaAdvancedKeyCaps,
  decodeAulaBattery,
  decodeAulaDeadzoneRecords,
  decodeAulaFirmwareVersion,
  decodeAulaKeyRgbRecords,
  decodeAulaKeymapRecords,
  decodeAulaLighting,
  decodeAulaMacroCapacity,
  decodeAulaModelId,
  decodeAulaRapidTriggerRecords,
  decodeAulaReport09,
  decodeAulaTravelRecords,
  decodeAulaV3Event,
  decodeAulaV3Reply,
  encodeAulaAck,
  encodeAulaAdvancedKey,
  encodeAulaDeadzoneRecords,
  encodeAulaKeyIdBatches,
  encodeAulaKeyRgbRecords,
  encodeAulaKeymapRecords,
  encodeAulaLighting,
  encodeAulaRapidTriggerRecords,
  encodeAulaTravelRecords,
  encodeAulaV3Request,
  fragmentAulaPacket,
  type AulaAdvancedKeyConfig,
  type AulaBatteryStatus,
  type AulaKeyDeadzoneEntry,
  type AulaKeyRapidTriggerEntry,
  type AulaKeyRgbEntry,
  type AulaKeyTravelEntry,
  type AulaKeyboardState,
  type AulaKeymapEntry,
  type AulaLightingState,
  type AulaLightingZone,
  type AulaProduct,
  type AulaSystemMode,
  type AulaV3Event,
  type AulaV3Packet,
  AULA_F75_WIRED_COMMAND,
  AULA_F75_WIRED_PRODUCT_ID,
  AULA_F75_WIRED_REPORT_ID,
  AULA_F75_WIRED_USAGE,
  AULA_F75_WIRED_USAGE_PAGE,
  AULA_F75_WIRED_VENDOR_ID,
  AULA_F75_WIRELESS_COMMAND,
  AULA_F75_LIGHTING_BRIGHTNESS_MAX,
  AULA_F75_LIGHTING_EFFECTS,
  applyAulaF75KeymapPatch,
  applyAulaF75LedPatch,
  applyAulaF75PalettePatch,
  applyAulaF75RgbPatch,
  decodeAulaF75BatteryPush,
  decodeAulaF75Keymap,
  decodeAulaF75Led,
  decodeAulaF75Palettes,
  decodeAulaF75Power,
  decodeAulaF75Rgb,
  decodeAulaF75WiredFrame,
  encodeAulaF75WiredRequest,
  isAulaF75Identity,
  type AulaF75KeymapEntry,
  type AulaF75Layer,
  type AulaF75Led,
  type AulaF75LedPatch,
  type AulaF75PaletteColor,
  type AulaF75Power,
  type AulaF75RgbEntry,
  type AulaF75State,
  AULA_F99_PRO_COMMAND,
  AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX,
  AULA_F99_PRO_LIGHTING_EFFECTS,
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
  type AulaHfdMagneticRtPatch,
  type AulaHfdProduct,
  type AulaHfdSocdPair,
} from "@openmouse/keyboard-protocol/aula";

const ACK_TIMEOUT_MS = 100;
const ACK_MAX_ATTEMPTS = 10;
const REPLY_TIMEOUT_MS = 1000;
const DEFAULT_PROFILE_COUNT = 3;

function hasConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(
    (collection) =>
      (collection.usagePage === AULA_CONFIG_USAGE_PAGE && collection.usage === AULA_CONFIG_USAGE)
      || hasConfigCollection(collection.children),
  );
}

const AULA_CUSTOM_MODE = AULA_MAIN_LIGHTING_MODES.indexOf("Custom");
const AULA_MAIN_LIGHTING_EFFECTS = AULA_MAIN_LIGHTING_MODES
  .map((label, mode) => ({ id: String(mode), label }))
  .filter((effect) => Number(effect.id) !== AULA_CUSTOM_MODE);

/** WebHID client for AULA Bytech V3 keyboards over USB or an 8K receiver. */
export class AulaKeyboardHidClient {
  readonly device: HIDDevice;
  private queue: Promise<unknown> = Promise.resolve();
  private listening = false;
  private txSeq = 1;
  private receiverConnected = true;
  private verifiedModelId: bigint | null = null;
  private linkEpoch = 0;
  private rxChunks: Uint8Array[] = [];
  private rxExpectedTotal = 0;
  private rxExpectedIndex = 0;
  private pendingAck: {
    seq: number;
    total: number;
    index: number;
    resolve: () => void;
  } | null = null;
  private pendingReply: {
    cmd: number;
    param: number;
    pages: number;
    page: number;
    resolve: (packet: AulaV3Packet) => void;
    reject: (error: Error) => void;
  } | null = null;
  private readonly eventListeners = new Set<(event: AulaV3Event) => void>();
  private readonly onInputReport = (event: HIDInputReportEvent) => {
    this.handleInputReport(event);
  };

  constructor(device: HIDDevice) {
    this.device = device;
  }

  static productFor(device: HIDDevice): AulaProduct | undefined {
    const product = aulaProduct(device.vendorId, device.productId);
    if (!product) return undefined;
    // Native adapters report no collections; WebHID must expose 0xFF60:0x61.
    return device.collections.length === 0 || hasConfigCollection(device.collections) ? product : undefined;
  }

  static isSupported(device: HIDDevice): boolean {
    return AulaKeyboardHidClient.productFor(device) !== undefined;
  }

  private requireProduct(): AulaProduct {
    const product = AulaKeyboardHidClient.productFor(this.device);
    if (!product) throw new Error("Not a supported AULA Bytech V3 keyboard interface.");
    return product;
  }

  private get isWired(): boolean {
    return this.device.productId === AULA_HERO_68_XS_USB_PID;
  }

  onEvent(listener: (event: AulaV3Event) => void): () => void {
    this.eventListeners.add(listener);
    return () => { this.eventListeners.delete(listener); };
  }

  async open(): Promise<void> {
    this.requireProduct();
    if (!this.device.opened) {
      this.verifiedModelId = null;
      await this.device.open();
    }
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
      this.pendingAck = null;
      this.pendingReply?.reject(new Error("AULA device closed."));
      this.pendingReply = null;
      this.verifiedModelId = null;
      this.resetRx();
      if (this.device.opened) await this.device.close();
    });
  }

  private async ensureVerifiedModel(): Promise<{ product: AulaProduct; modelHex: string }> {
    const product = this.requireProduct();
    await this.open();
    if (this.verifiedModelId === product.modelId) {
      return {
        product,
        modelHex: product.modelId.toString(16).toUpperCase().padStart(12, "0"),
      };
    }
    const epoch = this.linkEpoch;
    const modelReply = await this.exchange({
      cmd: AULA_COMMAND.readInfo,
      param: AULA_INFO_PARAM.modelId,
      data: [0, 0, 0, 0, 0, 0],
    });
    const model = decodeAulaModelId(modelReply.data);
    if (model.id !== product.modelId) {
      this.verifiedModelId = null;
      throw new Error(`Unsupported AULA model ID 0x${model.hex} on ${this.isWired ? "USB" : "shared 8K receiver"}.`);
    }
    if (epoch !== this.linkEpoch) throw new Error("The AULA receiver link changed while the model was read.");
    this.verifiedModelId = model.id;
    return { product, modelHex: model.hex };
  }

  async readStatus(): Promise<KeyboardStatus> {
    return this.run(async () => {
      this.verifiedModelId = null;
      const { product, modelHex } = await this.ensureVerifiedModel();

      const fwReply = await this.exchange({
        cmd: AULA_COMMAND.readInfo,
        param: AULA_INFO_PARAM.firmwareVersion,
        data: [0, 0],
      });
      const fw = decodeAulaFirmwareVersion(fwReply.data);

      const batteryReply = await this.tryExchange({ cmd: AULA_COMMAND.readBattery, param: 0x00 });
      const battery: AulaBatteryStatus | null = batteryReply ? decodeAulaBattery(batteryReply.data) : null;

      const macroCapReply = await this.tryExchange({ cmd: AULA_COMMAND.readInfo, param: AULA_INFO_PARAM.macroCapacity });
      const advCapReply = await this.tryExchange({ cmd: AULA_COMMAND.readInfo, param: AULA_INFO_PARAM.advancedKeyCaps });
      const minRtReply = await this.tryExchange({ cmd: AULA_COMMAND.readInfo, param: AULA_INFO_PARAM.minRtUm });
      const stepReply = await this.tryExchange({ cmd: AULA_COMMAND.readInfo, param: AULA_INFO_PARAM.travelStepUm });
      const extReply = await this.tryExchange({ cmd: AULA_COMMAND.readInfo, param: AULA_INFO_PARAM.extendedCaps });

      const profileReply = await this.tryExchange({ cmd: AULA_COMMAND.readProfile, param: 0x00 });
      const activeProfile = profileReply ? profileReply.data[0]! : null;
      const extProfileCount = extReply ? extReply.data[18]! : 0;
      const profileCount = extProfileCount > 0 ? extProfileCount : DEFAULT_PROFILE_COUNT;

      const systemReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.systemMode });
      const systemMode: AulaSystemMode | null = systemReply
        ? (systemReply.data[0] === 1 ? "macOS" : "Windows")
        : null;

      const pollingReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.pollingRate });
      const pollingRateHz = pollingReply ? aulaCodeToPollingRate(pollingReply.data[0]!) : null;

      const winLockReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.winLock });
      const comboReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.comboOptimization });
      const calibReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.autoCalibration });
      const lowPowerReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.lowPower });
      const sleepReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.sleepTimeout });

      const mainLightReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.mainLighting });
      const sideLightReply = await this.tryExchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.sideLighting });

      const state: AulaKeyboardState = {
        modelId: modelHex,
        firmwareRaw: fw.raw,
        firmwareLabel: fw.label,
        battery,
        connected: this.isWired || this.receiverConnected,
        systemMode,
        pollingRateHz,
        winLock: winLockReply ? winLockReply.data[0] !== 0 : null,
        comboOptimization: comboReply ? comboReply.data[0] !== 0 : null,
        autoCalibration: calibReply ? calibReply.data[0] !== 0 : null,
        lowPower: lowPowerReply ? lowPowerReply.data[0] !== 0 : null,
        sleepTimeout: sleepReply ? ((sleepReply.data[0]! << 8) | sleepReply.data[1]!) : null,
        macroCapacityBytes: macroCapReply ? decodeAulaMacroCapacity(macroCapReply.data) : null,
        minRtUm: minRtReply ? minRtReply.data[0]! : null,
        travelStepUm: stepReply ? stepReply.data[0]! : null,
        advancedKeyCaps: advCapReply ? decodeAulaAdvancedKeyCaps(advCapReply.data) : null,
        mainLighting: mainLightReply && mainLightReply.len >= 7 ? decodeAulaLighting(mainLightReply.payload) : null,
        sideLighting: sideLightReply && sideLightReply.len >= 7 ? decodeAulaLighting(sideLightReply.payload) : null,
        verified: product.verified,
      };

      return {
        brand: "AULA",
        name: product.name,
        connectionType: this.isWired ? "Wired" : "Wireless",
        connectionDetail: this.isWired ? "USB" : (
          this.receiverConnected ? "2.4 GHz 8K receiver" : "2.4 GHz 8K receiver (keyboard disconnected)"
        ),
        firmware: [fw.label],
        firmwareVersion: fw.label,
        layout: "68-key ANSI",
        serial: null,
        activeProfile,
        profileCount,
        profileNames: Array.from({ length: profileCount }, () => null),
        aula: state,
        pollingRateHz,
        supportedPollingRates: [...AULA_POLLING_RATES],
        ...(battery ? {
          batteryPercent: battery.percent,
          batteryState: battery.full ? "Full" : battery.charging ? "Charging" : "Discharging",
        } as const : {}),
        brightness: state.mainLighting
          ? { value: state.mainLighting.brightness, min: 0, max: AULA_MAIN_LIGHTING_MAX_BRIGHTNESS }
          : null,
        lightingEffects: state.mainLighting ? AULA_MAIN_LIGHTING_EFFECTS : [],
        lightingEffect: state.mainLighting && state.mainLighting.mode !== AULA_CUSTOM_MODE ? String(state.mainLighting.mode) : null,
        ui: {
          family: "aula-wireless8k",
          settingsReady: false,
          defaultDisplayName: product.name,
        },
      };
    });
  }

  /** Sets USB/wireless polling rate (`125..8000` Hz) and verifies via independent read-back (`0x84 0x17`). */
  async setPollingRate(hz: number): Promise<number> {
    const code = aulaPollingRateToCode(hz);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      await this.exchange({ cmd: AULA_COMMAND.writeParam, param: AULA_PARAM.pollingRate, data: [code] });
      const check = await this.exchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.pollingRate });
      const actual = aulaCodeToPollingRate(check.data[0]!);
      if (actual !== hz) throw new Error(`AULA polling rate write did not persist (expected ${hz}, read ${actual}).`);
      return actual;
    });
  }

  /** Switches active onboard profile (`0..2`) and verifies via independent read-back (`0x90 0x00`). */
  async setActiveProfile(index: number): Promise<number> {
    if (!Number.isInteger(index) || index < 0 || index >= DEFAULT_PROFILE_COUNT) {
      throw new RangeError(`AULA profile index ${index} out of range (0..${DEFAULT_PROFILE_COUNT - 1}).`);
    }
    return this.run(async () => {
      await this.ensureVerifiedModel();
      await this.exchange({ cmd: AULA_COMMAND.writeProfile, param: 0x00, data: [index] });
      const check = await this.exchange({ cmd: AULA_COMMAND.readProfile, param: 0x00 });
      const actual = check.data[0]!;
      if (actual !== index) throw new Error(`AULA profile switch did not persist (expected ${index}, read ${actual}).`);
      return actual;
    });
  }

  /** Switches OS mode (`Windows` or `macOS`) and verifies via independent read-back (`0x84 0x11`). */
  async setSystemMode(mode: AulaSystemMode): Promise<AulaSystemMode> {
    const wire = mode === "macOS" ? 1 : 0;
    return this.run(async () => {
      await this.ensureVerifiedModel();
      await this.exchange({ cmd: AULA_COMMAND.writeParam, param: AULA_PARAM.systemMode, data: [wire] });
      const check = await this.exchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.systemMode });
      if (check.data[0] !== wire) throw new Error("AULA system mode write did not persist.");
      return mode;
    });
  }

  /**
   * Writes main or side zone lighting (`0x04 0x01` / `0x04 0x06`) and returns
   * the independently read-back state (capturing firmware speed normalization).
   */
  async setLighting(zone: AulaLightingZone, state: AulaLightingState): Promise<AulaLightingState> {
    const data = encodeAulaLighting(zone, state);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      return this.writeLightingNow(zone, state, data);
    });
  }

  private async writeLightingNow(zone: AulaLightingZone, state: AulaLightingState, data = encodeAulaLighting(zone, state)): Promise<AulaLightingState> {
    const param = zone === "main" ? AULA_PARAM.mainLighting : AULA_PARAM.sideLighting;
    await this.exchange({ cmd: AULA_COMMAND.writeParam, param, data });
    const check = await this.exchange({ cmd: AULA_COMMAND.readParam, param });
    const actual = decodeAulaLighting(check.payload.length >= 7 ? check.payload : check.data.subarray(0, 7));
    if (actual.mode !== state.mode) {
      throw new Error(`AULA ${zone} lighting mode write did not persist (expected ${state.mode}, read ${actual.mode}).`);
    }
    return actual;
  }

  async setBrightness(value: number): Promise<number> {
    if (!Number.isInteger(value) || value < 0 || value > AULA_MAIN_LIGHTING_MAX_BRIGHTNESS) {
      throw new RangeError(`AULA brightness must be a whole number from 0 to ${AULA_MAIN_LIGHTING_MAX_BRIGHTNESS}.`);
    }
    const actual = await this.updateMainLighting((main) => ({ ...main, brightness: value }));
    if (actual.brightness !== value) {
      throw new Error(`AULA brightness write did not persist (expected ${value}, read ${actual.brightness}).`);
    }
    return actual.brightness;
  }

  async setLightingEffect(id: string): Promise<void> {
    if (!AULA_MAIN_LIGHTING_EFFECTS.some((effect) => effect.id === id)) {
      throw new RangeError(`Unknown AULA lighting effect "${id}".`);
    }
    await this.updateMainLighting((main) => ({ ...main, mode: Number(id) }));
  }

  private updateMainLighting(change: (main: AulaLightingState) => AulaLightingState): Promise<AulaLightingState> {
    return this.run(async () => {
      await this.ensureVerifiedModel();
      const reply = await this.exchange({ cmd: AULA_COMMAND.readParam, param: AULA_PARAM.mainLighting });
      if (reply.len < 7) throw new Error("The AULA keyboard did not report its main lighting.");
      return this.writeLightingNow("main", change(decodeAulaLighting(reply.payload)));
    });
  }

  async readKeymap(
    layer = 0,
    system = 0,
    keyIds: readonly number[] = AULA_HERO_68_XS_KEYS.map((key) => key.keyId),
  ): Promise<AulaKeymapEntry[]> {
    const ls = aulaLayerSystem(layer, system);
    const batches = encodeAulaKeyIdBatches(keyIds, 6);
    return this.run(async () => {
      await this.open();
      const entries: AulaKeymapEntry[] = [];
      for (let i = 0; i < batches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readKeymap,
          param: ls,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
        entries.push(...decodeAulaKeymapRecords(reply.payload));
      }
      return entries;
    });
  }

  async setKeymap(layer: number, system: number, entries: readonly AulaKeymapEntry[]): Promise<AulaKeymapEntry[]> {
    const ls = aulaLayerSystem(layer, system);
    const batches = encodeAulaKeymapRecords(entries);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      for (let i = 0; i < batches.length; i += 1) {
        await this.exchange({
          cmd: AULA_COMMAND.writeKeymap,
          param: ls,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
      }
      const readBatches = encodeAulaKeyIdBatches(entries.map((entry) => entry.keyId), 6);
      const confirmed: AulaKeymapEntry[] = [];
      for (let i = 0; i < readBatches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readKeymap,
          param: ls,
          pages: readBatches.length,
          page: i,
          data: readBatches[i]!,
        });
        confirmed.push(...decodeAulaKeymapRecords(reply.payload));
      }
      return confirmed;
    });
  }

  async readKeyTravel(layer: number, system: number, keyIds: readonly number[]): Promise<AulaKeyTravelEntry[]> {
    const ls = aulaLayerSystem(layer, system);
    const batches = encodeAulaKeyIdBatches(keyIds, 5);
    return this.run(async () => {
      await this.open();
      const entries: AulaKeyTravelEntry[] = [];
      for (let i = 0; i < batches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readTravel,
          param: ls,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
        entries.push(...decodeAulaTravelRecords(reply.payload));
      }
      return entries;
    });
  }

  async setKeyTravel(layer: number, system: number, entries: readonly AulaKeyTravelEntry[]): Promise<AulaKeyTravelEntry[]> {
    const ls = aulaLayerSystem(layer, system);
    const batches = encodeAulaTravelRecords(entries);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      for (let i = 0; i < batches.length; i += 1) {
        await this.exchange({
          cmd: AULA_COMMAND.writeTravel,
          param: ls,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
      }
      const readBatches = encodeAulaKeyIdBatches(entries.map((entry) => entry.keyId), 5);
      const confirmed: AulaKeyTravelEntry[] = [];
      for (let i = 0; i < readBatches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readTravel,
          param: ls,
          pages: readBatches.length,
          page: i,
          data: readBatches[i]!,
        });
        confirmed.push(...decodeAulaTravelRecords(reply.payload));
      }
      return confirmed;
    });
  }

  async readRapidTrigger(layer: number, system: number, keyIds: readonly number[]): Promise<AulaKeyRapidTriggerEntry[]> {
    const ls = aulaLayerSystem(layer, system);
    const batches = encodeAulaKeyIdBatches(keyIds, 8);
    return this.run(async () => {
      await this.open();
      const entries: AulaKeyRapidTriggerEntry[] = [];
      for (let i = 0; i < batches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readRapidTrigger,
          param: ls,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
        entries.push(...decodeAulaRapidTriggerRecords(reply.payload));
      }
      return entries;
    });
  }

  async setRapidTrigger(
    layer: number,
    system: number,
    entries: readonly AulaKeyRapidTriggerEntry[],
  ): Promise<AulaKeyRapidTriggerEntry[]> {
    const ls = aulaLayerSystem(layer, system);
    const batches = encodeAulaRapidTriggerRecords(entries);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      for (let i = 0; i < batches.length; i += 1) {
        await this.exchange({
          cmd: AULA_COMMAND.writeRapidTrigger,
          param: ls,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
      }
      const readBatches = encodeAulaKeyIdBatches(entries.map((entry) => entry.keyId), 8);
      const confirmed: AulaKeyRapidTriggerEntry[] = [];
      for (let i = 0; i < readBatches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readRapidTrigger,
          param: ls,
          pages: readBatches.length,
          page: i,
          data: readBatches[i]!,
        });
        confirmed.push(...decodeAulaRapidTriggerRecords(reply.payload));
      }
      return confirmed;
    });
  }

  async readDeadzone(keyIds: readonly number[]): Promise<AulaKeyDeadzoneEntry[]> {
    const batches = encodeAulaKeyIdBatches(keyIds, 8);
    return this.run(async () => {
      await this.open();
      const entries: AulaKeyDeadzoneEntry[] = [];
      for (let i = 0; i < batches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readDeadzone,
          param: 0x00,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
        entries.push(...decodeAulaDeadzoneRecords(reply.payload));
      }
      return entries;
    });
  }

  async setDeadzone(entries: readonly AulaKeyDeadzoneEntry[]): Promise<AulaKeyDeadzoneEntry[]> {
    const batches = encodeAulaDeadzoneRecords(entries);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      for (let i = 0; i < batches.length; i += 1) {
        await this.exchange({
          cmd: AULA_COMMAND.writeDeadzone,
          param: 0x00,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
      }
      const readBatches = encodeAulaKeyIdBatches(entries.map((entry) => entry.keyId), 8);
      const confirmed: AulaKeyDeadzoneEntry[] = [];
      for (let i = 0; i < readBatches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readDeadzone,
          param: 0x00,
          pages: readBatches.length,
          page: i,
          data: readBatches[i]!,
        });
        confirmed.push(...decodeAulaDeadzoneRecords(reply.payload));
      }
      return confirmed;
    });
  }

  async readPerKeyRgb(keyIds: readonly number[]): Promise<AulaKeyRgbEntry[]> {
    const batches = encodeAulaKeyIdBatches(keyIds, 5);
    return this.run(async () => {
      await this.open();
      const entries: AulaKeyRgbEntry[] = [];
      for (let i = 0; i < batches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readKeyRgb,
          param: 0x00,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
        entries.push(...decodeAulaKeyRgbRecords(reply.payload));
      }
      return entries;
    });
  }

  async setPerKeyRgb(entries: readonly AulaKeyRgbEntry[]): Promise<AulaKeyRgbEntry[]> {
    const batches = encodeAulaKeyRgbRecords(entries);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      for (let i = 0; i < batches.length; i += 1) {
        await this.exchange({
          cmd: AULA_COMMAND.writeKeyRgb,
          param: 0x00,
          pages: batches.length,
          page: i,
          data: batches[i]!,
        });
      }
      const readBatches = encodeAulaKeyIdBatches(entries.map((entry) => entry.keyId), 5);
      const confirmed: AulaKeyRgbEntry[] = [];
      for (let i = 0; i < readBatches.length; i += 1) {
        const reply = await this.exchange({
          cmd: AULA_COMMAND.readKeyRgb,
          param: 0x00,
          pages: readBatches.length,
          page: i,
          data: readBatches[i]!,
        });
        confirmed.push(...decodeAulaKeyRgbRecords(reply.payload));
      }
      return confirmed;
    });
  }

  async readAdvancedKey(layer: number, system: number, keyId: number): Promise<AulaAdvancedKeyConfig | null> {
    const ls = aulaLayerSystem(layer, system);
    return this.run(async () => {
      await this.open();
      const reply = await this.exchange({
        cmd: AULA_COMMAND.readAdvancedKey,
        param: ls,
        data: [(keyId >> 8) & 0xff, keyId & 0xff],
      });
      return decodeAulaAdvancedKey(reply.aux, reply.payload);
    });
  }

  async setAdvancedKey(layer: number, system: number, config: AulaAdvancedKeyConfig): Promise<void> {
    const ls = aulaLayerSystem(layer, system);
    const { aux, data } = encodeAulaAdvancedKey(config);
    return this.run(async () => {
      await this.ensureVerifiedModel();
      await this.exchange({ cmd: AULA_COMMAND.writeAdvancedKey, param: ls, aux, data });
    });
  }

  private async tryExchange(options: Parameters<typeof encodeAulaV3Request>[0]): Promise<AulaV3Packet | null> {
    try {
      return await this.exchange(options);
    } catch {
      return null;
    }
  }

  private async exchange(options: Parameters<typeof encodeAulaV3Request>[0]): Promise<AulaV3Packet> {
    const cmd = options.cmd & 0xff;
    const param = (options.param ?? 0) & 0xff;
    const pages = (options.pages ?? 1) & 0xff;
    const page = (options.page ?? 0) & 0xff;
    const txPacket = encodeAulaV3Request(options);

    let replyTimer: ReturnType<typeof setTimeout> | null = null;
    const replyPromise = new Promise<AulaV3Packet>((resolve, reject) => {
      this.pendingReply = {
        cmd,
        param,
        pages,
        page,
        resolve: (packet) => {
          if (replyTimer) clearTimeout(replyTimer);
          resolve(packet);
        },
        reject: (error) => {
          if (replyTimer) clearTimeout(replyTimer);
          reject(error);
        },
      };
    });
    replyPromise.catch(() => undefined);

    try {
      if (this.isWired) {
        await this.device.sendReport(AULA_REPORT_ID, txPacket.subarray(1));
      } else {
        await this.sendFragmented(txPacket);
      }
    } catch (error) {
      this.pendingReply?.reject(error instanceof Error ? error : new Error(String(error)));
      this.pendingReply = null;
      throw error;
    }

    if (this.pendingReply) {
      const pending = this.pendingReply;
      replyTimer = setTimeout(() => {
        if (this.pendingReply === pending) {
          this.pendingReply = null;
          pending.reject(new Error(`AULA command 0x${cmd.toString(16)} param 0x${param.toString(16)} timed out.`));
        }
      }, REPLY_TIMEOUT_MS);
    }
    return replyPromise;
  }

  private async sendFragmented(txPacket: Uint8Array): Promise<void> {
    const { fragments, nextSeq } = fragmentAulaPacket(txPacket, this.txSeq);
    this.txSeq = nextSeq;

    for (const fragment of fragments) {
      let acked = false;
      for (let attempt = 0; attempt < ACK_MAX_ATTEMPTS; attempt += 1) {
        const ackPromise = new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => {
            if (this.pendingAck?.seq === fragment.seq && this.pendingAck.index === fragment.index) {
              this.pendingAck = null;
            }
            resolve(false);
          }, ACK_TIMEOUT_MS);
          this.pendingAck = {
            seq: fragment.seq,
            total: fragment.total,
            index: fragment.index,
            resolve: () => {
              clearTimeout(timer);
              resolve(true);
            },
          };
        });
        await this.device.sendReport(AULA_REPORT_ID, fragment.frame);
        if (await ackPromise) {
          acked = true;
          break;
        }
      }
      if (!acked) {
        throw new Error(`AULA fragment ${fragment.index}/${fragment.total} was not acknowledged.`);
      }
    }
  }

  private handleInputReport(event: HIDInputReportEvent): void {
    if (event.reportId !== AULA_REPORT_ID) return;
    if (this.isWired) {
      const { buffer, byteOffset, byteLength } = event.data;
      this.handleV3Body(new Uint8Array(buffer, byteOffset, byteLength));
      return;
    }

    const frame = decodeAulaReport09(event.data);
    if (!frame) return;

    if (frame.kind === "receiver-link") {
      this.receiverConnected = frame.connected;
      this.verifiedModelId = null;
      this.linkEpoch += 1;
      this.emitEvent({ kind: "link", connected: frame.connected });
      return;
    }

    if (frame.kind === "ack") {
      if (
        this.pendingAck
        && this.pendingAck.seq === frame.seq
        && this.pendingAck.total === frame.total
        && this.pendingAck.index === frame.index
      ) {
        const ack = this.pendingAck;
        this.pendingAck = null;
        ack.resolve();
      }
      return;
    }

    // Inbound data fragment: acknowledge immediately and reassemble in order.
    const ack = encodeAulaAck(frame.seq, frame.total, frame.index);
    void this.device.sendReport(AULA_REPORT_ID, ack).catch(() => {});

    if (frame.index === 1) {
      this.rxChunks = [frame.data];
      this.rxExpectedTotal = frame.total;
      this.rxExpectedIndex = 2;
    } else if (frame.total === this.rxExpectedTotal && frame.index === this.rxExpectedIndex) {
      this.rxChunks.push(frame.data);
      this.rxExpectedIndex += 1;
    } else {
      this.resetRx();
      return;
    }

    if (frame.index === this.rxExpectedTotal) {
      const totalLen = this.rxChunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const assembled = new Uint8Array(totalLen);
      let offset = 0;
      for (const chunk of this.rxChunks) {
        assembled.set(chunk, offset);
        offset += chunk.length;
      }
      this.resetRx();
      this.handleV3Body(assembled);
    }
  }

  private handleV3Body(body: Uint8Array): void {
    const packet = decodeAulaV3Reply(body);
    if (!packet) return;

    if (packet.cmd === 0xfe) {
      const event = decodeAulaV3Event(packet);
      if (event) {
        if (event.kind === "link") {
          this.receiverConnected = event.connected;
          this.verifiedModelId = null;
          this.linkEpoch += 1;
        }
        this.emitEvent(event);
      }
      return;
    }

    if (
      this.pendingReply
      && this.pendingReply.cmd === packet.cmd
      && this.pendingReply.param === packet.param
      && this.pendingReply.pages === packet.pages
      && this.pendingReply.page === packet.page
    ) {
      const pending = this.pendingReply;
      this.pendingReply = null;
      pending.resolve(packet);
    }
  }

  private emitEvent(event: AulaV3Event): void {
    for (const listener of this.eventListeners) listener(event);
  }

  private resetRx(): void {
    this.rxChunks = [];
    this.rxExpectedTotal = 0;
    this.rxExpectedIndex = 0;
  }

  private async run<T>(action: () => Promise<T>): Promise<T> {
    const result = this.queue.then(action, action);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
}

const F75_READ_DELAYS_MS = [30, 80, 320];
const F75_WRITE_POLL_MS = 80;
const F75_WRITE_SETTLE_MS = 320;
const F75_EFFECTS = Object.entries(AULA_F75_LIGHTING_EFFECTS).map(([id, label]) => ({ id, label }));
const F75_RECEIVER_NOTE = "Read-only over 2.4 GHz receiver; connect via USB cable to change settings.";

function f75Status(state: AulaF75State, wired: boolean): KeyboardStatus {
  // Over USB cable, the F75 can return `00 11` (0% with external power set)
  // after switching from 2.4 GHz; hide the 0% so hosts do not show a dead battery.
  const batteryPercent = wired && state.externalPower && state.batteryPercent === 0
    ? null
    : state.batteryPercent;
  return {
    brand: "AULA",
    name: "AULA F75",
    ui: {
      family: "aula-f75",
      settingsReady: true,
      defaultDisplayName: "AULA F75",
      ...(!wired && { statusNote: F75_RECEIVER_NOTE }),
    },
    connectionType: wired ? "Wired" : "Wireless",
    connectionDetail: wired ? "USB cable" : "2.4 GHz receiver",
    firmware: [],
    firmwareVersion: null,
    layout: null,
    serial: null,
    activeProfile: null,
    profileCount: null,
    profileNames: [],
    batteryPercent,
    batteryState: batteryPercent === 100 ? "Full" : state.externalPower ? "Unknown" : "Discharging",
    brightness: state.effect === 0 ? null : { value: state.brightness, min: 0, max: AULA_F75_LIGHTING_BRIGHTNESS_MAX },
    lightingEffects: F75_EFFECTS,
    lightingEffect: String(state.effect),
    aulaF75: state,
  };
}

function hasF75Collection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(collection =>
    (collection.usagePage === AULA_F75_WIRED_USAGE_PAGE && collection.usage === AULA_F75_WIRED_USAGE
      && (!collection.featureReports?.length || collection.featureReports.some(report => report.reportId === AULA_F75_WIRED_REPORT_ID)))
    || hasF75Collection(collection.children),
  );
}

/** USB feature reports for the F75. Shared USB IDs require an identity check on each transaction. */
export class AulaF75WiredHidClient implements KeyboardCommonControls {
  readonly name = "AULA F75";
  private queue: Promise<unknown> = Promise.resolve();

  readonly device: HIDDevice;

  constructor(device: HIDDevice) {
    this.device = device;
  }

  static isSupported(device: HIDDevice): boolean {
    return device.vendorId === AULA_F75_WIRED_VENDOR_ID && device.productId === AULA_F75_WIRED_PRODUCT_ID
      && (device.collections.length === 0 || hasF75Collection(device.collections));
  }

  async open(): Promise<void> {
    if (!AulaF75WiredHidClient.isSupported(this.device)) throw new Error("Not an AULA F75 configuration interface.");
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    await this.run(async () => {
      if (this.device.opened) await this.device.close();
    });
  }

  async readStatus(): Promise<KeyboardStatus> {
    return f75Status(await this.readState(), true);
  }

  async readState(): Promise<AulaF75State> {
    return this.verified(async () => {
      const power = decodeAulaF75Power(await this.readPage(AULA_F75_WIRED_COMMAND.readPower, 2));
      return { ...power, ...decodeAulaF75Led(await this.readPage(AULA_F75_WIRED_COMMAND.readLed)) };
    });
  }

  async setBrightness(value: number): Promise<number> {
    return (await this.setLighting({ brightness: value })).brightness;
  }

  async setLightingEffect(id: string): Promise<void> {
    if (!F75_EFFECTS.some(effect => effect.id === id)) throw new RangeError("Unknown AULA F75 lighting effect.");
    await this.setLighting({ effect: Number(id) });
  }

  async setLighting(patch: AulaF75LedPatch): Promise<AulaF75Led> {
    const { readLed, writeLed } = AULA_F75_WIRED_COMMAND;
    return decodeAulaF75Led(await this.updatePage(readLed, writeLed, page => applyAulaF75LedPatch(page, patch)));
  }

  async setSettings(patch: AulaF75LedPatch): Promise<AulaF75Led> {
    return this.setLighting(patch);
  }

  async readCustomRgb(): Promise<AulaF75RgbEntry[]> {
    return this.verified(async () => decodeAulaF75Rgb(await this.readPage(AULA_F75_WIRED_COMMAND.readRgb)));
  }

  async setCustomRgb(patches: readonly AulaF75RgbEntry[]): Promise<AulaF75RgbEntry[]> {
    const { readRgb, writeRgb } = AULA_F75_WIRED_COMMAND;
    return decodeAulaF75Rgb(await this.updatePage(readRgb, writeRgb, page => applyAulaF75RgbPatch(page, patches)));
  }

  async readPalettes(): Promise<AulaF75PaletteColor[]> {
    return this.verified(async () => decodeAulaF75Palettes(await this.readPage(AULA_F75_WIRED_COMMAND.readPalette)));
  }

  async setPaletteColors(patches: readonly AulaF75PaletteColor[]): Promise<AulaF75PaletteColor[]> {
    const { readPalette, writePalette } = AULA_F75_WIRED_COMMAND;
    return decodeAulaF75Palettes(await this.updatePage(readPalette, writePalette, page => applyAulaF75PalettePatch(page, patches)));
  }

  async readKeymap(layer: AulaF75Layer): Promise<AulaF75KeymapEntry[]> {
    return this.verified(async () => decodeAulaF75Keymap(await this.readPage(AULA_F75_WIRED_COMMAND.readKeymap, layer)));
  }

  async setKeymap(layer: AulaF75Layer, patches: readonly AulaF75KeymapEntry[]): Promise<AulaF75KeymapEntry[]> {
    const { readKeymap, writeKeymap } = AULA_F75_WIRED_COMMAND;
    return decodeAulaF75Keymap(await this.updatePage(readKeymap, writeKeymap, page => applyAulaF75KeymapPatch(page, patches), layer));
  }

  async readMacroStore(): Promise<Uint8Array> {
    return this.verified(() => this.readPage(AULA_F75_WIRED_COMMAND.readMacro));
  }

  private run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private verified<T>(task: () => Promise<T>): Promise<T> {
    return this.run(async () => {
      await this.open();
      const identity = await this.readPage(AULA_F75_WIRED_COMMAND.readInfo, 1);
      if (!isAulaF75Identity(identity)) throw new Error("USB device did not identify as an AULA F75.");
      return task();
    });
  }

  private async readPage(command: number, param = 0): Promise<Uint8Array> {
    const request = encodeAulaF75WiredRequest(command, param);
    for (const [attempt, delay] of F75_READ_DELAYS_MS.entries()) {
      await this.device.sendFeatureReport(AULA_F75_WIRED_REPORT_ID, request);
      await new Promise(resolve => setTimeout(resolve, delay));
      const reply = decodeAulaF75WiredFrame(await this.device.receiveFeatureReport(AULA_F75_WIRED_REPORT_ID));
      if (reply?.command !== command || reply.param !== param) continue;
      if (attempt === F75_READ_DELAYS_MS.length - 1 || reply.payload.some(byte => byte !== 0)) return reply.payload;
    }
    throw new Error(`AULA F75 did not return a valid reply to 0x${command.toString(16)}.`);
  }

  private updatePage(read: number, write: number, patch: (page: Uint8Array) => Uint8Array, param = 0): Promise<Uint8Array> {
    return this.verified(async () => {
      const current = await this.readPage(read, param);
      const next = patch(current);
      if (sameBytes(current, next)) return current;
      await this.device.sendFeatureReport(AULA_F75_WIRED_REPORT_ID, encodeAulaF75WiredRequest(write, param, next));
      await new Promise(resolve => setTimeout(resolve, F75_WRITE_POLL_MS));
      let confirmed = await this.readPage(read, param);
      // Fast boards commit by the first poll; give slower firmware one full settle window if still unchanged.
      if (sameBytes(current, confirmed)) {
        await new Promise(resolve => setTimeout(resolve, F75_WRITE_SETTLE_MS));
        confirmed = await this.readPage(read, param);
      }
      if (!sameBytes(next, confirmed)) throw new Error(`AULA F75 read-back mismatch for 0x${write.toString(16)}.`);
      return confirmed;
    });
  }
}

function sameBytes(expected: Uint8Array, actual: Uint8Array): boolean {
  return expected.length === actual.length && expected.every((value, index) => actual[index] === value);
}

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
  sub: number;
  total: number | null;
  chunks: Map<number, Uint8Array>;
  burstIndices: Set<number> | null;
  timer: ReturnType<typeof setTimeout>;
  resolve(value: Uint8Array): void;
  reject(error: Error): void;
}

/**
 * Shared 2.4 GHz receiver for F99 Pro and read-only F75 keyboards.
 * The receiver's 0x13 protocol is distinct from both the wired protocol and
 * AULA Wireless8K. Only F99 Pro lighting writes are exposed here.
 */
export class AulaF99ProHidClient {
  readonly device: HIDDevice;
  private queue: Promise<unknown> = Promise.resolve();
  private listening = false;
  private verifiedF75Identity: Uint8Array | null = null;
  private linkEpoch = 0;
  private batteryPush: AulaF75Power | null = null;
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
    return this.verifiedF75Identity ? "AULA F75" : "AULA F99 Pro";
  }

  async open(): Promise<void> {
    if (!AulaF99ProHidClient.isSupported(this.device)) throw new Error("Not an AULA F99 Pro / F75 2.4 GHz receiver.");
    if (!this.device.opened) {
      this.clearPairing();
      await this.device.open();
    }
    if (!this.listening) {
      this.device.addEventListener("inputreport", this.onInputReport);
      this.listening = true;
    }
  }

  async close(): Promise<void> {
    await this.run(async () => {
      this.clearPairing();
      if (this.listening) {
        this.device.removeEventListener("inputreport", this.onInputReport);
        this.listening = false;
      }
      if (this.pendingRead) this.failPendingRead(this.pendingRead, new Error("AULA F99 Pro receiver closed."));
      if (this.device.opened) await this.device.close();
    });
  }

  async readState(): Promise<AulaF99ProState> {
    return this.run(async () => {
      await this.requireF99Pro();
      return this.readStateInternal();
    });
  }

  async readF75State(): Promise<AulaF75State> {
    return this.run(async () => {
      await this.requireF75();
      return this.readF75StateInternal();
    });
  }

  async readF75Keymap(layer: AulaF75Layer): Promise<AulaF75KeymapEntry[]> {
    if (layer !== 0 && layer !== 1) throw new RangeError("AULA F75 layer must be 0 or 1.");
    return decodeAulaF75Keymap(await this.readF75Page(AULA_F75_WIRELESS_COMMAND.readKeymap, 504, layer));
  }

  async readF75CustomRgb(): Promise<AulaF75RgbEntry[]> {
    return decodeAulaF75Rgb(await this.readF75Page(AULA_F75_WIRELESS_COMMAND.readRgb, 378));
  }

  async readF75Palettes(): Promise<AulaF75PaletteColor[]> {
    return decodeAulaF75Palettes(await this.readF75Page(AULA_F75_WIRELESS_COMMAND.readPalette, 490));
  }

  async readF75MacroStore(): Promise<Uint8Array> {
    return this.readF75Page(AULA_F75_WIRELESS_COMMAND.readMacro, 512);
  }

  private readF75Page(command: number, length: number, sub = 0): Promise<Uint8Array> {
    return this.run(async () => {
      await this.requireF75();
      const page = await this.exchangeRead(command, sub);
      if (page.length !== length) throw new Error(`Unexpected AULA F75 page size (${page.length} bytes).`);
      return page;
    });
  }

  async readStatus(): Promise<KeyboardStatus> {
    return this.run(async () => {
      if (await this.identify() === "f75") return f75Status(await this.readF75StateInternal(), false);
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
      // A receiver can be re-paired between calls, even while the HID device stays open.
      await this.requireF99Pro();
      const current = await this.readLightingPage();
      const next = applyAulaF99ProLightingPatch(current, patch);
      await this.writeLightingPage(next);
      await this.delay(WRITE_SETTLE_DELAY_MS);
      const confirmed = await this.readLightingPage();
      if (!sameBytes(next, confirmed)) throw new Error("AULA F99 Pro did not confirm the lighting change.");
      return this.readStateInternal();
    });
  }

  private clearPairing(): void {
    this.linkEpoch++;
    this.verifiedF75Identity = null;
    this.batteryPush = null;
  }

  private async identify(): Promise<"f75" | "f99pro"> {
    await this.open();
    const epoch = this.linkEpoch;
    const previous = this.verifiedF75Identity;
    const cached = this.batteryPush;
    this.verifiedF75Identity = null;
    this.batteryPush = null;
    const identity = await this.exchangeRead(AULA_F99_PRO_COMMAND.readIdentity);
    if (epoch !== this.linkEpoch) throw new Error("The AULA receiver link changed during identification.");
    if (isAulaF75Identity(identity)) {
      // A push during identification supersedes any cached reading from this link.
      if (previous && sameBytes(previous, identity)) this.batteryPush ??= cached;
      this.verifiedF75Identity = identity;
      return "f75";
    }
    if (identity[5] === 0x58) return "f99pro";
    const code = identity[5] === undefined ? "unknown" : `0x${identity[5]!.toString(16).padStart(2, "0")}`;
    throw new Error(`The paired AULA receiver did not identify an F99 Pro or F75 keyboard (${code}).`);
  }

  private async requireF99Pro(): Promise<void> {
    if (await this.identify() !== "f99pro") throw new Error(`AULA F75: ${F75_RECEIVER_NOTE}`);
  }

  private async requireF75(): Promise<void> {
    if (await this.identify() !== "f75") throw new Error("The paired AULA keyboard is not an F75.");
  }

  private async readF75StateInternal(): Promise<AulaF75State> {
    const epoch = this.linkEpoch;
    let power: AulaF75Power;
    try {
      power = decodeAulaF75Power(await this.exchangeRead(AULA_F75_WIRELESS_COMMAND.readBattery));
    } catch (error) {
      if (!this.batteryPush) throw error;
      power = this.batteryPush;
    }
    const led = decodeAulaF75Led(await this.exchangeRead(AULA_F75_WIRELESS_COMMAND.readLed));
    if (epoch !== this.linkEpoch) throw new Error("The AULA receiver link changed during the status read.");
    return { ...power, ...led };
  }

  private async readStateInternal(): Promise<AulaF99ProState> {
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
    return { modelCode: 0x58, batteryPercent, charging, ...lighting };
  }

  private async readLightingPage(): Promise<Uint8Array> {
    const page = await this.exchangeRead(AULA_F99_PRO_COMMAND.readLightingPage, 0, "single-burst");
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

  private exchangeRead(command: number, sub = 0, policy: "merge" | "single-burst" = "merge"): Promise<Uint8Array> {
    if (this.pendingRead) return Promise.reject(new Error("An AULA receiver read is already in progress."));
    const request = encodeAulaF99ProReadRequest(command, sub);
    return new Promise<Uint8Array>((resolve, reject) => {
      let attempts = 0;
      const send = () => {
        attempts++;
        void this.sendFrame(request).catch((error: unknown) => this.failPendingRead(pending, asError(error)));
      };
      const onTimeout = () => {
        if (this.pendingRead !== pending) return;
        // Only retry when partial chunks arrived; a silent receiver (USB mode or asleep) should fail fast.
        if (pending.chunks.size === 0) {
          this.failPendingRead(pending, new Error("AULA receiver did not answer."));
          return;
        }
        if (attempts >= 4) {
          this.failPendingRead(pending, new Error("AULA receiver did not answer completely after 4 attempts."));
          return;
        }
        // For writable pages, retain old chunks only to detect conflicts. A retry
        // can fill the last gap before it reports changes to the rest of the page.
        pending.burstIndices?.clear();
        pending.timer = setTimeout(onTimeout, READ_TIMEOUT_MS);
        send();
      };
      const pending: PendingRead = {
        command, sub, total: null, chunks: new Map(),
        burstIndices: policy === "single-burst" ? new Set() : null,
        timer: setTimeout(onTimeout, READ_TIMEOUT_MS),
        resolve, reject,
      };
      this.pendingRead = pending;
      send();
    });
  }

  private handleInputReport(event: HIDInputReportEvent): void {
    if (event.reportId !== AULA_F99_PRO_REPORT_ID) return;
    const packet = decodeAulaF99ProFrame(event.data);
    if (!packet) return;
    // Conservatively treat either edge of the 8K receiver's link event format
    // as a pairing boundary here too. Two F75s can return identical identities.
    if (!packet.rejected && packet.command === 0x0a && packet.sub === 0 && packet.total === 1
      && packet.payload.length === 4 && packet.payload[0] === 0x02) {
      this.clearPairing();
      return;
    }
    const push = decodeAulaF75BatteryPush(packet);
    if (push) {
      this.batteryPush = push;
      return;
    }
    const pending = this.pendingRead;
    if (!pending || packet.command !== pending.command || packet.sub !== pending.sub) return;
    if (packet.rejected) {
      this.failPendingRead(pending, new Error(`AULA receiver rejected read command 0x${packet.command.toString(16)}.`));
      return;
    }
    const previous = pending.chunks.get(packet.index);
    if ((pending.total !== null && pending.total !== packet.total) || (previous && !sameBytes(previous, packet.payload))) {
      this.failPendingRead(pending, new Error("Inconsistent AULA receiver fragments."));
      return;
    }
    pending.total = packet.total;
    pending.chunks.set(packet.index, packet.payload);
    pending.burstIndices?.add(packet.index);
    if ((pending.burstIndices ?? pending.chunks).size !== pending.total) return;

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

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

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
  expectedDataLength: number;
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
    return this.run(() => this.ensureOpen());
  }

  private async ensureOpen(): Promise<void> {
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
      if (this.device.opened) await this.device.close();
    });
  }

  async readStatus(): Promise<KeyboardStatus> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();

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

      const lightingEffectId = String(lighting.mode);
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
        lightingEffect: AULA_HFD_LIGHTING_EFFECTS.some((effect) => effect.id === lightingEffectId)
          ? lightingEffectId
          : null,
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
    return updated.pollingRateHz ?? hz;
  }

  async setGameMode(patch: AulaHfdGameModePatch): Promise<AulaHfdGameModeSettings> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getGameMode, AULA_HFD_BLOCK_SIZE.gameMode, null);
      const next = encodeAulaHfdGameMode(patch, base);
      const expected = decodeAulaHfdGameMode(next);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setGameMode, AULA_HFD_BLOCK_SIZE.gameMode, next);
      await this.settle(product);
      const confirmed = await this.transferBlock(product, AULA_HFD_COMMAND.getGameMode, AULA_HFD_BLOCK_SIZE.gameMode, null);
      const decoded = decodeAulaHfdGameMode(confirmed);
      verifyGameModeReadBack(patch, expected, decoded);
      return decoded;
    });
  }

  async setBrightness(value: number): Promise<number> {
    const updated = await this.setLighting({ brightness: value });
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
      await this.ensureOpen();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const next = encodeAulaHfdLighting(patch, base);
      const expected = decodeAulaHfdLighting(next);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const confirmed = decodeAulaHfdLighting(confirmedRaw);
      verifyLightingReadBack(patch, expected, confirmed);
      return confirmed;
    });
  }

  async readCustomLed(): Promise<AulaHfdCustomLedEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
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
    lightingPatch: Omit<AulaHfdLightingPatch, "mode"> = {},
  ): Promise<AulaHfdCustomLedEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
      const baseCustom = await this.transferBlock(product, AULA_HFD_COMMAND.getCustomLed, AULA_HFD_BLOCK_SIZE.customLed, null);
      const nextCustom = encodeAulaHfdCustomLed(entries, baseCustom);
      await this.settle(product);

      const fullLightPatch: AulaHfdLightingPatch = { ...lightingPatch, mode: AULA_HFD_CUSTOM_LIGHTING_MODE };
      const baseLight = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      const nextLight = encodeAulaHfdLighting(fullLightPatch, baseLight);
      const expectedLight = decodeAulaHfdLighting(nextLight);

      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setCustomLed, AULA_HFD_BLOCK_SIZE.customLed, nextCustom);

      await this.delay(product.transport === "receiver" ? RECEIVER_CUSTOM_LED_COMMIT_DELAY_MS : USB_BLOCK_SETTLE_DELAY_MS);
      await this.transferBlock(product, AULA_HFD_COMMAND.setLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, nextLight);

      await this.settle(product);
      const confirmedLightRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getLedEffect, AULA_HFD_BLOCK_SIZE.ledEffect, null);
      verifyLightingReadBack(fullLightPatch, expectedLight, decodeAulaHfdLighting(confirmedLightRaw));

      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getCustomLed, AULA_HFD_BLOCK_SIZE.customLed, null);
      const confirmedCustom = decodeAulaHfdCustomLed(confirmedRaw);
      const expectedCustom = decodeAulaHfdCustomLed(nextCustom);
      for (const slot of new Set(entries.map((entry) => entry.slot))) {
        const actual = confirmedCustom[slot]!;
        const target = expectedCustom[slot]!;
        if (actual.red !== target.red || actual.green !== target.green || actual.blue !== target.blue) {
          throw new Error(`AULA HFD custom LED for slot ${slot} did not persist on read-back.`);
        }
      }
      return confirmedCustom;
    });
  }

  async readMagneticRt(): Promise<AulaHfdMagneticRtEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
      const raw = await this.transferBlock(product, AULA_HFD_COMMAND.getMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, null);
      return decodeAulaHfdMagneticRt(raw);
    });
  }

  async setMagneticRt(updates: readonly AulaHfdMagneticRtPatch[]): Promise<AulaHfdMagneticRtEntry[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
      const base = await this.transferBlock(product, AULA_HFD_COMMAND.getMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, null);
      const next = encodeAulaHfdMagneticRt(updates, base);
      const expected = decodeAulaHfdMagneticRt(next);
      await this.settle(product);
      await this.transferBlock(product, AULA_HFD_COMMAND.setMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, next);
      await this.settle(product);
      const confirmedRaw = await this.transferBlock(product, AULA_HFD_COMMAND.getMagneticRt, AULA_HFD_BLOCK_SIZE.magneticRt, null);
      const confirmed = decodeAulaHfdMagneticRt(confirmedRaw);
      const touchedSlots = new Set(updates.map((patch) => patch.slot!));
      for (const slot of touchedSlots) {
        const entry = confirmed[slot];
        const target = expected[slot];
        if (!entry || !target) continue;
        if (
          Math.abs(entry.actuationMm - target.actuationMm) > 0.011
          || entry.rapidTriggerEnabled !== target.rapidTriggerEnabled
          || Math.abs(entry.pressRtMm - target.pressRtMm) > 0.011
          || Math.abs(entry.releaseRtMm - target.releaseRtMm) > 0.011
          || entry.continuousRt !== target.continuousRt
          || entry.rampageMode !== target.rampageMode
        ) {
          throw new Error(`AULA HFD magnetic RT settings for slot ${slot} did not persist.`);
        }
      }
      return confirmed;
    });
  }

  async readKeyMatrix(layer: "main" | "fn" = "main"): Promise<AulaHfdKeyBinding[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
      const cmd = layer === "fn" ? AULA_HFD_COMMAND.getFnKey : AULA_HFD_COMMAND.getKey;
      const raw = await this.transferBlock(product, cmd, AULA_HFD_BLOCK_SIZE.keyMatrix, null);
      return decodeAulaHfdKeyMatrix(raw);
    });
  }

  async setKeyMatrix(bindings: readonly AulaHfdKeyBinding[], layer: "main" | "fn" = "main"): Promise<AulaHfdKeyBinding[]> {
    return this.run(async () => {
      const product = this.requireProduct();
      await this.ensureOpen();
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
      await this.ensureOpen();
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
      await this.ensureOpen();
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

      const expectedDataLength = txData === null ? chunk.length : 0;

      for (let attempt = 0; attempt <= CHUNK_MAX_RETRIES; attempt += 1) {
        try {
          reply = await this.sendChunkAndAwaitReply(cmd, chunk.addr, chunk.packet, expectedDataLength);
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
    expectedDataLength: number,
  ): Promise<AulaHfdAckReply> {
    if (this.pendingChunk) {
      return Promise.reject(new Error("An AULA HFD chunk transfer is already in progress."));
    }
    return new Promise<AulaHfdAckReply>((resolve, reject) => {
      const pending: PendingChunkReply = {
        cmd,
        addr,
        expectedDataLength,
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
    if (pending.expectedDataLength > 0 && (reply.data.length < pending.expectedDataLength || reply.length < pending.expectedDataLength)) {
      return;
    }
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

function verifyGameModeReadBack(
  patch: AulaHfdGameModePatch,
  expected: AulaHfdGameModeSettings,
  actual: AulaHfdGameModeSettings,
): void {
  if (patch.pollingRateHz !== undefined && actual.pollingRateHz !== expected.pollingRateHz) {
    throw new Error(`AULA HFD polling rate did not persist (expected ${expected.pollingRateHz}, read ${actual.pollingRateHz}).`);
  }
  if (
    (patch.disableWinKey !== undefined && actual.disableWinKey !== expected.disableWinKey)
    || (patch.disableAltTab !== undefined && actual.disableAltTab !== expected.disableAltTab)
    || (patch.disableAltF4 !== undefined && actual.disableAltF4 !== expected.disableAltF4)
  ) {
    throw new Error("AULA HFD game-mode lock write did not persist.");
  }
  if (patch.sleepMinutes !== undefined && actual.sleepMinutes !== expected.sleepMinutes) {
    throw new Error(`AULA HFD sleep timeout did not persist (expected ${expected.sleepMinutes}, read ${actual.sleepMinutes}).`);
  }
  if (patch.systemMode !== undefined && actual.systemMode !== expected.systemMode) {
    throw new Error(`AULA HFD system mode did not persist (expected ${expected.systemMode}, read ${actual.systemMode}).`);
  }
  if (
    (patch.topDeadzoneMm !== undefined && Math.abs(actual.topDeadzoneMm - expected.topDeadzoneMm) > 0.001)
    || (patch.bottomDeadzoneMm !== undefined && Math.abs(actual.bottomDeadzoneMm - expected.bottomDeadzoneMm) > 0.001)
  ) {
    throw new Error("AULA HFD deadzone write did not persist.");
  }
  if (
    (patch.stabilityMode !== undefined && actual.stabilityMode !== expected.stabilityMode)
    || (patch.autoCalibration !== undefined && actual.autoCalibration !== expected.autoCalibration)
    || (patch.nkroEnabled !== undefined && actual.nkroEnabled !== expected.nkroEnabled)
  ) {
    throw new Error("AULA HFD game-mode flags did not persist.");
  }
}

function verifyLightingReadBack(
  patch: AulaHfdLightingPatch,
  expected: AulaHfdLightingState,
  actual: AulaHfdLightingState,
): void {
  if (patch.mode !== undefined && actual.mode !== expected.mode) {
    throw new Error(`AULA HFD lighting mode did not persist (expected ${expected.mode}, read ${actual.mode}).`);
  }
  if (
    (patch.red !== undefined && actual.red !== expected.red)
    || (patch.green !== undefined && actual.green !== expected.green)
    || (patch.blue !== undefined && actual.blue !== expected.blue)
    || (patch.secondaryRed !== undefined && actual.secondaryRed !== expected.secondaryRed)
    || (patch.secondaryGreen !== undefined && actual.secondaryGreen !== expected.secondaryGreen)
    || (patch.secondaryBlue !== undefined && actual.secondaryBlue !== expected.secondaryBlue)
    || (patch.randomColor !== undefined && actual.randomColor !== expected.randomColor)
  ) {
    throw new Error("AULA HFD lighting color write did not persist.");
  }
  if (patch.brightness !== undefined && actual.brightness !== expected.brightness) {
    throw new Error(`AULA HFD brightness did not persist (expected ${expected.brightness}, read ${actual.brightness}).`);
  }
  if (patch.speed !== undefined && actual.speed !== expected.speed) {
    throw new Error(`AULA HFD lighting speed did not persist (expected ${expected.speed}, read ${actual.speed}).`);
  }
  if (patch.direction !== undefined && actual.direction !== expected.direction) {
    throw new Error(`AULA HFD lighting direction did not persist (expected ${expected.direction}, read ${actual.direction}).`);
  }
}

function bytesEqual(a: Uint8Array, b: Uint8Array, length: number): boolean {
  if (a.length < length || b.length < length) return false;
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export * from "./transport.js";
import {
  AULA_F75_IDENTITY,
  AULA_HERO_68_XS_RECEIVER_PID,
  AULA_HERO_68_XS_USB_PID,
  AULA_VENDOR_ID,
  AULA_V3_MAX_PAYLOAD,
  AULA_HFD_BLOCK_SIZE,
  AULA_HFD_MINI60_HE_MAX_RECEIVER_PID,
  AULA_HFD_MINI60_HE_MAX_USB_PID,
  AULA_HFD_RECEIVER_USAGE,
  AULA_HFD_RECEIVER_USAGE_PAGE,
  AULA_HFD_USB_USAGE,
  AULA_HFD_USB_USAGE_PAGE,
  AULA_HFD_VENDOR_ID,
  type AulaF99ProFrame,
  type AulaHfdTransportKind,
} from "./transport.js";

/**
 * Transport-independent Bytech V3 codecs for the HERO 68 XS over USB and its
 * 8K wireless receiver. Hardware evidence is recorded in docs/aula-support.md.
 */



export interface AulaProduct {
  vendorId: number;
  productId: number;
  name: string;
  /** 48-bit big-endian model ID returned by command `0x82 0x01`. */
  modelId: bigint;
  /** True only when exercised on physical hardware. */
  verified: boolean;
}

export const AULA_HERO_68_XS_MODEL_ID = 0x120000000010n;

export const AULA_PRODUCTS: readonly AulaProduct[] = [
  {
    vendorId: AULA_VENDOR_ID,
    productId: AULA_HERO_68_XS_RECEIVER_PID,
    name: "AULA HERO 68 XS",
    modelId: AULA_HERO_68_XS_MODEL_ID,
    verified: true,
  },
  {
    vendorId: AULA_VENDOR_ID,
    productId: AULA_HERO_68_XS_USB_PID,
    name: "AULA HERO 68 XS",
    modelId: AULA_HERO_68_XS_MODEL_ID,
    verified: true,
  },
];

export function aulaProduct(vendorId: number, productId: number): AulaProduct | undefined {
  return AULA_PRODUCTS.find((entry) => entry.vendorId === vendorId && entry.productId === productId);
}

export const AULA_COMMAND = {
  readInfo: 0x82,
  readKeymap: 0x83,
  writeKeymap: 0x03,
  readParam: 0x84,
  writeParam: 0x04,
  readMacro: 0x85,
  writeMacro: 0x05,
  readKeyRgb: 0x86,
  writeKeyRgb: 0x06,
  readBattery: 0x87,
  readProfile: 0x90,
  writeProfile: 0x10,
  reset: 0x11,
  readAdvancedKey: 0x92,
  writeAdvancedKey: 0x12,
  readTravel: 0x93,
  writeTravel: 0x13,
  readCalibration: 0x94,
  readSwitchType: 0x95,
  writeSwitchType: 0x15,
  readDeadzone: 0x96,
  writeDeadzone: 0x16,
  travelMonitor: 0x98,
  readRapidTrigger: 0x99,
  writeRapidTrigger: 0x19,
  readProfileName: 0x9a,
  writeProfileName: 0x1a,
  readLedMap: 0xa1,
  readKeyMatrixPos: 0xa5,
} as const;

export const AULA_INFO_PARAM = {
  macroCapacity: 0x00,
  modelId: 0x01,
  firmwareVersion: 0x02,
  switchBitmap: 0x03,
  advancedKeyCaps: 0x04,
  minRtUm: 0x06,
  travelStepUm: 0x08,
  lightingCaps: 0x09,
  lowPowerSupport: 0x0d,
  wirelessChannelSupport: 0x0e,
  extendedCaps: 0x0f,
} as const;

export const AULA_PARAM = {
  mainLighting: 0x01,
  mainLightingMode: 0x02,
  sideLighting: 0x06,
  sideLightingMode: 0x07,
  logoLighting: 0x0b,
  logoLightingMode: 0x0c,
  systemMode: 0x11,
  sleepTimeout: 0x13,
  winLock: 0x15,
  pollingRate: 0x17,
  comboOptimization: 0x18,
  autoCalibration: 0x19,
  debounceMode: 0x1d,
  debounceTime: 0x1e,
  lowPower: 0x20,
  wasdSwap: 0x21,
  sideSync: 0x22,
  lightboxLighting: 0x23,
  lightboxLightingMode: 0x24,
} as const;

export const AULA_POLLING_RATE_CODES: Readonly<Record<number, number>> = {
  1000: 0x00,
  500: 0x01,
  250: 0x02,
  125: 0x03,
  8000: 0x04,
  4000: 0x05,
  2000: 0x06,
};

export const AULA_POLLING_RATES = [125, 250, 500, 1000, 2000, 4000, 8000] as const;

export type AulaSystemMode = "Windows" | "macOS";
export type AulaLightingZone = "main" | "side";
export type AulaDebounceMode = "Normal" | "Leading" | "Trailing" | "Auto";

export const AULA_MAIN_LIGHTING_MODES = [
  "Off",
  "Static",
  "Breathing",
  "Rainbow",
  "Trigger",
  "Raindrop",
  "Rainbow Wheel",
  "Ripple",
  "Stars",
  "Snow",
  "Flow",
  "Wave",
  "Shadow",
  "Sine Wave",
  "Left-Right Scan",
  "Windmill",
  "Waterfall",
  "Blossom",
  "Vortex",
  "Custom",
] as const;

export const AULA_SIDE_LIGHTING_MODES = [
  "Off",
  "Flow",
  "Rainbow",
  "Static",
  "Breathing",
  "Marquee",
] as const;

export const AULA_MAIN_LIGHTING_MAX_BRIGHTNESS = 20;
export const AULA_SIDE_LIGHTING_MAX_BRIGHTNESS = 4;
export const AULA_LIGHTING_MAX_SPEED = 4;

export interface AulaBatteryStatus {
  percent: number;
  charging: boolean;
  full: boolean;
  statusByte: number;
}

export interface AulaAdvancedKeyCapabilities {
  tgl: boolean;
  mt: boolean;
  dks: boolean;
  socd: boolean;
  mpt: boolean;
  end: boolean;
  rs: boolean;
  rawByte: number;
}

export interface AulaLightingState {
  mode: number;
  colorful: boolean;
  r: number;
  g: number;
  b: number;
  brightness: number;
  speed: number;
  direction?: number;
}

export interface AulaKeymapEntry {
  keyId: number;
  keycode: number;
}

export interface AulaKeyRgbEntry {
  keyId: number;
  r: number;
  g: number;
  b: number;
}

export interface AulaKeyTravelEntry {
  keyId: number;
  /** Actuation travel in micrometres (divide by 1000 for mm). */
  travelUm: number;
}

export interface AulaKeyDeadzoneEntry {
  keyId: number;
  /** Top deadzone in micrometres. */
  topUm: number;
  /** Bottom deadzone in micrometres. */
  bottomUm: number;
  enabled: boolean;
}

export interface AulaKeyRapidTriggerEntry {
  keyId: number;
  enabled: boolean;
  /** Press sensitivity in micrometres. */
  pressUm: number;
  /** Release sensitivity in micrometres. */
  releaseUm: number;
}

export interface AulaKeySwitchEntry {
  keyId: number;
  switchType: number;
}

export const AULA_ADVANCED_KEY_TYPE = {
  none: 0x00,
  tgl: 0x01,
  mt: 0x02,
  dks: 0x03,
  socd: 0x04,
  mpt: 0x05,
  end: 0x06,
  rs: 0x07,
} as const;

export interface AulaDksAction {
  keycode: number;
  startFlags: number;
  bottomFlags: number;
  bottomReleaseFlags: number;
  fullReleaseFlags: number;
}

export type AulaAdvancedKeyConfig =
  | { type: "none"; keyId: number }
  | { type: "tgl"; keyId: number; keycode: number; delayMs: number }
  | { type: "mt"; keyId: number; holdKeycode: number; tapKeycode: number; delayMs: number }
  | {
      type: "dks";
      keyId: number;
      startUm: number;
      bottomUm: number;
      bottomReleaseUm: number;
      fullReleaseUm: number;
      actions: readonly AulaDksAction[];
    }
  | { type: "socd"; keyIds: readonly number[]; responseMode: number }
  | { type: "mpt"; keyId: number; points: readonly { keycode: number; distanceUm: number }[] }
  | { type: "end"; keyId: number; keycode: number }
  | { type: "rs"; keyId1: number; keyId2: number };

export interface AulaMacroAction {
  release: boolean;
  /** 0 key, 1 modifier, 2 mouse button, 3 mouse X, 4 mouse Y, 5 scroll. */
  kind: number;
  /** 20-bit delay in milliseconds (0..1048575). */
  delayMs: number;
  code: number;
}

export interface AulaMacroRecord {
  name: string;
  actions: readonly AulaMacroAction[];
}

export interface AulaKeyboardState {
  modelId: string;
  firmwareRaw: number;
  firmwareLabel: string;
  battery: AulaBatteryStatus | null;
  connected: boolean;
  systemMode: AulaSystemMode | null;
  pollingRateHz: number | null;
  winLock: boolean | null;
  comboOptimization: boolean | null;
  autoCalibration: boolean | null;
  lowPower: boolean | null;
  sleepTimeout: number | null;
  macroCapacityBytes: number | null;
  minRtUm: number | null;
  travelStepUm: number | null;
  advancedKeyCaps: AulaAdvancedKeyCapabilities | null;
  mainLighting: AulaLightingState | null;
  sideLighting: AulaLightingState | null;
  verified: boolean;
}

/** Encodes the layer/system selector byte: `(layer & 3) | ((system & 7) << 2)`. */
export function aulaLayerSystem(layer: number, system: number): number {
  if (!Number.isInteger(layer) || layer < 0 || layer > 3) throw new RangeError(`Invalid AULA layer ${layer}.`);
  if (!Number.isInteger(system) || system < 0 || system > 7) throw new RangeError(`Invalid AULA system ${system}.`);
  return (layer & 3) | ((system & 7) << 2);
}

/** Decodes 48-bit big-endian model ID from `0x82 0x01` payload. */
export function decodeAulaModelId(data: Uint8Array): { id: bigint; hex: string } {
  if (data.length < 6) throw new RangeError("AULA model ID requires 6 bytes.");
  let id = 0n;
  let hex = "";
  for (let i = 0; i < 6; i += 1) {
    id = (id << 8n) | BigInt(data[i]!);
    hex += data[i]!.toString(16).padStart(2, "0");
  }
  return { id, hex: hex.toUpperCase() };
}

/** Decodes little-endian firmware version from `0x82 0x02` (`0x0117` -> `"V1.170"`). */
export function decodeAulaFirmwareVersion(data: Uint8Array): { raw: number; label: string } {
  if (data.length < 2) throw new RangeError("AULA firmware version requires 2 bytes.");
  const raw = data[0]! | (data[1]! << 8);
  const major = (raw >> 8) & 0xff;
  const minor = raw & 0xff;
  const label = `V${major}.${minor.toString(16).padStart(2, "0")}0`;
  return { raw, label };
}

/** Decodes battery status from `0x87 0x00` payload. */
export function decodeAulaBattery(data: Uint8Array): AulaBatteryStatus {
  if (data.length < 2) throw new RangeError("AULA battery reply requires 2 bytes.");
  const statusByte = data[1]!;
  return {
    percent: Math.min(100, data[0]!),
    charging: (statusByte & 0xf0) !== 0,
    full: (statusByte & 0x0f) !== 0,
    statusByte,
  };
}

/** Decodes 32-bit big-endian macro capacity from `0x82 0x00` data (`len` may be 0). */
export function decodeAulaMacroCapacity(data: Uint8Array): number {
  if (data.length < 4) throw new RangeError("AULA macro capacity requires 4 bytes.");
  return ((data[0]! << 24) | (data[1]! << 16) | (data[2]! << 8) | data[3]!) >>> 0;
}

/** Decodes advanced-key capabilities bitmap from `0x82 0x04` data (`P[1]`). */
export function decodeAulaAdvancedKeyCaps(data: Uint8Array): AulaAdvancedKeyCapabilities {
  if (data.length < 2) throw new RangeError("AULA advanced key capabilities require at least 2 bytes.");
  const rawByte = data[1]!;
  return {
    tgl: (rawByte & 0x01) !== 0,
    mt: (rawByte & 0x02) !== 0,
    dks: (rawByte & 0x04) !== 0,
    socd: (rawByte & 0x08) !== 0,
    mpt: (rawByte & 0x10) !== 0,
    end: (rawByte & 0x20) !== 0,
    rs: (rawByte & 0x40) !== 0,
    rawByte,
  };
}

export function aulaPollingRateToCode(hz: number): number {
  const code = AULA_POLLING_RATE_CODES[hz];
  if (code === undefined) throw new RangeError(`Unsupported AULA polling rate ${hz} Hz.`);
  return code;
}

export function aulaCodeToPollingRate(code: number): number | null {
  const entry = Object.entries(AULA_POLLING_RATE_CODES).find(([, wire]) => wire === code);
  return entry ? Number(entry[0]) : null;
}

/** Decodes 7-byte (or 8-byte with direction) lighting state from `0x84 0x01` or `0x84 0x06`. */
export function decodeAulaLighting(payload: Uint8Array): AulaLightingState {
  if (payload.length < 7) throw new RangeError("AULA lighting reply requires at least 7 bytes.");
  const state: AulaLightingState = {
    mode: payload[0]!,
    colorful: payload[1] === 0x07,
    r: payload[2]!,
    g: payload[3]!,
    b: payload[4]!,
    brightness: payload[5]!,
    speed: payload[6]!,
  };
  if (payload.length >= 8) state.direction = payload[7]!;
  return state;
}

/** Encodes a 7-byte (or 8-byte when `direction` is provided) lighting write payload. */
export function encodeAulaLighting(zone: AulaLightingZone, state: AulaLightingState): number[] {
  const maxMode = zone === "main" ? AULA_MAIN_LIGHTING_MODES.length - 1 : AULA_SIDE_LIGHTING_MODES.length - 1;
  const maxBrightness = zone === "main" ? AULA_MAIN_LIGHTING_MAX_BRIGHTNESS : AULA_SIDE_LIGHTING_MAX_BRIGHTNESS;
  if (!Number.isInteger(state.mode) || state.mode < 0 || state.mode > maxMode) {
    throw new RangeError(`Unsupported AULA ${zone} lighting mode ${state.mode}.`);
  }
  if (!Number.isInteger(state.brightness) || state.brightness < 0 || state.brightness > maxBrightness) {
    throw new RangeError(`Unsupported AULA ${zone} brightness ${state.brightness} (0..${maxBrightness}).`);
  }
  if (!Number.isInteger(state.speed) || state.speed < 0 || state.speed > AULA_LIGHTING_MAX_SPEED) {
    throw new RangeError(`Unsupported AULA lighting speed ${state.speed} (0..${AULA_LIGHTING_MAX_SPEED}).`);
  }
  for (const channel of [state.r, state.g, state.b]) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
      throw new RangeError(`Invalid RGB channel ${channel}.`);
    }
  }
  const bytes = [
    state.mode,
    state.colorful ? 0x07 : 0x00,
    state.r,
    state.g,
    state.b,
    state.brightness,
    state.speed,
  ];
  if (state.direction !== undefined) bytes.push(state.direction & 0xff);
  return bytes;
}

/** Splits physical key IDs into `u16be` read-request payloads respecting the reply record width. */
export function encodeAulaKeyIdBatches(keyIds: readonly number[], recordBytes: number): number[][] {
  const perPacket = Math.max(1, Math.floor(AULA_V3_MAX_PAYLOAD / Math.max(2, recordBytes)));
  const batches: number[][] = [];
  for (let i = 0; i < keyIds.length; i += perPacket) {
    const slice = keyIds.slice(i, i + perPacket);
    const bytes: number[] = [];
    for (const id of slice) {
      if (!Number.isInteger(id) || id < 0 || id > 0xffff) throw new RangeError(`Invalid AULA key ID ${id}.`);
      bytes.push((id >> 8) & 0xff, id & 0xff);
    }
    batches.push(bytes);
  }
  return batches;
}

/** Encodes keymap entries `[id:u16be, kc:u32be]` (max 9 per packet). */
export function encodeAulaKeymapRecords(entries: readonly AulaKeymapEntry[]): number[][] {
  const batches: number[][] = [];
  for (let i = 0; i < entries.length; i += 9) {
    const bytes: number[] = [];
    for (const { keyId, keycode } of entries.slice(i, i + 9)) {
      bytes.push(
        (keyId >> 8) & 0xff, keyId & 0xff,
        (keycode >>> 24) & 0xff, (keycode >>> 16) & 0xff, (keycode >>> 8) & 0xff, keycode & 0xff,
      );
    }
    batches.push(bytes);
  }
  return batches;
}

export function decodeAulaKeymapRecords(payload: Uint8Array): AulaKeymapEntry[] {
  const result: AulaKeymapEntry[] = [];
  for (let i = 0; i + 6 <= payload.length; i += 6) {
    const keyId = (payload[i]! << 8) | payload[i + 1]!;
    const keycode = ((payload[i + 2]! << 24) | (payload[i + 3]! << 16) | (payload[i + 4]! << 8) | payload[i + 5]!) >>> 0;
    result.push({ keyId, keycode });
  }
  return result;
}

/** Encodes per-key RGB entries `[id:u16be, r, g, b]` (max 11 per packet). */
export function encodeAulaKeyRgbRecords(entries: readonly AulaKeyRgbEntry[]): number[][] {
  const batches: number[][] = [];
  for (let i = 0; i < entries.length; i += 11) {
    const bytes: number[] = [];
    for (const { keyId, r, g, b } of entries.slice(i, i + 11)) {
      bytes.push((keyId >> 8) & 0xff, keyId & 0xff, r & 0xff, g & 0xff, b & 0xff);
    }
    batches.push(bytes);
  }
  return batches;
}

export function decodeAulaKeyRgbRecords(payload: Uint8Array): AulaKeyRgbEntry[] {
  const result: AulaKeyRgbEntry[] = [];
  for (let i = 0; i + 5 <= payload.length; i += 5) {
    result.push({
      keyId: (payload[i]! << 8) | payload[i + 1]!,
      r: payload[i + 2]!,
      g: payload[i + 3]!,
      b: payload[i + 4]!,
    });
  }
  return result;
}

/** Encodes actuation travel entries `[id:u16be, travelUm:u16be, 0x00]` (max 11 per packet). */
export function encodeAulaTravelRecords(entries: readonly AulaKeyTravelEntry[]): number[][] {
  const batches: number[][] = [];
  for (let i = 0; i < entries.length; i += 11) {
    const bytes: number[] = [];
    for (const { keyId, travelUm } of entries.slice(i, i + 11)) {
      if (!Number.isInteger(travelUm) || travelUm < 0 || travelUm > 0xffff) {
        throw new RangeError(`Invalid AULA travel ${travelUm} um.`);
      }
      bytes.push((keyId >> 8) & 0xff, keyId & 0xff, (travelUm >> 8) & 0xff, travelUm & 0xff, 0x00);
    }
    batches.push(bytes);
  }
  return batches;
}

export function decodeAulaTravelRecords(payload: Uint8Array): AulaKeyTravelEntry[] {
  const result: AulaKeyTravelEntry[] = [];
  for (let i = 0; i + 5 <= payload.length; i += 5) {
    result.push({
      keyId: (payload[i]! << 8) | payload[i + 1]!,
      travelUm: (payload[i + 2]! << 8) | payload[i + 3]!,
    });
  }
  return result;
}

/** Encodes deadzone entries `[id:u16be, topUm:u16be, bottomUm:u16be, 0x00, enable:u8]` (max 7 per packet). */
export function encodeAulaDeadzoneRecords(entries: readonly AulaKeyDeadzoneEntry[]): number[][] {
  const batches: number[][] = [];
  for (let i = 0; i < entries.length; i += 7) {
    const bytes: number[] = [];
    for (const { keyId, topUm, bottomUm, enabled } of entries.slice(i, i + 7)) {
      bytes.push(
        (keyId >> 8) & 0xff, keyId & 0xff,
        (topUm >> 8) & 0xff, topUm & 0xff,
        (bottomUm >> 8) & 0xff, bottomUm & 0xff,
        0x00,
        enabled ? 1 : 0,
      );
    }
    batches.push(bytes);
  }
  return batches;
}

export function decodeAulaDeadzoneRecords(payload: Uint8Array): AulaKeyDeadzoneEntry[] {
  const result: AulaKeyDeadzoneEntry[] = [];
  for (let i = 0; i + 8 <= payload.length; i += 8) {
    result.push({
      keyId: (payload[i]! << 8) | payload[i + 1]!,
      topUm: (payload[i + 2]! << 8) | payload[i + 3]!,
      bottomUm: (payload[i + 4]! << 8) | payload[i + 5]!,
      enabled: payload[i + 7] !== 0,
    });
  }
  return result;
}

/** Encodes Rapid Trigger entries `[id:u16be, enable:u8, pressUm:u16be, releaseUm:u16be, 0x00]` (max 7 per packet). */
export function encodeAulaRapidTriggerRecords(entries: readonly AulaKeyRapidTriggerEntry[]): number[][] {
  const batches: number[][] = [];
  for (let i = 0; i < entries.length; i += 7) {
    const bytes: number[] = [];
    for (const { keyId, enabled, pressUm, releaseUm } of entries.slice(i, i + 7)) {
      bytes.push(
        (keyId >> 8) & 0xff, keyId & 0xff,
        enabled ? 1 : 0,
        (pressUm >> 8) & 0xff, pressUm & 0xff,
        (releaseUm >> 8) & 0xff, releaseUm & 0xff,
        0x00,
      );
    }
    batches.push(bytes);
  }
  return batches;
}

export function decodeAulaRapidTriggerRecords(payload: Uint8Array): AulaKeyRapidTriggerEntry[] {
  const result: AulaKeyRapidTriggerEntry[] = [];
  for (let i = 0; i + 8 <= payload.length; i += 8) {
    result.push({
      keyId: (payload[i]! << 8) | payload[i + 1]!,
      enabled: payload[i + 2] !== 0,
      pressUm: (payload[i + 3]! << 8) | payload[i + 4]!,
      releaseUm: (payload[i + 5]! << 8) | payload[i + 6]!,
    });
  }
  return result;
}

/** Encodes switch-type records `[id:u16be, switchType:u8]` (max 18 per packet). */
export function encodeAulaSwitchRecords(entries: readonly AulaKeySwitchEntry[]): number[][] {
  const batches: number[][] = [];
  for (let i = 0; i < entries.length; i += 18) {
    const bytes: number[] = [];
    for (const { keyId, switchType } of entries.slice(i, i + 18)) {
      bytes.push((keyId >> 8) & 0xff, keyId & 0xff, switchType & 0xff);
    }
    batches.push(bytes);
  }
  return batches;
}

export function decodeAulaSwitchRecords(payload: Uint8Array): AulaKeySwitchEntry[] {
  const result: AulaKeySwitchEntry[] = [];
  for (let i = 0; i + 3 <= payload.length; i += 3) {
    result.push({
      keyId: (payload[i]! << 8) | payload[i + 1]!,
      switchType: payload[i + 2]!,
    });
  }
  return result;
}

/** Encodes an advanced-key write (`0x12 ls`) into `{ aux, data }`. */
export function encodeAulaAdvancedKey(config: AulaAdvancedKeyConfig): { aux: number; data: number[] } {
  const pushU16 = (out: number[], value: number) => out.push((value >> 8) & 0xff, value & 0xff);
  const pushU32 = (out: number[], value: number) =>
    out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
  const data: number[] = [];

  switch (config.type) {
    case "none":
      pushU16(data, config.keyId);
      return { aux: AULA_ADVANCED_KEY_TYPE.none, data };
    case "tgl":
      pushU16(data, config.keyId);
      pushU32(data, config.keycode);
      pushU16(data, config.delayMs);
      return { aux: AULA_ADVANCED_KEY_TYPE.tgl, data };
    case "mt":
      pushU16(data, config.keyId);
      pushU32(data, config.holdKeycode);
      pushU32(data, config.tapKeycode);
      pushU16(data, config.delayMs);
      return { aux: AULA_ADVANCED_KEY_TYPE.mt, data };
    case "dks":
      pushU16(data, config.keyId);
      pushU16(data, config.startUm);
      pushU16(data, config.bottomUm);
      pushU16(data, config.bottomReleaseUm);
      pushU16(data, config.fullReleaseUm);
      for (const action of config.actions) {
        pushU32(data, action.keycode);
        data.push(
          action.startFlags & 0xff,
          action.bottomFlags & 0xff,
          action.bottomReleaseFlags & 0xff,
          action.fullReleaseFlags & 0xff,
        );
      }
      return { aux: AULA_ADVANCED_KEY_TYPE.dks, data };
    case "socd":
      data.push(config.keyIds.length & 0xff);
      for (const id of config.keyIds) pushU16(data, id);
      data.push(config.responseMode & 0xff);
      return { aux: AULA_ADVANCED_KEY_TYPE.socd, data };
    case "mpt":
      pushU16(data, config.keyId);
      data.push(config.points.length & 0xff);
      for (const point of config.points) {
        pushU32(data, point.keycode);
        pushU16(data, point.distanceUm);
      }
      return { aux: AULA_ADVANCED_KEY_TYPE.mpt, data };
    case "end":
      pushU16(data, config.keyId);
      pushU32(data, config.keycode);
      return { aux: AULA_ADVANCED_KEY_TYPE.end, data };
    case "rs":
      pushU16(data, config.keyId1);
      pushU16(data, config.keyId2);
      return { aux: AULA_ADVANCED_KEY_TYPE.rs, data };
  }
}

/** Decodes an advanced-key reply (`0x92 ls`) given its header `aux` type byte and payload. */
export function decodeAulaAdvancedKey(aux: number, payload: Uint8Array): AulaAdvancedKeyConfig | null {
  const u16 = (offset: number) => (payload[offset]! << 8) | payload[offset + 1]!;
  const u32 = (offset: number) =>
    ((payload[offset]! << 24) | (payload[offset + 1]! << 16) | (payload[offset + 2]! << 8) | payload[offset + 3]!) >>> 0;

  switch (aux) {
    case AULA_ADVANCED_KEY_TYPE.none:
      return payload.length >= 2 ? { type: "none", keyId: u16(0) } : null;
    case AULA_ADVANCED_KEY_TYPE.tgl:
      return payload.length >= 8 ? { type: "tgl", keyId: u16(0), keycode: u32(2), delayMs: u16(6) } : null;
    case AULA_ADVANCED_KEY_TYPE.mt:
      return payload.length >= 12
        ? { type: "mt", keyId: u16(0), holdKeycode: u32(2), tapKeycode: u32(6), delayMs: u16(10) }
        : null;
    case AULA_ADVANCED_KEY_TYPE.dks: {
      if (payload.length < 10) return null;
      const actions: AulaDksAction[] = [];
      for (let offset = 10; offset + 8 <= payload.length; offset += 8) {
        actions.push({
          keycode: u32(offset),
          startFlags: payload[offset + 4]!,
          bottomFlags: payload[offset + 5]!,
          bottomReleaseFlags: payload[offset + 6]!,
          fullReleaseFlags: payload[offset + 7]!,
        });
      }
      return {
        type: "dks",
        keyId: u16(0),
        startUm: u16(2),
        bottomUm: u16(4),
        bottomReleaseUm: u16(6),
        fullReleaseUm: u16(8),
        actions,
      };
    }
    case AULA_ADVANCED_KEY_TYPE.socd: {
      if (payload.length < 2) return null;
      const count = payload[0]!;
      if (payload.length < 1 + count * 2 + 1) return null;
      const keyIds: number[] = [];
      for (let i = 0; i < count; i += 1) keyIds.push(u16(1 + i * 2));
      return { type: "socd", keyIds, responseMode: payload[1 + count * 2]! };
    }
    case AULA_ADVANCED_KEY_TYPE.mpt: {
      if (payload.length < 3) return null;
      const count = payload[2]!;
      const points: { keycode: number; distanceUm: number }[] = [];
      for (let i = 0; i < count && 3 + (i + 1) * 6 <= payload.length; i += 1) {
        const base = 3 + i * 6;
        points.push({ keycode: u32(base), distanceUm: u16(base + 4) });
      }
      return { type: "mpt", keyId: u16(0), points };
    }
    case AULA_ADVANCED_KEY_TYPE.end:
      return payload.length >= 6 ? { type: "end", keyId: u16(0), keycode: u32(2) } : null;
    case AULA_ADVANCED_KEY_TYPE.rs:
      return payload.length >= 4 ? { type: "rs", keyId1: u16(0), keyId2: u16(2) } : null;
    default:
      return null;
  }
}

/** Encodes an action macro table (`0x05 0x00`) with u16le index entries followed by UTF-8 name + 4-byte actions. */
export function encodeAulaMacroTable(macros: readonly AulaMacroRecord[]): Uint8Array {
  const encoder = new TextEncoder();
  const encodedRecords = macros.map((macro) => {
    const nameBytes = encoder.encode(macro.name);
    if (nameBytes.length > 255) throw new RangeError("AULA macro name exceeds 255 UTF-8 bytes.");
    const out = new Uint8Array(1 + nameBytes.length + macro.actions.length * 4);
    out[0] = nameBytes.length;
    out.set(nameBytes, 1);
    let offset = 1 + nameBytes.length;
    for (const action of macro.actions) {
      if (!Number.isInteger(action.delayMs) || action.delayMs < 0 || action.delayMs > 0xfffff) {
        throw new RangeError(`AULA macro delay ${action.delayMs} ms exceeds 20-bit range.`);
      }
      out[offset] = (action.release ? 0x80 : 0x00) | ((action.kind & 0x07) << 4) | ((action.delayMs >>> 16) & 0x0f);
      out[offset + 1] = (action.delayMs >>> 8) & 0xff;
      out[offset + 2] = action.delayMs & 0xff;
      out[offset + 3] = action.code & 0xff;
      offset += 4;
    }
    return out;
  });

  const indexBytes = encodedRecords.length * 4;
  const totalBytes = indexBytes + encodedRecords.reduce((sum, rec) => sum + rec.length, 0);
  const table = new Uint8Array(totalBytes);
  let cursor = indexBytes;
  encodedRecords.forEach((rec, i) => {
    table[i * 4] = cursor & 0xff;
    table[i * 4 + 1] = (cursor >> 8) & 0xff;
    table[i * 4 + 2] = rec.length & 0xff;
    table[i * 4 + 3] = (rec.length >> 8) & 0xff;
    table.set(rec, cursor);
    cursor += rec.length;
  });
  return table;
}

/** Decodes an action macro table (`0x85`) returned from the keyboard. Returns `[]` for an erased `0xFFFF` table. */
export function decodeAulaMacroTable(bytes: Uint8Array): AulaMacroRecord[] {
  if (bytes.length < 2) return [];
  const firstOffset = bytes[0]! | (bytes[1]! << 8);
  if (firstOffset === 0 || firstOffset === 0xffff || firstOffset % 4 !== 0 || firstOffset > bytes.length) {
    return [];
  }
  const decoder = new TextDecoder();
  const count = firstOffset / 4;
  const records: AulaMacroRecord[] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = bytes[i * 4]! | (bytes[i * 4 + 1]! << 8);
    const length = bytes[i * 4 + 2]! | (bytes[i * 4 + 3]! << 8);
    if (offset + length > bytes.length || length < 1) break;
    const nameLen = bytes[offset]!;
    if (1 + nameLen > length) break;
    const name = decoder.decode(bytes.subarray(offset + 1, offset + 1 + nameLen));
    const actions: AulaMacroAction[] = [];
    for (let pos = offset + 1 + nameLen; pos + 4 <= offset + length; pos += 4) {
      const b0 = bytes[pos]!;
      actions.push({
        release: (b0 & 0x80) !== 0,
        kind: (b0 >> 4) & 0x07,
        delayMs: ((b0 & 0x0f) << 16) | (bytes[pos + 1]! << 8) | bytes[pos + 2]!,
        code: bytes[pos + 3]!,
      });
    }
    records.push({ name, actions });
  }
  return records;
}

/** Encodes a macro binding keycode for `0x03 ls`: `(3 << 24) | (playMode << 16) | (repeat << 8) | index`. */
export function encodeAulaMacroKeycode(index: number, playMode: 1 | 2 | 4, repeat = 1): number {
  return ((0x03 << 24) | ((playMode & 0xff) << 16) | ((repeat & 0xff) << 8) | (index & 0xff)) >>> 0;
}

/** Hardware-verified 68-key physical ID table and default Windows normal-layer keycodes for HERO 68 XS. */
export const AULA_HERO_68_XS_KEYS: ReadonlyArray<{ row: number; label: string; keyId: number; defaultKeycode: number }> = [
  // Row 1
  { row: 1, label: "Esc", keyId: 0x0001, defaultKeycode: 0x00000029 },
  { row: 1, label: "1", keyId: 0x000f, defaultKeycode: 0x0000001e },
  { row: 1, label: "2", keyId: 0x0010, defaultKeycode: 0x0000001f },
  { row: 1, label: "3", keyId: 0x0011, defaultKeycode: 0x00000020 },
  { row: 1, label: "4", keyId: 0x0012, defaultKeycode: 0x00000021 },
  { row: 1, label: "5", keyId: 0x0013, defaultKeycode: 0x00000022 },
  { row: 1, label: "6", keyId: 0x0014, defaultKeycode: 0x00000023 },
  { row: 1, label: "7", keyId: 0x0015, defaultKeycode: 0x00000024 },
  { row: 1, label: "8", keyId: 0x0016, defaultKeycode: 0x00000025 },
  { row: 1, label: "9", keyId: 0x0017, defaultKeycode: 0x00000026 },
  { row: 1, label: "0", keyId: 0x0018, defaultKeycode: 0x00000027 },
  { row: 1, label: "-", keyId: 0x0019, defaultKeycode: 0x0000002d },
  { row: 1, label: "=", keyId: 0x001a, defaultKeycode: 0x0000002e },
  { row: 1, label: "Backspace", keyId: 0x001b, defaultKeycode: 0x0000002a },
  { row: 1, label: "Insert", keyId: 0x0062, defaultKeycode: 0x00000049 },
  // Row 2
  { row: 2, label: "Tab", keyId: 0x001c, defaultKeycode: 0x0000002b },
  { row: 2, label: "Q", keyId: 0x001d, defaultKeycode: 0x00000014 },
  { row: 2, label: "W", keyId: 0x001e, defaultKeycode: 0x0000001a },
  { row: 2, label: "E", keyId: 0x001f, defaultKeycode: 0x00000008 },
  { row: 2, label: "R", keyId: 0x0020, defaultKeycode: 0x00000015 },
  { row: 2, label: "T", keyId: 0x0021, defaultKeycode: 0x00000017 },
  { row: 2, label: "Y", keyId: 0x0022, defaultKeycode: 0x0000001c },
  { row: 2, label: "U", keyId: 0x0023, defaultKeycode: 0x00000018 },
  { row: 2, label: "I", keyId: 0x0024, defaultKeycode: 0x0000000c },
  { row: 2, label: "O", keyId: 0x0025, defaultKeycode: 0x00000012 },
  { row: 2, label: "P", keyId: 0x0026, defaultKeycode: 0x00000013 },
  { row: 2, label: "[", keyId: 0x0027, defaultKeycode: 0x0000002f },
  { row: 2, label: "]", keyId: 0x0028, defaultKeycode: 0x00000030 },
  { row: 2, label: "\\", keyId: 0x0029, defaultKeycode: 0x00000031 },
  { row: 2, label: "Del", keyId: 0x0063, defaultKeycode: 0x0000004c },
  // Row 3
  { row: 3, label: "CapsLock", keyId: 0x002a, defaultKeycode: 0x00000039 },
  { row: 3, label: "A", keyId: 0x002b, defaultKeycode: 0x00000004 },
  { row: 3, label: "S", keyId: 0x002c, defaultKeycode: 0x00000016 },
  { row: 3, label: "D", keyId: 0x002d, defaultKeycode: 0x00000007 },
  { row: 3, label: "F", keyId: 0x002e, defaultKeycode: 0x00000009 },
  { row: 3, label: "G", keyId: 0x002f, defaultKeycode: 0x0000000a },
  { row: 3, label: "H", keyId: 0x0030, defaultKeycode: 0x0000000b },
  { row: 3, label: "J", keyId: 0x0031, defaultKeycode: 0x0000000d },
  { row: 3, label: "K", keyId: 0x0032, defaultKeycode: 0x0000000e },
  { row: 3, label: "L", keyId: 0x0033, defaultKeycode: 0x0000000f },
  { row: 3, label: ";", keyId: 0x0034, defaultKeycode: 0x00000033 },
  { row: 3, label: "'", keyId: 0x0035, defaultKeycode: 0x00000034 },
  { row: 3, label: "Enter", keyId: 0x0036, defaultKeycode: 0x00000028 },
  { row: 3, label: "PgUp", keyId: 0x0066, defaultKeycode: 0x0000004b },
  // Row 4
  { row: 4, label: "L-Shift", keyId: 0x0037, defaultKeycode: 0x00020000 },
  { row: 4, label: "Z", keyId: 0x0038, defaultKeycode: 0x0000001d },
  { row: 4, label: "X", keyId: 0x0039, defaultKeycode: 0x0000001b },
  { row: 4, label: "C", keyId: 0x003a, defaultKeycode: 0x00000006 },
  { row: 4, label: "V", keyId: 0x003b, defaultKeycode: 0x00000019 },
  { row: 4, label: "B", keyId: 0x003c, defaultKeycode: 0x00000005 },
  { row: 4, label: "N", keyId: 0x003d, defaultKeycode: 0x00000011 },
  { row: 4, label: "M", keyId: 0x003e, defaultKeycode: 0x00000010 },
  { row: 4, label: ",", keyId: 0x003f, defaultKeycode: 0x00000036 },
  { row: 4, label: ".", keyId: 0x0040, defaultKeycode: 0x00000037 },
  { row: 4, label: "/", keyId: 0x0041, defaultKeycode: 0x00000038 },
  { row: 4, label: "R-Shift", keyId: 0x0042, defaultKeycode: 0x00200000 },
  { row: 4, label: "Up", keyId: 0x004a, defaultKeycode: 0x00000052 },
  { row: 4, label: "PgDn", keyId: 0x0067, defaultKeycode: 0x0000004e },
  // Row 5
  { row: 5, label: "L-Ctrl", keyId: 0x0043, defaultKeycode: 0x00010000 },
  { row: 5, label: "L-Win", keyId: 0x0044, defaultKeycode: 0x00080000 },
  { row: 5, label: "L-Alt", keyId: 0x0045, defaultKeycode: 0x00040000 },
  { row: 5, label: "Space", keyId: 0x0046, defaultKeycode: 0x0000002c },
  { row: 5, label: "R-Alt", keyId: 0x0047, defaultKeycode: 0x00400000 },
  { row: 5, label: "Fn", keyId: 0x0048, defaultKeycode: 0x0d000000 },
  { row: 5, label: "R-Ctrl", keyId: 0x0049, defaultKeycode: 0x00100000 },
  { row: 5, label: "Left", keyId: 0x004c, defaultKeycode: 0x00000050 },
  { row: 5, label: "Down", keyId: 0x004b, defaultKeycode: 0x00000051 },
  { row: 5, label: "Right", keyId: 0x004d, defaultKeycode: 0x0000004f },
];

/** F75 tri-mode. See docs/aula-f75-support.md for measured page layouts. */
export function isAulaF75Identity(bytes: ArrayLike<number>): boolean {
  // The receiver appends four bytes after the model ID.
  return AULA_F75_IDENTITY.every((byte, index) => bytes[index] === byte);
}

export interface AulaF75Power {
  batteryPercent: number;
  externalPower: boolean;
  batteryPresent: boolean;
  rawFlags: number;
}

export function decodeAulaF75Power(bytes: Uint8Array): AulaF75Power {
  if (bytes.length !== 2 || bytes[0]! > 100) throw new RangeError("Invalid AULA F75 power reply.");
  const rawFlags = bytes[1]!;
  return {
    batteryPercent: bytes[0]!,
    externalPower: (rawFlags & 0x10) !== 0,
    batteryPresent: (rawFlags & 1) !== 0,
    rawFlags,
  };
}

export function decodeAulaF75BatteryPush(frame: AulaF99ProFrame): AulaF75Power | null {
  const { payload } = frame;
  if (frame.rejected || frame.command !== 0x0a || frame.sub !== 0 || frame.total !== 1
    || payload.length !== 4 || payload[0] !== 5 || payload[1]! > 100 || payload[3] !== 0) return null;
  return decodeAulaF75Power(payload.subarray(1, 3));
}

export const AULA_F75_LIGHTING_EFFECTS = {
  0: "Off", 1: "Static", 2: "Breathing", 3: "Spectrum", 4: "Ripple Row",
  5: "Raindrops", 6: "Wave", 7: "Ripple", 8: "Twinkle", 10: "Snake",
  11: "Stream", 12: "Reactive", 13: "Center Wave", 15: "Rainbow Wheel",
  16: "Waterfall", 17: "Center Flash", 32: "Custom",
} as const;

export const AULA_F75_LIGHTING_BRIGHTNESS_MAX = 9;

export interface AulaF75Led {
  effect: number;
  brightness: number;
  speed: number;
  color: number;
  winLock: boolean;
  sideMode: number;
  sleepSeconds: number;
  knobMode: number;
  osMode: number;
  wirelessFlag: number;
}

export interface AulaF75State extends AulaF75Led, AulaF75Power {}
export type AulaF75LedPatch = Partial<Omit<AulaF75Led, "wirelessFlag">>;

function f75Range(value: number, label: string, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`AULA F75 ${label} must be ${min}..${max}.`);
  }
  return value;
}

function checkF75Marker(page: Uint8Array, size: number, offset: number): void {
  if (page.length !== size || page[offset] !== 0x5a || page[offset + 1] !== 0xa5) {
    throw new Error(`Invalid AULA F75 page size or marker at offset ${offset}.`);
  }
}

function f75EffectSlot(effect: number): number | null {
  if (effect === 0) return null;
  return 58 + 2 * (f75Range(effect, "effect", 1, 34) - 1);
}

export function decodeAulaF75Led(page: Uint8Array): AulaF75Led {
  checkF75Marker(page, 128, 126);
  const effect = page[10]!;
  const slot = f75EffectSlot(effect);
  const packed = slot === null ? 0 : page[slot + 1]!;
  return {
    effect,
    brightness: slot === null ? 0 : page[slot]!,
    speed: packed >> 4,
    color: packed & 0x0f,
    wirelessFlag: page[14]!,
    winLock: page[15] !== 0,
    sideMode: page[18]!,
    sleepSeconds: page[24]! * 30,
    knobMode: page[26]!,
    osMode: page[27]!,
  };
}

export function applyAulaF75LedPatch(page: Uint8Array, patch: AulaF75LedPatch): Uint8Array<ArrayBuffer> {
  const current = decodeAulaF75Led(page);
  const next = new Uint8Array(page);
  if (patch.effect !== undefined) {
    if (!Number.isInteger(patch.effect) || !Object.hasOwn(AULA_F75_LIGHTING_EFFECTS, patch.effect)) {
      throw new RangeError("Unsupported AULA F75 lighting effect.");
    }
    next[10] = patch.effect;
  }
  const slot = f75EffectSlot(patch.effect ?? current.effect);
  if (slot === null) {
    if (patch.brightness !== undefined || patch.speed !== undefined || patch.color !== undefined) {
      throw new RangeError("AULA F75 Off has no brightness, speed or color slot.");
    }
  } else {
    if (patch.brightness !== undefined) next[slot] = f75Range(patch.brightness, "brightness", 0, AULA_F75_LIGHTING_BRIGHTNESS_MAX);
    if (patch.speed !== undefined) next[slot + 1] = (f75Range(patch.speed, "speed", 0, 4) << 4) | (next[slot + 1]! & 0x0f);
    if (patch.color !== undefined) next[slot + 1] = (next[slot + 1]! & 0xf0) | f75Range(patch.color, "color", 0, 7);
  }
  if (patch.winLock !== undefined) {
    if (typeof patch.winLock !== "boolean") throw new TypeError("AULA F75 Win lock must be boolean.");
    next[15] = Number(patch.winLock);
  }
  if (patch.sideMode !== undefined) next[18] = f75Range(patch.sideMode, "side mode", 0, 3);
  if (patch.sleepSeconds !== undefined) {
    if (patch.sleepSeconds % 30 !== 0) throw new RangeError("AULA F75 sleep must be a multiple of 30 seconds.");
    next[24] = f75Range(patch.sleepSeconds, "sleep seconds", 60, 1200) / 30;
  }
  if (patch.knobMode !== undefined) next[26] = f75Range(patch.knobMode, "knob mode", 0, 1);
  if (patch.osMode !== undefined) next[27] = f75Range(patch.osMode, "OS mode", 0, 2);
  return next;
}

export const AULA_F75_SLOT_COUNT = 126;
/** ANSI keys only. The map also includes ISO positions 75/76 and knob press 84. */
export const AULA_F75_KEY_COUNT = 80;
export const AULA_F75_MATRIX_SLOTS = {
  0: "Esc", 1: "Grave", 2: "Tab", 3: "CapsLock", 4: "LShift", 5: "LCtrl",
  7: "1", 8: "Q", 9: "A", 10: "Z", 11: "LWin",
  12: "F1", 13: "2", 14: "W", 15: "S", 16: "X", 17: "LAlt",
  18: "F2", 19: "3", 20: "E", 21: "D", 22: "C",
  24: "F3", 25: "4", 26: "R", 27: "F", 28: "V",
  30: "F4", 31: "5", 32: "T", 33: "G", 34: "B", 35: "Space",
  36: "F5", 37: "6", 38: "Y", 39: "H", 40: "N",
  42: "F6", 43: "7", 44: "U", 45: "J", 46: "M",
  48: "F7", 49: "8", 50: "I", 51: "K", 52: ",", 53: "Fn",
  54: "F8", 55: "9", 56: "O", 57: "L", 58: ".", 59: "RCtrl",
  60: "F9", 61: "0", 62: "P", 63: ";", 64: "/",
  66: "F10", 67: "-", 68: "[", 69: "Quote", 70: "RShift",
  72: "F11", 73: "=", 74: "]", 75: "NonUS#", 76: "NonUS\\", 77: "Left",
  78: "F12", 79: "Backspace", 80: "Backslash", 81: "Enter", 82: "Up", 83: "Down",
  84: "Knob", 85: "Delete", 86: "PageUp", 87: "PageDown", 88: "End", 89: "Right",
} as const;

export type AulaF75Layer = 0 | 1;
export interface AulaF75Color {
  r: number;
  g: number;
  b: number;
}

export interface AulaF75RgbEntry extends AulaF75Color {
  slot: number;
}

export interface AulaF75PaletteColor extends AulaF75Color {
  palette: number;
  color: number;
}

export interface AulaF75KeymapEntry {
  slot: number;
  /** Raw four-byte record in wire order, e.g. Fn is 0x0d000000. */
  keycode: number;
}

function checkF75Color({ r, g, b }: AulaF75Color): void {
  f75Range(r, "red", 0, 255);
  f75Range(g, "green", 0, 255);
  f75Range(b, "blue", 0, 255);
}

export function decodeAulaF75Rgb(bytes: Uint8Array): AulaF75RgbEntry[] {
  if (bytes.length !== 378) throw new RangeError("AULA F75 RGB must be 378 bytes.");
  return Array.from({ length: AULA_F75_SLOT_COUNT }, (_, slot) => ({
    slot, r: bytes[slot]!, g: bytes[126 + slot]!, b: bytes[252 + slot]!,
  }));
}

export function encodeAulaF75Rgb(colors: readonly AulaF75Color[]): Uint8Array<ArrayBuffer> {
  if (colors.length !== AULA_F75_SLOT_COUNT) throw new RangeError("AULA F75 RGB requires 126 colors.");
  return applyAulaF75RgbPatch(new Uint8Array(378), colors.map((color, slot) => ({ ...color, slot })));
}

export function applyAulaF75RgbPatch(current: Uint8Array, patches: readonly AulaF75RgbEntry[]): Uint8Array<ArrayBuffer> {
  if (current.length !== 378) throw new RangeError("AULA F75 RGB must be 378 bytes.");
  const next = new Uint8Array(current);
  for (const patch of patches) {
    const slot = f75Range(patch.slot, "slot", 0, AULA_F75_SLOT_COUNT - 1);
    checkF75Color(patch);
    next[slot] = patch.r;
    next[126 + slot] = patch.g;
    next[252 + slot] = patch.b;
  }
  return next;
}

export function decodeAulaF75Palettes(bytes: Uint8Array): AulaF75PaletteColor[] {
  if (bytes.length !== 490) checkF75Marker(bytes, 512, 506);
  return Array.from({ length: 23 * 7 }, (_, index) => ({
    palette: Math.floor(index / 7), color: index % 7,
    r: bytes[index * 3]!, g: bytes[index * 3 + 1]!, b: bytes[index * 3 + 2]!,
  }));
}

export function applyAulaF75PalettePatch(current: Uint8Array, patches: readonly AulaF75PaletteColor[]): Uint8Array<ArrayBuffer> {
  checkF75Marker(current, 512, 506);
  const next = new Uint8Array(current);
  for (const patch of patches) {
    const palette = f75Range(patch.palette, "palette", 0, 22);
    const color = f75Range(patch.color, "palette color", 0, 6);
    checkF75Color(patch);
    next.set([patch.r, patch.g, patch.b], (palette * 7 + color) * 3);
  }
  return next;
}

function checkF75Keymap(bytes: Uint8Array): void {
  checkF75Marker(bytes, 512, 510);
  if (bytes.subarray(504, 510).some(byte => byte !== 0)) throw new Error("Invalid AULA F75 keymap tail.");
}

export function decodeAulaF75Keymap(bytes: Uint8Array): AulaF75KeymapEntry[] {
  if (bytes.length !== 504) checkF75Keymap(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: AULA_F75_SLOT_COUNT }, (_, slot) => ({ slot, keycode: view.getUint32(slot * 4) }));
}

export function applyAulaF75KeymapPatch(current: Uint8Array, patches: readonly AulaF75KeymapEntry[]): Uint8Array<ArrayBuffer> {
  checkF75Keymap(current);
  const next = new Uint8Array(current);
  const view = new DataView(next.buffer);
  for (const { slot, keycode } of patches) {
    f75Range(slot, "slot", 0, AULA_F75_SLOT_COUNT - 1);
    view.setUint32(slot * 4, f75Range(keycode, "keycode", 0, 0xffffffff));
  }
  return next;
}

export const AULA_F99_PRO_COMMAND = {
  readIdentity: 0x05,
  readBattery: 0x4a,
  readLightingPage: 0x44,
  writeLightingPage: 0x04,
} as const;

export const AULA_F99_PRO_LIGHTING_EFFECTS = [
  "Off",
  "Static",
  "Breathing",
  "Rainbow",
  "Trigger",
  "Raindrop",
  "Rainbow Wheel",
  "Ripple",
  "Stars",
  "Snow",
  "Flow",
  "Wave",
  "Shadow",
  "Sine Wave",
  "Left-Right Scan",
  "Windmill",
  "Waterfall",
  "Blossom",
  "Vortex",
  "Custom",
] as const;

export const AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX = 9;
export const AULA_F99_PRO_LIGHTING_SPEED_MAX = 4;
export const AULA_F99_PRO_LIGHTING_PAGE_SIZE = 128;
export const AULA_F99_PRO_LIGHTING_EFFECT_OFFSET = 0x0a;
export const AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET = 0x09;
export const AULA_F99_PRO_LIGHTING_TABLE_OFFSET = 0x3a;
export const AULA_F99_PRO_LIGHTING_CUSTOM_BRIGHTNESS_OFFSET = 0x75;

export interface AulaF99ProState {
  /** Value 0x58 is returned by the F99 Pro identity command. */
  modelCode: number;
  batteryPercent: number | null;
  charging: boolean | null;
  effect: number;
  custom: boolean;
  brightness: number;
  speed: number;
}

export interface AulaF99ProLightingPatch {
  effect?: number;
  brightness?: number;
  speed?: number;
}

export function decodeAulaF99ProLightingPage(page: Uint8Array): Pick<AulaF99ProState, "effect" | "custom" | "brightness" | "speed"> {
  if (page.length !== AULA_F99_PRO_LIGHTING_PAGE_SIZE) {
    throw new RangeError(`AULA F99 Pro lighting page must be exactly ${AULA_F99_PRO_LIGHTING_PAGE_SIZE} bytes.`);
  }
  if (page[AULA_F99_PRO_LIGHTING_PAGE_SIZE - 2] !== 0x5a || page[AULA_F99_PRO_LIGHTING_PAGE_SIZE - 1] !== 0xa5) {
    throw new Error("AULA F99 Pro lighting page has an invalid marker.");
  }
  const effect = page[AULA_F99_PRO_LIGHTING_EFFECT_OFFSET]!;
  if (effect >= AULA_F99_PRO_LIGHTING_EFFECTS.length) throw new Error(`Unsupported AULA F99 Pro lighting effect ${effect}.`);
  const custom = page[AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET] === 1;
  const slot = AULA_F99_PRO_LIGHTING_TABLE_OFFSET + Math.max(0, effect - 1) * 2;
  return {
    effect,
    custom,
    brightness: Math.min(AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX, custom ? page[AULA_F99_PRO_LIGHTING_CUSTOM_BRIGHTNESS_OFFSET]! : page[slot]!),
    speed: Math.min(AULA_F99_PRO_LIGHTING_SPEED_MAX, (page[slot + 1]! >> 4) & 0x0f),
  };
}

export function applyAulaF99ProLightingPatch(page: Uint8Array, patch: AulaF99ProLightingPatch): Uint8Array<ArrayBuffer> {
  const decoded = decodeAulaF99ProLightingPage(page);
  const effect = patch.effect ?? decoded.effect;
  if (!Number.isInteger(effect) || effect < 0 || effect >= AULA_F99_PRO_LIGHTING_EFFECTS.length) {
    throw new RangeError("AULA F99 Pro lighting effect must be between 0 and 19.");
  }
  if (patch.brightness !== undefined && (!Number.isInteger(patch.brightness) || patch.brightness < 0 || patch.brightness > AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX)) {
    throw new RangeError(`AULA F99 Pro brightness must be between 0 and ${AULA_F99_PRO_LIGHTING_BRIGHTNESS_MAX}.`);
  }
  if (patch.speed !== undefined && (!Number.isInteger(patch.speed) || patch.speed < 0 || patch.speed > AULA_F99_PRO_LIGHTING_SPEED_MAX)) {
    throw new RangeError(`AULA F99 Pro speed must be between 0 and ${AULA_F99_PRO_LIGHTING_SPEED_MAX}.`);
  }
  if (effect === 19 && patch.speed !== undefined) throw new RangeError("AULA F99 Pro custom lighting has no speed setting.");

  const next = new Uint8Array(AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  next.set(page.subarray(0, AULA_F99_PRO_LIGHTING_PAGE_SIZE));
  if (patch.effect !== undefined) {
    next[AULA_F99_PRO_LIGHTING_EFFECT_OFFSET] = effect;
    next[AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET] = effect === 19 ? 1 : 0;
  }
  if (effect === 19 && patch.brightness !== undefined) next[AULA_F99_PRO_LIGHTING_CUSTOM_OFFSET] = 1;
  const slot = AULA_F99_PRO_LIGHTING_TABLE_OFFSET + Math.max(0, effect - 1) * 2;
  if (patch.brightness !== undefined) {
    if (effect === 19) next[AULA_F99_PRO_LIGHTING_CUSTOM_BRIGHTNESS_OFFSET] = patch.brightness;
    else next[slot] = patch.brightness;
  }
  if (patch.speed !== undefined) next[slot + 1] = (patch.speed << 4) | (next[slot + 1]! & 0x0f);
  return next;
}

/**
 * AULA MINI60HE MAX / SONiX HFD (`0xAA`/`0x55`) pure protocol codec.
 *
 * All encoders and decoders here are transport-independent and preserve
 * unknown firmware bytes on read-modify-write operations.
 *
 * Hardware evidence: live captures and independent read/write verification on
 * an AULA MINI60HE MAX (firmware 1.53) over both its 2.4 GHz receiver
 * (`0x0C45:0xFEFC`, `0xFF80:0x0001`) and USB wired interface (`0x0C45:0x80A1`,
 * `0xFF68:0x0061`).
 */



export interface AulaHfdProduct {
  vendorId: number;
  productId: number;
  name: string;
  transport: AulaHfdTransportKind;
  usagePage: number;
  usage: number;
  verified: boolean;
}

export const AULA_HFD_PRODUCTS: readonly AulaHfdProduct[] = [
  {
    vendorId: AULA_HFD_VENDOR_ID,
    productId: AULA_HFD_MINI60_HE_MAX_USB_PID,
    name: "AULA MINI60HE MAX",
    transport: "usb",
    usagePage: AULA_HFD_USB_USAGE_PAGE,
    usage: AULA_HFD_USB_USAGE,
    verified: true,
  },
  {
    vendorId: AULA_HFD_VENDOR_ID,
    productId: AULA_HFD_MINI60_HE_MAX_RECEIVER_PID,
    name: "AULA MINI60HE MAX (2.4 GHz Receiver)",
    transport: "receiver",
    usagePage: AULA_HFD_RECEIVER_USAGE_PAGE,
    usage: AULA_HFD_RECEIVER_USAGE,
    verified: true,
  },
];

export function aulaHfdProduct(vendorId: number, productId: number): AulaHfdProduct | undefined {
  return AULA_HFD_PRODUCTS.find((entry) => entry.vendorId === vendorId && entry.productId === productId);
}

export interface AulaHfdKeyLayoutEntry {
  slot: number;
  label: string;
  row: number;
  x: number;
  width: number;
  defaultHidUsage: number;
}

export const AULA_HFD_MINI60_HE_MAX_KEYS: readonly AulaHfdKeyLayoutEntry[] = buildMini60HeMaxLayout();

function buildMini60HeMaxLayout(): AulaHfdKeyLayoutEntry[] {
  const rows: ReadonlyArray<ReadonlyArray<readonly [number, string, number, number]>> = [
    [
      [0, "Esc", 1, 0x29], [17, "1", 1, 0x1e], [18, "2", 1, 0x1f], [19, "3", 1, 0x20],
      [20, "4", 1, 0x21], [21, "5", 1, 0x22], [22, "6", 1, 0x23], [23, "7", 1, 0x24],
      [24, "8", 1, 0x25], [25, "9", 1, 0x26], [26, "0", 1, 0x27], [27, "-", 1, 0x2d],
      [28, "=", 1, 0x2e], [92, "Bksp", 2, 0x2a],
    ],
    [
      [32, "Tab", 1.5, 0x2b], [33, "Q", 1, 0x14], [34, "W", 1, 0x1a], [35, "E", 1, 0x08],
      [36, "R", 1, 0x15], [37, "T", 1, 0x17], [38, "Y", 1, 0x1c], [39, "U", 1, 0x18],
      [40, "I", 1, 0x0c], [41, "O", 1, 0x12], [42, "P", 1, 0x13], [43, "[", 1, 0x2f],
      [44, "]", 1, 0x30], [76, "\\", 1.5, 0x31],
    ],
    [
      [48, "Caps", 1.75, 0x39], [49, "A", 1, 0x04], [50, "S", 1, 0x16], [51, "D", 1, 0x07],
      [52, "F", 1, 0x09], [53, "G", 1, 0x0a], [54, "H", 1, 0x0b], [55, "J", 1, 0x0d],
      [56, "K", 1, 0x0e], [57, "L", 1, 0x0f], [58, ";", 1, 0x33], [59, "'", 1, 0x34],
      [60, "Enter", 2.25, 0x28],
    ],
    [
      [64, "Shift", 2.25, 0xe1], [65, "Z", 1, 0x1d], [66, "X", 1, 0x1b], [67, "C", 1, 0x06],
      [68, "V", 1, 0x19], [69, "B", 1, 0x05], [70, "N", 1, 0x11], [71, "M", 1, 0x10],
      [72, ",", 1, 0x36], [73, ".", 1, 0x37], [74, "/", 1, 0x38], [75, "Shift", 2.75, 0xe5],
    ],
    [
      [80, "Ctrl", 1.25, 0xe0], [81, "Win", 1.25, 0xe3], [82, "Alt", 1.25, 0xe2],
      [83, "Space", 6.25, 0x2c],
      [84, "Alt", 1.25, 0xe6], [85, "Fn", 1.25, 0x00], [86, "Menu", 1.25, 0x65], [87, "Ctrl", 1.25, 0xe4],
    ],
  ];

  const entries: AulaHfdKeyLayoutEntry[] = [];
  for (let row = 0; row < rows.length; row += 1) {
    let x = 0;
    for (const [slot, label, width, defaultHidUsage] of rows[row]!) {
      entries.push({ slot, label, row, x, width, defaultHidUsage });
      x += width;
    }
  }
  return entries;
}

export interface AulaHfdDeviceInfo {
  vendorId: number;
  productId: number;
  firmwareVersion: string;
  workMode: number;
  batteryPercent: number;
  charging: boolean;
  raw: Uint8Array;
}

export function decodeAulaHfdDeviceInfo(block: Uint8Array): AulaHfdDeviceInfo {
  if (block.length < AULA_HFD_BLOCK_SIZE.deviceInfo) {
    throw new RangeError(`AULA HFD device info block must be at least ${AULA_HFD_BLOCK_SIZE.deviceInfo} bytes.`);
  }
  const vendorId = block[4]! | (block[5]! << 8);
  const productId = block[6]! | (block[7]! << 8);
  const verNum = ((block[8]! & 0x0f) + (((block[8]! & 0xf0) >> 4) * 10) + (block[9]! * 100)) / 100;
  return {
    vendorId,
    productId,
    firmwareVersion: verNum.toFixed(2),
    workMode: block[16]!,
    batteryPercent: Math.min(100, block[17]!),
    charging: block[18] !== 0,
    raw: block.slice(0, AULA_HFD_BLOCK_SIZE.deviceInfo),
  };
}

export const AULA_HFD_POLLING_RATES = [125, 250, 500, 1000, 2000, 4000, 8000] as const;

export function aulaHfdPollingRateToCode(hz: number): number {
  const index = (AULA_HFD_POLLING_RATES as readonly number[]).indexOf(hz);
  if (index < 0) {
    throw new RangeError(`Unsupported AULA HFD polling rate ${hz}. Expected one of: ${AULA_HFD_POLLING_RATES.join(", ")}.`);
  }
  return index;
}

export function aulaHfdCodeToPollingRate(code: number): number | null {
  return AULA_HFD_POLLING_RATES[code] ?? null;
}

export type AulaHfdSystemMode = "windows" | "macos";

export interface AulaHfdGameModeSettings {
  disableWinKey: boolean;
  disableAltTab: boolean;
  disableAltF4: boolean;
  sleepMinutes: number;
  pollingRateHz: number | null;
  systemMode: AulaHfdSystemMode;
  topDeadzoneMm: number;
  bottomDeadzoneMm: number;
  stabilityMode: boolean;
  autoCalibration: boolean;
  nkroEnabled: boolean;
  raw: Uint8Array;
}

export interface AulaHfdGameModePatch {
  disableWinKey?: boolean;
  disableAltTab?: boolean;
  disableAltF4?: boolean;
  sleepMinutes?: number;
  pollingRateHz?: number;
  systemMode?: AulaHfdSystemMode;
  topDeadzoneMm?: number;
  bottomDeadzoneMm?: number;
  stabilityMode?: boolean;
  autoCalibration?: boolean;
  nkroEnabled?: boolean;
}

export function decodeAulaHfdGameMode(block: Uint8Array): AulaHfdGameModeSettings {
  if (block.length < AULA_HFD_BLOCK_SIZE.gameMode) {
    throw new RangeError(`AULA HFD game mode block must be at least ${AULA_HFD_BLOCK_SIZE.gameMode} bytes.`);
  }
  const locks = block[1]!;
  return {
    disableWinKey: (locks & 0x01) !== 0,
    disableAltTab: (locks & 0x02) !== 0,
    disableAltF4: (locks & 0x04) !== 0,
    sleepMinutes: Math.min(30, block[3]!),
    pollingRateHz: aulaHfdCodeToPollingRate(block[5]!),
    systemMode: block[6] === 1 ? "macos" : "windows",
    topDeadzoneMm: Math.min(1, block[8]! / 100),
    bottomDeadzoneMm: Math.min(1, block[9]! / 100),
    stabilityMode: block[11] !== 0,
    autoCalibration: block[14] !== 0,
    nkroEnabled: block[17] !== 0,
    raw: block.slice(0, AULA_HFD_BLOCK_SIZE.gameMode),
  };
}

export function encodeAulaHfdGameMode(patch: AulaHfdGameModePatch, baseBlock56?: Uint8Array): Uint8Array {
  const out = new Uint8Array(AULA_HFD_BLOCK_SIZE.gameMode);
  if (baseBlock56) {
    if (baseBlock56.length < AULA_HFD_BLOCK_SIZE.gameMode) {
      throw new RangeError(`AULA HFD base game mode block must be ${AULA_HFD_BLOCK_SIZE.gameMode} bytes.`);
    }
    out.set(baseBlock56.subarray(0, AULA_HFD_BLOCK_SIZE.gameMode));
  }

  const current = decodeAulaHfdGameMode(out);
  const disableWinKey = patch.disableWinKey ?? current.disableWinKey;
  const disableAltTab = patch.disableAltTab ?? current.disableAltTab;
  const disableAltF4 = patch.disableAltF4 ?? current.disableAltF4;
  const preservedLockBits = out[1]! & ~0x07;
  out[1] = preservedLockBits | (disableWinKey ? 0x01 : 0) | (disableAltTab ? 0x02 : 0) | (disableAltF4 ? 0x04 : 0);

  if (patch.sleepMinutes !== undefined) {
    if (!Number.isInteger(patch.sleepMinutes) || patch.sleepMinutes < 0 || patch.sleepMinutes > 30) {
      throw new RangeError(`AULA HFD sleep timeout ${patch.sleepMinutes} out of range (0..30 min).`);
    }
    out[3] = patch.sleepMinutes;
  }

  if (patch.pollingRateHz !== undefined) {
    out[5] = aulaHfdPollingRateToCode(patch.pollingRateHz);
  }

  if (patch.systemMode !== undefined) {
    out[6] = patch.systemMode === "macos" ? 1 : 0;
  }

  if (patch.topDeadzoneMm !== undefined) {
    if (!Number.isFinite(patch.topDeadzoneMm) || patch.topDeadzoneMm < 0 || patch.topDeadzoneMm > 1) {
      throw new RangeError(`AULA HFD top deadzone ${patch.topDeadzoneMm} out of range (0..1.00 mm).`);
    }
    out[8] = Math.round(patch.topDeadzoneMm * 100);
  }

  if (patch.bottomDeadzoneMm !== undefined) {
    if (!Number.isFinite(patch.bottomDeadzoneMm) || patch.bottomDeadzoneMm < 0 || patch.bottomDeadzoneMm > 1) {
      throw new RangeError(`AULA HFD bottom deadzone ${patch.bottomDeadzoneMm} out of range (0..1.00 mm).`);
    }
    out[9] = Math.round(patch.bottomDeadzoneMm * 100);
  }

  if (patch.stabilityMode !== undefined) {
    out[11] = patch.stabilityMode ? 1 : 0;
  }

  if (patch.autoCalibration !== undefined) {
    out[14] = patch.autoCalibration ? 1 : 0;
  }

  if (patch.nkroEnabled !== undefined) {
    out[17] = patch.nkroEnabled ? 1 : 0;
  }

  return out;
}

export const AULA_HFD_LIGHTING_MODES = [
  "Off",
  "Static",
  "Breathing",
  "Rainbow Wave",
  "Spectrum Cycle",
  "Ripple",
  "Reactive",
  "Trail",
  "Starlight",
  "Digital Rain",
  "Neon",
  "Mixed Flow",
  "Horizontal Scan",
  "Vortex",
  "Laser",
  "Radial Pulse",
  "Spiral",
  "Snake",
  "Reverse Glow",
  "Aurora",
  "Custom",
] as const;

export const AULA_HFD_CUSTOM_LIGHTING_MODE = 20;
export const AULA_HFD_LIGHTING_MAX_BRIGHTNESS = 5;
export const AULA_HFD_LIGHTING_MAX_SPEED = 5;

export interface AulaHfdLightingState {
  mode: number;
  red: number;
  green: number;
  blue: number;
  secondaryRed: number;
  secondaryGreen: number;
  secondaryBlue: number;
  randomColor: boolean;
  brightness: number;
  speed: number;
  direction: number;
}

export interface AulaHfdLightingPatch {
  mode?: number;
  red?: number;
  green?: number;
  blue?: number;
  secondaryRed?: number;
  secondaryGreen?: number;
  secondaryBlue?: number;
  randomColor?: boolean;
  brightness?: number;
  speed?: number;
  direction?: number;
}

export function decodeAulaHfdLighting(block: Uint8Array): AulaHfdLightingState {
  if (block.length < AULA_HFD_BLOCK_SIZE.ledEffect) {
    throw new RangeError(`AULA HFD lighting block must be at least ${AULA_HFD_BLOCK_SIZE.ledEffect} bytes.`);
  }
  return {
    mode: block[0]!,
    red: block[1]!,
    green: block[2]!,
    blue: block[3]!,
    secondaryRed: block[5]!,
    secondaryGreen: block[6]!,
    secondaryBlue: block[7]!,
    randomColor: block[8] !== 0,
    brightness: Math.min(AULA_HFD_LIGHTING_MAX_BRIGHTNESS, block[9]!),
    speed: Math.min(AULA_HFD_LIGHTING_MAX_SPEED, block[10]!),
    direction: block[11] === 1 ? 1 : 0,
  };
}

function assertByte(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new RangeError(`AULA HFD ${label} must be 0..255 (got ${value}).`);
  }
  return value;
}

function assertUint16(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new RangeError(`AULA HFD ${label} must be 0..65535 (got ${value}).`);
  }
  return value;
}

export function encodeAulaHfdLighting(patch: AulaHfdLightingPatch, baseBlock16?: Uint8Array): Uint8Array {
  const out = new Uint8Array(AULA_HFD_BLOCK_SIZE.ledEffect);
  if (baseBlock16) {
    if (baseBlock16.length < AULA_HFD_BLOCK_SIZE.ledEffect) {
      throw new RangeError(`AULA HFD base lighting block must be ${AULA_HFD_BLOCK_SIZE.ledEffect} bytes.`);
    }
    out.set(baseBlock16.subarray(0, AULA_HFD_BLOCK_SIZE.ledEffect));
  }

  if (patch.mode !== undefined) {
    if (!Number.isInteger(patch.mode) || patch.mode < 0 || patch.mode > AULA_HFD_CUSTOM_LIGHTING_MODE) {
      throw new RangeError(`AULA HFD lighting mode ${patch.mode} out of range (0..20).`);
    }
    out[0] = patch.mode;
  }
  if (patch.red !== undefined) out[1] = assertByte(patch.red, "red");
  if (patch.green !== undefined) out[2] = assertByte(patch.green, "green");
  if (patch.blue !== undefined) out[3] = assertByte(patch.blue, "blue");
  out[4] = 0xff;
  if (patch.secondaryRed !== undefined) out[5] = assertByte(patch.secondaryRed, "secondaryRed");
  if (patch.secondaryGreen !== undefined) out[6] = assertByte(patch.secondaryGreen, "secondaryGreen");
  if (patch.secondaryBlue !== undefined) out[7] = assertByte(patch.secondaryBlue, "secondaryBlue");
  if (patch.randomColor !== undefined) out[8] = patch.randomColor ? 1 : 0;

  if (patch.brightness !== undefined) {
    if (!Number.isInteger(patch.brightness) || patch.brightness < 0 || patch.brightness > AULA_HFD_LIGHTING_MAX_BRIGHTNESS) {
      throw new RangeError(`AULA HFD brightness ${patch.brightness} out of range (0..${AULA_HFD_LIGHTING_MAX_BRIGHTNESS}).`);
    }
    out[9] = patch.brightness;
  }
  if (patch.speed !== undefined) {
    if (!Number.isInteger(patch.speed) || patch.speed < 0 || patch.speed > AULA_HFD_LIGHTING_MAX_SPEED) {
      throw new RangeError(`AULA HFD speed ${patch.speed} out of range (0..${AULA_HFD_LIGHTING_MAX_SPEED}).`);
    }
    out[10] = patch.speed;
  }
  if (patch.direction !== undefined) {
    if (patch.direction !== 0 && patch.direction !== 1) {
      throw new RangeError(`AULA HFD lighting direction must be 0 or 1 (got ${patch.direction}).`);
    }
    out[11] = patch.direction;
  }

  out[14] = 0xaa;
  out[15] = 0x55;
  return out;
}

export interface AulaHfdCustomLedEntry {
  slot: number;
  red: number;
  green: number;
  blue: number;
}

export function decodeAulaHfdCustomLed(block512: Uint8Array): AulaHfdCustomLedEntry[] {
  if (block512.length < AULA_HFD_BLOCK_SIZE.customLed) {
    throw new RangeError(`AULA HFD custom LED block must be ${AULA_HFD_BLOCK_SIZE.customLed} bytes.`);
  }
  const entries: AulaHfdCustomLedEntry[] = [];
  for (let slot = 0; slot < 128; slot += 1) {
    const off = slot * 4;
    entries.push({
      slot,
      red: block512[off + 1]!,
      green: block512[off + 2]!,
      blue: block512[off + 3]!,
    });
  }
  return entries;
}

export function encodeAulaHfdCustomLed(
  entries: readonly AulaHfdCustomLedEntry[],
  baseBlock512?: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(AULA_HFD_BLOCK_SIZE.customLed);
  if (baseBlock512) {
    if (baseBlock512.length < AULA_HFD_BLOCK_SIZE.customLed) {
      throw new RangeError(`AULA HFD base custom LED block must be ${AULA_HFD_BLOCK_SIZE.customLed} bytes.`);
    }
    out.set(baseBlock512.subarray(0, AULA_HFD_BLOCK_SIZE.customLed));
  } else {
    for (let slot = 0; slot < 128; slot += 1) {
      out[slot * 4] = slot;
    }
  }

  for (const entry of entries) {
    if (!Number.isInteger(entry.slot) || entry.slot < 0 || entry.slot >= 128) {
      throw new RangeError(`AULA HFD LED slot ${entry.slot} out of range (0..127).`);
    }
    const off = entry.slot * 4;
    out[off] = entry.slot;
    out[off + 1] = assertByte(entry.red, "red");
    out[off + 2] = assertByte(entry.green, "green");
    out[off + 3] = assertByte(entry.blue, "blue");
  }
  return out;
}

export interface AulaHfdMagneticRtEntry {
  slot: number;
  axisType: number;
  actuationMm: number;
  rapidTriggerEnabled: boolean;
  pressRtMm: number;
  releaseRtMm: number;
  continuousRt: boolean;
  rampageMode: boolean;
}

export function decodeAulaHfdMagneticRt(block1024: Uint8Array): AulaHfdMagneticRtEntry[] {
  if (block1024.length < AULA_HFD_BLOCK_SIZE.magneticRt) {
    throw new RangeError(`AULA HFD magnetic RT block must be ${AULA_HFD_BLOCK_SIZE.magneticRt} bytes.`);
  }
  const entries: AulaHfdMagneticRtEntry[] = [];
  for (let slot = 0; slot < 128; slot += 1) {
    const off = slot * 8;
    const axisType = block1024[off]!;
    const flags = block1024[off + 1]!;
    const trigRaw = block1024[off + 2]! | (block1024[off + 3]! << 8);
    const pressRaw = block1024[off + 4]! | (block1024[off + 5]! << 8);
    const relRaw = block1024[off + 6]! | (block1024[off + 7]! << 8);
    entries.push({
      slot,
      axisType,
      actuationMm: trigRaw / 100,
      rapidTriggerEnabled: pressRaw > 0 && relRaw > 0,
      pressRtMm: pressRaw / 100,
      releaseRtMm: relRaw / 100,
      continuousRt: (flags & 0x01) !== 0,
      rampageMode: (flags & 0x02) !== 0,
    });
  }
  return entries;
}

export interface AulaHfdMagneticRtPatch {
  slot: number;
  actuationMm?: number;
  rapidTriggerEnabled?: boolean;
  pressRtMm?: number;
  releaseRtMm?: number;
  continuousRt?: boolean;
  rampageMode?: boolean;
}

export function encodeAulaHfdMagneticRt(
  updates: readonly AulaHfdMagneticRtPatch[],
  baseBlock1024: Uint8Array,
): Uint8Array {
  if (!baseBlock1024 || baseBlock1024.length < AULA_HFD_BLOCK_SIZE.magneticRt) {
    throw new RangeError(`AULA HFD base magnetic RT block must be ${AULA_HFD_BLOCK_SIZE.magneticRt} bytes.`);
  }
  const out = new Uint8Array(AULA_HFD_BLOCK_SIZE.magneticRt);
  out.set(baseBlock1024.subarray(0, AULA_HFD_BLOCK_SIZE.magneticRt));

  for (const patch of updates) {
    if (patch.slot === undefined || !Number.isInteger(patch.slot) || patch.slot < 0 || patch.slot >= 128) {
      throw new RangeError(`AULA HFD RT slot ${patch.slot} out of range (0..127).`);
    }
    const off = patch.slot * 8;
    const existingAxis = out[off]!;
    if (existingAxis === 0) {
      throw new RangeError(`AULA HFD RT slot ${patch.slot} has no physical switch axis (axisType is 0).`);
    }

    const existing = decodeAulaHfdMagneticRt(out)[patch.slot]!;
    const actuationMm = patch.actuationMm ?? (existing.actuationMm > 0 ? existing.actuationMm : 1.0);
    if (!Number.isFinite(actuationMm) || actuationMm < 0.1 || actuationMm > 3.8) {
      throw new RangeError(`AULA HFD actuation ${actuationMm} out of range (0.10..3.80 mm).`);
    }

    const rtOn = patch.rapidTriggerEnabled ?? existing.rapidTriggerEnabled;
    const rampageOn = patch.rampageMode ?? existing.rampageMode;
    let pressRaw = 0;
    let relRaw = 0;
    let flags = (out[off + 1]! & ~0x03) | (rampageOn ? 0x02 : 0);
    if (rtOn) {
      const pressRtMm = patch.pressRtMm ?? (existing.pressRtMm >= 0.02 ? existing.pressRtMm : 0.1);
      const releaseRtMm = patch.releaseRtMm ?? (existing.releaseRtMm >= 0.02 ? existing.releaseRtMm : 0.1);
      if (!Number.isFinite(pressRtMm) || pressRtMm < 0.02 || pressRtMm > 2.0) {
        throw new RangeError(`AULA HFD press RT ${pressRtMm} out of range (0.02..2.00 mm).`);
      }
      if (!Number.isFinite(releaseRtMm) || releaseRtMm < 0.02 || releaseRtMm > 2.0) {
        throw new RangeError(`AULA HFD release RT ${releaseRtMm} out of range (0.02..2.00 mm).`);
      }
      pressRaw = Math.round(pressRtMm * 100);
      relRaw = Math.round(releaseRtMm * 100);
      if (patch.continuousRt ?? existing.continuousRt) flags |= 0x01;
    }

    const trigRaw = Math.round(actuationMm * 100);
    out[off] = existingAxis;
    out[off + 1] = flags;
    out[off + 2] = trigRaw & 0xff;
    out[off + 3] = (trigRaw >> 8) & 0xff;
    out[off + 4] = pressRaw & 0xff;
    out[off + 5] = (pressRaw >> 8) & 0xff;
    out[off + 6] = relRaw & 0xff;
    out[off + 7] = (relRaw >> 8) & 0xff;
  }

  return out;
}

export const AULA_HFD_SOCD_MODES = {
  key1Priority: 1,
  key2Priority: 2,
  lastInputPriority: 3,
  cancel: 4,
} as const;

export type AulaHfdSocdModeCode = (typeof AULA_HFD_SOCD_MODES)[keyof typeof AULA_HFD_SOCD_MODES];

export type AulaHfdKeyBinding =
  | { slot: number; kind: "default" }
  | { slot: number; kind: "disabled" }
  | { slot: number; kind: "keyboard"; hidUsage: number; modMask: number }
  | { slot: number; kind: "consumer"; usage: number }
  | { slot: number; kind: "mouse"; buttonMask: number; param1: number }
  | { slot: number; kind: "socd"; mode: number; hidKey1: number; hidKey2: number }
  | { slot: number; kind: "func"; pageType: number; param1: number; param2: number; param3: number }
  | { slot: number; kind: "raw"; pageType: number; param1: number; param2: number; param3: number };

export interface AulaHfdSocdPair {
  slot1: number;
  slot2: number;
  hidKey1: number;
  hidKey2: number;
  mode: AulaHfdSocdModeCode;
}

export function decodeAulaHfdKeySlot(block512: Uint8Array, slot: number): AulaHfdKeyBinding {
  if (block512.length < AULA_HFD_BLOCK_SIZE.keyMatrix) {
    throw new RangeError(`AULA HFD key matrix block must be ${AULA_HFD_BLOCK_SIZE.keyMatrix} bytes.`);
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= 128) {
    throw new RangeError(`AULA HFD key slot ${slot} out of range (0..127).`);
  }
  const off = slot * 4;
  const pageType = block512[off]!;
  const param1 = block512[off + 1]!;
  const param2 = block512[off + 2]!;
  const param3 = block512[off + 3]!;

  if (pageType === 0 && param1 === 0 && param2 === 0 && param3 === 0) {
    return { slot, kind: "default" };
  }
  if (pageType === 0x02 && param3 === 0) {
    if (param1 === 0 && param2 === 0) return { slot, kind: "disabled" };
    return { slot, kind: "keyboard", hidUsage: param2, modMask: param1 };
  }
  if (pageType === 0x03 && param3 === 0) {
    return { slot, kind: "consumer", usage: param1 | (param2 << 8) };
  }
  if (pageType === 0x01 && param3 === 0) {
    return { slot, kind: "mouse", buttonMask: param2, param1 };
  }
  if (pageType === 0x0b && param1 >= 1 && param1 <= 4) {
    return { slot, kind: "socd", mode: param1, hidKey1: param2, hidKey2: param3 };
  }
  if (pageType === 0x0d || pageType >= 0x80) {
    return { slot, kind: "func", pageType, param1, param2, param3 };
  }
  return { slot, kind: "raw", pageType, param1, param2, param3 };
}

export function decodeAulaHfdKeyMatrix(block512: Uint8Array): AulaHfdKeyBinding[] {
  const result: AulaHfdKeyBinding[] = [];
  for (let slot = 0; slot < 128; slot += 1) {
    result.push(decodeAulaHfdKeySlot(block512, slot));
  }
  return result;
}

export function encodeAulaHfdKeyMatrix(
  bindings: readonly AulaHfdKeyBinding[],
  baseBlock512?: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(AULA_HFD_BLOCK_SIZE.keyMatrix);
  if (baseBlock512) {
    if (baseBlock512.length < AULA_HFD_BLOCK_SIZE.keyMatrix) {
      throw new RangeError(`AULA HFD base key matrix must be ${AULA_HFD_BLOCK_SIZE.keyMatrix} bytes.`);
    }
    out.set(baseBlock512.subarray(0, AULA_HFD_BLOCK_SIZE.keyMatrix));
  }

  for (const b of bindings) {
    if (!Number.isInteger(b.slot) || b.slot < 0 || b.slot >= 128) {
      throw new RangeError(`AULA HFD key slot ${b.slot} out of range (0..127).`);
    }
    const off = b.slot * 4;
    switch (b.kind) {
      case "default":
        out[off] = 0;
        out[off + 1] = 0;
        out[off + 2] = 0;
        out[off + 3] = 0;
        break;
      case "disabled":
        out[off] = 0x02;
        out[off + 1] = 0x00;
        out[off + 2] = 0x00;
        out[off + 3] = 0x00;
        break;
      case "keyboard":
        out[off] = 0x02;
        out[off + 1] = assertByte(b.modMask, "modMask");
        out[off + 2] = assertByte(b.hidUsage, "hidUsage");
        out[off + 3] = 0x00;
        break;
      case "consumer": {
        const usage = assertUint16(b.usage, "consumer usage");
        out[off] = 0x03;
        out[off + 1] = usage & 0xff;
        out[off + 2] = (usage >> 8) & 0xff;
        out[off + 3] = 0x00;
        break;
      }
      case "mouse":
        out[off] = 0x01;
        out[off + 1] = assertByte(b.param1, "mouse param1");
        out[off + 2] = assertByte(b.buttonMask, "mouse buttonMask");
        out[off + 3] = 0x00;
        break;
      case "socd":
        if (!Number.isInteger(b.mode) || b.mode < 1 || b.mode > 4) {
          throw new RangeError(`AULA HFD SOCD mode ${b.mode} out of range (1..4).`);
        }
        out[off] = 0x0b;
        out[off + 1] = b.mode;
        out[off + 2] = assertByte(b.hidKey1, "SOCD hidKey1");
        out[off + 3] = assertByte(b.hidKey2, "SOCD hidKey2");
        break;
      case "func":
      case "raw":
        out[off] = assertByte(b.pageType, "pageType");
        out[off + 1] = assertByte(b.param1, "param1");
        out[off + 2] = assertByte(b.param2, "param2");
        out[off + 3] = assertByte(b.param3, "param3");
        break;
    }
  }
  return out;
}

export function extractAulaHfdSocdPairs(block512: Uint8Array): AulaHfdSocdPair[] {
  const decoded = decodeAulaHfdKeyMatrix(block512);
  const socdSlots = decoded.filter((entry): entry is Extract<AulaHfdKeyBinding, { kind: "socd" }> => entry.kind === "socd");
  const used = new Set<number>();
  const pairs: AulaHfdSocdPair[] = [];

  for (let i = 0; i < socdSlots.length; i += 1) {
    const a = socdSlots[i]!;
    if (used.has(a.slot)) continue;
    const partner = socdSlots.find((b, idx) =>
      idx > i && !used.has(b.slot) && b.mode === a.mode && b.hidKey1 === a.hidKey1 && b.hidKey2 === a.hidKey2,
    );
    used.add(a.slot);
    if (partner) used.add(partner.slot);
    const mode = (a.mode >= 1 && a.mode <= 4 ? a.mode : AULA_HFD_SOCD_MODES.lastInputPriority) as AulaHfdSocdModeCode;
    pairs.push({
      slot1: a.slot,
      slot2: partner ? partner.slot : -1,
      hidKey1: a.hidKey1,
      hidKey2: a.hidKey2,
      mode,
    });
  }
  return pairs;
}

export function applyAulaHfdSocdPair(baseBlock512: Uint8Array, pair: AulaHfdSocdPair): Uint8Array {
  if (pair.slot1 === pair.slot2 || pair.slot1 < 0 || pair.slot1 >= 128 || pair.slot2 < 0 || pair.slot2 >= 128) {
    throw new RangeError("AULA HFD SOCD pair requires two distinct valid key slots (0..127).");
  }
  for (const existing of extractAulaHfdSocdPairs(baseBlock512)) {
    const samePair = (existing.slot1 === pair.slot1 && existing.slot2 === pair.slot2)
      || (existing.slot1 === pair.slot2 && existing.slot2 === pair.slot1);
    if (samePair) continue;

    const overlapsSlot = existing.slot1 === pair.slot1
      || existing.slot1 === pair.slot2
      || existing.slot2 === pair.slot1
      || existing.slot2 === pair.slot2;
    if (overlapsSlot && existing.slot2 !== -1) {
      throw new RangeError(
        `AULA HFD SOCD slot ${existing.slot1}/${existing.slot2} is already paired with another key; clear SOCD before reassigning.`,
      );
    }
    if (!overlapsSlot && existing.mode === pair.mode && existing.hidKey1 === pair.hidKey1 && existing.hidKey2 === pair.hidKey2) {
      throw new RangeError(
        `AULA HFD SOCD signature (mode=${pair.mode}, keys=${pair.hidKey1}/${pair.hidKey2}) is already assigned to another pair.`,
      );
    }
  }
  return encodeAulaHfdKeyMatrix(
    [
      { slot: pair.slot1, kind: "socd", mode: pair.mode, hidKey1: pair.hidKey1, hidKey2: pair.hidKey2 },
      { slot: pair.slot2, kind: "socd", mode: pair.mode, hidKey1: pair.hidKey1, hidKey2: pair.hidKey2 },
    ],
    baseBlock512,
  );
}

/** Strips every SOCD (`0x0B`) slot back to factory default while preserving all other key remaps. */
export function clearAulaHfdSocd(baseBlock512: Uint8Array): Uint8Array {
  const out = encodeAulaHfdKeyMatrix([], baseBlock512);
  for (let slot = 0; slot < 128; slot += 1) {
    const off = slot * 4;
    if (out[off] === 0x0b) {
      out[off] = 0;
      out[off + 1] = 0;
      out[off + 2] = 0;
      out[off + 3] = 0;
    }
  }
  return out;
}

export interface AulaHfdKeyboardState {
  deviceInfo: AulaHfdDeviceInfo;
  gameMode: AulaHfdGameModeSettings;
  lighting: AulaHfdLightingState;
  verified: boolean;
}

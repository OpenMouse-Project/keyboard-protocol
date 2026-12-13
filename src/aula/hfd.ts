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

export * from "./hfd-transport.js";

import {
  AULA_HFD_BLOCK_SIZE,
  AULA_HFD_MINI60_HE_MAX_RECEIVER_PID,
  AULA_HFD_MINI60_HE_MAX_USB_PID,
  AULA_HFD_RECEIVER_USAGE,
  AULA_HFD_RECEIVER_USAGE_PAGE,
  AULA_HFD_USB_USAGE,
  AULA_HFD_USB_USAGE_PAGE,
  AULA_HFD_VENDOR_ID,
  type AulaHfdTransportKind,
} from "./hfd-transport.js";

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

/**
 * IROK MG68 (Rongyuan RY5088 / 3151:502D, internal device id 2504) codec.
 *
 * Recovered from the official https://hid.irok.cc/ web configurator (`XIt` and
 * `jIt` classes) and verified against live reads on an MG68 (device id 2504,
 * firmware 3.02 / 0x0302).
 *
 * Transport: 64-byte feature reports on report id 0 (`FFFF:0002`).
 * Checksum: `(0xff - sum(bytes[0..pos-1])) & 0xff` at byte 7 for every command
 * except `setLighting` (0x07), which carries its checksum at byte 8.
 */

export const IROK_MG68_DEVICE_ID = 2504;
export const IROK_MG68_SLOT_COUNT = 126;
export const IROK_MG68_REPORT_ID = 0;
export const IROK_MG68_REPORT_SIZE = 64;
export const IROK_MG68_WRITE_CHUNK_U8 = 56;
export const IROK_MG68_WRITE_CHUNK_U16 = 28;
export const IROK_MG68_READ_PAGE_U16 = 32;
export const IROK_MG68_MAG_READ_PAGES_U16 = 4;
export const IROK_MG68_MAG_READ_PAGES_U8 = 2;
export const IROK_MG68_MAG_WRITE_PAGES_U16 = 5;
export const IROK_MG68_MAG_WRITE_PAGES_U8 = 3;
export const IROK_MG68_CUSTOM_COLOR_EFFECT = 13;
export const IROK_MG68_CUSTOM_COLOR_BYTES = IROK_MG68_SLOT_COUNT * 3;
export const IROK_MG68_BRIGHTNESS_MAX = 4;
export const IROK_MG68_SPEED_MAX = 4;
export const IROK_MG68_MAX_TRAVEL_MM = 3.4;
export const IROK_MG68_MIN_DEADZONE_MM = 0;
export const IROK_MG68_MAX_DEADZONE_MM = 2.0;
export const IROK_MG68_FN_SLOT = 65;

export const IROK_MG68_COMMAND = {
  factoryReset: 0x01,
  setPollingRate: 0x03,
  setLighting: 0x07,
  setKeyboardInfo: 0x09,
  setKeymap: 0x0a,
  setMacro: 0x0b,
  setCustomColor: 0x0c,
  setFnKey: 0x10,
  setSleep: 0x11,
  calibration: 0x1e,
  setMagnetism: 0x65,
  getCharging: 0x82,
  getPollingRate: 0x83,
  getProfile: 0x84,
  getLighting: 0x87,
  getKeyboardInfo: 0x89,
  getKeymap: 0x8a,
  getMacro: 0x8b,
  getInfo: 0x8f,
  getFnKey: 0x90,
  getSleep: 0x91,
  getMagnetism: 0xe5,
} as const;

export const IROK_MG68_MAG_SUBOP = {
  pressTravel: 0,
  releaseTravel: 1,
  rtPressTravel: 2,
  rtReleaseTravel: 3,
  dynamicPressTravel: 4,
  mtLongPressTime: 5,
  deadzone: 6,
  keyMode: 7,
  dynamicKeyFlag: 8,
  kmePair: 9,
  dynamicKeyFlag2: 10,
  axisType: 252,
  liveTravel: 254,
  liveRawValue: 255,
} as const;

export type IrokMg68MagSubop = (typeof IROK_MG68_MAG_SUBOP)[keyof typeof IROK_MG68_MAG_SUBOP];

export const IROK_MG68_KEY_MODE = {
  normal: 0,
  dks: 2,
  mt: 3,
  tgl: 4,
  tglContinue: 5,
  kme: 7,
  kmeNeutral: 8,
  kmeAFirst: 9,
  kmeBFirst: 10,
  rtFlag: 0x80,
} as const;

export const IROK_MG68_POLLING_RATES: readonly { code: number; hz: number }[] = [
  { code: 0, hz: 8000 },
  { code: 1, hz: 4000 },
  { code: 2, hz: 2000 },
  { code: 3, hz: 1000 },
  { code: 4, hz: 500 },
  { code: 5, hz: 250 },
  { code: 6, hz: 125 },
];

export const IROK_MG68_RT_STAB_VALUES = [0, 25, 50, 75, 100] as const;

export interface IrokMg68LightEffect {
  readonly id: number;
  readonly name: string;
  readonly speed: boolean;
  readonly color: boolean;
  readonly rainbow: boolean;
  readonly directions: readonly string[] | null;
}

export const IROK_MG68_LIGHT_EFFECTS: readonly IrokMg68LightEffect[] = [
  { id: 1, name: "Static", speed: false, color: true, rainbow: true, directions: null },
  { id: 2, name: "Breathing", speed: true, color: true, rainbow: true, directions: null },
  { id: 3, name: "Neon", speed: true, color: true, rainbow: true, directions: null },
  { id: 4, name: "Wave", speed: true, color: true, rainbow: true, directions: ["Up", "Down", "Left", "Right"] },
  { id: 5, name: "Key Ripple", speed: true, color: true, rainbow: true, directions: null },
  { id: 6, name: "Starry Night", speed: true, color: true, rainbow: true, directions: null },
  { id: 7, name: "Marquee", speed: true, color: true, rainbow: true, directions: ["Clockwise", "Counter-clockwise"] },
  { id: 8, name: "Click Highlight", speed: true, color: true, rainbow: true, directions: null },
  { id: 9, name: "Bloom", speed: true, color: true, rainbow: true, directions: null },
  { id: 10, name: "Sine Wave", speed: true, color: true, rainbow: true, directions: null },
  { id: 11, name: "Breathing Rhythm", speed: true, color: true, rainbow: true, directions: ["Clockwise", "Counter-clockwise"] },
  { id: 12, name: "Hue Wave", speed: true, color: true, rainbow: true, directions: ["Clockwise", "Counter-clockwise"] },
  { id: 13, name: "Custom", speed: false, color: false, rainbow: false, directions: null },
  { id: 14, name: "Instant Flash", speed: true, color: true, rainbow: true, directions: null },
  { id: 15, name: "Spinning Windmill", speed: true, color: true, rainbow: true, directions: ["Clockwise", "Counter-clockwise"] },
  { id: 16, name: "Rain Curtain", speed: true, color: true, rainbow: true, directions: null },
  { id: 17, name: "Rain Walk", speed: true, color: true, rainbow: true, directions: null },
  { id: 18, name: "Pixel Flow", speed: true, color: true, rainbow: true, directions: null },
  { id: 19, name: "Snow Trace", speed: true, color: true, rainbow: true, directions: null },
  { id: 23, name: "Horizontal Cycle", speed: true, color: true, rainbow: true, directions: null },
];

export interface IrokMg68KeyDef {
  readonly slot: number;
  readonly row: number;
  readonly x: number;
  readonly w: number;
  readonly label: string;
  readonly hid: number;
  readonly inoperable?: boolean;
}

/** Exact 68-key matrix verified against hid.irok.cc and live KEYMAP_p0..p5. */
export const IROK_MG68_KEYS: readonly IrokMg68KeyDef[] = [
  // Row 0 (16u)
  { slot: 1, row: 0, x: 0, w: 1, label: "Esc", hid: 0x29 },
  { slot: 7, row: 0, x: 1, w: 1, label: "1", hid: 0x1e },
  { slot: 13, row: 0, x: 2, w: 1, label: "2", hid: 0x1f },
  { slot: 19, row: 0, x: 3, w: 1, label: "3", hid: 0x20 },
  { slot: 25, row: 0, x: 4, w: 1, label: "4", hid: 0x21 },
  { slot: 31, row: 0, x: 5, w: 1, label: "5", hid: 0x22 },
  { slot: 37, row: 0, x: 6, w: 1, label: "6", hid: 0x23 },
  { slot: 43, row: 0, x: 7, w: 1, label: "7", hid: 0x24 },
  { slot: 49, row: 0, x: 8, w: 1, label: "8", hid: 0x25 },
  { slot: 55, row: 0, x: 9, w: 1, label: "9", hid: 0x26 },
  { slot: 61, row: 0, x: 10, w: 1, label: "0", hid: 0x27 },
  { slot: 67, row: 0, x: 11, w: 1, label: "-", hid: 0x2d },
  { slot: 73, row: 0, x: 12, w: 1, label: "=", hid: 0x2e },
  { slot: 79, row: 0, x: 13, w: 2, label: "Backspace", hid: 0x2a },
  { slot: 85, row: 0, x: 15, w: 1, label: "Ins", hid: 0x49 },
  // Row 1 (16u)
  { slot: 2, row: 1, x: 0, w: 1.5, label: "Tab", hid: 0x2b },
  { slot: 8, row: 1, x: 1.5, w: 1, label: "Q", hid: 0x14 },
  { slot: 14, row: 1, x: 2.5, w: 1, label: "W", hid: 0x1a },
  { slot: 20, row: 1, x: 3.5, w: 1, label: "E", hid: 0x08 },
  { slot: 26, row: 1, x: 4.5, w: 1, label: "R", hid: 0x15 },
  { slot: 32, row: 1, x: 5.5, w: 1, label: "T", hid: 0x17 },
  { slot: 38, row: 1, x: 6.5, w: 1, label: "Y", hid: 0x1c },
  { slot: 44, row: 1, x: 7.5, w: 1, label: "U", hid: 0x18 },
  { slot: 50, row: 1, x: 8.5, w: 1, label: "I", hid: 0x0c },
  { slot: 56, row: 1, x: 9.5, w: 1, label: "O", hid: 0x12 },
  { slot: 62, row: 1, x: 10.5, w: 1, label: "P", hid: 0x13 },
  { slot: 68, row: 1, x: 11.5, w: 1, label: "[", hid: 0x2f },
  { slot: 74, row: 1, x: 12.5, w: 1, label: "]", hid: 0x30 },
  { slot: 80, row: 1, x: 13.5, w: 1.5, label: "\\", hid: 0x31 },
  { slot: 86, row: 1, x: 15, w: 1, label: "Del", hid: 0x4c },
  // Row 2 (16u)
  { slot: 3, row: 2, x: 0, w: 1.75, label: "Caps", hid: 0x39 },
  { slot: 9, row: 2, x: 1.75, w: 1, label: "A", hid: 0x04 },
  { slot: 15, row: 2, x: 2.75, w: 1, label: "S", hid: 0x16 },
  { slot: 21, row: 2, x: 3.75, w: 1, label: "D", hid: 0x07 },
  { slot: 27, row: 2, x: 4.75, w: 1, label: "F", hid: 0x09 },
  { slot: 33, row: 2, x: 5.75, w: 1, label: "G", hid: 0x0a },
  { slot: 39, row: 2, x: 6.75, w: 1, label: "H", hid: 0x0b },
  { slot: 45, row: 2, x: 7.75, w: 1, label: "J", hid: 0x0d },
  { slot: 51, row: 2, x: 8.75, w: 1, label: "K", hid: 0x0e },
  { slot: 57, row: 2, x: 9.75, w: 1, label: "L", hid: 0x0f },
  { slot: 63, row: 2, x: 10.75, w: 1, label: ";", hid: 0x33 },
  { slot: 69, row: 2, x: 11.75, w: 1, label: "'", hid: 0x34 },
  { slot: 81, row: 2, x: 12.75, w: 2.25, label: "Enter", hid: 0x28 },
  { slot: 87, row: 2, x: 15, w: 1, label: "PgUp", hid: 0x4b },
  // Row 3 (16u)
  { slot: 4, row: 3, x: 0, w: 2.25, label: "LShift", hid: 0xe1 },
  { slot: 16, row: 3, x: 2.25, w: 1, label: "Z", hid: 0x1d },
  { slot: 22, row: 3, x: 3.25, w: 1, label: "X", hid: 0x1b },
  { slot: 28, row: 3, x: 4.25, w: 1, label: "C", hid: 0x06 },
  { slot: 34, row: 3, x: 5.25, w: 1, label: "V", hid: 0x19 },
  { slot: 40, row: 3, x: 6.25, w: 1, label: "B", hid: 0x05 },
  { slot: 46, row: 3, x: 7.25, w: 1, label: "N", hid: 0x11 },
  { slot: 52, row: 3, x: 8.25, w: 1, label: "M", hid: 0x10 },
  { slot: 58, row: 3, x: 9.25, w: 1, label: ",", hid: 0x36 },
  { slot: 64, row: 3, x: 10.25, w: 1, label: ".", hid: 0x37 },
  { slot: 70, row: 3, x: 11.25, w: 1, label: "/", hid: 0x38 },
  { slot: 76, row: 3, x: 12.25, w: 1.75, label: "RShift", hid: 0xe5 },
  { slot: 82, row: 3, x: 14, w: 1, label: "Up", hid: 0x52 },
  { slot: 88, row: 3, x: 15, w: 1, label: "PgDn", hid: 0x4e },
  // Row 4 (16u)
  { slot: 5, row: 4, x: 0, w: 1.25, label: "LCtrl", hid: 0xe0 },
  { slot: 17, row: 4, x: 1.25, w: 1.25, label: "LWin", hid: 0xe3 },
  { slot: 23, row: 4, x: 2.5, w: 1.25, label: "LAlt", hid: 0xe2 },
  { slot: 41, row: 4, x: 3.75, w: 6.25, label: "Space", hid: 0x2c },
  { slot: 59, row: 4, x: 10, w: 1, label: "RAlt", hid: 0xe6 },
  { slot: 65, row: 4, x: 11, w: 1, label: "Fn", hid: 0x01, inoperable: true },
  { slot: 71, row: 4, x: 12, w: 1, label: "RCtrl", hid: 0xe4 },
  { slot: 77, row: 4, x: 13, w: 1, label: "Left", hid: 0x50 },
  { slot: 83, row: 4, x: 14, w: 1, label: "Down", hid: 0x51 },
  { slot: 89, row: 4, x: 15, w: 1, label: "Right", hid: 0x4f },
];

export const IROK_MG68_FN_FACTORY_DEFAULTS: ReadonlyMap<number, readonly [number, number, number, number]> = new Map([
  [1, [0, 0, 0x35, 0]],
  [7, [0, 0, 0x3a, 0]],
  [8, [0x0a, 0x05, 0, 0]],
  [13, [0, 0, 0x3b, 0]],
  [14, [0x0a, 0x05, 1, 0]],
  [17, [0x0a, 0x03, 0, 0]],
  [19, [0, 0, 0x3c, 0]],
  [25, [0, 0, 0x3d, 0]],
  [31, [0, 0, 0x3e, 0]],
  [37, [0, 0, 0x3f, 0]],
  [43, [0, 0, 0x40, 0]],
  [49, [0, 0, 0x41, 0]],
  [55, [0, 0, 0x42, 0]],
  [59, [0, 0, 1, 0]],
  [61, [0, 0, 0x43, 0]],
  [67, [0, 0, 0x44, 0]],
  [68, [0x0d, 0x01, 0, 0]],
  [73, [0, 0, 0x45, 0]],
  [74, [0x0d, 0x05, 1, 0]],
  [77, [0x0d, 0x03, 1, 0]],
  [79, [0x0a, 0x0c, 0, 0]],
  [82, [0x0d, 0x02, 1, 0]],
  [83, [0x0d, 0x02, 2, 0]],
  [89, [0x0d, 0x03, 2, 0]],
]);

export interface IrokMg68Lighting {
  effect: number;
  speed: number;
  brightness: number;
  direction: number;
  rainbow: boolean;
  rgb: { r: number; g: number; b: number };
}

export interface IrokMg68KeyboardInfo {
  raw: Uint8Array;
  touchGuard: boolean;
  rtStabilization: number;
}

export interface IrokMg68SleepTime {
  raw: Uint8Array;
  bluetooth: number;
  wireless24: number;
  deepBluetooth: number;
  deepWireless24: number;
}

export interface IrokMg68Charging {
  batteryPercent: number;
  charging: boolean;
}

export interface IrokMg68KeyEntry {
  kind: number;
  modifier: number;
  usage: number;
  extra: number;
}

export interface IrokMg68MacroStep {
  hid: number;
  press: boolean;
  delayMs: number;
}

export interface IrokMg68Macro {
  repeatCount: number;
  steps: IrokMg68MacroStep[];
}

export type IrokMg68DksAction = 0 | 1 | 2 | 3;

export function irokMg68ChecksumAt(frame: Uint8Array, pos: number): void {
  let sum = 0;
  for (let i = 0; i < pos; i += 1) sum += frame[i] ?? 0;
  frame[pos] = (0xff - sum) & 0xff;
}

export function irokMg68BuildFrame(command: number, payload: readonly number[] = []): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame[0] = command;
  frame.set(payload.slice(0, IROK_MG68_REPORT_SIZE - 1), 1);
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

function assertByte(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) {
    throw new RangeError(`IROK MG68 ${label} must be 0-255.`);
  }
}

function assertSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= IROK_MG68_SLOT_COUNT) {
    throw new RangeError(`IROK MG68 key slot must be 0-${IROK_MG68_SLOT_COUNT - 1}.`);
  }
}

export function irokMg68SwapDirection(direction: number): number {
  if (direction === 2) return 3;
  if (direction === 3) return 2;
  return direction;
}

export function irokMg68BuildGetPollingRate(): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getPollingRate);
}

export function irokMg68DecodePollingRate(frame: Uint8Array): number | null {
  if (frame.length < 8 || frame[0] !== IROK_MG68_COMMAND.getPollingRate) {
    throw new Error("The IROK MG68 returned an invalid polling rate reply.");
  }
  return IROK_MG68_POLLING_RATES.find((entry) => entry.code === frame[2])?.hz ?? null;
}

export function irokMg68BuildSetPollingRate(hz: number): Uint8Array<ArrayBuffer> {
  const entry = IROK_MG68_POLLING_RATES.find((item) => item.hz === hz);
  if (!entry) throw new RangeError(`Unsupported IROK MG68 polling rate: ${hz} Hz.`);
  return irokMg68BuildFrame(IROK_MG68_COMMAND.setPollingRate, [0, entry.code]);
}

export function irokMg68BuildGetLighting(): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getLighting);
}

export function irokMg68DecodeLighting(frame: Uint8Array): IrokMg68Lighting {
  if (frame.length < 9 || frame[0] !== IROK_MG68_COMMAND.getLighting) {
    throw new Error("The IROK MG68 returned an invalid lighting reply.");
  }
  const flag = frame[4] ?? 0;
  return {
    effect: frame[1] ?? 0,
    speed: Math.max(0, Math.min(IROK_MG68_SPEED_MAX, IROK_MG68_SPEED_MAX - (frame[2] ?? 0))),
    brightness: Math.max(0, Math.min(IROK_MG68_BRIGHTNESS_MAX, frame[3] ?? 0)),
    direction: irokMg68SwapDirection((flag >> 4) & 0x0f),
    rainbow: (flag & 0x0f) === 8,
    rgb: { r: frame[5] ?? 0, g: frame[6] ?? 0, b: frame[7] ?? 0 },
  };
}

/** Checksum sits at byte 8 for 0x07 because bytes 0-7 all carry effect data. */
export function irokMg68BuildSetLighting(lighting: IrokMg68Lighting): Uint8Array<ArrayBuffer> {
  const validEffect = lighting.effect === 0 || IROK_MG68_LIGHT_EFFECTS.some((e) => e.id === lighting.effect);
  if (!validEffect) throw new RangeError(`Unsupported IROK MG68 lighting effect: ${lighting.effect}.`);
  if (!Number.isInteger(lighting.brightness) || lighting.brightness < 0 || lighting.brightness > IROK_MG68_BRIGHTNESS_MAX) {
    throw new RangeError(`IROK MG68 brightness must be 0-${IROK_MG68_BRIGHTNESS_MAX}.`);
  }
  if (!Number.isInteger(lighting.speed) || lighting.speed < 0 || lighting.speed > IROK_MG68_SPEED_MAX) {
    throw new RangeError(`IROK MG68 lighting speed must be 0-${IROK_MG68_SPEED_MAX}.`);
  }
  if (!Number.isInteger(lighting.direction) || lighting.direction < 0 || lighting.direction > 0x0f) {
    throw new RangeError("IROK MG68 lighting direction must be 0-15.");
  }
  assertByte(lighting.rgb.r, "red");
  assertByte(lighting.rgb.g, "green");
  assertByte(lighting.rgb.b, "blue");
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame[0] = IROK_MG68_COMMAND.setLighting;
  frame[1] = lighting.effect;
  frame[2] = IROK_MG68_SPEED_MAX - lighting.speed;
  frame[3] = lighting.brightness;
  frame[4] = ((irokMg68SwapDirection(lighting.direction) & 0x0f) << 4) | (lighting.rainbow ? 8 : 7);
  frame[5] = lighting.rgb.r;
  frame[6] = lighting.rgb.g;
  frame[7] = lighting.rgb.b;
  irokMg68ChecksumAt(frame, 8);
  return frame;
}

export function irokMg68BuildCustomColorChunks(
  colors: ReadonlyMap<number, { r: number; g: number; b: number }>,
): Uint8Array<ArrayBuffer>[] {
  const flat = new Uint8Array(IROK_MG68_CUSTOM_COLOR_BYTES);
  for (const [slot, rgb] of colors) {
    assertSlot(slot);
    assertByte(rgb.r, "red");
    assertByte(rgb.g, "green");
    assertByte(rgb.b, "blue");
    const offset = slot * 3;
    flat[offset] = rgb.r;
    flat[offset + 1] = rgb.g;
    flat[offset + 2] = rgb.b;
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0, index = 0; offset < flat.length; offset += IROK_MG68_WRITE_CHUNK_U8, index += 1) {
    const slice = flat.subarray(offset, Math.min(offset + IROK_MG68_WRITE_CHUNK_U8, flat.length));
    const isLast = offset + slice.length >= flat.length;
    const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
    frame[0] = IROK_MG68_COMMAND.setCustomColor;
    frame[1] = 0;
    frame[2] = 0xff;
    frame[3] = index;
    frame[4] = slice.length;
    frame[5] = isLast ? 1 : 0;
    frame.set(slice, 8);
    irokMg68ChecksumAt(frame, 7);
    chunks.push(frame);
  }
  return chunks;
}

export function irokMg68BuildGetKeyboardInfo(): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getKeyboardInfo);
}

export function irokMg68DecodeKeyboardInfo(frame: Uint8Array): IrokMg68KeyboardInfo {
  if (frame.length < IROK_MG68_REPORT_SIZE || frame[0] !== IROK_MG68_COMMAND.getKeyboardInfo) {
    throw new Error("The IROK MG68 returned an invalid keyboard info reply.");
  }
  const rtIndex = frame[4] ?? 0;
  return {
    raw: frame.slice(0, IROK_MG68_REPORT_SIZE),
    touchGuard: (frame[3] ?? 0) !== 0,
    rtStabilization: IROK_MG68_RT_STAB_VALUES[rtIndex] ?? 0,
  };
}

export function irokMg68BuildSetKeyboardInfo(
  currentRaw: Uint8Array,
  patch: { touchGuard?: boolean; rtStabilization?: number },
): Uint8Array<ArrayBuffer> {
  if (currentRaw.length < IROK_MG68_REPORT_SIZE) {
    throw new RangeError("IROK MG68 keyboard info frame must be 64 bytes.");
  }
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame.set(currentRaw.subarray(0, IROK_MG68_REPORT_SIZE));
  frame[0] = IROK_MG68_COMMAND.setKeyboardInfo;
  if (patch.touchGuard !== undefined) frame[3] = patch.touchGuard ? 1 : 0;
  if (patch.rtStabilization !== undefined) {
    const rtIndex = IROK_MG68_RT_STAB_VALUES.indexOf(patch.rtStabilization as (typeof IROK_MG68_RT_STAB_VALUES)[number]);
    if (rtIndex < 0) throw new RangeError("IROK MG68 RT stabilization must be 0, 25, 50, 75, or 100.");
    frame[4] = rtIndex;
  }
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

export function irokMg68BuildGetCharging(): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getCharging);
}

export function irokMg68DecodeCharging(frame: Uint8Array): IrokMg68Charging {
  if (frame.length < 8 || frame[0] !== IROK_MG68_COMMAND.getCharging) {
    throw new Error("The IROK MG68 returned an invalid power reply.");
  }
  return { batteryPercent: frame[1] ?? 0, charging: (frame[2] ?? 0) !== 0 };
}

export function irokMg68BuildGetSleep(): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getSleep);
}

export function irokMg68DecodeSleep(frame: Uint8Array): IrokMg68SleepTime {
  if (frame.length < 16 || frame[0] !== IROK_MG68_COMMAND.getSleep) {
    throw new Error("The IROK MG68 returned an invalid sleep reply.");
  }
  const u16le = (offset: number) => (frame[offset] ?? 0) | ((frame[offset + 1] ?? 0) << 8);
  return {
    raw: frame.slice(0, IROK_MG68_REPORT_SIZE),
    bluetooth: u16le(8),
    wireless24: u16le(10),
    deepBluetooth: u16le(12),
    deepWireless24: u16le(14),
  };
}

export function irokMg68BuildSetSleep(
  currentRaw: Uint8Array,
  patch: { bluetooth?: number; wireless24?: number },
): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame.set(currentRaw.subarray(0, IROK_MG68_REPORT_SIZE));
  frame[0] = IROK_MG68_COMMAND.setSleep;
  if (patch.wireless24 !== undefined) {
    if (!Number.isInteger(patch.wireless24) || patch.wireless24 < 0 || patch.wireless24 > 0xffff) {
      throw new RangeError("IROK MG68 sleep timer must be 0-65535 seconds.");
    }
    frame[10] = patch.wireless24 & 0xff;
    frame[11] = patch.wireless24 >>> 8;
  }
  if (patch.bluetooth !== undefined) {
    if (!Number.isInteger(patch.bluetooth) || patch.bluetooth < 0 || patch.bluetooth > 0xffff) {
      throw new RangeError("IROK MG68 Bluetooth sleep timer must be 0-65535 seconds.");
    }
    frame[8] = patch.bluetooth & 0xff;
    frame[9] = patch.bluetooth >>> 8;
    frame[12] = 1;
    frame[13] = 0;
  }
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

export function irokMg68BuildFactoryReset(): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.factoryReset);
}

export function irokMg68BuildCalibrationToggle(enable: boolean): Uint8Array<ArrayBuffer> {
  return irokMg68BuildFrame(IROK_MG68_COMMAND.calibration, [enable ? 1 : 0]);
}

export function irokMg68BuildKeymapReadSlot(slot: number, layer = 0, profile = 0): Uint8Array<ArrayBuffer> {
  assertSlot(slot);
  if (!Number.isInteger(layer) || layer < 0 || layer > 3) throw new RangeError("IROK MG68 keymap layer must be 0-3.");
  if (!Number.isInteger(profile) || profile < 0 || profile > 3) throw new RangeError("IROK MG68 profile must be 0-3.");
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getKeymap, [profile, slot, 0, layer]);
}

export function irokMg68DecodeKeymapSlot(frame: Uint8Array): IrokMg68KeyEntry {
  const offset = frame[0] === IROK_MG68_COMMAND.getKeymap ? 8 : 0;
  return {
    kind: frame[offset] ?? 0,
    modifier: frame[offset + 1] ?? 0,
    usage: frame[offset + 2] ?? 0,
    extra: frame[offset + 3] ?? 0,
  };
}

export function irokMg68BuildKeymapWriteSlot(
  slot: number,
  entry: readonly [number, number, number, number],
  layer = 0,
  commit = false,
  profile = 0,
): Uint8Array<ArrayBuffer> {
  assertSlot(slot);
  if (!Number.isInteger(layer) || layer < 0 || layer > 3) throw new RangeError("IROK MG68 keymap layer must be 0-3.");
  if (!Number.isInteger(profile) || profile < 0 || profile > 3) throw new RangeError("IROK MG68 profile must be 0-3.");
  for (const b of entry) assertByte(b, "keymap entry byte");
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame[0] = IROK_MG68_COMMAND.setKeymap;
  frame[1] = profile;
  frame[2] = slot;
  frame[5] = commit ? 1 : 0;
  frame[6] = layer;
  frame.set(entry, 8);
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

export function irokMg68BuildFnReadPage(page: number): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(page) || page < 0 || page > 7) throw new RangeError("IROK MG68 Fn page must be 0-7.");
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getFnKey, [0, 0, 0xff, page]);
}

export function irokMg68BuildFnWriteSlot(
  slot: number,
  entry: readonly [number, number, number, number],
): Uint8Array<ArrayBuffer> {
  assertSlot(slot);
  for (const b of entry) assertByte(b, "Fn entry byte");
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame[0] = IROK_MG68_COMMAND.setFnKey;
  frame[3] = slot;
  frame[5] = IROK_MG68_WRITE_CHUNK_U8;
  frame.set(entry, 8);
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

export function irokMg68BuildMagReadPage(subop: number, page: number): Uint8Array<ArrayBuffer> {
  assertByte(subop, "magnetism subop");
  if (!Number.isInteger(page) || page < 0 || page > 7) throw new RangeError("IROK MG68 magnetism page must be 0-7.");
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getMagnetism, [subop, 1, page]);
}

export function irokMg68BuildMagReadSlot(subop: number, slot: number): Uint8Array<ArrayBuffer> {
  assertByte(subop, "magnetism subop");
  assertSlot(slot);
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getMagnetism, [subop, 0, slot]);
}

export function irokMg68DecodeMagPageU16(frame: Uint8Array): number[] {
  if (frame.length < IROK_MG68_REPORT_SIZE) throw new Error("The IROK MG68 returned a short magnetism page.");
  return Array.from({ length: IROK_MG68_READ_PAGE_U16 }, (_, i) => {
    const o = i * 2;
    return (frame[o] ?? 0) | ((frame[o + 1] ?? 0) << 8);
  });
}

export function irokMg68DecodeMagPageU8(frame: Uint8Array): number[] {
  if (frame.length < IROK_MG68_REPORT_SIZE) throw new Error("The IROK MG68 returned a short magnetism page.");
  return Array.from(frame.subarray(0, IROK_MG68_REPORT_SIZE));
}

export function irokMg68BuildMagWriteSlotU16(subop: number, slot: number, value: number, commit = true): Uint8Array<ArrayBuffer> {
  assertByte(subop, "magnetism subop");
  assertSlot(slot);
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new RangeError("IROK MG68 u16 magnetism value must be 0-65535.");
  }
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame[0] = IROK_MG68_COMMAND.setMagnetism;
  frame[1] = subop;
  frame[2] = 0;
  frame[3] = slot;
  frame[4] = commit ? 1 : 0;
  frame[8] = value & 0xff;
  frame[9] = value >>> 8;
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

export function irokMg68BuildMagWriteSlotU8(subop: number, slot: number, bytes: readonly number[], commit = true): Uint8Array<ArrayBuffer> {
  assertByte(subop, "magnetism subop");
  assertSlot(slot);
  if (bytes.length === 0 || bytes.length > IROK_MG68_WRITE_CHUNK_U8) {
    throw new RangeError("IROK MG68 slot payload must be 1-56 bytes.");
  }
  const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
  frame[0] = IROK_MG68_COMMAND.setMagnetism;
  frame[1] = subop;
  frame[2] = 0;
  frame[3] = slot;
  frame[4] = commit ? 1 : 0;
  bytes.forEach((b, i) => {
    assertByte(b, "slot byte");
    frame[8 + i] = b;
  });
  irokMg68ChecksumAt(frame, 7);
  return frame;
}

/** Build 56-byte pages for a 126-slot u16 magnetism column (little-endian). */
export function irokMg68BuildMagWritePagesU16(subop: number, values: readonly number[], commit = true): Uint8Array<ArrayBuffer>[] {
  assertByte(subop, "magnetism subop");
  if (values.length < IROK_MG68_SLOT_COUNT) {
    throw new RangeError(`IROK MG68 magnetism column requires at least ${IROK_MG68_SLOT_COUNT} values.`);
  }
  const flat = new Uint8Array(IROK_MG68_SLOT_COUNT * 2);
  for (let i = 0; i < IROK_MG68_SLOT_COUNT; i += 1) {
    const v = values[i] ?? 0;
    if (!Number.isInteger(v) || v < 0 || v > 0xffff) {
      throw new RangeError("IROK MG68 u16 magnetism value must be 0-65535.");
    }
    flat[i * 2] = v & 0xff;
    flat[i * 2 + 1] = v >>> 8;
  }
  return buildMagPagesFromBytes(subop, flat, commit);
}

/** Build 56-byte pages for a 126-slot u8 magnetism column. */
export function irokMg68BuildMagWritePagesU8(subop: number, values: readonly number[], commit = true): Uint8Array<ArrayBuffer>[] {
  assertByte(subop, "magnetism subop");
  if (values.length < IROK_MG68_SLOT_COUNT) {
    throw new RangeError(`IROK MG68 magnetism column requires at least ${IROK_MG68_SLOT_COUNT} values.`);
  }
  const flat = new Uint8Array(IROK_MG68_SLOT_COUNT);
  for (let i = 0; i < IROK_MG68_SLOT_COUNT; i += 1) {
    const v = values[i] ?? 0;
    assertByte(v, "magnetism value");
    flat[i] = v;
  }
  return buildMagPagesFromBytes(subop, flat, commit);
}

function buildMagPagesFromBytes(subop: number, flat: Uint8Array, commit: boolean): Uint8Array<ArrayBuffer>[] {
  const pages: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0, page = 0; offset < flat.length; offset += IROK_MG68_WRITE_CHUNK_U8, page += 1) {
    const slice = flat.subarray(offset, Math.min(offset + IROK_MG68_WRITE_CHUNK_U8, flat.length));
    const isLast = offset + slice.length >= flat.length;
    const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
    frame[0] = IROK_MG68_COMMAND.setMagnetism;
    frame[1] = subop;
    frame[2] = 1;
    frame[3] = page;
    frame[4] = isLast && commit ? 1 : 0;
    frame.set(slice, 8);
    irokMg68ChecksumAt(frame, 7);
    pages.push(frame);
  }
  return pages;
}

/** Encode four DKS stage wire codes (`0`=none, `1`=tap, `2`=release/end-hold, `3`=hold/continue) into one byte. */
export function irokMg68EncodeDksFlag(stages: readonly [IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction]): number {
  let byte = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = stages[i];
    if (!Number.isInteger(a) || a! < 0 || a! > 3) {
      throw new RangeError("IROK MG68 DKS stage action must be 0-3.");
    }
    byte |= a! << (i * 2);
  }
  return byte;
}

export function irokMg68DecodeDksFlag(byte: number): [IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction] {
  return [
    (byte & 0x03) as IrokMg68DksAction,
    ((byte >> 2) & 0x03) as IrokMg68DksAction,
    ((byte >> 4) & 0x03) as IrokMg68DksAction,
    ((byte >> 6) & 0x03) as IrokMg68DksAction,
  ];
}

export const IROK_MG68_MACRO_MAX_BYTES = 256;

export function irokMg68BuildMacroReadPage(slot: number, page: number): Uint8Array<ArrayBuffer> {
  assertByte(slot, "macro slot");
  if (!Number.isInteger(page) || page < 0 || page > 3) throw new RangeError("IROK MG68 macro page must be 0-3.");
  return irokMg68BuildFrame(IROK_MG68_COMMAND.getMacro, [slot, page]);
}

export function irokMg68DecodeMacro(pages: readonly Uint8Array[]): IrokMg68Macro {
  const buf: number[] = [];
  for (const p of pages) buf.push(...p.subarray(0, IROK_MG68_REPORT_SIZE));
  if (buf.length < 2 || (buf[0] === 0xff && buf[1] === 0xff)) return { repeatCount: 1, steps: [] };
  const repeatCount = (buf[0] ?? 0) | ((buf[1] ?? 0) << 8);
  const steps: IrokMg68MacroStep[] = [];
  for (let i = 2; i < buf.length - 1;) {
    const hid = buf[i] ?? 0;
    const ctrl = buf[i + 1] ?? 0;
    if ((hid === 0 && ctrl === 0) || (hid === 0xff && ctrl === 0xff) || hid === 0xfa) break;
    const low = ctrl & 0x7f;
    let delayMs: number;
    let stepLen = 2;
    if (low === 0) {
      if (i + 3 >= buf.length) break;
      delayMs = (buf[i + 2] ?? 0) | ((buf[i + 3] ?? 0) << 8);
      stepLen = 4;
    } else {
      delayMs = low;
    }
    steps.push({ hid, press: (ctrl & 0x80) !== 0, delayMs });
    i += stepLen;
  }
  return { repeatCount: repeatCount || 1, steps };
}

export function irokMg68BuildMacroWriteChunks(
  slot: number,
  steps: readonly IrokMg68MacroStep[],
  repeatMode: 0 | 1 | 2 = 0,
  repeatCount = 1,
): Uint8Array<ArrayBuffer>[] {
  assertByte(slot, "macro slot");
  if (!Number.isInteger(repeatMode) || repeatMode < 0 || repeatMode > 2) {
    throw new RangeError("IROK MG68 macro repeat mode must be 0, 1, or 2.");
  }
  if (!Number.isInteger(repeatCount) || repeatCount < 1 || repeatCount >= 0xffff) {
    throw new RangeError("IROK MG68 macro repeat count must be 1-65534.");
  }
  const payload: number[] = [];
  for (const step of steps) {
    assertByte(step.hid, "macro HID usage");
    if (step.hid === 0 || step.hid === 0xfa || step.hid === 0xff) {
      throw new RangeError("IROK MG68 macro HID usage cannot be 0x00, 0xFA, or 0xFF.");
    }
    if (!Number.isInteger(step.delayMs) || step.delayMs < 0 || step.delayMs > 60000) {
      throw new RangeError("IROK MG68 macro delay must be 0-60000 ms.");
    }
    payload.push(step.hid);
    const pressBit = step.press ? 0x80 : 0;
    if (step.delayMs === 0 || step.delayMs > 127) {
      payload.push(pressBit, step.delayMs & 0xff, (step.delayMs >> 8) & 0xff);
    } else {
      payload.push(pressBit | step.delayMs);
    }
  }
  if (2 + payload.length > IROK_MG68_MACRO_MAX_BYTES) {
    throw new RangeError(`IROK MG68 macro exceeds the ${IROK_MG68_MACRO_MAX_BYTES}-byte storage limit.`);
  }
  const count = repeatMode === 1 ? repeatCount : 1;
  const stream = new Uint8Array(Math.min(2 + payload.length + 2, IROK_MG68_MACRO_MAX_BYTES));
  stream[0] = count & 0xff;
  stream[1] = (count >>> 8) & 0xff;
  stream.set(payload, 2);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < stream.length; offset += IROK_MG68_WRITE_CHUNK_U8) {
    chunks.push(stream.subarray(offset, Math.min(offset + IROK_MG68_WRITE_CHUNK_U8, stream.length)));
  }
  return chunks.map((chunk, index) => {
    const isLast = index === chunks.length - 1;
    const frame = new Uint8Array(IROK_MG68_REPORT_SIZE);
    frame[0] = IROK_MG68_COMMAND.setMacro;
    frame[1] = slot;
    frame[2] = index;
    frame[3] = IROK_MG68_WRITE_CHUNK_U8;
    frame[4] = isLast ? 1 : 0;
    frame.set(chunk, 8);
    irokMg68ChecksumAt(frame, 7);
    return frame;
  });
}

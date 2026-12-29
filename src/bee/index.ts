/**
 * Mechanical Bee X80 MAX (`yc3121_x80_soc`) USB HID codec and constants.
 *
 * Verified against Bee Driver v2.1.55 (`main_857a0d91.js` + `iot_driver.exe`)
 * and live 2.4 GHz hardware (`0x3151:0x4011`, device ID `1668` / `0x0684`,
 * firmware `v261`). Firmware flashing and bootloader commands are excluded.
 */

export const BEE_VENDOR_ID = 0x3151;
export const BEE_X80_MAX_DONGLE_PID = 0x4011;
export const BEE_X80_MAX_WIRED_PID = 0x4015;
export const BEE_X80_MAX_DEVICE_ID = 1668; // 0x0684

export const BEE_CONFIG_USAGE_PAGE = 0xffff;
export const BEE_CONFIG_USAGE = 0x0002;
export const BEE_FEATURE_REPORT_ID = 0;
export const BEE_REPORT_SIZE = 64;

/** 2.4 GHz common dongle (`3151:4011`) channel selection (`0xF6`, no checksum). */
export const BEE_DONGLE_CHANNEL = {
  mouse: 0x05,
  keyboard: 0x0a,
  both: 0x0d,
} as const;

export const BEE_CMD = {
  setProfile: 0x04,
  setPollingRate: 0x05,
  setDebounce: 0x06,
  setMainLed: 0x07,
  setSideLed: 0x08,
  setOptions: 0x09,
  setAutoOs: 0x0c,
  setSingleKey: 0x13,
  setSingleFnKey: 0x15,
  setSleepTimers: 0x17,
  getProfile: 0x84,
  getPollingRate: 0x85,
  getDebounce: 0x86,
  getMainLed: 0x87,
  getSideLed: 0x88,
  getOptions: 0x89,
  getAutoOs: 0x8c,
  getDeviceInfo: 0x8f,
  getSleepTimers: 0x97,
  dongleSelectTarget: 0xf6,
  dongleStatus: 0xf7,
  dongleFetch: 0xfc,
} as const;

export const BEE_POLLING_RATES = [125, 250, 500, 1000] as const;

const POLLING_TO_CODE: Readonly<Record<number, number>> = {
  1000: 0x01,
  500: 0x02,
  250: 0x04,
  125: 0x08,
};

const CODE_TO_POLLING: Readonly<Record<number, number>> = {
  0x01: 1000,
  0x02: 500,
  0x04: 250,
  0x08: 125,
};

export interface BeeLedModeDef {
  readonly id: number;
  readonly name: string;
}

export const BEE_MAIN_LED_MODES: readonly BeeLedModeDef[] = [
  { id: 0, name: "Off" },
  { id: 1, name: "Always On" },
  { id: 2, name: "Breath" },
  { id: 3, name: "Neon" },
  { id: 4, name: "Wave" },
  { id: 5, name: "Ripple" },
  { id: 6, name: "Raindrop" },
  { id: 7, name: "Snake" },
  { id: 8, name: "Press Action" },
  { id: 9, name: "Converage" },
  { id: 10, name: "Sine Wave" },
  { id: 11, name: "Kaleidoscope" },
  { id: 12, name: "Line Wave" },
  { id: 13, name: "User Picture" },
  { id: 14, name: "Laser" },
  { id: 15, name: "Circle Wave" },
  { id: 16, name: "Dazzing" },
  { id: 17, name: "Rain Down" },
  { id: 18, name: "Meteor" },
  { id: 19, name: "Press Action Off" },
  { id: 20, name: "Music Follow" },
  { id: 25, name: "Star" },
];

export const BEE_SIDE_LED_MODES: readonly BeeLedModeDef[] = [
  { id: 0, name: "Off" },
  { id: 1, name: "Always On" },
  { id: 2, name: "Breath" },
  { id: 3, name: "Neon" },
  { id: 4, name: "Wave" },
  { id: 7, name: "Snake" },
];

export type BeeChecksumMode = "bit7" | "bit8" | "none";

export interface BeeDongleStatus {
  online: boolean;
  charging: boolean;
  batteryPercent: number;
  ready: boolean;
  paired: boolean;
}

export interface BeeDeviceInfo {
  deviceId: number;
  firmwareVersion: string;
  rawVersion: number;
}

export interface BeeLedState {
  mode: number;
  brightness: number; // 0..4
  speed: number; // 0..4 (UI speed; main RGB inverts on wire as 4 - speed)
  dazzling: boolean;
  direction: number; // 0..1
  r: number;
  g: number;
  b: number;
}

export interface BeeSleepTimers {
  light24gMin: number;
  deep24gMin: number;
  lightBtMin: number;
  deepBtMin: number;
}

export interface BeeOptions {
  winLock: boolean;
  macMode: boolean;
  wasdArrowSwap: boolean;
  fnAltSwap: boolean;
  raw: Uint8Array;
}

export function hasBeeConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(
    (c) =>
      (c.usagePage === BEE_CONFIG_USAGE_PAGE && c.usage === BEE_CONFIG_USAGE)
      || hasBeeConfigCollection(c.children),
  );
}

/**
 * Strip an optional leading Report ID `0x00` if a native transport returns 65 bytes.
 */
export function normalizeBeeReport(view: DataView | Uint8Array): Uint8Array {
  const bytes = view instanceof Uint8Array
    ? view
    : new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  if (bytes.length === BEE_REPORT_SIZE + 1 && bytes[0] === BEE_FEATURE_REPORT_ID) {
    return bytes.slice(1);
  }
  return bytes.slice(0, BEE_REPORT_SIZE);
}

/**
 * Build a 64-byte YC3121 feature report body (without Report ID `0x00`).
 * - `bit7`: byte 7 = `(~sum(bytes[0..6])) & 0xFF` (most commands)
 * - `bit8`: byte 8 = `(~sum(bytes[0..7])) & 0xFF` (`0x07` Main LED & `0x08` Side LED)
 * - `none`: raw unchecksummed frame (`0xF6`, `0xF7`, `0xFC`)
 */
export function buildBeeFrame(
  payload: readonly number[],
  checksum: BeeChecksumMode = "bit7",
): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(BEE_REPORT_SIZE));
  const len = Math.min(payload.length, BEE_REPORT_SIZE);
  for (let i = 0; i < len; i += 1) buf[i] = payload[i]! & 0xff;
  if (checksum === "bit7") {
    let sum = 0;
    for (let i = 0; i < 7; i += 1) sum += buf[i]!;
    buf[7] = (~sum) & 0xff;
  } else if (checksum === "bit8") {
    let sum = 0;
    for (let i = 0; i < 8; i += 1) sum += buf[i]!;
    buf[8] = (~sum) & 0xff;
  }
  return buf;
}

export function encodeBeeSelectKeyboard(): Uint8Array<ArrayBuffer> {
  return buildBeeFrame([BEE_CMD.dongleSelectTarget, BEE_DONGLE_CHANNEL.keyboard], "none");
}

export function encodeBeeDongleStatus(): Uint8Array<ArrayBuffer> {
  return buildBeeFrame([BEE_CMD.dongleStatus], "none");
}

export function encodeBeeDongleFetch(): Uint8Array<ArrayBuffer> {
  return buildBeeFrame([BEE_CMD.dongleFetch], "none");
}

export function decodeBeeDongleStatus(report: Uint8Array): BeeDongleStatus {
  const paired = report[6] === 1 || report[6] === 3;
  return {
    charging: report[0] === 1,
    batteryPercent: Math.min(100, report[1] ?? 0),
    online: paired && report[3] === 0,
    ready: report[5] === 1,
    paired,
  };
}

export function decodeBeeDeviceInfo(report: Uint8Array): BeeDeviceInfo | null {
  if (report.length < 11 || report[0] !== BEE_CMD.getDeviceInfo) return null;
  const deviceId =
    (report[1]! | (report[2]! << 8) | (report[3]! << 16) | (report[4]! << 24)) >>> 0;
  const rawVersion = report[7]! | (report[8]! << 8);
  const firmwareVersion = `v${rawVersion}`;
  return { deviceId, firmwareVersion, rawVersion };
}

export function encodeBeePollingRate(profile: number, hz: number): Uint8Array<ArrayBuffer> {
  const code = POLLING_TO_CODE[hz];
  if (code === undefined) throw new RangeError(`Unsupported Bee X80 MAX polling rate: ${hz} Hz.`);
  return buildBeeFrame([BEE_CMD.setPollingRate, profile & 0x03, code], "bit7");
}

export function decodeBeePollingRate(report: Uint8Array): number | null {
  if (report.length < 3 || report[0] !== BEE_CMD.getPollingRate) return null;
  return CODE_TO_POLLING[report[2]!] ?? null;
}

export function encodeBeeMainLed(led: BeeLedState): Uint8Array<ArrayBuffer> {
  const brightness = Math.max(0, Math.min(4, Math.round(led.brightness)));
  const speed = Math.max(0, Math.min(4, Math.round(led.speed)));
  const wireSpeed = 4 - speed;
  const option = ((led.direction ? 1 : 0) << 4) | (led.dazzling ? 0x07 : 0x00);
  return buildBeeFrame(
    [
      BEE_CMD.setMainLed,
      led.mode & 0xff,
      brightness,
      wireSpeed,
      option,
      led.r & 0xff,
      led.g & 0xff,
      led.b & 0xff,
    ],
    "bit8",
  );
}

export function decodeBeeMainLed(report: Uint8Array): BeeLedState | null {
  if (report.length < 8 || report[0] !== BEE_CMD.getMainLed) return null;
  const wireSpeed = Math.min(4, report[3] ?? 2);
  const option = report[4] ?? 0;
  return {
    mode: report[1] ?? 0,
    brightness: Math.min(4, report[2] ?? 0),
    speed: 4 - wireSpeed,
    dazzling: (option & 0x0f) === 0x07,
    direction: (option >> 4) & 0x01,
    r: report[5] ?? 255,
    g: report[6] ?? 255,
    b: report[7] ?? 255,
  };
}

export function encodeBeeSideLed(led: BeeLedState): Uint8Array<ArrayBuffer> {
  const brightness = Math.max(0, Math.min(4, Math.round(led.brightness)));
  const speed = Math.max(0, Math.min(4, Math.round(led.speed)));
  const option = led.dazzling ? 0x07 : 0x00;
  return buildBeeFrame(
    [
      BEE_CMD.setSideLed,
      led.mode & 0xff,
      brightness,
      speed,
      option,
      led.r & 0xff,
      led.g & 0xff,
      led.b & 0xff,
    ],
    "bit8",
  );
}

export function decodeBeeSideLed(report: Uint8Array): BeeLedState | null {
  if (report.length < 8 || report[0] !== BEE_CMD.getSideLed) return null;
  const option = report[4] ?? 0;
  return {
    mode: report[1] ?? 0,
    brightness: Math.min(4, report[2] ?? 0),
    speed: Math.min(4, report[3] ?? 2),
    dazzling: (option & 0x0f) === 0x07,
    direction: 0,
    r: report[5] ?? 255,
    g: report[6] ?? 255,
    b: report[7] ?? 255,
  };
}

export function encodeBeeSleepTimers(timers: BeeSleepTimers): Uint8Array<ArrayBuffer> {
  for (const value of [timers.light24gMin, timers.deep24gMin, timers.lightBtMin, timers.deepBtMin]) {
    if (!Number.isFinite(value)) {
      throw new RangeError(`Bee X80 MAX sleep timer must be finite: ${value}`);
    }
  }
  const l24 = Math.max(60, Math.min(3600, Math.round(timers.light24gMin * 60)));
  const d24 = Math.max(600, Math.min(3600, Math.round(timers.deep24gMin * 60)));
  const lbt = Math.max(60, Math.min(3600, Math.round(timers.lightBtMin * 60)));
  const dbt = Math.max(600, Math.min(3600, Math.round(timers.deepBtMin * 60)));
  return buildBeeFrame(
    [
      BEE_CMD.setSleepTimers,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      l24 & 0xff,
      (l24 >> 8) & 0xff,
      d24 & 0xff,
      (d24 >> 8) & 0xff,
      lbt & 0xff,
      (lbt >> 8) & 0xff,
      dbt & 0xff,
      (dbt >> 8) & 0xff,
    ],
    "bit7",
  );
}

export function decodeBeeSleepTimers(report: Uint8Array): BeeSleepTimers | null {
  if (report.length < 16 || report[0] !== BEE_CMD.getSleepTimers) return null;
  const u16 = (off: number) => (report[off]! | (report[off + 1]! << 8));
  return {
    light24gMin: Math.max(1, Math.round(u16(8) / 60)),
    deep24gMin: Math.max(10, Math.round(u16(10) / 60)),
    lightBtMin: Math.max(1, Math.round(u16(12) / 60)),
    deepBtMin: Math.max(10, Math.round(u16(14) / 60)),
  };
}

export function encodeBeeSingleKey(
  profile: number,
  isFn: boolean,
  matrixIndex: number,
  code: readonly [number, number, number, number],
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(matrixIndex) || matrixIndex < 0 || matrixIndex > 127) {
    throw new RangeError(`Bee X80 MAX matrix index out of range: ${matrixIndex}`);
  }
  const cmd = isFn ? BEE_CMD.setSingleFnKey : BEE_CMD.setSingleKey;
  return buildBeeFrame(
    [cmd, profile & 0x03, matrixIndex, code[0], code[1], code[2], code[3]],
    "bit7",
  );
}

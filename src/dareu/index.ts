/**
 * Dareu EK75 PRO protocol codecs, constants, and types.
 *
 * Supports:
 * - Wired USB (`0x260D:0x0046`), config collection `0x000C:0x0001`, 64-byte feature reports (`targetId = 0x00`)
 * - 2.4 GHz receiver (`0x260D:0x0042`), config collection `0x000C:0x0001`, 64-byte feature reports (`targetId = 0x10`)
 *
 * NOTE: Firmware update commands are intentionally excluded on PID `0x0046`.
 */

export * from "./layout.js";

export const DAREU_VENDOR_ID = 0x260d;
export const DAREU_EK75_PRO_USB_PID = 0x0046;
export const DAREU_EK75_PRO_DONGLE_PID = 0x0042;
export const DAREU_CONFIG_USAGE_PAGE = 0x000c;
export const DAREU_CONFIG_USAGE = 0x0001;

export const DAREU_REPORT_SIZE = 64;
export const DAREU_GET_CMD = 0x80;
export const DAREU_SET_CMD = 0x00;

export const DAREU_TARGET_WIRED = 0x00;
export const DAREU_TARGET_DONGLE = 0x10;

export const DAREU_DATA_INDEX = {
  HDR_STATUS: 0,
  HDR_SIZE: 1,
  HDR_CLASS: 2,
  HDR_COMMAND: 3,
  HDR_PROFILE: 4,
  PAYLOAD_BASE: 6,
} as const;

export const DAREU_CMD_CLASS = {
  DEVICE: 0,
  KEY: 1,
  LIGHTING: 3,
  PROFILE: 5,
  MACRO: 6,
  POWER: 7,
} as const;

export const DAREU_DEV_CMD = {
  FW_VER: 0,
  SN: 2,
  POLLING_PERIOD: 4,
  WIRELESS_CONNECT_STATUS: 32,
} as const;

export const DAREU_KEY_CMD = {
  ASSIGN: 3,
  WIN_LOCK_MAC_STATUS: 6,
  BULK_ASSIGN: 8,
} as const;

export const DAREU_LED_CMD = {
  ATTRIBUTE: 1,
  EFFECT: 2,
  BRIGHTNESS: 3,
} as const;

export const DAREU_PROFILE_CMD = {
  ACTIVE: 3,
  RESET: 5,
} as const;

export const DAREU_MACRO_CMD = {
  ID_LIST: 1,
  CREATE: 2,
  DELETE: 3,
  NAME: 4,
  MEMORY: 5,
} as const;

export const DAREU_POWER_CMD = {
  BAT_STATUS: 0,
  TIME_2_SLEEP: 2,
} as const;

export const DAREU_POLLING_MAP: readonly (readonly [number, number])[] = [
  [8, 125],
  [4, 250],
  [2, 500],
  [1, 1000],
];

export const DAREU_BRIGHTNESS_LEVELS = [0, 70, 120, 190, 255] as const;

export const DAREU_LIGHT_EFFECTS: readonly { id: number; name: string }[] = [
  { id: 0, name: "Off" },
  { id: 1, name: "Static" },
  { id: 2, name: "Breathing" },
  { id: 3, name: "Neon" },
  { id: 4, name: "Reactive" },
  { id: 5, name: "Wave" },
  { id: 6, name: "Raindrop" },
  { id: 7, name: "Gather" },
  { id: 8, name: "Ripple" },
  { id: 9, name: "Running Light" },
  { id: 10, name: "Rotate" },
  { id: 11, name: "Starlit" },
  { id: 12, name: "Heatup" },
  { id: 19, name: "Lap" },
  { id: 20, name: "Rainbow Wave" },
  { id: 21, name: "Light Wave" },
  { id: 22, name: "Steady Stream" },
  { id: 23, name: "Start Up" },
  { id: 24, name: "Area Reactive" },
  { id: 25, name: "Line Reactive" },
  { id: 26, name: "Waterfall" },
  { id: 27, name: "Scanning" },
  { id: 28, name: "Heartbeat" },
  { id: 29, name: "Fluxay" },
  { id: 30, name: "Heart Breath" },
  { id: 31, name: "Moon Breath" },
  { id: 32, name: "Star Breath" },
];

export const DAREU_PRODUCTS = [
  { vendorId: DAREU_VENDOR_ID, productId: DAREU_EK75_PRO_USB_PID, name: "Dareu EK75 PRO", connectionType: "Wired" as const },
  { vendorId: DAREU_VENDOR_ID, productId: DAREU_EK75_PRO_DONGLE_PID, name: "Dareu EK75 PRO (2.4G)", connectionType: "Wireless" as const },
] as const;

export interface DareuKeyBinding {
  keyId: number;
  layer: 0 | 1;
  functionId: number;
  data: [number, number, number, number, number];
}

export interface DareuLedRegionState {
  regionId: number;
  effect: number;
  flag: number;
  speed: number;
  brightness: number;
  color: [number, number, number];
  colorList: [number, number, number][];
  effectList: number[];
}

export type DareuMacroEvent =
  | { kind: "keyDown"; usage: number }
  | { kind: "keyUp"; usage: number }
  | { kind: "mouse"; mask: number }
  | { kind: "delay"; ms: number }
  | { kind: "raw"; bytes: number[]; unknownLength?: boolean };

export interface DareuMacroInfo {
  id: number;
  name: string;
  nameKnown?: boolean;
  sizeBytes: number;
  events: DareuMacroEvent[];
}

export interface DareuWorkspace {
  profileId: number;
  pollingRateHz: number | null;
  winMacMode: 0 | 1 | null;
  connectionMode: "usb" | "2.4g";
  battery: {
    status: number;
    level: number;
    maxLevel: number;
    critical: number;
  } | null;
  sleep: {
    enabled: boolean;
    seconds: number;
  } | null;
  regions: DareuLedRegionState[];
  keymapLayer0: Record<number, DareuKeyBinding>;
  keymapLayer1: Record<number, DareuKeyBinding>;
  macros: DareuMacroInfo[];
  macrosStale?: boolean;
}

export function encodeDareuMacroEvents(events: readonly DareuMacroEvent[]): Uint8Array {
  const bytes: number[] = [];
  for (const ev of events) {
    if (ev.kind === "keyDown") {
      bytes.push(4, ev.usage & 0xff);
    } else if (ev.kind === "keyUp") {
      bytes.push(5, ev.usage & 0xff);
    } else if (ev.kind === "mouse") {
      bytes.push(1, ev.mask & 0xff);
    } else if (ev.kind === "delay") {
      const ms = Math.max(1, Math.min(0xffffff, Math.round(ev.ms)));
      if (ms <= 255) {
        bytes.push(10, ms);
      } else if (ms <= 0xffff) {
        bytes.push(11, (ms >> 8) & 0xff, ms & 0xff);
      } else {
        bytes.push(12, (ms >> 16) & 0xff, (ms >> 8) & 0xff, ms & 0xff);
      }
    } else if (ev.kind === "raw") {
      bytes.push(...ev.bytes.map((b) => b & 0xff));
    }
  }
  return new Uint8Array(bytes);
}

export function decodeDareuMacroEvents(raw: Uint8Array): DareuMacroEvent[] {
  const events: DareuMacroEvent[] = [];
  let i = 0;
  while (i < raw.length) {
    const t = raw[i]!;
    if (t === 0 || t === 254) break;
    if (t === 1 && i + 1 < raw.length) {
      events.push({ kind: "mouse", mask: raw[i + 1]! });
      i += 2;
    } else if (t === 4 && i + 1 < raw.length) {
      events.push({ kind: "keyDown", usage: raw[i + 1]! });
      i += 2;
    } else if (t === 5 && i + 1 < raw.length) {
      events.push({ kind: "keyUp", usage: raw[i + 1]! });
      i += 2;
    } else if (t === 10 && i + 1 < raw.length) {
      events.push({ kind: "delay", ms: raw[i + 1]! });
      i += 2;
    } else if (t === 11 && i + 2 < raw.length) {
      events.push({ kind: "delay", ms: (raw[i + 1]! << 8) | raw[i + 2]! });
      i += 3;
    } else if (t === 12 && i + 3 < raw.length) {
      events.push({ kind: "delay", ms: (raw[i + 1]! << 16) | (raw[i + 2]! << 8) | raw[i + 3]! });
      i += 4;
    } else if ((t === 2 || t === 6 || t === 7 || t === 15 || t === 16) && i + 1 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 2)) });
      i += 2;
    } else if ((t === 8 || t === 9) && i + 2 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 3)) });
      i += 3;
    } else if ((t === 3 || t === 13) && i + 4 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 5)) });
      i += 5;
    } else if (t === 14 && i + 5 < raw.length) {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i, i + 6)) });
      i += 6;
    } else {
      events.push({ kind: "raw", bytes: Array.from(raw.subarray(i)), unknownLength: true });
      break;
    }
  }
  return events;
}

export function normalizeDareuReport(raw: DataView): Uint8Array {
  const buf = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (buf.length >= DAREU_REPORT_SIZE + 1) {
    return buf.slice(1, DAREU_REPORT_SIZE + 1);
  }
  if (buf.length === DAREU_REPORT_SIZE && (buf[0]! & 0x0f) === 0) {
    const out = new Uint8Array(DAREU_REPORT_SIZE).fill(0);
    out.set(buf.subarray(1), 0);
    return out;
  }
  const out = new Uint8Array(DAREU_REPORT_SIZE).fill(0);
  out.set(buf.subarray(0, DAREU_REPORT_SIZE));
  return out;
}

export function hasDareuConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(
    (col) =>
      col.usagePage === DAREU_CONFIG_USAGE_PAGE &&
      col.usage === DAREU_CONFIG_USAGE &&
      (col.featureReports?.length ?? 0) > 0,
  );
}

export function parseDareuSerial(raw: Uint8Array): string | null {
  const slice = raw.subarray(DAREU_DATA_INDEX.PAYLOAD_BASE, DAREU_DATA_INDEX.PAYLOAD_BASE + 16);
  if (slice.length === 0) return null;
  if (slice.every((b) => b === 0) || slice.every((b) => b === 0xff)) return null;
  const ascii = Array.from(slice)
    .filter((b) => b >= 0x20 && b <= 0x7e)
    .map((b) => String.fromCharCode(b))
    .join("");
  if (ascii.length >= 8) return ascii;
  return Array.from(slice, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

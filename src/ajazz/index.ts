/**
 * AJAZZ AK820 Pro protocol codec (HFD80CP100 / Sonix SN32F299).
 *
 * Supports all three transports exposed by AK820 Pro units:
 *  - `legacy`:   wired USB (`0x0C45:0x8009` / `0x800A`), usage page `0xFF13`,
 *                64-byte unnumbered feature reports (`0x04` command framing).
 *  - `vendor`:   wired USB (`0x0C45:0x8009` / `0x800A`), usage page `0xFF68`,
 *                64-byte unnumbered output reports (`0xAA` command framing).
 *  - `wireless`: 2.4 GHz dongle (`0x0C45:0xFDFD` / `0xFEFE`), usage page `0xFF60`,
 *                32-byte unnumbered output/input reports with trailing checksum.
 */

export { AJAZZ_AK820_PRO_KEYS, type AjazzKeyDef } from "./layout.js";

export const AJAZZ_AK820_PRO_VENDOR_ID = 0x0c45;
export const AJAZZ_AK820_PRO_WIRED_PID = 0x8009;
export const AJAZZ_AK820_PRO_WIRED_ALT_PID = 0x800a;
export const AJAZZ_AK820_PRO_DONGLE_PID = 0xfdfd;
export const AJAZZ_AK820_PRO_DONGLE_ALT_PID = 0xfefe;

export const AJAZZ_AK820_PRO_REPORT_ID = 0x00;
export const AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE = 0xff13;
export const AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE = 0xff68;
export const AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE = 0xff60;

export const AJAZZ_AK820_PRO_LEGACY_PACKET_LENGTH = 64;
export const AJAZZ_AK820_PRO_VENDOR_PACKET_LENGTH = 64;
export const AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH = 32;

export const AJAZZ_AK820_PRO_BRIGHTNESS_MIN = 0;
export const AJAZZ_AK820_PRO_BRIGHTNESS_MAX = 5;
export const AJAZZ_AK820_PRO_SPEED_MIN = 0;
export const AJAZZ_AK820_PRO_SPEED_MAX = 5;

export type AjazzAk820ProTransport = "legacy" | "vendor" | "wireless";

export interface AjazzAk820ProProduct {
  readonly vendorId: number;
  readonly productId: number;
  readonly name: string;
  readonly connectionType: "Wired" | "Wireless";
}

export const AJAZZ_AK820_PRO_PRODUCTS: readonly AjazzAk820ProProduct[] = [
  { vendorId: AJAZZ_AK820_PRO_VENDOR_ID, productId: AJAZZ_AK820_PRO_WIRED_PID, name: "AJAZZ AK820 Pro", connectionType: "Wired" },
  { vendorId: AJAZZ_AK820_PRO_VENDOR_ID, productId: AJAZZ_AK820_PRO_WIRED_ALT_PID, name: "AJAZZ AK820 Pro", connectionType: "Wired" },
  { vendorId: AJAZZ_AK820_PRO_VENDOR_ID, productId: AJAZZ_AK820_PRO_DONGLE_PID, name: "AJAZZ AK820 Pro (2.4G)", connectionType: "Wireless" },
  { vendorId: AJAZZ_AK820_PRO_VENDOR_ID, productId: AJAZZ_AK820_PRO_DONGLE_ALT_PID, name: "AJAZZ AK820 Pro (2.4G)", connectionType: "Wireless" },
];

export interface AjazzAk820ProEffectOption {
  readonly id: number;
  readonly name: string;
}

export const AJAZZ_AK820_PRO_EFFECTS: readonly AjazzAk820ProEffectOption[] = [
  { id: 0x00, name: "Off" },
  { id: 0x01, name: "Static" },
  { id: 0x02, name: "Single On" },
  { id: 0x03, name: "Single Off" },
  { id: 0x04, name: "Glittering" },
  { id: 0x05, name: "Falling" },
  { id: 0x06, name: "Colourful" },
  { id: 0x07, name: "Breathing" },
  { id: 0x08, name: "Spectrum" },
  { id: 0x09, name: "Outward" },
  { id: 0x0a, name: "Scrolling" },
  { id: 0x0b, name: "Rolling" },
  { id: 0x0c, name: "Rotating" },
  { id: 0x0d, name: "Explode" },
  { id: 0x0e, name: "Launch" },
  { id: 0x0f, name: "Ripples" },
  { id: 0x10, name: "Flowing" },
  { id: 0x11, name: "Pulsating" },
  { id: 0x12, name: "Tilt" },
  { id: 0x13, name: "Shuttle" },
  { id: 0x80, name: "Custom (Per-Key)" },
];

export interface AjazzAk820ProDirectionOption {
  readonly id: number;
  readonly name: string;
}

export const AJAZZ_AK820_PRO_DIRECTIONS: readonly AjazzAk820ProDirectionOption[] = [
  { id: 0, name: "Right / Down" },
  { id: 1, name: "Left / Up" },
];

export interface AjazzAk820ProSleepOption {
  readonly id: number;
  readonly name: string;
}

export const AJAZZ_AK820_PRO_SLEEP_TIMERS: readonly AjazzAk820ProSleepOption[] = [
  { id: 0, name: "Never" },
  { id: 1, name: "1 min" },
  { id: 2, name: "5 min" },
  { id: 3, name: "30 min" },
];

export interface AjazzAk820ProLighting {
  effect: number;
  /** Hex colour `#rrggbb`. */
  color: string;
  rainbow: boolean;
  /** 0..5 */
  brightness: number;
  /** 0..5 */
  speed: number;
  /** 0..3 */
  direction: number;
}

export interface AjazzSystemSettings {
  blockWin: boolean;
  blockAltF4: boolean;
  blockAltTab: boolean;
  fnToggle: boolean;
  /** 0 = Never, 1 = 1 min, 2 = 5 min, 3 = 30 min. */
  sleep: number;
  /** Key response / debounce level 1 (fast) .. 5 (slow). */
  response: number;
}

export const AJAZZ_AK820_PRO_DEFAULT_SYSTEM: AjazzSystemSettings = {
  blockWin: false,
  blockAltF4: false,
  blockAltTab: false,
  fnToggle: false,
  sleep: 2,
  response: 2,
};

export type AjazzMacroMode = "once" | "repeat" | "toggle" | "hold" | "step";

export type AjazzMacroEvent =
  | { kind: "keyDown"; code: number }
  | { kind: "keyUp"; code: number }
  | { kind: "delay"; ms: number }
  | { kind: "mouseDown"; button: 1 | 2 | 4 }
  | { kind: "mouseUp"; button: 1 | 2 | 4 };

export interface AjazzMacroDef {
  id: number;
  name: string;
  mode: AjazzMacroMode;
  repeatCount: number;
  events: readonly AjazzMacroEvent[];
}

export type AjazzKeyBinding =
  | { kind: "default" }
  | { kind: "key"; mods: number; code: number }
  | { kind: "consumer"; usage: number }
  | { kind: "mouse"; button: 1 | 2 | 4 }
  | { kind: "macro"; macroId: number; mode: AjazzMacroMode; count: number };

export interface AjazzScreenFrame {
  /** 128×128 RGB565 little-endian bytes (32768 bytes). */
  rgb565: Uint8Array;
  /** Frame duration in ms (0 for still image). */
  durationMs: number;
}

export interface AjazzAk820ProState {
  transport: AjazzAk820ProTransport;
  lighting: AjazzAk820ProLighting;
  /** Map of `lightIndex` -> `#rrggbb` for Custom (0x80) per-key RGB mode. */
  perKeyColors: Record<number, string>;
  /** Normal-layer overrides keyed by `keyIndex`. */
  keymapNormal: Record<number, AjazzKeyBinding>;
  /** Fn-layer overrides keyed by `keyIndex`. */
  keymapFn: Record<number, AjazzKeyBinding>;
  /** Onboard macro definitions (index 0..99). */
  macros: AjazzMacroDef[];
  /** Auto-sleep timer enum 0..3 (Never, 1 min, 5 min, 30 min). */
  sleepTimer: number;
  /** System settings (Win lock, Alt+F4, Alt+Tab, Fn toggle, sleep, response). */
  system: AjazzSystemSettings;
  /** Battery percentage (1..100) reported by 2.4 GHz dongle ping, or null. */
  batteryPercent: number | null;
  /** True when firmware cannot read back lighting/sleep (values reflect last applied state). */
  writeOnly: boolean;
}

export const AJAZZ_AK820_PRO_DEFAULT_LIGHTING: AjazzAk820ProLighting = {
  effect: 0x0b, // Rolling
  color: "#ff0000",
  rainbow: true,
  brightness: 5,
  speed: 3,
  direction: 0,
};

export const AJAZZ_LEGACY_CMD = {
  BEGIN: 0x18,
  COMMIT: 0x02,
  SAVE: 0xf0,
  KEYMAP: 0x11,
  LIGHTING: 0x13,
  MACRO_WRITE: 0x15,
  SLEEP: 0x17,
  MACRO_ERASE: 0x19,
  PER_KEY_RGB: 0x23,
  KEYMAP_FN: 0x27,
  CLOCK: 0x28,
  SCREEN: 0x72,
} as const;

export const AJAZZ_VENDOR_CMD = {
  MAGIC_OUT: 0xaa,
  MAGIC_IN: 0x55,
  SET_LED_EFFECT: 0x23,
} as const;

export const AJAZZ_WIRELESS_CMD = {
  GET_DEVICE_INFO: 0x02,
  SET_LED_EFFECT: 0x05,
  SET_SLEEP: 0x07,
  MACROS: 0x09,
  SYNC_TIME: 0x0c,
  KEYMAP: 0x10,
  KEYMAP_FN: 0x12,
  PING: 0x20,
} as const;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function ajazzParseHexColor(hex: string): [number, number, number] {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [255, 255, 255];
  const value = Number.parseInt(match[1]!, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

// ── Legacy wired 0xFF13 feature-report builders (64 bytes) ────────────────

function legacyPacket(): Uint8Array<ArrayBuffer> {
  return new Uint8Array(AJAZZ_AK820_PRO_LEGACY_PACKET_LENGTH);
}

export function ajazzLegacyBeginPacket(count = 1): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = AJAZZ_LEGACY_CMD.BEGIN;
  p[8] = count & 0xff;
  return p;
}

export function ajazzLegacyCommitPacket(): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = AJAZZ_LEGACY_CMD.COMMIT;
  return p;
}

export function ajazzLegacySavePacket(): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = AJAZZ_LEGACY_CMD.SAVE;
  return p;
}

export function ajazzLegacyLightingCmdPacket(): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = AJAZZ_LEGACY_CMD.LIGHTING;
  p[8] = 0x01;
  return p;
}

export function ajazzLegacyLightingDataPacket(lighting: AjazzAk820ProLighting): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  const [r, g, b] = ajazzParseHexColor(lighting.color);
  p[0] = lighting.effect & 0xff;
  p[1] = r;
  p[2] = g;
  p[3] = b;
  p[8] = lighting.rainbow ? 1 : 0;
  p[9] = clamp(lighting.brightness, AJAZZ_AK820_PRO_BRIGHTNESS_MIN, AJAZZ_AK820_PRO_BRIGHTNESS_MAX);
  p[10] = clamp(lighting.speed, AJAZZ_AK820_PRO_SPEED_MIN, AJAZZ_AK820_PRO_SPEED_MAX);
  p[11] = clamp(lighting.direction, 0, 3);
  p[14] = 0xaa;
  p[15] = 0x55;
  return p;
}

export function ajazzLegacyClockCmdPacket(): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = AJAZZ_LEGACY_CMD.CLOCK;
  p[8] = 0x01;
  return p;
}

export function ajazzLegacyClockDataPacket(date: Date = new Date()): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x00;
  p[1] = 0x01;
  p[2] = 0x5a;
  p[3] = (date.getFullYear() - 2000) & 0xff;
  p[4] = (date.getMonth() + 1) & 0xff;
  p[5] = date.getDate() & 0xff;
  p[6] = date.getHours() & 0xff;
  p[7] = date.getMinutes() & 0xff;
  p[8] = date.getSeconds() & 0xff;
  p[9] = 0x00;
  p[10] = 0x04;
  p[62] = 0xaa;
  p[63] = 0x55;
  return p;
}

export function ajazzLegacySleepCmdPacket(): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = AJAZZ_LEGACY_CMD.SLEEP;
  p[2] = 0x01;
  p[8] = 0x01;
  return p;
}

// ── Vendor wired 0xFF68 output-report builders (64 bytes, 0xAA magic) ─────

export function ajazzVendorLightingPayload(lighting: AjazzAk820ProLighting): Uint8Array<ArrayBuffer> {
  const p = new Uint8Array(16);
  const [r, g, b] = ajazzParseHexColor(lighting.color);
  p[0] = lighting.effect & 0xff;
  p[1] = r;
  p[2] = g;
  p[3] = b;
  p[4] = 0xff;
  p[8] = lighting.rainbow ? 1 : 0;
  p[9] = clamp(lighting.brightness, 0, 5) + 1; // 1..6 on vendor 0xAA protocol
  p[10] = clamp(lighting.speed, 0, 5) + 1;
  p[11] = clamp(lighting.direction, 0, 3);
  p[14] = 0xaa;
  p[15] = 0x55;
  return p;
}

export function ajazzVendorFrame(
  cmd: number,
  payload: Uint8Array,
  reportLength = AJAZZ_AK820_PRO_VENDOR_PACKET_LENGTH,
): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(reportLength);
  frame[0] = AJAZZ_VENDOR_CMD.MAGIC_OUT;
  frame[1] = cmd & 0xff;
  frame[2] = payload.length & 0xff;
  frame[6] = 1; // last packet
  frame.set(payload.subarray(0, Math.max(0, reportLength - 8)), 8);
  return frame;
}

// ── 2.4 GHz dongle 0xFF60 output/input-report builders (32 bytes) ─────────

export function ajazzWirelessChecksum(frame: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < frame.length - 1; i += 1) sum += frame[i] ?? 0;
  return sum & 0xff;
}

export function ajazzWirelessFrame(
  cmd: number,
  payload: Uint8Array = new Uint8Array(0),
  addr = 0,
  reportLength = AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH,
): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(reportLength);
  const maxPayload = Math.max(0, reportLength - 4);
  frame[0] = cmd & 0xff;
  frame[1] = Math.min(payload.length, maxPayload) & 0xff;
  frame[2] = addr & 0xff;
  frame.set(payload.subarray(0, maxPayload), 3);
  frame[reportLength - 1] = ajazzWirelessChecksum(frame);
  return frame;
}

export function ajazzWirelessLightingPayload(lighting: AjazzAk820ProLighting): Uint8Array<ArrayBuffer> {
  const p = new Uint8Array(16);
  const [r, g, b] = ajazzParseHexColor(lighting.color);
  p[0] = lighting.effect & 0xff;
  p[1] = r;
  p[2] = g;
  p[3] = b;
  p[8] = lighting.rainbow ? 1 : 0;
  p[9] = clamp(lighting.brightness, AJAZZ_AK820_PRO_BRIGHTNESS_MIN, AJAZZ_AK820_PRO_BRIGHTNESS_MAX);
  p[10] = clamp(lighting.speed, AJAZZ_AK820_PRO_SPEED_MIN, AJAZZ_AK820_PRO_SPEED_MAX);
  p[11] = clamp(lighting.direction, 0, 3);
  p[14] = 0xaa;
  p[15] = 0x55;
  return p;
}

export function ajazzWirelessClockPayload(date: Date = new Date()): Uint8Array<ArrayBuffer> {
  const p = new Uint8Array(16);
  p[0] = 0x00;
  p[1] = 0x01;
  p[2] = 0x5a;
  p[3] = (date.getFullYear() - 2000) & 0xff;
  p[4] = (date.getMonth() + 1) & 0xff;
  p[5] = date.getDate() & 0xff;
  p[6] = date.getHours() & 0xff;
  p[7] = date.getMinutes() & 0xff;
  p[8] = date.getSeconds() & 0xff;
  p[10] = (((date.getDay() + 6) % 7) + 1) & 0xff;
  p[14] = 0xaa;
  p[15] = 0x55;
  return p;
}

export function isAjazzWirelessEcho(data: Uint8Array, frame: Uint8Array): boolean {
  return data.length >= 3 && data[0] === frame[0] && data[1] === frame[1] && data[2] === frame[2];
}

export function ajazzSum16(data: Uint8Array): number {
  let sum = 0;
  for (const byte of data) sum = (sum + byte) & 0xffff;
  return sum;
}

export function isAjazzWirelessReply(data: Uint8Array, cmd: number): boolean {
  return data.length >= 4
    && data[0] === (cmd & 0xff)
    && data[data.length - 1] === ajazzWirelessChecksum(data);
}

export function parseAjazzWirelessBattery(data: Uint8Array): number | null {
  if (!isAjazzWirelessReply(data, AJAZZ_WIRELESS_CMD.PING)) return null;
  const pct = data[3] ?? 0;
  return pct >= 1 && pct <= 100 ? pct : null;
}

// ── Extended protocol: per-key RGB, screen, keymap, macros, system ────────

export const AJAZZ_TABLE_LENGTH = 576; // 144 slots × 4 bytes (9 × 64-byte packets)
export const AJAZZ_SCREEN_SIZE = 128;
export const AJAZZ_SCREEN_HEADER = 256;
export const AJAZZ_SCREEN_FRAME_BYTES = AJAZZ_SCREEN_SIZE * AJAZZ_SCREEN_SIZE * 2;
export const AJAZZ_SCREEN_BLOCK_BYTES = 4096;
export const AJAZZ_SCREEN_MAX_FRAMES = 140;
export const AJAZZ_MACRO_BLOCK_MAX = 0x0e00; // 3584 bytes
const AJAZZ_MACRO_DATA_START = 400; // 100 × 4-byte offset index

export function ajazzLegacyControlPacket(command: number, arg = 0, count = 0): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[0] = 0x04;
  p[1] = command & 0xff;
  p[2] = arg & 0xff;
  p[8] = count & 0xff;
  p[9] = (count >> 8) & 0xff;
  return p;
}

export function ajazzSplitPackets(data: Uint8Array, packetSize = AJAZZ_AK820_PRO_LEGACY_PACKET_LENGTH): Uint8Array<ArrayBuffer>[] {
  const out: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0; offset < data.length; offset += packetSize) {
    const p = new Uint8Array(packetSize);
    p.set(data.subarray(offset, Math.min(data.length, offset + packetSize)));
    out.push(p);
  }
  return out;
}

export function ajazzWirelessFrames(
  cmd: number,
  data: Uint8Array,
  lastLenOverride?: number,
): Uint8Array<ArrayBuffer>[] {
  const chunkSize = 28;
  const frames: Uint8Array<ArrayBuffer>[] = [];
  const totalChunks = Math.max(1, Math.ceil(data.length / chunkSize));
  for (let i = 0; i < totalChunks; i += 1) {
    const slice = data.subarray(i * chunkSize, Math.min(data.length, (i + 1) * chunkSize));
    const frame = new Uint8Array(AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH);
    frame[0] = cmd & 0xff;
    frame[1] = (i === totalChunks - 1 && lastLenOverride !== undefined ? lastLenOverride : slice.length) & 0xff;
    frame[2] = i & 0xff;
    frame.set(slice, 3);
    frame[AJAZZ_AK820_PRO_WIRELESS_PACKET_LENGTH - 1] = ajazzWirelessChecksum(frame);
    frames.push(frame);
  }
  return frames;
}

export function ajazzSystemDataPacket(settings: AjazzSystemSettings): Uint8Array<ArrayBuffer> {
  const p = legacyPacket();
  p[1] = 0x01;
  p[2] = settings.blockWin ? 1 : 0;
  p[3] = settings.blockAltF4 ? 1 : 0;
  p[4] = settings.blockAltTab ? 1 : 0;
  p[5] = settings.fnToggle ? 1 : 0;
  p[6] = clamp(settings.sleep, 0, 3);
  p[8] = clamp(settings.response, 1, 5);
  p[62] = 0xaa;
  p[63] = 0x55;
  return p;
}

export function ajazzWirelessSystemPayload(settings: AjazzSystemSettings): Uint8Array<ArrayBuffer> {
  const wired = ajazzSystemDataPacket(settings);
  const p = new Uint8Array(16);
  p.set(wired.subarray(0, 14), 0);
  p[14] = 0xaa;
  p[15] = 0x55;
  return p;
}

/** 576-byte per-key color table: `[lightIndex, R, G, B]` at `slot * 4`, ending with `AA 55`. */
export function ajazzColorTable(colors: Readonly<Record<number, string>>): Uint8Array<ArrayBuffer> {
  const table = new Uint8Array(AJAZZ_TABLE_LENGTH);
  for (const [slotStr, hex] of Object.entries(colors)) {
    const slot = Number(slotStr);
    if (!Number.isInteger(slot) || slot < 0 || slot * 4 + 4 > AJAZZ_TABLE_LENGTH - 2) continue;
    const [r, g, b] = ajazzParseHexColor(hex);
    const offset = slot * 4;
    table[offset] = slot & 0xff;
    table[offset + 1] = r;
    table[offset + 2] = g;
    table[offset + 3] = b;
  }
  table[AJAZZ_TABLE_LENGTH - 2] = 0xaa;
  table[AJAZZ_TABLE_LENGTH - 1] = 0x55;
  return table;
}

/** Convert 128×128 RGBA pixels (flattened onto black) to 32768-byte RGB565 little-endian. */
export function ajazzRgbaToRgb565(rgba: Uint8Array): Uint8Array<ArrayBuffer> {
  const pixelCount = AJAZZ_SCREEN_SIZE * AJAZZ_SCREEN_SIZE;
  const out = new Uint8Array(pixelCount * 2);
  for (let i = 0; i < pixelCount; i += 1) {
    const a = rgba[i * 4 + 3] ?? 255;
    const r = Math.floor(((rgba[i * 4] ?? 0) * a) / 255);
    const g = Math.floor(((rgba[i * 4 + 1] ?? 0) * a) / 255);
    const b = Math.floor(((rgba[i * 4 + 2] ?? 0) * a) / 255);
    const v = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
    out[i * 2] = v & 0xff;
    out[i * 2 + 1] = (v >> 8) & 0xff;
  }
  return out;
}

/** Build 4096-byte TFT screen upload blocks (256-byte header + RGB565 LE frames, 0xFF-padded). */
export function ajazzScreenBlocks(frames: readonly AjazzScreenFrame[]): Uint8Array<ArrayBuffer>[] {
  const limited = frames.slice(0, AJAZZ_SCREEN_MAX_FRAMES);
  if (limited.length === 0) throw new RangeError("At least one screen frame is required.");
  const rawLen = AJAZZ_SCREEN_HEADER + limited.length * AJAZZ_SCREEN_FRAME_BYTES;
  const blockCount = Math.ceil(rawLen / AJAZZ_SCREEN_BLOCK_BYTES);
  const blob = new Uint8Array(blockCount * AJAZZ_SCREEN_BLOCK_BYTES);
  blob.fill(0xff);
  blob[0] = limited.length & 0xff;
  for (let i = 0; i < limited.length; i += 1) {
    const durationUnits = clamp(Math.floor(limited[i]!.durationMs / 2), 1, 255);
    blob[1 + i] = durationUnits;
  }
  let pos = AJAZZ_SCREEN_HEADER;
  for (const frame of limited) {
    blob.set(frame.rgb565.subarray(0, AJAZZ_SCREEN_FRAME_BYTES), pos);
    pos += AJAZZ_SCREEN_FRAME_BYTES;
  }
  const blocks: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < blockCount; i += 1) {
    blocks.push(blob.slice(i * AJAZZ_SCREEN_BLOCK_BYTES, (i + 1) * AJAZZ_SCREEN_BLOCK_BYTES));
  }
  return blocks;
}

const MACRO_MODE_CODE: Record<AjazzMacroMode, number> = {
  once: 0,
  repeat: 1,
  toggle: 2,
  hold: 3,
  step: 4,
};

export function ajazzEncodeKeyBinding(binding: AjazzKeyBinding): [number, number, number, number] {
  switch (binding.kind) {
    case "default":
      return [0, 0, 0, 0];
    case "key":
      return [0x02, binding.mods & 0xff, binding.code & 0xff, 0x00];
    case "consumer":
      return [0x03, binding.usage & 0xff, (binding.usage >> 8) & 0xff, 0x00];
    case "mouse":
      return [0x01, 0x01, binding.button & 0xff, 0x00];
    case "macro":
      return [0x06, binding.macroId & 0xff, MACRO_MODE_CODE[binding.mode], clamp(binding.count, 1, 253)];
  }
}

/** 576-byte keymap table for Normal or Fn layer. */
export function ajazzKeyTable(bindings: Readonly<Record<number, AjazzKeyBinding>>): Uint8Array<ArrayBuffer> {
  const table = new Uint8Array(AJAZZ_TABLE_LENGTH);
  for (const [slotStr, binding] of Object.entries(bindings)) {
    const slot = Number(slotStr);
    if (!Number.isInteger(slot) || slot < 0 || slot * 4 + 4 > AJAZZ_TABLE_LENGTH - 2) continue;
    const encoded = ajazzEncodeKeyBinding(binding);
    table.set(encoded, slot * 4);
  }
  table[AJAZZ_TABLE_LENGTH - 2] = 0xaa;
  table[AJAZZ_TABLE_LENGTH - 1] = 0x55;
  return table;
}

function encodeMacroEvent(ev: AjazzMacroEvent): [number, number, number, number] {
  switch (ev.kind) {
    case "keyDown":
      return [0, 0, ev.code & 0xff, 0xb0];
    case "keyUp":
      return [0, 0, ev.code & 0xff, 0x30];
    case "delay": {
      const ms = clamp(ev.ms, 1, 65535);
      return [ms & 0xff, (ms >> 8) & 0xff, 0, 0x50];
    }
    case "mouseDown":
      return [0, 0, ev.button & 0xff, 0x90];
    case "mouseUp":
      return [0, 0, ev.button & 0xff, 0x10];
  }
}

export function ajazzMacroDataLength(macros: readonly AjazzMacroDef[]): number {
  return macros.reduce((pos, macro) => pos + 8 + 4 * macro.events.length, AJAZZ_MACRO_DATA_START);
}

/**
 * Encode up to 100 macros into the JM/Sonix storage block (max 3584 bytes),
 * padded to a multiple of `unit` (64 wired, 28 over 2.4 GHz), ending with `AA 55`.
 */
export function ajazzEncodeMacroBlock(macros: readonly AjazzMacroDef[], unit: 64 | 28): Uint8Array<ArrayBuffer> {
  if (macros.length > 100) throw new RangeError("AJAZZ AK820 Pro supports at most 100 macros.");
  const seen = new Set<number>();
  for (const { id } of macros) {
    if (!Number.isInteger(id) || id < 0 || id > 99) throw new RangeError(`AJAZZ AK820 Pro macro id ${id} must be 0..99.`);
    if (seen.has(id)) throw new RangeError(`AJAZZ AK820 Pro macro id ${id} is used twice.`);
    seen.add(id);
  }
  const buf = new Uint8Array(AJAZZ_MACRO_BLOCK_MAX);
  let pos = AJAZZ_MACRO_DATA_START;
  for (const macro of macros) {
    const bodyLen = 8 + 4 * macro.events.length;
    if (pos + bodyLen > AJAZZ_MACRO_BLOCK_MAX - 2) {
      throw new RangeError("Macros exceed the 3584-byte onboard macro memory limit.");
    }
    buf[macro.id * 4] = pos & 0xff;
    buf[macro.id * 4 + 1] = (pos >> 8) & 0xff;
    buf[pos] = macro.events.length & 0xff;
    buf[pos + 1] = (macro.events.length >> 8) & 0xff;
    for (let j = 0; j < macro.events.length; j += 1) {
      buf.set(encodeMacroEvent(macro.events[j]!), pos + 8 + j * 4);
    }
    pos += bodyLen;
  }
  const units = Math.floor(pos / unit) + (pos % unit === 0 ? 1 : 2);
  const len = units * unit;
  if (len > AJAZZ_MACRO_BLOCK_MAX) {
    throw new RangeError("Padded macro block exceeds 3584 bytes.");
  }
  const out = buf.slice(0, len);
  out[len - 2] = 0xaa;
  out[len - 1] = 0x55;
  return out;
}

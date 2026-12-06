import { REDRAGON_K721WRB_LAYOUT } from "./layout.ts";
import type { M484Identity } from "./identity.ts";
import { M484_MATRIX_COLUMNS, M484_MATRIX_ROWS, m484MatrixAddress } from "./matrix.ts";
import { identifyM484Model } from "./models.ts";
import { encodeM484Request, M484_COMMAND } from "./packets.ts";

export type M484KeymapLayer = "base" | "fn";
export const M484_KEYMAP_RECORD_SIZE = 4;
export const M484_KEYMAP_PLANE_SIZE = M484_MATRIX_ROWS * M484_MATRIX_COLUMNS * M484_KEYMAP_RECORD_SIZE;
export const M484_KEYMAP_PAGE_SIZE = 56;
export const M484_KEYMAP_PAGE_COUNT = Math.ceil(M484_KEYMAP_PLANE_SIZE / M484_KEYMAP_PAGE_SIZE);

/** The six compiler-provided actions in sparse slots following the knob geometry. */
export const K721WRB_ROTARY_ACTIONS = [
  { index: 16, mode: "media", action: "press", tag: 0x07, code: 0x12 },
  { index: 17, mode: "media", action: "counterclockwise", tag: 0x07, code: 0x11 },
  { index: 18, mode: "media", action: "clockwise", tag: 0x07, code: 0x10 },
  { index: 19, mode: "lighting", action: "press", tag: 0x02, code: 0x02 },
  { index: 20, mode: "lighting", action: "counterclockwise", tag: 0x03, code: 0x01 },
  { index: 21, mode: "lighting", action: "clockwise", tag: 0x03, code: 0x00 },
] as const;

const fnKey = 121;
const populatedBase = [
  ...REDRAGON_K721WRB_LAYOUT.keys.filter(key => key.shape === "key").map(key => key.index),
  ...K721WRB_ROTARY_ACTIONS.map(key => key.index),
];

export function isM484KeymapReferenceBuild(identity: M484Identity): boolean {
  return identifyM484Model(identity)?.writeFirmware === identity.firmware
    && identity.build === "Aug 19 2024 13:42:28";
}

/**
 * Explicit base template derived from the exact layout and the vendor's rotary records.
 * The reference firmware's onboard Fn records have not been established.
 */
export function m484FactoryKeymap(identity: M484Identity) {
  if (!isM484KeymapReferenceBuild(identity)) return undefined;
  const base = new Uint8Array(M484_KEYMAP_PLANE_SIZE);
  for (const key of REDRAGON_K721WRB_LAYOUT.keys) {
    if (key.factoryUsage !== null) base[key.index * M484_KEYMAP_RECORD_SIZE + 1] = key.factoryUsage;
  }
  base.set([0x01, 0, 0, 0], fnKey * M484_KEYMAP_RECORD_SIZE);
  for (const { index, tag, code } of K721WRB_ROTARY_ACTIONS) {
    base.set([tag, code, 0, 0], index * M484_KEYMAP_RECORD_SIZE);
  }
  return { source: "factory" as const, base };
}

export type M484OrdinaryAction =
  | { kind: "keyboard"; usage: number }
  | { kind: "media"; code: number }
  | { kind: "combination"; modifier: number; usage: number }
  | { kind: "mouse"; button: 1 | 2 | 4 | 8 | 16 }
  | { kind: "wheel"; direction: 1 | -1 };

export function encodeM484OrdinaryBinding(action: M484OrdinaryAction): Uint8Array<ArrayBuffer> {
  switch (action.kind) {
    case "keyboard": {
      const { usage } = action;
      if (Number.isInteger(usage) && ((usage >= 4 && usage <= 0xa4) || (usage >= 0xe0 && usage <= 0xe7))) {
        return Uint8Array.of(0, usage, 0, 0);
      }
      break;
    }
    case "combination": {
      const { modifier, usage } = action;
      if (Number.isInteger(modifier) && modifier >= 0xe0 && modifier <= 0xe7
        && Number.isInteger(usage) && usage >= 4 && usage <= 0xa4) {
        return Uint8Array.of(0x13, modifier, usage, 0);
      }
      break;
    }
    case "media":
      if (Number.isInteger(action.code) && action.code > 0 && action.code <= 0xff) {
        return Uint8Array.of(0x07, action.code, 0, 0);
      }
      break;
    case "mouse":
      if ([1, 2, 4, 8, 16].includes(action.button)) return Uint8Array.of(0x12, 0, action.button, 0);
      break;
    case "wheel":
      if (action.direction === 1 || action.direction === -1) return Uint8Array.of(0x12, 1, action.direction === 1 ? 1 : 0xff, 0);
      break;
  }
  throw new RangeError("Invalid M484 ordinary assignment.");
}

export function m484KeymapBinding(plane: Uint8Array, index: number): Uint8Array<ArrayBuffer> {
  m484MatrixAddress(index);
  if (plane.length !== M484_KEYMAP_PLANE_SIZE) throw new RangeError("Incomplete M484 keymap plane.");
  const offset = index * M484_KEYMAP_RECORD_SIZE;
  return Uint8Array.from(plane.subarray(offset, offset + M484_KEYMAP_RECORD_SIZE));
}

export function withM484KeymapBinding(plane: Uint8Array, index: number, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  m484KeymapBinding(plane, index);
  if (bytes.length !== M484_KEYMAP_RECORD_SIZE) throw new RangeError("Incomplete M484 binding.");
  const next = Uint8Array.from(plane);
  next.set(bytes, index * M484_KEYMAP_RECORD_SIZE);
  return next;
}

/** Build a single page from complete caller-supplied bytes. The base guard rejects vendor Default pages. */
export function encodeM484KeymapPage(layer: M484KeymapLayer, page: number, plane: Uint8Array): Uint8Array<ArrayBuffer> {
  if ((layer !== "base" && layer !== "fn") || plane.length !== M484_KEYMAP_PLANE_SIZE
    || !Number.isInteger(page) || page < 0 || page >= M484_KEYMAP_PAGE_COUNT) {
    throw new RangeError("Invalid M484 keymap page address or incomplete plane.");
  }
  const start = page * M484_KEYMAP_PAGE_SIZE;
  const body = plane.subarray(start, start + M484_KEYMAP_PAGE_SIZE);
  if (layer === "base") {
    for (const index of populatedBase) {
      const offset = index * M484_KEYMAP_RECORD_SIZE - start;
      if (offset >= 0 && offset < body.length && body.subarray(offset, offset + M484_KEYMAP_RECORD_SIZE).every(byte => byte === 0)) {
        throw new Error(`Missing explicit M484 base binding at slot ${index}.`);
      }
    }
  }
  return encodeM484Request([M484_COMMAND.keymap, layer === "base" ? 0 : 2, page >> 8, page & 0xff, body.length, ...body]);
}

export type M484KeymapPages = Readonly<Record<M484KeymapLayer, Uint8Array>>;

/** Plan changed pages only, with a matching recovery report for each page. */
export function planM484KeymapPages(before: M484KeymapPages, after: M484KeymapPages, fnProtected: readonly number[]) {
  if ([before.base, before.fn, after.base, after.fn].some(plane => plane.length !== M484_KEYMAP_PLANE_SIZE)) {
    throw new RangeError("Incomplete M484 keymap plane.");
  }
  const changes = [];
  for (const layer of ["base", "fn"] as const) {
    for (let page = 0; page < M484_KEYMAP_PAGE_COUNT; page++) {
      const start = page * M484_KEYMAP_PAGE_SIZE;
      if (before[layer].subarray(start, start + M484_KEYMAP_PAGE_SIZE).every((byte, i) => byte === after[layer][start + i])) continue;
      if (layer === "fn" && fnProtected.some(index => {
        const offset = index * M484_KEYMAP_RECORD_SIZE;
        return offset >= start && offset < start + M484_KEYMAP_PAGE_SIZE
          && m484KeymapBinding(before.fn, index).some((byte, i) => byte !== after.fn[offset + i]);
      })) throw new Error("The requested M484 Fn page changes a protected binding.");
      changes.push({ layer, page, apply: encodeM484KeymapPage(layer, page, after[layer]), restore: encodeM484KeymapPage(layer, page, before[layer]) });
    }
  }
  return changes;
}

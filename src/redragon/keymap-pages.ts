import { K721WRB_ROTARY_ACTIONS, REDRAGON_K721WRB_LAYOUT, type M484Layout, type M484RotaryAction } from "./layout.ts";
import type { M484Identity } from "./identity.ts";
import { M484_MATRIX_COLUMNS, M484_MATRIX_ROWS, m484MatrixAddress } from "./matrix.ts";
import { canUseM484, identifyM484Model } from "./models.ts";
import { encodeM484Request, M484_COMMAND } from "./packets.ts";

export type M484KeymapLayer = "base" | "fn";
export const M484_KEYMAP_RECORD_SIZE = 4;
export const M484_KEYMAP_PLANE_SIZE = M484_MATRIX_ROWS * M484_MATRIX_COLUMNS * M484_KEYMAP_RECORD_SIZE;
export const M484_KEYMAP_PAGE_SIZE = 56;
export const M484_KEYMAP_PAGE_COUNT = Math.ceil(M484_KEYMAP_PLANE_SIZE / M484_KEYMAP_PAGE_SIZE);

export { K721WRB_ROTARY_ACTIONS };

/** What a model's keymap is built from: its switch layout and its knob records. */
export type M484KeymapGeometry = Readonly<{ layout: M484Layout; rotaryActions: readonly M484RotaryAction[] }>;

const K721WRB_GEOMETRY: M484KeymapGeometry = { layout: REDRAGON_K721WRB_LAYOUT, rotaryActions: K721WRB_ROTARY_ACTIONS };
const fnKey = 121;

/**
 * Slots of one model's keymap: base positions open to editing (physical keys
 * and media knob actions), physical keys with their factory usage, and base
 * positions that must carry a binding in every upload.
 */
export function m484KeymapSlots(geometry: M484KeymapGeometry): {
  editable: ReadonlySet<number>; physical: ReadonlyMap<number, number>; populatedBase: readonly number[];
} {
  const { layout, rotaryActions } = geometry;
  return {
    editable: new Set([
      ...layout.keys.filter(key => key.factoryUsage !== null).map(key => key.index),
      ...rotaryActions.filter(key => key.mode === "media").map(key => key.index),
    ]),
    physical: new Map(layout.keys.flatMap(key => key.factoryUsage === null ? [] : [[key.index, key.factoryUsage] as const])),
    populatedBase: [
      ...layout.keys.filter(key => key.shape === "key").map(key => key.index),
      ...rotaryActions.map(key => key.index),
    ],
  };
}

/** The factory base plane of a model: each key's usage, the Fn record and the knob records. */
export function m484FactoryBase(geometry: M484KeymapGeometry): Uint8Array<ArrayBuffer> {
  const base = new Uint8Array(M484_KEYMAP_PLANE_SIZE);
  for (const key of geometry.layout.keys) {
    if (key.factoryUsage !== null) base[key.index * M484_KEYMAP_RECORD_SIZE + 1] = key.factoryUsage;
  }
  base.set([0x01, 0, 0, 0], fnKey * M484_KEYMAP_RECORD_SIZE);
  for (const { index, tag, code } of geometry.rotaryActions) {
    base.set([tag, code, 0, 0], index * M484_KEYMAP_RECORD_SIZE);
  }
  return base;
}

export function isM484KeymapReferenceBuild(identity: M484Identity): boolean {
  return canUseM484(identity, "keymap");
}

/**
 * Explicit base template derived from the exact layout and the vendor's rotary records.
 * The reference firmware's onboard Fn records have not been established.
 */
export function m484FactoryKeymap(identity: M484Identity) {
  if (!isM484KeymapReferenceBuild(identity)) return undefined;
  return { source: "factory" as const, base: m484FactoryBase(identifyM484Model(identity)!) };
}

export type M484OrdinaryAction =
  | { kind: "disabled" }
  | { kind: "keyboard"; usage: number }
  | { kind: "media"; code: number }
  | { kind: "combination"; modifier: number; usage: number }
  | { kind: "mouse"; button: 1 | 2 | 4 | 8 | 16 }
  | { kind: "wheel"; direction: 1 | -1 };

export function encodeM484OrdinaryBinding(action: M484OrdinaryAction): Uint8Array<ArrayBuffer> {
  switch (action.kind) {
    case "disabled": return new Uint8Array(4);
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

/** Build a single page. Zero base bindings require explicit disabled physical-key indices. */
export function encodeM484KeymapPage(layer: M484KeymapLayer, page: number, plane: Uint8Array,
  disabledBase: readonly number[] = [], geometry: M484KeymapGeometry = K721WRB_GEOMETRY): Uint8Array<ArrayBuffer> {
  if ((layer !== "base" && layer !== "fn") || plane.length !== M484_KEYMAP_PLANE_SIZE
    || !Number.isInteger(page) || page < 0 || page >= M484_KEYMAP_PAGE_COUNT) {
    throw new RangeError("Invalid M484 keymap page address or incomplete plane.");
  }
  const start = page * M484_KEYMAP_PAGE_SIZE;
  const body = plane.subarray(start, start + M484_KEYMAP_PAGE_SIZE);
  if (layer === "base") {
    const { populatedBase } = m484KeymapSlots(geometry);
    const disabled = new Set(disabledBase);
    for (const index of disabled) {
      if (!geometry.layout.keys.some(key => key.index === index && key.factoryUsage !== null)
        || m484KeymapBinding(plane, index).some(Boolean)) throw new Error("Invalid explicit M484 disabled base binding.");
    }
    for (const index of populatedBase) {
      const offset = index * M484_KEYMAP_RECORD_SIZE - start;
      if (!disabled.has(index) && offset >= 0 && offset < body.length && body.subarray(offset, offset + M484_KEYMAP_RECORD_SIZE).every(byte => byte === 0)) {
        throw new Error(`Missing explicit M484 base binding at slot ${index}.`);
      }
    }
  }
  return encodeM484Request([M484_COMMAND.keymap, layer === "base" ? 0 : 2, page >> 8, page & 0xff, body.length, ...body]);
}

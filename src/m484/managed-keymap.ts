import type { M484Identity } from "./identity.ts";
import {
  encodeM484KeymapPage, encodeM484OrdinaryBinding, m484FactoryKeymap, m484KeymapBinding,
  K721WRB_ROTARY_ACTIONS, M484_KEYMAP_PAGE_COUNT, M484_KEYMAP_PLANE_SIZE,
} from "./keymap-pages.ts";
import { REDRAGON_K721WRB_LAYOUT } from "./layout.ts";
import { encodeM484MacroSlot } from "./macro.ts";
import { M484_ADVANCED_RECORD_SIZE, M484_ADVANCED_SLOT_COUNT } from "./advanced-record.ts";
import { encodeM484Request, M484_COMMAND } from "./packets.ts";

const FORMAT = "openmouse-m484-managed-keymap-v1";
const fields = ["board", "hardwareCode", "deviceClass", "makerCode", "product", "firmware", "build"] as const;
const editable = new Set([
  ...REDRAGON_K721WRB_LAYOUT.keys.filter(key => key.factoryUsage !== null).map(key => key.index),
  ...K721WRB_ROTARY_ACTIONS.filter(key => key.mode === "media").map(key => key.index),
]);
const equal = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.from(a).every((byte, i) => byte === b[i]);

/** Complete host-authored image, never an onboard read-back. JSON-safe for recovery files. */
export interface M484ManagedKeymap {
  format: typeof FORMAT;
  source: "host-managed";
  identity: M484Identity;
  base: readonly number[];
  fn: readonly number[];
  macros: readonly (readonly number[])[];
  advanced: readonly (readonly number[])[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bytes(value: unknown, length: number): number[] {
  if (!Array.isArray(value) || value.length !== length
    || !Array.from(value).every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
    throw new TypeError("Invalid M484 managed image length or byte.");
  }
  return Array.from(value);
}

function bank(value: unknown, count: number, size: number): number[][] {
  if (!Array.isArray(value) || value.length !== count) throw new TypeError("Incomplete M484 bank.");
  return Array.from(value, item => bytes(item, size));
}

function checkOrdinary(binding: Uint8Array): void {
  const [tag, code, extra, flags] = binding;
  let encoded: Uint8Array;
  if (tag === 0) encoded = encodeM484OrdinaryBinding({ kind: "keyboard", usage: code! });
  else if (tag === 7 && code! >= 0x10 && code! <= 0x16) encoded = encodeM484OrdinaryBinding({ kind: "media", code: code! });
  else if (tag === 0x12) encoded = encodeM484OrdinaryBinding({ kind: "mouse", button: extra as 1 | 2 | 4 | 8 | 16 });
  else if (tag === 0x13 && flags === 0) encoded = encodeM484OrdinaryBinding({ kind: "combination", modifier: code!, usage: extra! });
  else throw new Error("Unsupported managed M484 binding.");
  if (!equal(binding, encoded)) throw new Error("Invalid managed M484 binding.");
}

/** First live scope: ordinary base assignments only. Do not silently erase unsupported bank data. */
export function parseM484ManagedKeymap(input: unknown, identity: M484Identity): M484ManagedKeymap {
  const factory = m484FactoryKeymap(identity);
  if (!factory || !record(input) || input.format !== FORMAT || input.source !== "host-managed") {
    throw new Error("Managed M484 keymaps require the exact reference firmware and format.");
  }
  const supplied = input.identity;
  if (!record(supplied) || !fields.every(field => supplied[field] === identity[field])) {
    throw new Error("The managed keymap is for a different M484 identity.");
  }
  const base = bytes(input.base, M484_KEYMAP_PLANE_SIZE);
  const fn = bytes(input.fn, M484_KEYMAP_PLANE_SIZE);
  const macros = bank(input.macros, 10, 256);
  const advanced = bank(input.advanced, M484_ADVANCED_SLOT_COUNT, M484_ADVANCED_RECORD_SIZE);
  if (fn.some(Boolean) || macros.some(slot => slot.some(Boolean)) || advanced.some(slot => slot.some(Boolean))) {
    throw new Error("Nonempty M484 Fn, macro and advanced assignments are not supported by this uploader yet.");
  }
  const plane = Uint8Array.from(base);
  for (let index = 0; index < base.length / 4; index++) {
    const binding = m484KeymapBinding(plane, index);
    if (editable.has(index)) checkOrdinary(binding);
    else if (!equal(binding, m484KeymapBinding(factory.base, index))) throw new Error("A reserved M484 position was changed.");
  }
  return { format: FORMAT, source: "host-managed", identity: { ...identity }, base, fn, macros, advanced };
}

export function createM484ManagedKeymap(identity: M484Identity, base: Uint8Array): M484ManagedKeymap {
  return parseM484ManagedKeymap({
    format: FORMAT, source: "host-managed", identity, base: [...base],
    fn: Array<number>(M484_KEYMAP_PLANE_SIZE).fill(0),
    macros: Array.from({ length: 10 }, () => Array<number>(256).fill(0)),
    advanced: Array.from({ length: M484_ADVANCED_SLOT_COUNT }, () => Array<number>(M484_ADVANCED_RECORD_SIZE).fill(0)),
  }, identity);
}

export function encodeM484ManagedKeymap(input: M484ManagedKeymap, identity: M484Identity): Uint8Array<ArrayBuffer>[] {
  const image = parseM484ManagedKeymap(input, identity);
  const frames: Uint8Array<ArrayBuffer>[] = [];
  for (const layer of ["base", "fn"] as const) {
    const plane = Uint8Array.from(image[layer]);
    for (let page = 0; page < M484_KEYMAP_PAGE_COUNT; page++) frames.push(encodeM484KeymapPage(layer, page, plane));
  }
  image.macros.forEach((slot, index) => frames.push(...encodeM484MacroSlot(index, Uint8Array.from(slot))));
  image.advanced.forEach((slot, index) => frames.push(encodeM484Request([M484_COMMAND.advancedKeys, index, 0, 0, slot.length, ...slot])));
  return frames;
}

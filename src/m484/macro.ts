import { REDRAGON_K721WRB_LAYOUT } from "./layout.ts";
import {
  m484KeymapBinding, M484_KEYMAP_PLANE_SIZE, M484_KEYMAP_RECORD_SIZE, planM484KeymapPages, withM484KeymapBinding,
  type M484KeymapLayer, type M484KeymapPages,
} from "./keymap-pages.ts";
import { encodeM484Request, M484_COMMAND } from "./packets.ts";

const macroBindingTag = 0x10;
const macroSlotCount = 10;
const macroSlotSize = 256;
const macroPageSize = 58;

type MacroSnapshot = M484KeymapPages & {
  fnProtected: readonly number[];
  macros: readonly Uint8Array[];
};
type RestorePoint = {
  layer: M484KeymapLayer;
  index: number;
  slot: number;
  original: Uint8Array;
  binding: Uint8Array;
  record: Uint8Array;
};

function isEmpty(bytes: Uint8Array): boolean { return bytes.every(byte => byte === 0); }
function equal(a: Uint8Array, b: Uint8Array): boolean { return a.length === b.length && a.every((byte, i) => byte === b[i]); }

function requireComplete(snapshot: MacroSnapshot): void {
  if (snapshot.base.length !== M484_KEYMAP_PLANE_SIZE || snapshot.fn.length !== M484_KEYMAP_PLANE_SIZE
    || snapshot.macros.length !== macroSlotCount || snapshot.macros.some(record => record.length !== macroSlotSize)) {
    throw new Error("Complete M484 maps and macro bank are required.");
  }
}

function usedSlots({ base, fn }: M484KeymapPages): Set<number> {
  const slots = new Set<number>();
  for (const plane of [base, fn]) {
    for (let offset = 0; offset < plane.length; offset += M484_KEYMAP_RECORD_SIZE) {
      if (plane[offset] === macroBindingTag) slots.add(plane[offset + 2]!);
    }
  }
  return slots;
}

/** Serialize one complete macro slot; the caller owns the source bytes. */
export function encodeM484MacroSlot(slot: number, record: Uint8Array): Uint8Array<ArrayBuffer>[] {
  if (!Number.isInteger(slot) || slot < 0 || slot >= macroSlotCount || record.length !== macroSlotSize) {
    throw new RangeError("Invalid M484 macro slot or incomplete record.");
  }
  const reports = [];
  for (let start = 0, page = 0; start < macroSlotSize; start += macroPageSize, page++) {
    const body = record.subarray(start, start + macroPageSize);
    reports.push(encodeM484Request([M484_COMMAND.macro, slot, 0, page, body.length, ...body]));
  }
  return reports;
}

/**
 * Offline macro plan using a supplied vendor-format record. Send and verify the
 * complete slot before activating its binding with a separate page write.
 */
export function planM484MacroAssignment(snapshot: MacroSnapshot, layer: M484KeymapLayer, index: number, record: Uint8Array) {
  requireComplete(snapshot);
  const usage = REDRAGON_K721WRB_LAYOUT.keys.find(key => key.index === index)?.factoryUsage;
  const eventBytes = record[3] ?? 0;
  if (usage == null || record.length !== macroSlotSize || eventBytes === 0 || eventBytes > 248 || eventBytes % 4 !== 0) {
    throw new Error("A physical key and one complete M484 macro record are required.");
  }
  const original = m484KeymapBinding(snapshot[layer], index);
  if (original[0] !== 0 || !original[1] || original[2] || original[3]) {
    throw new Error("The M484 macro trial requires an ordinary keyboard binding.");
  }
  const used = usedSlots(snapshot);
  const slot = snapshot.macros.findIndex((bytes, i) => isEmpty(bytes) && !used.has(i));
  if (slot < 0) throw new Error("The M484 macro bank has no verified free slot.");
  const binding = Uint8Array.of(macroBindingTag, usage, slot, 0);
  const next = { ...snapshot, [layer]: withM484KeymapBinding(snapshot[layer], index, binding) };
  const [page] = planM484KeymapPages(snapshot, next, snapshot.fnProtected);
  const restorePoint: RestorePoint = { layer, index, slot, original, binding, record: Uint8Array.from(record) };
  return { stage: encodeM484MacroSlot(slot, record), activate: page!.apply, restorePoint };
}

export function planM484MacroBindingRestore(snapshot: MacroSnapshot, point: RestorePoint) {
  requireComplete(snapshot);
  const { layer, index, slot, binding, original, record } = point;
  const actualBinding = m484KeymapBinding(snapshot[layer], index);
  if (equal(actualBinding, original)) return undefined;
  const current = snapshot.macros[slot];
  if (!current || !equal(current, record) || !equal(actualBinding, binding)) {
    throw new Error("The M484 macro no longer matches the saved restore point.");
  }
  const next = { ...snapshot, [layer]: withM484KeymapBinding(snapshot[layer], index, original) };
  const [page] = planM484KeymapPages(snapshot, next, snapshot.fnProtected);
  return page?.apply;
}

export function planM484MacroSlotRestore(snapshot: MacroSnapshot, point: RestorePoint): readonly Uint8Array[] {
  requireComplete(snapshot);
  if (usedSlots(snapshot).has(point.slot)) throw new Error("The M484 macro slot is still referenced.");
  const current = snapshot.macros[point.slot];
  if (!current) throw new Error("Invalid M484 macro restore point.");
  if (isEmpty(current)) return [];
  if (!equal(current, point.record)) throw new Error("The M484 macro slot changed since allocation.");
  return encodeM484MacroSlot(point.slot, new Uint8Array(macroSlotSize));
}

import type { M484PhysicalKey } from "./layout.ts";
import { M484_MATRIX_COLUMNS, M484_MATRIX_ROWS, m484MatrixAddress } from "./matrix.ts";
import { M484_COMMAND, M484_PAYLOAD_SIZE } from "./packets.ts";

const bindingSize = 4;
const planeSize = M484_MATRIX_ROWS * M484_MATRIX_COLUMNS * bindingSize;
const pageSize = 56;
const pageCount = Math.ceil(planeSize / pageSize);
const slotCount = 40;
const slotSize = 50;
const advancedBinding = 0x17;
const modTapType = 2;

type Layer = "base" | "fn";
type Key = { layer: Layer; index: number };

type Snapshot = {
  base: Uint8Array;
  fn: Uint8Array;
  advanced: readonly Uint8Array[];
};

type RestorePoint = {
  key: Key;
  original: Uint8Array;
  binding: Uint8Array;
  record: Uint8Array;
};

type Edit =
  | { kind: "record"; slot: number; bytes: Uint8Array }
  | { kind: "binding"; key: Key; bytes: Uint8Array };

type Step = { edit: Edit; before: Snapshot; after: Snapshot };

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function copySnapshot(snapshot: Snapshot): Snapshot {
  return { base: snapshot.base.slice(), fn: snapshot.fn.slice(), advanced: snapshot.advanced.map(record => record.slice()) };
}

/** Require every page and slot. The unflagged empty ACK carries no slot data. */
export function decodeM484KeymapSnapshot(replies: Iterable<Uint8Array>): Snapshot | undefined {
  const base = new Uint8Array(planeSize);
  const fn = new Uint8Array(planeSize);
  const basePages = new Set<number>();
  const fnPages = new Set<number>();
  const records = new Map<number, Uint8Array>();
  for (const reply of replies) {
    if (reply.length !== M484_PAYLOAD_SIZE) continue;
    const [command, flag, indexHigh, indexLow, length] = reply;
    const index = (indexHigh! << 8) | indexLow!;
    if (command === M484_COMMAND.keymap && (flag === 0x80 || flag === 0x82)) {
      const offset = index * pageSize;
      if (index >= pageCount || length !== Math.min(pageSize, planeSize - offset)) return;
      const plane = flag === 0x80 ? base : fn;
      const pages = flag === 0x80 ? basePages : fnPages;
      const body = reply.subarray(5, 5 + length);
      if (pages.has(index) && !equalBytes(plane.subarray(offset, offset + length), body)) return;
      plane.set(body, offset);
      pages.add(index);
    }
    if (command === M484_COMMAND.advancedKeys && flag === 0x80) {
      if (index >= slotCount || length !== slotSize) return;
      const body = reply.subarray(5, 5 + slotSize);
      const previous = records.get(index);
      if (previous && !equalBytes(previous, body)) return;
      records.set(index, Uint8Array.from(body));
    }
  }
  if (basePages.size !== pageCount || fnPages.size !== pageCount || records.size !== slotCount) return;
  const advanced = Array.from({ length: slotCount }, (_, index) => records.get(index)!);
  return { base, fn, advanced };
}

function applyEdit(before: Snapshot, edit: Edit): Step {
  if (edit.kind === "record") {
    const advanced = before.advanced.slice();
    advanced[edit.slot] = Uint8Array.from(edit.bytes);
    return { edit, before, after: { ...before, advanced } };
  }
  const layer = edit.key.layer;
  const plane = before[layer].slice();
  plane.set(edit.bytes, edit.key.index * bindingSize);
  return { edit, before, after: { ...before, [layer]: plane } };
}

function makeModTapRecord(tapUsage: number, holdUsage: number, holdMs: number): Uint8Array {
  const units = holdMs / 10;
  if (![tapUsage, holdUsage, units].every(value => Number.isInteger(value) && value >= 1 && value <= 255)) {
    throw new RangeError("Invalid M484 Mod-Tap usage or duration.");
  }
  const record = new Uint8Array(slotSize);
  record.set([modTapType, 0, holdUsage, 0, 0, 0, tapUsage, 0, 0, units]);
  return record;
}

function readBinding(snapshot: Snapshot, key: Key): Uint8Array {
  m484MatrixAddress(key.index);
  const offset = key.index * bindingSize;
  return snapshot[key.layer].slice(offset, offset + bindingSize);
}

function referencesSlot(snapshot: Snapshot, slot: number): boolean {
  return [snapshot.base, snapshot.fn].some(plane => {
    for (let offset = 0; offset < plane.length; offset += bindingSize) {
      if (plane[offset] === advancedBinding && plane[offset + 1] === slot) return true;
    }
    return false;
  });
}

function requireExplicitBinding(bytes: Uint8Array): void {
  if (bytes.length !== bindingSize || bytes[0] === advancedBinding || bytes.every(byte => byte === 0)) {
    throw new Error("An explicit original M484 binding is required.");
  }
}

function requireInstalledModTap(snapshot: Snapshot, point: RestorePoint): void {
  requireExplicitBinding(point.original);
  const binding = readBinding(snapshot, point.key);
  const record = snapshot.advanced[binding[1]!];
  if (binding[0] !== advancedBinding || record?.[0] !== modTapType
    || !equalBytes(binding, point.binding) || !equalBytes(record, point.record)) {
    throw new Error("The M484 Mod-Tap binding does not match the saved restore point.");
  }
}

function planBindingRestore(snapshot: Snapshot, key: Key, original: Uint8Array): readonly Step[] {
  requireExplicitBinding(original);
  if (equalBytes(original, readBinding(snapshot, key))) return [];
  return [applyEdit(copySnapshot(snapshot), { kind: "binding", key: { ...key }, bytes: original.slice() })];
}

export function planM484OrdinaryBindingRestore(snapshot: Snapshot, key: Key, original: Uint8Array): readonly Step[] {
  if (readBinding(snapshot, key)[0] === advancedBinding) {
    throw new Error("An existing M484 advanced binding requires its original restore point.");
  }
  return planBindingRestore(snapshot, key, original);
}

/** Use the model's positive keyboard-page usage for a known factory base assignment. */
export function planM484FactoryBindingRestore(snapshot: Snapshot, physicalKey: M484PhysicalKey): readonly Step[] {
  const usage = physicalKey.factoryUsage;
  if (physicalKey.shape !== "key" || usage === null || !Number.isInteger(usage) || usage < 1 || usage > 255) {
    throw new Error("This key has no known factory keyboard binding.");
  }
  return planBindingRestore(snapshot, { layer: "base", index: physicalKey.index }, Uint8Array.of(0, usage, 0, 0));
}

/** Internal transition logic. Hardware editing requires verified read-back and isolated writes. */
export function planM484ModTap(
  snapshot: Snapshot,
  key: Key,
  options: { tapUsage: number; holdUsage: number; holdMs: number },
  previous?: RestorePoint,
): { steps: readonly Step[]; restorePoint: RestorePoint } {
  const binding = readBinding(snapshot, key);
  const record = makeModTapRecord(options.tapUsage, options.holdUsage, options.holdMs);
  if (previous) {
    if (previous.key.layer !== key.layer || previous.key.index !== key.index) {
      throw new Error("The M484 restore point belongs to a different key.");
    }
    requireInstalledModTap(snapshot, previous);
    if (equalBytes(previous.record, record)) return { steps: [], restorePoint: previous };
  } else {
    requireExplicitBinding(binding);
  }

  const slot = snapshot.advanced.findIndex((bytes, index) => bytes.every(byte => byte === 0) && !referencesSlot(snapshot, index));
  if (slot < 0) throw new Error("The M484 advanced bank has no verified free slot.");
  const advanced = applyEdit(copySnapshot(snapshot), { kind: "record", slot, bytes: record });
  const replacement = Uint8Array.of(advancedBinding, slot, slot, 0);
  const mapping = applyEdit(advanced.after, { kind: "binding", key: { ...key }, bytes: replacement });
  return {
    steps: [advanced, mapping],
    restorePoint: {
      key: { ...key }, original: (previous?.original ?? binding).slice(), binding: replacement.slice(), record: record.slice(),
    },
  };
}

export function planM484ModTapRemoval(snapshot: Snapshot, restorePoint: RestorePoint): readonly Step[] {
  requireInstalledModTap(snapshot, restorePoint);
  // Restore the binding with the bank untouched. Clearing a slot is a separate,
  // unverified operation, and the same slot may still be in use on either layer.
  return planBindingRestore(snapshot, restorePoint.key, restorePoint.original);
}

type IsolatedKeymapIO = {
  readReplies(): Promise<Iterable<Uint8Array>>;
  writeEdit(edit: Edit): Promise<void>;
};

/** Execute only against an adapter that can write one binding or one record at a time. */
export async function executeM484KeymapSteps(io: IsolatedKeymapIO, steps: readonly Step[]): Promise<void> {
  async function check(expected: Snapshot) {
    const actual = decodeM484KeymapSnapshot(await io.readReplies());
    if (!actual || !equalBytes(actual.base, expected.base) || !equalBytes(actual.fn, expected.fn)
      || !actual.advanced.every((record, index) => equalBytes(record, expected.advanced[index]!))) {
      throw new Error("M484 keymap or advanced bank read-back failed verification.");
    }
  }

  for (const step of steps) {
    await check(step.before);
    await io.writeEdit(step.edit);
    await check(step.after);
  }
}

import {
  decodeM484AdvancedRecord, encodeM484AdvancedRecord, M484_ADVANCED_BINDING_TAG, M484_ADVANCED_RECORD_SIZE,
  M484_ADVANCED_SLOT_COUNT, type M484DepthPriorityAssignment, type M484SingleKeyAdvancedAssignment,
} from "../advanced-record.ts";
import { decodeM484FnMask } from "../configuration.ts";
import { REDRAGON_K721WRB_LAYOUT, REDRAGON_K721WRB_ROTARY_SLOTS, type M484PhysicalKey } from "../layout.ts";
import { m484MatrixAddress } from "../matrix.ts";
import { M484_COMMAND, M484_PAYLOAD_SIZE } from "../packets.ts";
import {
  M484_KEYMAP_RECORD_SIZE as bindingSize, M484_KEYMAP_PLANE_SIZE as planeSize,
  M484_KEYMAP_PAGE_SIZE as pageSize, M484_KEYMAP_PAGE_COUNT as pageCount, type M484KeymapLayer as Layer,
} from "../keymap-pages.ts";
type Key = { layer: Layer; index: number };

type Snapshot = {
  base: Uint8Array;
  fn: Uint8Array;
  fnProtected: readonly number[];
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

function equalBytes(a: Uint8Array | readonly number[], b: Uint8Array | readonly number[]): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function copySnapshot(snapshot: Snapshot): Snapshot {
  return { base: snapshot.base.slice(), fn: snapshot.fn.slice(), fnProtected: snapshot.fnProtected.slice(),
    advanced: snapshot.advanced.map(record => record.slice()) };
}

/** Require every addressed page and slot. An empty acknowledgment carries no slot data. */
export function decodeM484KeymapSnapshot(replies: Iterable<Uint8Array>): (Snapshot & { source: "device-readback" }) | undefined {
  const base = new Uint8Array(planeSize);
  const fn = new Uint8Array(planeSize);
  const basePages = new Set<number>();
  const fnPages = new Set<number>();
  const records = new Map<number, Uint8Array>();
  let fnProtected: number[] | undefined;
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
      if (index >= M484_ADVANCED_SLOT_COUNT || length !== M484_ADVANCED_RECORD_SIZE) return;
      const body = reply.subarray(5, 5 + M484_ADVANCED_RECORD_SIZE);
      const previous = records.get(index);
      if (previous && !equalBytes(previous, body)) return;
      records.set(index, Uint8Array.from(body));
    }
    if (command === M484_COMMAND.fnMask) {
      const mask = decodeM484FnMask(reply);
      if (!mask || (fnProtected && !equalBytes(fnProtected, mask))) return;
      fnProtected = mask;
    }
  }
  if (!fnProtected || basePages.size !== pageCount || fnPages.size !== pageCount || records.size !== M484_ADVANCED_SLOT_COUNT) return;
  const advanced = Array.from({ length: M484_ADVANCED_SLOT_COUNT }, (_, index) => records.get(index)!);
  return { source: "device-readback", base, fn, fnProtected, advanced };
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

function readBinding(snapshot: Snapshot, key: Key): Uint8Array {
  m484MatrixAddress(key.index);
  const offset = key.index * bindingSize;
  return snapshot[key.layer].slice(offset, offset + bindingSize);
}

export function m484AdvancedReferences(snapshot: Snapshot): ReadonlyMap<number, readonly Key[]> {
  const references = new Map<number, Key[]>();
  for (const layer of ["base", "fn"] as const) {
    const plane = snapshot[layer];
    for (let offset = 0; offset < plane.length; offset += bindingSize) {
      if (plane[offset] !== M484_ADVANCED_BINDING_TAG) continue;
      const slot = plane[offset + 1]!;
      const key = { layer, index: offset / bindingSize };
      const keys = references.get(slot);
      if (keys) keys.push(key);
      else references.set(slot, [key]);
    }
  }
  return references;
}

function requireExplicitBinding(bytes: Uint8Array): void {
  if (bytes.length !== bindingSize || bytes[0] === M484_ADVANCED_BINDING_TAG || bytes.every(byte => byte === 0)) {
    throw new Error("An explicit original M484 binding is required.");
  }
}

function requireInstalledAssignment(snapshot: Snapshot, point: RestorePoint): void {
  requireExplicitBinding(point.original);
  const binding = readBinding(snapshot, point.key);
  const record = snapshot.advanced[binding[1]!];
  if (binding[0] !== M484_ADVANCED_BINDING_TAG || !record || !decodeM484AdvancedRecord(record)
    || !equalBytes(binding, point.binding) || !equalBytes(record, point.record)) {
    throw new Error("The M484 advanced binding does not match the saved restore point.");
  }
}

function requireUnprotectedKey(snapshot: Snapshot, key: Key): void {
  if (REDRAGON_K721WRB_ROTARY_SLOTS.includes(key.index)) throw new Error("This K721WRB rotary position is reserved.");
  if (key.layer === "fn" && snapshot.fnProtected.includes(key.index)) throw new Error("This M484 Fn binding is protected.");
}

function planBindingRestore(snapshot: Snapshot, key: Key, original: Uint8Array): readonly Step[] {
  requireUnprotectedKey(snapshot, key);
  requireExplicitBinding(original);
  if (equalBytes(original, readBinding(snapshot, key))) return [];
  return [applyEdit(copySnapshot(snapshot), { kind: "binding", key: { ...key }, bytes: original.slice() })];
}

export function planM484OrdinaryBindingRestore(snapshot: Snapshot, key: Key, original: Uint8Array): readonly Step[] {
  if (readBinding(snapshot, key)[0] === M484_ADVANCED_BINDING_TAG) {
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
export function planM484AdvancedAssignment(
  snapshot: Snapshot,
  key: Key,
  assignment: M484SingleKeyAdvancedAssignment,
  previous?: RestorePoint,
): { steps: readonly Step[]; restorePoint: RestorePoint } {
  const binding = readBinding(snapshot, key);
  requireUnprotectedKey(snapshot, key);
  const record = encodeM484AdvancedRecord(assignment);
  if (previous) {
    if (previous.key.layer !== key.layer || previous.key.index !== key.index) {
      throw new Error("The M484 restore point belongs to a different key.");
    }
    requireInstalledAssignment(snapshot, previous);
    if (equalBytes(previous.record, record)) return { steps: [], restorePoint: previous };
  } else {
    requireExplicitBinding(binding);
  }

  const slot = availableAdvancedSlot(snapshot);
  const advanced = applyEdit(copySnapshot(snapshot), { kind: "record", slot, bytes: record });
  const replacement = Uint8Array.of(M484_ADVANCED_BINDING_TAG, slot, slot, 0);
  const mapping = applyEdit(advanced.after, { kind: "binding", key: { ...key }, bytes: replacement });
  return {
    steps: [advanced, mapping],
    restorePoint: {
      key: { ...key }, original: (previous?.original ?? binding).slice(), binding: replacement.slice(), record: record.slice(),
    },
  };
}

function availableAdvancedSlot(snapshot: Snapshot): number {
  const references = m484AdvancedReferences(snapshot);
  const slot = snapshot.advanced.findIndex((bytes, index) => bytes.every(byte => byte === 0) && !references.has(index));
  if (slot < 0) throw new Error("The M484 advanced bank has no verified free slot.");
  return slot;
}

/** Stage one shared RS record before binding either of its two physical keys. */
export function planM484DepthPriorityAssignment(snapshot: Snapshot, layer: Layer, assignment: M484DepthPriorityAssignment) {
  const record = encodeM484AdvancedRecord(assignment);
  const slot = availableAdvancedSlot(snapshot);
  const advanced = applyEdit(copySnapshot(snapshot), { kind: "record", slot, bytes: record });
  let state = advanced.after;
  const steps = [advanced];
  const restorePoints = assignment.keys.map(({ index, usage }): RestorePoint => {
    const key = { layer, index };
    requireUnprotectedKey(snapshot, key);
    if (!REDRAGON_K721WRB_LAYOUT.keys.some(physical => physical.index === index && physical.factoryUsage === usage)) {
      throw new Error("M484 depth priority requires matching physical key descriptors.");
    }
    const original = readBinding(snapshot, key);
    requireExplicitBinding(original);
    const binding = Uint8Array.of(M484_ADVANCED_BINDING_TAG, slot, slot, 0);
    const step = applyEdit(state, { kind: "binding", key, bytes: binding });
    steps.push(step);
    state = step.after;
    return { key, original, binding, record: record.slice() };
  });
  return { steps, restorePoints };
}

export function planM484AdvancedRemoval(snapshot: Snapshot, restorePoint: RestorePoint): readonly Step[] {
  requireInstalledAssignment(snapshot, restorePoint);
  // Restore the binding with the bank untouched. Clearing a slot is a separate,
  // unverified operation, and the same slot may still be in use on either layer.
  return planBindingRestore(snapshot, restorePoint.key, restorePoint.original);
}

/** Restore a slot that was empty before allocation, after every binding change has been verified. */
export function planM484AdvancedSlotRestore(snapshot: Snapshot, restorePoint: RestorePoint): readonly Step[] {
  const slot = restorePoint.binding[1]!;
  const record = snapshot.advanced[slot];
  if (!record || restorePoint.binding[0] !== M484_ADVANCED_BINDING_TAG || !decodeM484AdvancedRecord(restorePoint.record)) {
    throw new Error("Invalid M484 advanced slot restore point.");
  }
  if (m484AdvancedReferences(snapshot).has(slot)) throw new Error("The M484 advanced slot is still referenced.");
  if (record.every(byte => byte === 0)) return [];
  if (!equalBytes(record, restorePoint.record)) throw new Error("The M484 advanced slot changed since allocation.");
  return [applyEdit(copySnapshot(snapshot), { kind: "record", slot, bytes: new Uint8Array(M484_ADVANCED_RECORD_SIZE) })];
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
      || !equalBytes(actual.fnProtected, expected.fnProtected)
      || !actual.advanced.every((record, index) => equalBytes(record, expected.advanced[index]!))) {
      throw new Error("M484 keymap or advanced bank read-back failed verification.");
    }
  }

  for (const step of steps) {
    await check(step.before);
    if (step.edit.kind === "binding") requireUnprotectedKey(step.before, step.edit.key);
    await io.writeEdit(step.edit);
    await check(step.after);
  }
}

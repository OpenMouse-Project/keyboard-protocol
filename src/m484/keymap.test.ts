import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeM484KeymapSnapshot, executeM484KeymapSteps, planM484FactoryBindingRestore,
  m484AdvancedReferences, planM484AdvancedAssignment, planM484AdvancedRemoval, planM484AdvancedSlotRestore,
  planM484DepthPriorityAssignment,
  planM484OrdinaryBindingRestore,
} from "./research/keymap.ts";
import type { M484AdvancedAssignment } from "./advanced-record.ts";
import { m484MatrixAddress } from "./matrix.ts";
import { REDRAGON_K721WRB_LAYOUT, REDRAGON_K721WRB_ROTARY_SLOTS } from "./layout.ts";
import { encodeM484Request } from "./packets.ts";

type Snapshot = Omit<NonNullable<ReturnType<typeof decodeM484KeymapSnapshot>>, "source">;
type Edit = Parameters<Parameters<typeof executeM484KeymapSteps>[0]["writeEdit"]>[0];

const physicalX = REDRAGON_K721WRB_LAYOUT.keys.find(key => key.code === "KeyX")!;
const x = { layer: "base", index: 91 } as const;
const xOffset = x.index * 4;
const xBinding = Uint8Array.of(0, 0x1b, 0, 0);
const bBinding = Uint8Array.of(0, 0x05, 0, 0);
const mt = { kind: "mt", tapUsage: 0x05, holdUsage: 0x04, holdMs: 150 } as const;
const tgl = { kind: "tgl", usage: 0x06 } as const;
const dks = { kind: "dks", thresholdsMm: [1.5, 3.6, 3.6, 1.5], actions: [
  { usage: 0x05, steps: [1, 0, 0, 1] }, { usage: 0x04, steps: [0, 2, 2, 0] },
] } as const satisfies M484AdvancedAssignment;

function fixture(): Snapshot {
  const base = new Uint8Array(132 * 4);
  const fn = new Uint8Array(132 * 4);
  const advanced = Array.from({ length: 40 }, () => new Uint8Array(50));
  base.set(xBinding, xOffset);
  base.set([0, 0x06, 0, 0], xOffset + 4);
  base.set([0x7f, 0xaa, 0xbb, 0xcc], 4); // Preserve opaque bytes even in a geometry hole.
  base.set([0x17, 0, 0, 0], 131 * 4);
  fn.set([0x17, 0, 0, 0], xOffset);
  advanced[0]!.set([3, 0, 0x04, 0, 0]);
  advanced[39]![49] = 0xff; // Preserve unrecognized record bytes.
  return { base, fn, fnProtected: [121], advanced };
}

test("ordinary and advanced transitions preserve the K721WRB rotary region on both planes", () => {
  const state = fixture();
  for (const layer of ["base", "fn"] as const) {
    for (const index of REDRAGON_K721WRB_ROTARY_SLOTS) {
      state[layer].set(bBinding, index * 4);
      assert.throws(() => planM484OrdinaryBindingRestore(state, { layer, index }, xBinding), /rotary position is reserved/);
      assert.throws(() => planM484AdvancedAssignment(state, { layer, index }, mt), /rotary position is reserved/);
    }
  }
});

function reports(snapshot: Snapshot): Uint8Array[] {
  const mask = new Uint8Array(22);
  for (const index of snapshot.fnProtected) {
    const { row, column } = m484MatrixAddress(index);
    mask[column] = mask[column]! | (1 << row);
  }
  const result: Uint8Array[] = [encodeM484Request([0x0e, 0, 0, 0, 22, ...mask])];
  for (const [flag, plane] of [[0x80, snapshot.base], [0x82, snapshot.fn]] as const) {
    for (let offset = 0; offset < plane.length; offset += 56) {
      const body = plane.subarray(offset, offset + 56);
      result.push(encodeM484Request([0x18, flag, 0, offset / 56, body.length, ...body]));
    }
  }
  for (const [slot, record] of snapshot.advanced.entries()) {
    result.push(encodeM484Request([0x22, 0x80, 0, slot, record.length, ...record]));
  }
  return result;
}

function simulation(initial: Snapshot) {
  const state = structuredClone(initial);
  const edits: Edit[] = [];
  return {
    state, edits,
    async readReplies() { return reports(state); },
    async writeEdit(edit: Edit) {
      edits.push(edit);
      if (edit.kind === "record") state.advanced[edit.slot]!.set(edit.bytes);
      else state[edit.key.layer].set(edit.bytes, edit.key.index * 4);
    },
  };
}

test("RS stages one record and keeps it until both bindings have been restored", async () => {
  const original = fixture();
  const keys = [{ index: 68, usage: 4 }, { index: 70, usage: 7 }] as const;
  for (const { index, usage } of keys) original.base.set([0, usage, 0, 0], index * 4);
  const device = simulation(original);
  const { steps, restorePoints: [first, second] } = planM484DepthPriorityAssignment(device.state, "base", { kind: "rs", keys });
  assert.deepEqual(steps.map(step => step.edit.kind), ["record", "binding", "binding"]);
  await executeM484KeymapSteps(device, steps);
  await executeM484KeymapSteps(device, planM484AdvancedRemoval(device.state, first!));
  assert.throws(() => planM484AdvancedSlotRestore(device.state, first!), /still referenced/);
  await executeM484KeymapSteps(device, planM484AdvancedRemoval(device.state, second!));
  await executeM484KeymapSteps(device, planM484AdvancedSlotRestore(device.state, first!));
  assert.deepEqual(device.state, original);
});

test("reads complete sparse base, Fn and advanced tables amid unrelated reports", () => {
  const state = fixture();
  const frames = reports(state).reverse();
  assert.deepEqual(decodeM484KeymapSnapshot([encodeM484Request([0x21]), ...frames, frames[0]!]), { ...state, source: "device-readback" });
  assert.equal(decodeM484KeymapSnapshot(frames.slice(1)), undefined);
  assert.equal(decodeM484KeymapSnapshot(frames.filter(frame => frame[0] !== 0x0e)), undefined);
  assert.equal(decodeM484KeymapSnapshot([...frames.slice(0, -1), frames.at(-1)!.slice(0, 45)]), undefined);
  assert.equal(decodeM484KeymapSnapshot([encodeM484Request([0x22]), ...frames.slice(0, 20)]), undefined);
  assert.equal(decodeM484KeymapSnapshot([...frames, encodeM484Request([0x22, 0x80, 0, 39, 50])]), undefined);
  assert.equal(decodeM484KeymapSnapshot([...frames, encodeM484Request([0x18, 0x82, 0, 9, 56])]), undefined);
});

test("the live Fn protection reply and unflagged advanced acknowledgment carry no keymap snapshot", () => {
  const mask = encodeM484Request([0x0e, 0, 0, 0, 22,
    9, 0x20, 1, 1, 1, 1, 0x20, 1, 1, 1, 5, 0x2d, 0x0d, 0x21, 0x33, 0x38, 1, 1, 1, 1, 1, 1]);
  const advancedAck = encodeM484Request([0x22]);
  assert.equal(decodeM484KeymapSnapshot([mask, advancedAck]), undefined);
});

test("restores an ordinary factory binding explicitly at its sparse base address", async () => {
  const initial = fixture();
  const device = simulation(initial);
  device.state.base.set(bBinding, xOffset);
  const snapshot = decodeM484KeymapSnapshot(await device.readReplies())!;
  const [step] = planM484FactoryBindingRestore(snapshot, physicalX);
  assert.deepEqual(step!.edit, { kind: "binding", key: x, bytes: xBinding });
  await executeM484KeymapSteps(device, [step!]);
  assert.deepEqual(device.state, initial);
  assert.deepEqual(planM484FactoryBindingRestore(device.state, physicalX), []);
});

test("an explicit factory restore changes only the base binding even when MT is shared", async () => {
  const initial = fixture();
  const device = simulation(initial);
  const sharedBinding = Uint8Array.of(0x17, 7, 7, 0);
  device.state.base.set(sharedBinding, xOffset);
  device.state.fn.set(sharedBinding, xOffset);
  device.state.advanced[7]!.set([2, 0, 4, 0, 0, 0, 5, 0, 0, 15]);
  const before = decodeM484KeymapSnapshot(await device.readReplies())!;
  await executeM484KeymapSteps(device, planM484FactoryBindingRestore(before, physicalX));
  assert.deepEqual(device.state, { base: initial.base, fn: before.fn, fnProtected: before.fnProtected, advanced: before.advanced });
  assert.deepEqual(device.edits, [{ kind: "binding", key: x, bytes: xBinding }]);
});

test("restores a saved nonfactory ordinary binding with its opaque bytes intact", async () => {
  const initial = fixture();
  const original = Uint8Array.of(0, 0x06, 0x12, 0x34);
  initial.fn.set(original, xOffset + 4);
  const device = simulation(initial);
  device.state.fn.set(bBinding, xOffset + 4);
  const key = { layer: "fn", index: 92 } as const;
  const steps = planM484OrdinaryBindingRestore(device.state, key, original);
  await executeM484KeymapSteps(device, steps);
  assert.deepEqual(device.state, initial);
  assert.throws(() => planM484OrdinaryBindingRestore(device.state, key, new Uint8Array(4)), /explicit original/);
});

test("stages MT before binding, replaces it without touching the old slot, then restores the original key", async () => {
  const original = fixture();
  original.base.set(bBinding, xOffset);
  original.fn.set([0x17, 1, 1, 0], 12 * 4); // A referenced empty slot is unavailable.
  const device = simulation(original);
  const read = async () => decodeM484KeymapSnapshot(await device.readReplies())!;
  const work = planM484AdvancedAssignment(await read(), x, mt);
  assert.deepEqual(work.steps.map(step => step.edit.kind), ["record", "binding"]);
  assert.deepEqual(work.restorePoint.binding, Uint8Array.of(0x17, 2, 2, 0));
  assert.deepEqual(work.restorePoint.record.subarray(0, 10), Uint8Array.of(2, 0, 4, 0, 0, 0, 5, 0, 0, 15));
  await executeM484KeymapSteps(device, work.steps);
  assert.deepEqual(planM484AdvancedAssignment(await read(), x, mt, work.restorePoint).steps, []);
  // The slot also has a Fn reference by the time X is replaced on the base layer.
  device.state.fn.set(work.restorePoint.binding, xOffset);
  const replacement = planM484AdvancedAssignment(await read(), x, { ...mt, holdMs: 200 }, work.restorePoint);
  assert.deepEqual(replacement.restorePoint.original, bBinding);
  await executeM484KeymapSteps(device, replacement.steps);
  assert.throws(() => planM484AdvancedRemoval(device.state, work.restorePoint), /does not match/);
  const before = await read();
  await executeM484KeymapSteps(device, planM484AdvancedRemoval(before, replacement.restorePoint));
  assert.deepEqual(device.state, { base: original.base, fn: before.fn, fnProtected: before.fnProtected, advanced: before.advanced });
  assert.deepEqual(device.state.advanced[2], work.restorePoint.record);
  assert.deepEqual(device.edits.at(-1), { kind: "binding", key: x, bytes: bBinding });
});

test("requires a known original binding and a verified free slot for new MT", () => {
  const snapshot = fixture();
  snapshot.base.fill(0, xOffset, xOffset + 4);
  assert.throws(() => planM484AdvancedAssignment(snapshot, x, mt), /explicit original/);
  snapshot.base.set(xBinding, xOffset);
  for (const record of snapshot.advanced) record[49] = 1;
  assert.throws(() => planM484AdvancedAssignment(snapshot, x, mt), /no verified free slot/);
});

test("allocates and tracks every reference on both layers, then replaces across advanced types", async () => {
  const initial = fixture();
  const key = { layer: "fn", index: 92 } as const;
  initial.fn.set(bBinding, 92 * 4);
  const device = simulation(initial);
  const read = async () => decodeM484KeymapSnapshot(await device.readReplies())!;
  const checkOtherEntries = (before: Snapshot) => {
    assert.deepEqual(device.state.base, before.base);
    assert.deepEqual(device.state.fn.subarray(0, 92 * 4), before.fn.subarray(0, 92 * 4));
    assert.deepEqual(device.state.fn.subarray(93 * 4), before.fn.subarray(93 * 4));
  };
  const first = planM484AdvancedAssignment(await read(), key, dks);
  await executeM484KeymapSteps(device, first.steps);
  assert.deepEqual(m484AdvancedReferences(await read()).get(0), [{ layer: "base", index: 131 }, { layer: "fn", index: 91 }]);
  assert.deepEqual(m484AdvancedReferences(await read()).get(1), [key]);
  // The Windows compiler leaves the third byte zero even for nonzero slots.
  device.state.base.set([0x17, first.restorePoint.binding[1]!, 0, 0], 96 * 4);
  const before = await read();
  const second = planM484AdvancedAssignment(before, key, tgl, first.restorePoint);
  await executeM484KeymapSteps(device, second.steps);
  checkOtherEntries(before);
  assert.deepEqual(m484AdvancedReferences(await read()).get(1), [{ layer: "base", index: 96 }]);
  assert.deepEqual(m484AdvancedReferences(await read()).get(2), [key]);
  for (let slot = 0; slot < before.advanced.length; slot++) {
    if (slot !== 2) assert.deepEqual(device.state.advanced[slot], before.advanced[slot]);
  }
  const installed = await read();
  await executeM484KeymapSteps(device, planM484AdvancedRemoval(installed, second.restorePoint));
  checkOtherEntries(before);
  assert.deepEqual(device.state.fn, initial.fn);
  assert.deepEqual(device.state.advanced, installed.advanced);
  assert.equal(m484AdvancedReferences(await read()).has(2), false);
  assert.throws(() => planM484AdvancedSlotRestore(device.state, first.restorePoint), /still referenced/);
  await executeM484KeymapSteps(device, planM484AdvancedSlotRestore(device.state, second.restorePoint));
  assert.deepEqual(device.state.advanced, before.advanced);
});

for (const assignment of [mt, dks, tgl]) {
  test(`${assignment.kind} independently restores its binding and original empty slot`, async () => {
    const initial = fixture();
    const device = simulation(initial);
    const work = planM484AdvancedAssignment(initial, x, assignment);
    await executeM484KeymapSteps(device, work.steps);
    const configured = decodeM484KeymapSnapshot(await device.readReplies())!;
    assert.throws(() => planM484AdvancedSlotRestore(configured, work.restorePoint), /still referenced/);
    await executeM484KeymapSteps(device, planM484AdvancedRemoval(configured, work.restorePoint));
    assert.deepEqual(device.state, { ...initial, advanced: configured.advanced });
    await executeM484KeymapSteps(device, planM484AdvancedSlotRestore(device.state, work.restorePoint));
    assert.deepEqual(device.state, initial);
  });
}

test("keeps an unreferenced slot if its bytes changed after allocation", async () => {
  const initial = fixture();
  const device = simulation(initial);
  const work = planM484AdvancedAssignment(initial, x, tgl);
  await executeM484KeymapSteps(device, work.steps.slice(0, 1));
  device.state.advanced[work.restorePoint.binding[1]!]![49] = 0xff;
  assert.throws(() => planM484AdvancedSlotRestore(device.state, work.restorePoint), /changed since allocation/);
  assert.deepEqual(device.state.base, initial.base);
  assert.equal(device.edits.length, 1);
});

test("rejects protected Fn keys and blocks a pending edit when the Fn mask changes", async () => {
  const snapshot = fixture();
  const key = { layer: "fn", index: 121 } as const;
  snapshot.fn.set(bBinding, 121 * 4);
  assert.throws(() => planM484AdvancedAssignment(snapshot, key, tgl), /protected/);
  const device = simulation({ ...snapshot, fnProtected: [] });
  const work = planM484AdvancedAssignment(device.state, key, tgl);
  device.state.fnProtected = [121];
  await assert.rejects(executeM484KeymapSteps(device, work.steps), /failed verification/);
  assert.equal(device.edits.length, 0);
});

test("stops before binding if the record is unconfirmed or another entry changes", async () => {
  for (const failure of ["missing", "unrelated edit"] as const) {
    const snapshot = fixture();
    const device = simulation(snapshot);
    const work = planM484AdvancedAssignment(snapshot, x, mt);
    const write = device.writeEdit;
    device.writeEdit = async edit => {
      if (failure === "missing") device.edits.push(edit);
      else {
        await write(edit);
        device.state.fn[0] = 0xff;
      }
    };
    await assert.rejects(executeM484KeymapSteps(device, work.steps), /failed verification/);
    assert.deepEqual(device.edits.map(edit => edit.kind), ["record"]);
    assert.deepEqual(device.state.base, snapshot.base);
  }
});

test("aborts a removal when the keymap changed or stopped responding since the plan", async () => {
  const snapshot = fixture();
  const device = simulation(snapshot);
  const work = planM484AdvancedAssignment(snapshot, x, mt);
  await executeM484KeymapSteps(device, work.steps);
  const steps = planM484AdvancedRemoval(decodeM484KeymapSnapshot(await device.readReplies())!, work.restorePoint);
  device.state.base[0] = 0xff;
  await assert.rejects(executeM484KeymapSteps(device, steps), /failed verification/);
  device.readReplies = async () => { throw new Error("timed out"); };
  await assert.rejects(executeM484KeymapSteps(device, steps), /timed out/);
  assert.equal(device.edits.length, 2);
});

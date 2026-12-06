import assert from "node:assert/strict";
import { test } from "node:test";
import { m484FactoryKeymap, M484_KEYMAP_PLANE_SIZE, withM484KeymapBinding } from "./keymap-pages.ts";
import { planM484MacroAssignment, planM484MacroBindingRestore, planM484MacroSlotRestore } from "./research/macro.ts";

test("macro plans stage only one slot and restore the binding before reclaiming it", () => {
  const { base } = m484FactoryKeymap({
    board: "M484", makerCode: "FR", deviceClass: "KB", hardwareCode: "22",
    product: "7272USZAXNHJHERGB", firmware: "V1_13_00", build: "Aug 19 2024 13:42:28",
  })!;
  const fn = withM484KeymapBinding(new Uint8Array(M484_KEYMAP_PLANE_SIZE), 92, Uint8Array.of(0x10, 0x06, 0, 0));
  const macros = Array.from({ length: 10 }, () => new Uint8Array(256));
  macros[1]![255] = 0xff; // Opaque occupied slot. Slot zero is referenced by Fn despite its empty bytes.
  const fixture = { base, fn, macros, fnProtected: [121] };
  const record = new Uint8Array(256);
  record.set([1, 0, 0, 8, 0, 1, 0, 0, 4, 0x10, 0, 25, 4, 0, 0, 0]);
  const { stage, activate, restorePoint } = planM484MacroAssignment(fixture, "base", 91, record);
  assert.equal(restorePoint.slot, 2);
  assert.deepEqual(stage.map(frame => [...frame.subarray(0, 5)]),
    [58, 58, 58, 58, 24].map((length, page) => [0x19, 2, 0, page, length]));
  assert.deepEqual([...activate.subarray(33, 37)], [0x10, 0x1b, 2, 0]);
  const installed = {
    ...fixture,
    base: withM484KeymapBinding(base, 91, restorePoint.binding),
    macros: macros.with(2, record),
  };
  const restore = planM484MacroBindingRestore(installed, restorePoint)!;
  assert.deepEqual([...restore.subarray(33, 37)], [0, 0x1b, 0, 0]);
  assert.throws(() => planM484MacroSlotRestore(installed, restorePoint), /still referenced/);
  assert.throws(() => planM484MacroSlotRestore({
    ...installed, base, fn: withM484KeymapBinding(fn, 92, Uint8Array.of(0x10, 0x06, 2, 0)),
  }, restorePoint), /still referenced/);
  assert.equal(planM484MacroSlotRestore({ ...installed, base }, restorePoint).length, 5);
  assert.equal(planM484MacroBindingRestore({ ...installed, base }, restorePoint), undefined);
  assert.deepEqual(planM484MacroSlotRestore(fixture, restorePoint), []);
  assert.equal(fixture.macros[1]![255], 0xff);
  assert.throws(() => planM484MacroAssignment({ ...fixture, macros: macros.slice(0, 9) }, "base", 91, record), /Complete/);
});

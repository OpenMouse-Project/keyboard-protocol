import assert from "node:assert/strict";
import { test } from "node:test";
import { planM484CleanKeymapTrial, type M484UploadExtent } from "./research/keymap-upload.ts";
import { encodeM484MacroSlot } from "./macro.ts";
import { encodeM484KeymapPage, m484FactoryKeymap } from "./keymap-pages.ts";

const identity = {
  board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR", product: "7272USZAXNHJHERGB",
  firmware: "V1_13_00", build: "Aug 19 2024 13:42:28",
};
const authorization = "replace-with-clean-managed-baseline";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

test("clean M484 trial reproduces vendor framing and changes only the F12 usage", () => {
  const cases: [M484UploadExtent, number][] = [["planes", 20], ["planes-and-macros", 70], ["full", 110]];
  for (const [extent, count] of cases) {
    const plan = planM484CleanKeymapTrial(identity, extent, authorization);
    assert.equal(plan.source, "clean-managed-trial");
    assert.equal(plan.control.length, count);
    assert.equal(plan.apply.length, count);
    assert.deepEqual(plan.control, plan.restore);
    assert.ok(plan.apply.every(frame => frame.length === 63));
    const factory = m484FactoryKeymap(identity)!;
    for (let i = 0; i < 10; i++) {
      assert.deepEqual(plan.control[i], encodeM484KeymapPage("base", i, factory.base));
      assert.equal(hex(plan.control[i + 10]!.subarray(0, 5)), hex(Uint8Array.of(0x18, 2, 0, i, i === 9 ? 24 : 56)));
      assert.ok(plan.control[i + 10]!.subarray(5).every(byte => byte === 0));
    }
    const differences = plan.control.flatMap((frame, i) => Array.from(frame).flatMap((byte, j) =>
      byte === plan.apply[i]![j] ? [] : [[i, j, byte, plan.apply[i]![j]]]));
    assert.deepEqual(differences, [[1, 6, 0x45, 0x68]]);
    if (count >= 70) {
      for (let slot = 0; slot < 10; slot++) {
        for (let page = 0; page < 5; page++) {
          const frame = plan.apply[20 + 5 * slot + page]!;
          assert.deepEqual([...frame.subarray(0, 5)], [0x19, slot, 0, page, page === 4 ? 24 : 58]);
          assert.ok(frame.subarray(5).every(byte => byte === 0));
        }
      }
    }
    if (count === 110) {
      for (let slot = 0; slot < 40; slot++) {
        const frame = plan.apply[70 + slot]!;
        assert.deepEqual([...frame.subarray(0, 5)], [0x22, slot, 0, 0, 50]);
        assert.ok(frame.subarray(5).every(byte => byte === 0));
      }
    }
    plan.apply[0]![0] = 0;
    assert.equal(plan.control[0]![0], 0x18);
    assert.equal(plan.restore[0]![0], 0x18);
  }
});

test("trial rejects a different identity, unknown extent and absent authorization", () => {
  assert.throws(() => planM484CleanKeymapTrial({ ...identity, build: "Aug 20 2024 13:42:28" }, "planes", authorization), /reference build/);
  assert.throws(() => planM484CleanKeymapTrial(identity, "invalid" as M484UploadExtent, authorization), /extent/);
  assert.throws(() => planM484CleanKeymapTrial(identity, "planes", undefined as never), /authorization/);
  assert.throws(() => encodeM484MacroSlot(10, new Uint8Array(256)), /slot/);
  assert.throws(() => encodeM484MacroSlot(0, new Uint8Array(255)), /record/);
});

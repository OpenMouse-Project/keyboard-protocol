import assert from "node:assert/strict";
import { test } from "node:test";
import { REDRAGON_K721WRB_LAYOUT } from "./layout.ts";
import {
  encodeM484KeymapPage, encodeM484OrdinaryBinding, m484FactoryKeymap, m484KeymapBinding,
  M484_KEYMAP_PLANE_SIZE, withM484KeymapBinding,
} from "./keymap-pages.ts";
import { planM484KeymapPages } from "./research/keymap-pages.ts";

const identity = {
  board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR", product: "7272USZAXNHJHERGB",
  firmware: "V1_13_00", build: "Aug 19 2024 13:42:28",
};
const factory = m484FactoryKeymap(identity)!;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

test("the factory base plane covers every populated position and exactly reproduces the tested page", () => {
  assert.equal(factory.source, "factory");
  assert.equal(m484FactoryKeymap({ ...identity, build: "Aug 20 2024 13:42:28" }), undefined);
  assert.equal(m484FactoryKeymap({ ...identity, product: "7272USXYXNHJHERGB" }), undefined);
  for (const key of REDRAGON_K721WRB_LAYOUT.keys) {
    const binding = m484KeymapBinding(factory.base, key.index);
    if (key.factoryUsage !== null) assert.deepEqual(binding, Uint8Array.of(0, key.factoryUsage, 0, 0), key.code);
    else assert.deepEqual(binding, Uint8Array.of(key.code === "KeyFn" ? 1 : 0, 0, 0, 0), key.code);
  }
  assert.equal(hex(encodeM484KeymapPage("base", 1, factory.base)),
    "1800000138004500000000000007120000071100000710000002020000030100000300000000350000001e0000001f00000020000000210000002200000000");
  const f13 = withM484KeymapBinding(factory.base, 16, encodeM484OrdinaryBinding({ kind: "keyboard", usage: 0x68 }));
  assert.equal(hex(encodeM484KeymapPage("base", 1, f13)),
    "1800000138004500000000000000680000071100000710000002020000030100000300000000350000001e0000001f00000020000000210000002200000000");
});

test("rejects vendor Default zero records on any populated base page", () => {
  const vendorDefault = factory.base.slice();
  for (const key of REDRAGON_K721WRB_LAYOUT.keys) {
    if (key.factoryUsage !== null) vendorDefault.fill(0, key.index * 4, key.index * 4 + 4);
  }
  assert.throws(() => encodeM484KeymapPage("base", 1, vendorDefault), /slot 14/);
  assert.throws(() => encodeM484KeymapPage("base", 6, vendorDefault), /slot 88/);
  assert.equal(hex(m484KeymapBinding(factory.base, 91)), "001b0000");
  assert.equal(hex(m484KeymapBinding(vendorDefault, 91)), "00000000");
  assert.throws(() => planM484KeymapPages({ base: vendorDefault, fn: factory.base }, { base: factory.base, fn: factory.base }, []),
    /Missing explicit/); // Recovery frames are subject to the same guard.
});

test("isolates base and Fn writes, preserves opaque neighbors and builds an exact inverse", () => {
  const raw = Uint8Array.of(0x7f, 0xaa, 0xbb, 0xcc);
  const before = {
    base: withM484KeymapBinding(factory.base, 15, raw),
    fn: withM484KeymapBinding(new Uint8Array(M484_KEYMAP_PLANE_SIZE), 131, raw),
  };
  const after = {
    base: withM484KeymapBinding(before.base, 18, encodeM484OrdinaryBinding({ kind: "media", code: 0x13 })),
    fn: withM484KeymapBinding(before.fn, 126, encodeM484OrdinaryBinding({ kind: "mouse", button: 4 })),
  };
  assert.deepEqual(planM484KeymapPages(before, before, [121]), []);
  const changes = planM484KeymapPages(before, after, [121, 131]);
  assert.deepEqual(changes.map(({ layer, page, apply }) => [layer, page, hex(apply.subarray(0, 5))]),
    [["base", 1, "1800000138"], ["fn", 9, "1802000918"]]);
  assert.equal(hex(changes[0]!.apply.subarray(9, 13)), "7faabbcc");
  assert.equal(hex(changes[1]!.apply.subarray(5, 9)), "12000400");
  assert.equal(hex(changes[1]!.apply.subarray(25, 29)), "7faabbcc");
  assert.deepEqual(planM484KeymapPages(after, before, [121]).map(change => change.apply), changes.map(change => change.restore));
  assert.throws(() => planM484KeymapPages(before, after, [126]), /protected/);
});

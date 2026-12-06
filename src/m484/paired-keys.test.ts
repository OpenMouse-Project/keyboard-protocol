import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeM484Request } from "./packets.ts";
import { decodeM484PrcsPage, decodeM484PrcsPower, planM484PrcsTrial } from "./research/paired-keys.ts";

test("PRCS power requires data rather than an empty reply", () => {
  const reply = encodeM484Request([0x24, 2, 0, 0, 6, 1, 0, 0, 0, 0xe0, 0x16]);
  assert.deepEqual(decodeM484PrcsPower(reply), { enabled: true, shortcutUsages: [0xe0, 0x16] });
  assert.equal(decodeM484PrcsPower(encodeM484Request([0x24, 2])), undefined);
  reply[5] = 2;
  assert.equal(decodeM484PrcsPower(reply), undefined);
});

test("PRCS trials require both table pages and preserve unrelated raw entries", () => {
  const power = encodeM484Request([0x24, 2, 0, 0, 6, 0, 0, 0, 0, 0xe0, 0x16]);
  const first = encodeM484Request([0x24, 1, 0, 0, 40, 1, 2, 8, 9]);
  const second = encodeM484Request([0x24, 1, 0, 1, 40, 7, 255, 255, 255, 0, 3, 5, 6]);
  const replies = [power, first, second];
  for (const [index, mode] of (["lastInput", "firstKey", "secondKey", "neutral"] as const).entries()) {
    const trial = { page: 1, slot: 1, mode, usages: [4, 7] } as const;
    const { apply, restore } = planM484PrcsTrial(replies, trial);
    assert.deepEqual([...apply[0]!.subarray(0, 13)], [0x24, 0, 0, 1, 40, 7, 255, 255, 255, 1, index, 4, 7]);
    assert.deepEqual([...apply[1]!.subarray(0, 6)], [0x24, 3, 0, 0, 1, 1]);
    assert.deepEqual([...restore[0]!.subarray(0, 6)], [0x24, 3, 0, 0, 1, 0]);
    assert.deepEqual(restore[1]!.subarray(3), second.subarray(3));
    assert.throws(() => planM484PrcsTrial([power, second], trial), /baseline/);
    assert.throws(() => planM484PrcsTrial(replies, { ...trial, usages: [4, 8] }), /current pair/);
  }
});

test("PRCS recognizes priority modes and preserves unknown records and empty slot markers", () => {
  const frame = encodeM484Request([0x24, 1, 0, 1, 40,
    1, 0, 4, 7, 1, 1, 4, 7, 1, 2, 4, 7, 1, 3, 4, 7,
    7, 255, 255, 255, 1, 9, 4, 7, 0, 3, 4, 7]);
  const reply = decodeM484PrcsPage(frame)!;
  assert.equal(reply.page, 1);
  assert.equal(reply.slots.length, 10);
  assert.deepEqual(reply.slots.slice(0, 4).map(slot => slot.state === "pair" && slot.mode),
    ["lastInput", "firstKey", "secondKey", "neutral"]);
  assert.deepEqual(reply.slots[2], { state: "pair", raw: [1, 2, 4, 7], mode: "secondKey", usages: [4, 7] });
  assert.deepEqual(reply.slots[4], { raw: [7, 255, 255, 255], state: "empty" });
  assert.deepEqual(reply.slots[5], { raw: [1, 9, 4, 7], state: "unknown" });
  assert.deepEqual(reply.slots[6], { raw: [0, 3, 4, 7], state: "empty" });
  assert.equal(decodeM484PrcsPage(frame.subarray(0, 45)), undefined);
  frame[3] = 2;
  assert.equal(decodeM484PrcsPage(frame), undefined);
});

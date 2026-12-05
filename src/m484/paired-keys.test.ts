import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeM484Request } from "./packets.ts";
import { decodeM484PrcsPage, decodeM484PrcsPower } from "./paired-keys.ts";

test("PRCS power requires data rather than an empty reply", () => {
  const reply = encodeM484Request([0x24, 2, 0, 0, 6, 1, 0, 0, 0, 0xe0, 0x16]);
  assert.deepEqual(decodeM484PrcsPower(reply), { enabled: true, shortcutUsages: [0xe0, 0x16] });
  assert.equal(decodeM484PrcsPower(encodeM484Request([0x24, 2])), undefined);
  reply[5] = 2;
  assert.equal(decodeM484PrcsPower(reply), undefined);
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

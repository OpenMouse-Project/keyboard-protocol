import assert from "node:assert/strict";
import test from "node:test";
import {
  IROK_MG68_DEVICE_ID,
  IROK_MG68_KEYS,
  IROK_MG68_LIGHT_EFFECTS,
  IROK_MG68_MAG_SUBOP,
  irokMg68BuildCustomColorChunks,
  irokMg68BuildMacroWriteChunks,
  irokMg68BuildMagWritePagesU16,
  irokMg68BuildSetKeyboardInfo,
  irokMg68BuildSetLighting,
  irokMg68BuildSetPollingRate,
  irokMg68DecodeDksFlag,
  irokMg68DecodeKeyboardInfo,
  irokMg68DecodeLighting,
  irokMg68DecodeMacro,
  irokMg68DecodePollingRate,
  irokMg68EncodeDksFlag,
} from "./irok-mg68.ts";
import { AttackSharkR82HEKeyboardHidClient } from "../drivers/attackshark/hid.ts";

function sumOk(frame: Uint8Array, pos: number): boolean {
  let s = 0;
  for (let i = 0; i <= pos; i += 1) s += frame[i] ?? 0;
  return (s & 0xff) === 0xff;
}

test("IROK MG68 layout has 68 unique slots summing to 16u per row", () => {
  assert.equal(IROK_MG68_KEYS.length, 68);
  assert.equal(new Set(IROK_MG68_KEYS.map((k) => k.slot)).size, 68);
  for (let row = 0; row < 5; row += 1) {
    const keys = IROK_MG68_KEYS.filter((k) => k.row === row);
    const width = keys.reduce((acc, k) => acc + k.w, 0);
    assert.equal(width, 16, `row ${row} width`);
  }
  assert.equal(IROK_MG68_KEYS.find((k) => k.slot === 69)?.hid, 0x34);
  assert.equal(IROK_MG68_KEYS.find((k) => k.slot === 65)?.inoperable, true);
});

test("IROK MG68 lighting uses byte-8 checksum, inverted speed, and direction 2<->3 swap", () => {
  const frame = irokMg68BuildSetLighting({
    effect: 4,
    speed: 3,
    brightness: 4,
    direction: 2,
    rainbow: true,
    rgb: { r: 10, g: 20, b: 30 },
  });
  assert.equal(frame[0], 0x07);
  assert.equal(frame[1], 4);
  assert.equal(frame[2], 1);
  assert.equal(frame[3], 4);
  assert.equal(frame[4], 0x38);
  assert.ok(sumOk(frame, 8));
  const reply = frame.slice();
  reply[0] = 0x87;
  assert.deepEqual(irokMg68DecodeLighting(reply), {
    effect: 4,
    speed: 3,
    brightness: 4,
    direction: 2,
    rainbow: true,
    rgb: { r: 10, g: 20, b: 30 },
  });
  assert.ok(IROK_MG68_LIGHT_EFFECTS.some((e) => e.id === 13));
});

test("IROK MG68 polling rate, keyboard info, deadzone LE order, custom RGB, DKS, and macro codecs", () => {
  const rate = irokMg68BuildSetPollingRate(4000);
  assert.equal(rate[0], 0x03);
  assert.equal(rate[2], 1);
  assert.ok(sumOk(rate, 7));
  const rateReply = rate.slice();
  rateReply[0] = 0x83;
  assert.equal(irokMg68DecodePollingRate(rateReply), 4000);

  const rawInfo = new Uint8Array(64);
  rawInfo.set([0x89, 0, 0, 1, 2, 0, 0, 0x76]);
  const info = irokMg68DecodeKeyboardInfo(rawInfo);
  assert.equal(info.touchGuard, true);
  assert.equal(info.rtStabilization, 50);
  const nextInfo = irokMg68BuildSetKeyboardInfo(info.raw, { touchGuard: false, rtStabilization: 100 });
  assert.equal(nextInfo[3], 0);
  assert.equal(nextInfo[4], 4);
  assert.ok(sumOk(nextInfo, 7));

  const dz = Array.from({ length: 126 }, (_, i) => (i === 9 ? 0x012c : 30));
  const pages = irokMg68BuildMagWritePagesU16(IROK_MG68_MAG_SUBOP.deadzone, dz, true);
  assert.equal(pages.length, 5);
  assert.equal(pages[0]![8 + 18], 0x2c);
  assert.equal(pages[0]![8 + 19], 0x01);
  assert.equal(pages[4]![4], 1);

  const rgbChunks = irokMg68BuildCustomColorChunks(new Map([[1, { r: 255, g: 128, b: 64 }]]));
  assert.equal(rgbChunks.length, 7);
  assert.equal(rgbChunks[0]![8 + 3], 255);
  assert.equal(rgbChunks[0]![8 + 4], 128);
  assert.equal(rgbChunks[0]![8 + 5], 64);
  assert.equal(rgbChunks[6]![5], 1);

  const flag = irokMg68EncodeDksFlag([1, 2, 2, 0]);
  assert.deepEqual(irokMg68DecodeDksFlag(flag), [1, 2, 2, 0]);

  const chunks = irokMg68BuildMacroWriteChunks(0, [
    { hid: 0x04, press: true, delayMs: 25 },
    { hid: 0x04, press: false, delayMs: 200 },
  ], 1, 2);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0]![0], 0x0b);
  assert.equal(chunks[0]![4], 1);
  assert.equal(chunks[0]![8], 2);

  const decoded = irokMg68DecodeMacro([new Uint8Array([2, 0, 0x04, 0x80 | 20, 0x04, 0x00, 0xc8, 0x00, 0, 0])]);
  assert.equal(decoded.repeatCount, 2);
  assert.deepEqual(decoded.steps, [
    { hid: 0x04, press: true, delayMs: 20 },
    { hid: 0x04, press: false, delayMs: 200 },
  ]);
});

test("AttackSharkR82HEKeyboardHidClient identifies device id 2504 as IROK MG68", async () => {
  let lastCmd = 0;
  const fake: any = {
    vendorId: 0x3151,
    productId: 0x502d,
    opened: false,
    collections: [{ usagePage: 0xffff, usage: 0x0002, children: [] }],
    open: async () => { fake.opened = true; },
    close: async () => { fake.opened = false; },
    sendFeatureReport: async (_id: number, data: Uint8Array) => { lastCmd = data[0] ?? 0; },
    receiveFeatureReport: async () => {
      const r = new Uint8Array(64);
      if (lastCmd === 0x8f) r.set([0x8f, IROK_MG68_DEVICE_ID & 0xff, IROK_MG68_DEVICE_ID >> 8, 0, 0, 0, 0, 0x02, 0x03]);
      return new DataView(r.buffer);
    },
  };
  const client = new AttackSharkR82HEKeyboardHidClient(fake);
  const status = await client.readStatus();
  assert.equal(status.brand, "IROK");
  assert.equal(status.name, "IROK MG68");
  assert.equal(status.ui?.family, "irok-mg68");
  assert.equal(status.firmwareVersion, "3.02");
  assert.equal(status.attackshark, null);
  assert.deepEqual(status.irok, { model: "mg68", deviceId: 2504, countsPerMm: 100, minCount: 1, maxCount: 340 });
});

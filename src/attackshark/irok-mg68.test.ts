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

  const flag = irokMg68EncodeDksFlag([1, 3, 2, 0]);
  assert.deepEqual(irokMg68DecodeDksFlag(flag), [1, 3, 2, 0]);
  assert.notEqual(irokMg68EncodeDksFlag([1, 0, 3, 0]), irokMg68EncodeDksFlag([1, 0, 2, 0]));
  assert.deepEqual(irokMg68DecodeDksFlag(irokMg68EncodeDksFlag([1, 0, 3, 0])), [1, 0, 3, 0]);

  const chunks = irokMg68BuildMacroWriteChunks(0, [
    { hid: 0x04, press: true, delayMs: 0 },
    { hid: 0x04, press: false, delayMs: 200 },
  ], 1, 300);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0]![0], 0x0b);
  assert.equal(chunks[0]![4], 1);
  assert.equal(chunks[0]![8], 300 & 0xff);
  assert.equal(chunks[0]![9], 300 >> 8);
  const reassembled = new Uint8Array(256);
  reassembled.set(chunks[0]!.subarray(8, 64), 0);
  const rtZero = irokMg68DecodeMacro([reassembled.subarray(0, 64)]);
  assert.equal(rtZero.repeatCount, 300);
  assert.deepEqual(rtZero.steps, [
    { hid: 0x04, press: true, delayMs: 0 },
    { hid: 0x04, press: false, delayMs: 200 },
  ]);

  const manySteps = Array.from({ length: 60 }, (_, i) => ({ hid: 0x04 + (i % 10), press: i % 2 === 0, delayMs: 20 }));
  const multiChunks = irokMg68BuildMacroWriteChunks(0, manySteps, 1, 2);
  assert.equal(multiChunks.length, 3);
  const flat = new Uint8Array(256);
  multiChunks.forEach((c, idx) => flat.set(c.subarray(8, 64), idx * 56));
  const multiDec = irokMg68DecodeMacro([flat.subarray(0, 64), flat.subarray(64, 128), flat.subarray(128, 192), flat.subarray(192, 256)]);
  assert.equal(multiDec.steps.length, 60);
  assert.deepEqual(multiDec.steps, manySteps);
  assert.deepEqual(irokMg68DecodeMacro([new Uint8Array(64).fill(0xff)]), { repeatCount: 1, steps: [] });
  assert.throws(() => irokMg68BuildMacroWriteChunks(0, Array.from({ length: 130 }, () => ({ hid: 0x04, press: true, delayMs: 20 }))), RangeError);

  const decoded = irokMg68DecodeMacro([new Uint8Array([2, 0, 0x04, 0x80 | 20, 0x04, 0x00, 0xc8, 0x00, 0, 0])]);
  assert.equal(decoded.repeatCount, 2);
  assert.deepEqual(decoded.steps, [
    { hid: 0x04, press: true, delayMs: 20 },
    { hid: 0x04, press: false, delayMs: 200 },
  ]);
});

test("AttackSharkR82HEKeyboardHidClient gates MG68 methods on model and validates before writing", async () => {
  const sent: Uint8Array[] = [];
  const makeFake = (deviceId: number): any => ({
    vendorId: 0x3151,
    productId: 0x502d,
    opened: false,
    collections: [{ usagePage: 0xffff, usage: 0x0002, children: [] }],
    open: async function () { this.opened = true; },
    close: async function () { this.opened = false; },
    sendFeatureReport: async (_id: number, data: Uint8Array) => { sent.push(data.slice()); },
    receiveFeatureReport: async () => {
      const last = sent[sent.length - 1] ?? new Uint8Array(64);
      const r = new Uint8Array(64);
      if (last[0] === 0x8f) r.set([0x8f, deviceId & 0xff, deviceId >> 8, 0, 0, 0, 0, 0x02, 0x03]);
      else if (last[0] === 0x84) { r[0] = 0x84; r[1] = 2; r[7] = (0xff - 0x84 - 2) & 0xff; }
      return new DataView(r.buffer);
    },
  });
  const r82 = new AttackSharkR82HEKeyboardHidClient(makeFake(2844));
  await assert.rejects(() => r82.writeMagnetColumnU16(0, Array(126).fill(100)), /only supported on the IROK MG68/);

  sent.length = 0;
  const mg68 = new AttackSharkR82HEKeyboardHidClient(makeFake(IROK_MG68_DEVICE_ID));
  await assert.rejects(() => mg68.setDksKey(9, {
    pressCount: -1,
    actions: [[0, 0, 4, 0], [0, 0, 5, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    flags: [[1, 0, 0, 1], [0, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  }), RangeError);
  assert.equal(sent.some((f) => f[0] === 0x0a), false);

  sent.length = 0;
  await mg68.writeKeymapSlot(9, [0, 0, 4, 0], 0, true);
  const kmWrite = sent.find((f) => f[0] === 0x0a);
  assert.equal(kmWrite?.[1], 2);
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

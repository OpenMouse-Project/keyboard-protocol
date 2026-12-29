import assert from "node:assert/strict";
import test from "node:test";
import {
  IROK_MG68_DEVICE_ID,
  IROK_MG68_KEYS,
  IROK_MG68_LIGHT_EFFECTS,
  IROK_MG68_MAG_SUBOP,
  irokMg68BuildCustomColorChunks,
  irokMg68BuildFnWriteSlot,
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
  await assert.rejects(() => mg68.writeKeymapSlot(9, [0, 0, 4, 0], 0, true), /did not confirm the key assignment/);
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

function simulatedMg68({ badModeReads = 0, badReply = "echo", ignore = () => false, bad = () => false }: {
  badModeReads?: number;
  badReply?: "echo" | "zero";
  ignore?: (frame: Uint8Array) => boolean;
  bad?: (frame: Uint8Array) => boolean;
} = {}) {
  const columns = new Map<number, Uint8Array>();
  const column = (subop: number) => columns.get(subop) ?? columns.set(subop, new Uint8Array(512)).get(subop)!;
  const width = (subop: number) => (subop === 8 ? 4 : [5, 7, 9].includes(subop) ? 1 : 2);
  const keymap = new Uint8Array(4 * 4 * 512);
  const fn = new Uint8Array(512);
  const sleep = new Uint8Array(64);
  sleep[0] = 0x91;
  const macro = new Uint8Array(256).fill(0xff);
  let pending: Uint8Array[] = [];
  const sent: Uint8Array[] = [];
  let reply = new Uint8Array(64);
  let badLeft = badModeReads;
  const answer = (bytes: ArrayLike<number>) => { reply = new Uint8Array(64); reply.set(Array.from(bytes).slice(0, 64)); };
  const device: any = {
    vendorId: 0x3151, productId: 0x502d, opened: false,
    collections: [{ usagePage: 0xffff, usage: 0x0002, children: [] }],
    open: async () => { device.opened = true; },
    close: async () => { device.opened = false; },
    receiveFeatureReport: async () => new DataView(reply.slice().buffer),
    sendFeatureReport: async (_id: number, data: Uint8Array) => {
      const f = Uint8Array.from(data);
      sent.push(f);
      answer(f);
      if (f[0] === 0x8f) return answer([0x8f, IROK_MG68_DEVICE_ID & 0xff, IROK_MG68_DEVICE_ID >> 8, 0, 0, 0, 0, 0x02, 0x03]);
      if (f[0] === 0x84) return answer([0x84, 1, 0, 0, 0, 0, 0, (0xff - 0x85) & 0xff]);
      if (bad(f)) return badReply === "echo" ? undefined : answer([]);
      if (f[0] === 0x8a) return answer(keymap.subarray(f[1]! * 2048 + f[4]! * 512 + (f[2] === 0xff ? f[3]! * 64 : f[2]! * 4)));
      if (f[0] === 0x90) return answer(fn.subarray(f[4]! * 64));
      if (f[0] === 0x91) return answer(sleep);
      if (f[0] === 0x8b) return answer(macro.subarray(f[2]! * 64));
      if (f[0] === 0xe5) {
        if (f[1] === 7 && badLeft > 0) {
          badLeft -= 1;
          return badReply === "echo" ? undefined : answer([]);
        }
        return answer(column(f[1]!).subarray(f[2] === 1 ? f[3]! * 64 : f[3]! * width(f[1]!)));
      }
      if (ignore(f)) return;
      if (f[0] === 0x10) fn.set(f.subarray(8, 12), f[3]! * 4);
      if (f[0] === 0x11) sleep.set(f.subarray(1), 1);
      if (f[0] === 0x0a) keymap.set(f.subarray(8, 12), f[1]! * 2048 + f[6]! * 512 + f[2]! * 4);
      if (f[0] === 0x0b) macro.set(f.subarray(8, 8 + Math.min(56, 256 - f[2]! * 56)), f[2]! * 56);
      if (f[0] === 0x65) {
        pending.push(f);
        if (f[4] !== 1) return;
        for (const w of pending) column(w[1]!).set(w[2] === 1 ? w.subarray(8, 64) : w.subarray(8, 8 + width(w[1]!)), w[2] === 1 ? w[3]! * 56 : w[3]! * width(w[1]!));
        pending = [];
      }
    },
  };
  const modes = column(IROK_MG68_MAG_SUBOP.keyMode);
  [[9, 0x80], [14, 0x80], [15, 0x80], [21, 0x80], [33, 2], [39, 3]].forEach(([slot, mode]) => { modes[slot!] = mode!; });
  return { client: new AttackSharkR82HEKeyboardHidClient(device), sent, modes, column, keymap };
}

type Mg68Client = AttackSharkR82HEKeyboardHidClient;
const SPECIAL_KEYS: [string, (client: Mg68Client) => Promise<void>, [slot: number, mode: number][]][] = [
  ["toggle", (c) => c.setTglKey(9, [0, 0, 4, 0]), [[9, 0x84]]],
  ["mod tap", (c) => c.setMtKey(45, { tap: [0, 0, 13, 0], hold: [0, 0, 0xe0, 0], durationSteps: 20 }), [[45, 3]]],
  ["dynamic", (c) => c.setDksKey(45, {
    pressCount: 300,
    actions: [[0, 0, 4, 0], [0, 0, 5, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    flags: [[1, 0, 0, 1], [0, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  }), [[45, 2]]],
  ["opposing", (c) => c.setKmePair(9, 21, "last"), [[9, 0x87], [21, 0x87]]],
  ["opposing, first key wins", (c) => c.setKmePair(9, 21, "a-first"), [[9, 0x89], [21, 0x8a]]],
  ["opposing, second key wins", (c) => c.setKmePair(9, 21, "b-first"), [[9, 0x8a], [21, 0x89]]],
  ["opposing off", (c) => c.setKmePair(33, 39, "off"), [[33, 0], [39, 0]]],
  ["cleared", (c) => c.clearAdvancedKey(33, 10), [[33, 0]]],
];

test("IROK MG68 special keys change only their own key modes", async () => {
  for (const [name, change, expected] of SPECIAL_KEYS) {
    const { client, sent, modes } = simulatedMg68();
    const wanted = modes.slice();
    for (const [slot, mode] of expected) wanted[slot] = mode;
    await change(client);
    assert.deepEqual(modes, wanted, name);
    assert.equal(sent.some((f) => f[0] === 0x65 && f[1] === 7 && f[2] === 1), false, name);
  }
});

test("IROK MG68 special keys survive a bad key mode reply", async () => {
  for (const [name, change] of SPECIAL_KEYS) {
    const echoed = simulatedMg68({ badModeReads: 2 });
    await change(echoed.client);
    assert.equal(echoed.modes[14], 0x80, name);

    for (const [badReply, badModeReads, message] of [["echo", 99, /did not answer with its magnetic values/], ["zero", 2, /different values on two reads/]] as const) {
      const { client, sent, modes } = simulatedMg68({ badReply, badModeReads });
      const before = modes.slice();
      await assert.rejects(() => change(client), message, name);
      assert.deepEqual(modes, before, name);
      assert.equal(sent.some((f) => f[0] === 0x65 || f[0] === 0x0a), false, name);
    }
  }
});

test("IROK MG68 reports changes the keyboard ignored", async () => {
  const magnetic = simulatedMg68({ ignore: (f) => f[0] === 0x65 }).client;
  for (const [name, change] of SPECIAL_KEYS) await assert.rejects(() => change(magnetic), /did not confirm/, name);
  await assert.rejects(() => magnetic.writeMagnetSlotU8(IROK_MG68_MAG_SUBOP.mtLongPressTime, 9, [20]), /did not confirm/);
  await assert.rejects(() => magnetic.writeMagnetColumnU8(IROK_MG68_MAG_SUBOP.mtLongPressTime, Array(126).fill(20)), /did not confirm/);
  await assert.rejects(() => magnetic.writeMagnetColumnU16(IROK_MG68_MAG_SUBOP.deadzone, Array(126).fill(30)), /did not confirm/);

  const keys = simulatedMg68({ ignore: (f) => [0x0a, 0x0b, 0x10, 0x11].includes(f[0]!) }).client;
  await assert.rejects(() => keys.writeFnSlot(9, [0, 0, 5, 0]), /did not confirm the Fn key assignment/);
  await assert.rejects(() => keys.setSleepTime({ wireless24: 300 }), /did not confirm the sleep timer/);
  await assert.rejects(() => keys.writeKeymapSlot(9, [0, 0, 5, 0]), /did not confirm the key assignment/);
  await assert.rejects(() => keys.setMtKey(9, { tap: [0, 0, 4, 0], hold: [0, 0, 5, 0], durationSteps: 20 }), /did not confirm the key assignment/);
  await assert.rejects(() => keys.writeMacro(0, [{ hid: 4, press: true, delayMs: 20 }]), /did not confirm the macro/);

  const [, modTap, dynamic, opposing] = SPECIAL_KEYS.map(([, change]) => change);
  for (const [change, subop, message] of [
    [modTap, IROK_MG68_MAG_SUBOP.mtLongPressTime, /the hold time/],
    [dynamic, IROK_MG68_MAG_SUBOP.dynamicPressTravel, /the dynamic key travel/],
    [dynamic, IROK_MG68_MAG_SUBOP.dynamicKeyFlag, /the dynamic key actions/],
    [opposing, IROK_MG68_MAG_SUBOP.kmePair, /the opposing keys/],
  ] as const) await assert.rejects(() => change!(simulatedMg68({ ignore: (f) => f[0] === 0x65 && f[1] === subop }).client), message);

  const other = simulatedMg68({ ignore: (f) => { if (f[0] === 0x65 && f[1] === IROK_MG68_MAG_SUBOP.keyMode) other.modes[50] = 4; return false; } });
  await assert.rejects(() => opposing!(other.client), /did not confirm the key modes/);
});

test("IROK MG68 writes and reads back its magnetic columns and keys", async () => {
  const { client, column, keymap } = simulatedMg68();
  const values = Array.from({ length: 126 }, (_, slot) => slot * 3);
  assert.deepEqual(await client.writeMagnetColumnU16(IROK_MG68_MAG_SUBOP.deadzone, values), values);
  assert.deepEqual(await client.readDeadzone(), values);
  assert.equal(column(IROK_MG68_MAG_SUBOP.deadzone)[125 * 2], 375 & 0xff);
  assert.equal((await client.writeMagnetSlotU8(IROK_MG68_MAG_SUBOP.mtLongPressTime, 9, [20]))[9], 20);
  for (const layer of [0, 1]) {
    assert.equal((await client.writeKeymapSlot(9, [0, 0, 5 + layer, 0], layer)).usage, 5 + layer);
    assert.equal(keymap[2048 + layer * 512 + 9 * 4 + 2], 5 + layer);
  }
});

test("IROK MG68 macros end where they should and reject values the keyboard can't store", async () => {
  const { client } = simulatedMg68();
  const events = (count: number) => Array.from({ length: count }, (_, i) => ({ hid: 4 + (i >> 1), press: i % 2 === 0, delayMs: 20 }));
  for (const count of [127, 27, 60, 55, 0]) assert.deepEqual((await client.writeMacro(0, events(count))).steps, events(count));
  assert.equal((await client.writeMacro(0, events(2), 1, 65534)).repeatCount, 65534);
  assert.throws(() => irokMg68BuildMacroWriteChunks(0, events(2), 1, 65535), RangeError);
  assert.throws(() => irokMg68BuildFnWriteSlot(1, [0, 0, 300, 0]), RangeError);
  await assert.rejects(() => client.setKmePair(9, 9, "last"), RangeError);
});

test("IROK MG68 key changes survive one bad reply after the save", async () => {
  const [, modTap, dynamic] = SPECIAL_KEYS.map(([, change]) => change);
  for (const badReply of ["echo", "zero"] as const) {
    for (const [change, mode] of [[modTap, 3], [dynamic, 2]] as const) {
      let saved = false;
      let left = 2;
      const { client, modes } = simulatedMg68({ badReply, ignore: (f) => { saved ||= f[0] === 0x0a; return false; }, bad: (f) => saved && f[0] === 0x8a && left-- > 0 });
      await change!(client);
      assert.equal(modes[45], mode, badReply);
    }
  }
});

test("IROK MG68 key changes go to the active profile even when its first reply is late", async () => {
  let left = 0;
  const { client, keymap } = simulatedMg68({ bad: (f) => f[0] === 0x84 && left-- > 0 });
  await client.readStatus();
  left = 1;
  await client.writeKeymapSlot(9, [0, 0, 5, 0]);
  assert.deepEqual([0, 1].map((profile) => keymap[profile * 2048 + 9 * 4 + 2]), [0, 5]);
});

test("IROK MG68 special keys confirm again after one empty reply", async () => {
  for (const [name, change] of SPECIAL_KEYS) {
    let committed = false;
    let left = 1;
    const { client } = simulatedMg68({
      badReply: "zero",
      ignore: (f) => { committed ||= f[0] === 0x65 && f[4] === 1; return false; },
      bad: (f) => committed && f[0] === 0xe5 && f[1] !== IROK_MG68_MAG_SUBOP.keyMode && left-- > 0,
    });
    await assert.doesNotReject(() => change(client), name);

    committed = false;
    left = 1;
    const modes = simulatedMg68({
      badReply: "zero",
      ignore: (f) => { committed ||= f[0] === 0x65 && f[4] === 1; return false; },
      bad: (f) => committed && f[0] === 0xe5 && f[1] === IROK_MG68_MAG_SUBOP.keyMode && left-- > 0,
    });
    await assert.doesNotReject(() => change(modes.client), name);
  }
});

test("IROK MG68 travel changes never write an echoed page to other keys", async () => {
  for (const badReads of [2, 99]) {
    let left = badReads;
    const { client, sent, column } = simulatedMg68({ bad: (f) => f[0] === 0xe5 && f[1] === 0 && f[3] === 1 && left-- > 0 });
    const travel = column(0);
    for (let slot = 0; slot < 126; slot += 1) travel[slot * 2] = 150;
    const changes = [9, 14].map((slot) => ({ slot, count: 100 }));
    if (badReads === 99) {
      await assert.rejects(() => client.writeActuationSlots(changes), /did not answer with its magnetic values/);
      assert.equal(sent.some((f) => f[0] === 0x65), false);
    } else {
      await client.writeActuationSlots(changes);
      assert.deepEqual([...Array(126).keys()].filter((slot) => travel[slot * 2] !== 150 || travel[slot * 2 + 1] !== 0), [9, 14]);
    }
  }
});

test("IROK MG68 travel values that look like the start of a request are still read", async () => {
  const { client, column } = simulatedMg68();
  column(0).set([0xe5, 0, 1, 1, 150], 32 * 2);
  assert.deepEqual((await client.readMagnetU16(0)).slice(32, 35), [229, 257, 150]);
});

test("IROK MG68 frees the former partner of an opposing key", async () => {
  for (const [name, change, expected] of [
    ["new partner", (c: Mg68Client) => c.setKmePair(9, 33, "last"), [0x87, 0x80, 7]],
    ["cleared", (c: Mg68Client) => c.clearAdvancedKey(9, 7), [0x80, 0x80, 2]],
    ["toggle", (c: Mg68Client) => c.setTglKey(9, [0, 0, 4, 0]), [0x84, 0x80, 2]],
  ] as const) {
    const { client, modes } = simulatedMg68();
    await client.setKmePair(9, 21, "last");
    await change(client);
    assert.deepEqual([9, 21, 33].map((slot) => modes[slot]), expected, name);
  }
});

test("IROK MG68 clearing a special key puts the printed key back on the higher layers", async () => {
  const { client, sent, keymap } = simulatedMg68();
  const key = IROK_MG68_KEYS.find(({ slot }) => slot === 45)!;
  await client.setMtKey(45, { tap: [0, 0, 13, 0], hold: [0, 0, 0xe0, 0], durationSteps: 20 });
  await client.clearAdvancedKey(45, 5);
  assert.deepEqual([0, 1, 2].map((layer) => keymap[2048 + layer * 512 + 45 * 4 + 2]), [5, key.hid, key.hid]);
  assert.equal(sent.some((f) => f[0] === 0x8a && f[2] === 0xff && f[4]! > 0), false);
});

test("IROK MG68 waits for the reset and rereads stored columns, but not the live ones", async () => {
  const { client } = simulatedMg68();
  const waits: number[] = [];
  const real = globalThis.setTimeout;
  globalThis.setTimeout = ((run: () => void, ms: number) => { waits.push(ms); return real(run, 0); }) as typeof setTimeout;
  try {
    await client.factoryReset();
  } finally {
    globalThis.setTimeout = real;
  }
  assert.ok(waits.includes(2000));

  let reads = 0;
  const moving = simulatedMg68({ bad: (f) => { if (f[0] === 0xe5 && f[3] === 0) moving.column(f[1]!)[20] = reads++; return false; } });
  await assert.rejects(() => moving.client.readDeadzone(), /different values on two reads/);
  await assert.rejects(() => moving.client.readKeyModes(), /different values on two reads/);
  await moving.client.readLiveTravel();
});

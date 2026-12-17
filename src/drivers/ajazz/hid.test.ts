import assert from "node:assert/strict";
import test from "node:test";

import {
  AJAZZ_AK820_PRO_DEFAULT_SYSTEM,
  AJAZZ_AK820_PRO_DONGLE_PID,
  AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE,
  AJAZZ_AK820_PRO_VENDOR_ID,
  AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE,
  AJAZZ_AK820_PRO_WIRED_PID,
  AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE,
  AJAZZ_LEGACY_CMD,
  AJAZZ_WIRELESS_CMD,
  ajazzMacroDataLength,
  ajazzSum16,
  ajazzWirelessChecksum,
  type AjazzMacroDef,
} from "../../ajazz/index.js";
import { AjazzAk820ProHidClient } from "./hid.ts";

const bytesOf = (data: BufferSource) => ArrayBuffer.isView(data)
  ? Uint8Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
  : Uint8Array.from(new Uint8Array(data));

const isCommand = (packet: Uint8Array, cmd: number) => packet[0] === 0x04 && packet[1] === cmd;

function fakeWiredDevice(badCommits = 0, failFrom = Infinity): HIDDevice & { featureWrites: Uint8Array[] } {
  const featureWrites: Uint8Array[] = [];
  let pending: Uint8Array[] = [];
  let commits = 0;
  return {
    vendorId: AJAZZ_AK820_PRO_VENDOR_ID,
    productId: AJAZZ_AK820_PRO_WIRED_PID,
    productName: "AK820",
    opened: false,
    collections: [
      {
        usagePage: AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE,
        usage: 0x01,
        featureReports: [{ reportId: 0, items: [{ reportCount: 64, reportSize: 8 }] }],
        outputReports: [],
        inputReports: [],
        children: [],
      },
    ],
    open: async function () { this.opened = true; },
    close: async function () { this.opened = false; },
    sendFeatureReport: async (_id: number, data: BufferSource) => {
      const bytes = bytesOf(data);
      featureWrites.push(bytes);
      pending.push(bytes);
    },
    receiveFeatureReport: async () => {
      const reply = new Uint8Array(64);
      const last = pending.at(-1);
      if (last && isCommand(last, AJAZZ_LEGACY_CMD.COMMIT)) {
        let sum = pending.slice(0, -1).reduce((acc, packet) => (acc + ajazzSum16(packet)) & 0xffff, 0);
        if (commits < badCommits || commits >= failFrom) sum = (sum + 1) & 0xffff;
        commits += 1;
        reply[4] = sum & 0xff;
        reply[5] = sum >> 8;
      }
      pending = [];
      return new DataView(reply.buffer);
    },
    featureWrites,
  } as unknown as HIDDevice & { featureWrites: Uint8Array[] };
}

type DongleMode = "echo" | "silent" | "reject";

function fakeDongleDevice(outputBytes = 32, mode: DongleMode = "echo"): HIDDevice & { outputWrites: Uint8Array[] } {
  const outputWrites: Uint8Array[] = [];
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  return {
    vendorId: AJAZZ_AK820_PRO_VENDOR_ID,
    productId: AJAZZ_AK820_PRO_DONGLE_PID,
    productName: "2.4G Dongle",
    opened: false,
    collections: [
      {
        usagePage: AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE,
        usage: 0x61,
        featureReports: [],
        outputReports: outputBytes > 0 ? [{ reportId: 0, items: [{ reportCount: outputBytes, reportSize: 8 }] }] : [],
        inputReports: [{ reportId: 0, items: [{ reportCount: 32, reportSize: 8 }] }],
        children: [],
      },
    ],
    open: async function () { this.opened = true; },
    close: async function () { this.opened = false; },
    addEventListener: (_type: string, fn: (event: HIDInputReportEvent) => void) => { listeners.add(fn); },
    removeEventListener: (_type: string, fn: (event: HIDInputReportEvent) => void) => { listeners.delete(fn); },
    sendReport: async (_id: number, data: BufferSource) => {
      const view = bytesOf(data);
      outputWrites.push(view);
      if (mode === "reject") throw new Error("send failed");
      if (mode === "silent") return;
      const reply = new Uint8Array(32);
      reply.set(view.subarray(0, 3));
      if (view[0] === AJAZZ_WIRELESS_CMD.PING) reply[3] = 78;
      reply[31] = ajazzWirelessChecksum(reply);
      queueMicrotask(() => {
        const event = { reportId: 0, data: new DataView(reply.buffer) } as HIDInputReportEvent;
        for (const fn of listeners) fn(event);
      });
    },
    outputWrites,
  } as unknown as HIDDevice & { outputWrites: Uint8Array[] };
}

function fakeScreenDevice(ack: number[] | null = [0x01, 0x5a, 0x02]): HIDDevice & { blocks: number } {
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  const device = {
    vendorId: AJAZZ_AK820_PRO_VENDOR_ID,
    productId: AJAZZ_AK820_PRO_WIRED_PID,
    opened: false,
    blocks: 0,
    collections: [{
      usagePage: AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE,
      usage: 0x01,
      featureReports: [],
      outputReports: [{ reportId: 0, items: [{ reportCount: 4096, reportSize: 8 }] }],
      inputReports: [{ reportId: 0, items: [{ reportCount: 64, reportSize: 8 }] }],
      children: [],
    }],
    open: async function () { this.opened = true; },
    close: async function () { this.opened = false; },
    addEventListener: (_type: string, fn: (event: HIDInputReportEvent) => void) => { listeners.add(fn); },
    removeEventListener: (_type: string, fn: (event: HIDInputReportEvent) => void) => { listeners.delete(fn); },
    sendReport: async () => {
      device.blocks += 1;
      if (!ack) return;
      queueMicrotask(() => {
        const event = { reportId: 0, data: new DataView(new Uint8Array(ack).buffer) } as HIDInputReportEvent;
        for (const fn of listeners) fn(event);
      });
    },
  };
  return device as unknown as HIDDevice & { blocks: number };
}

const noWait = async () => {};

const commitCount = (writes: Uint8Array[]) => writes.filter((packet) => isCommand(packet, AJAZZ_LEGACY_CMD.COMMIT)).length;

const lastSystemPacket = (writes: Uint8Array[]) => {
  const index = writes.findLastIndex((packet) => isCommand(packet, AJAZZ_LEGACY_CMD.SLEEP));
  return writes[index + 1]!;
};

const macro = (id: number, events = 1): AjazzMacroDef => ({
  id,
  name: `M${id}`,
  mode: "once",
  repeatCount: 1,
  events: Array.from({ length: events }, () => ({ kind: "keyDown" as const, code: 4 })),
});

test("AjazzAk820ProHidClient matches wired 0xFF13 and 32-byte 2.4G dongle, rejects 64-byte dongle and 4096-byte screen nodes", () => {
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeWiredDevice()), true);
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeDongleDevice(32)), true);
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeDongleDevice(64)), false);
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeDongleDevice(0)), false);
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeScreenDevice()), false);
});

test("AjazzAk820ProHidClient sends BEGIN -> LIGHTING -> DATA -> COMMIT -> SAVE on wired legacy", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, noWait);

  const status = await client.readStatus();
  assert.equal(status.brand, "AJAZZ");
  assert.equal(status.name, "AJAZZ AK820 Pro");
  assert.equal(status.connectionType, "Wired");
  assert.equal(status.ui?.family, "ajazz");

  await client.setLighting({
    effect: 0x01,
    color: "#112233",
    rainbow: false,
    brightness: 4,
    speed: 2,
    direction: 1,
  });

  assert.equal(device.featureWrites.length, 5);
  assert.equal(device.featureWrites[0]![1], AJAZZ_LEGACY_CMD.BEGIN);
  assert.equal(device.featureWrites[1]![1], AJAZZ_LEGACY_CMD.LIGHTING);
  assert.deepEqual([...device.featureWrites[2]!.slice(0, 4)], [0x01, 0x11, 0x22, 0x33]);
  assert.equal(device.featureWrites[3]![1], AJAZZ_LEGACY_CMD.COMMIT);
  assert.equal(device.featureWrites[4]![1], AJAZZ_LEGACY_CMD.SAVE);
});

test("out-of-range lighting and system values are rejected before any write", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, noWait);
  const base = { effect: 0x01, color: "#112233", rainbow: false, brightness: 4, speed: 2, direction: 0 };
  await assert.rejects(client.setLighting({ ...base, brightness: 6 }), RangeError);
  await assert.rejects(client.setLighting({ ...base, effect: 0x42 }), RangeError);
  await assert.rejects(client.setLighting({ ...base, color: "red" }), RangeError);
  await assert.rejects(client.setLighting({ ...base, direction: 3 }), RangeError);
  await assert.rejects(client.setSystemSettings({ blockWin: false, blockAltF4: false, blockAltTab: false, fnToggle: false, sleep: 4, response: 2 }), RangeError);
  await assert.rejects(client.setSystemSettings({ blockWin: false, blockAltF4: false, blockAltTab: false, fnToggle: false, sleep: 1, response: 6 }), RangeError);
  assert.equal(device.featureWrites.length, 0);
});

test("overlapping partial lighting updates keep each other's change", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, noWait);
  const brightness = client.setBrightness(2);
  const effect = client.setLightingEffect("1");
  await Promise.all([brightness, effect]);
  const data = device.featureWrites.filter((_, index) => index % 5 === 2).at(-1)!;
  assert.equal(data[0], 0x01);
  assert.equal(data[9], 2);
  const state = await client.readState();
  assert.equal(state.lighting.brightness, 2);
  assert.equal(state.lighting.effect, 1);
});

test("changing the sleep timer keeps the other system settings", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, noWait);
  await client.setSystemSettings({ blockWin: true, blockAltF4: true, blockAltTab: false, fnToggle: true, sleep: 2, response: 4 });
  assert.equal(await client.setSleepTimer(1), 1);
  assert.deepEqual([...lastSystemPacket(device.featureWrites).slice(1, 9)], [1, 1, 1, 0, 1, 1, 0, 4]);
  const state = await client.readState();
  assert.equal(state.sleepTimer, 1);
  assert.equal(state.system.blockWin, true);
});

test("a sleep-only change is refused until the full system settings were sent", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, noWait);
  await assert.rejects(client.setSleepTimer(1), /setSystemSettings/);
  assert.equal(device.featureWrites.length, 0);
});

test("key bindings must point at a macro in the uploaded list", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, noWait);
  const toMacro7 = { 39: { kind: "macro" as const, macroId: 7, mode: "once" as const, count: 1 } };
  await assert.rejects(client.setKeymapAndMacros(toMacro7, {}, []), /macro 7/);
  await assert.rejects(client.setKeymapAndMacros({}, toMacro7, [macro(6)]), /macro 7/);
  assert.equal(device.featureWrites.length, 0);
  await client.setKeymapAndMacros(toMacro7, {}, [macro(7)]);
});

test("a failed keymap stage keeps the stages that were confirmed", async () => {
  const client = new AjazzAk820ProHidClient(fakeWiredDevice(0, 1), noWait);
  await assert.rejects(
    client.setKeymapAndMacros({ 39: { kind: "key", mods: 0, code: 6 } }, {}, [macro(0)]),
    /did not accept the key table/,
  );
  const state = await client.readState();
  assert.equal(state.macros.length, 1);
  assert.deepEqual(state.keymapNormal, {});
});

test("wired uploads retry when the COMMIT checksum does not match and fail after three tries", async () => {
  const retried = fakeWiredDevice(1);
  await new AjazzAk820ProHidClient(retried, noWait).setKeymapAndMacros({}, {}, []);
  assert.equal(commitCount(retried.featureWrites), 4);

  const refused = fakeWiredDevice(3);
  await assert.rejects(
    new AjazzAk820ProHidClient(refused, noWait).setKeymapAndMacros({}, {}, [macro(0)]),
    /did not accept the macros/,
  );
  assert.equal(commitCount(refused.featureWrites), 3);
});

test("an empty macro list still erases the onboard macros on wired", async () => {
  const device = fakeWiredDevice();
  await new AjazzAk820ProHidClient(device, noWait).setKeymapAndMacros({}, {}, []);
  assert.equal(device.featureWrites.filter((packet) => isCommand(packet, AJAZZ_LEGACY_CMD.MACRO_ERASE)).length, 1);
  assert.equal(device.featureWrites.filter((packet) => isCommand(packet, AJAZZ_LEGACY_CMD.MACRO_WRITE)).length, 1);
});

test("state snapshots are copies of the applied bindings and macros", async () => {
  const client = new AjazzAk820ProHidClient(fakeWiredDevice(), noWait);
  const normal = { 39: { kind: "key" as const, mods: 0, code: 6 } };
  const macros = [macro(0)];
  await client.setKeymapAndMacros(normal, {}, macros);
  normal[39].code = 7;
  (macros[0]!.events as { code: number }[])[0]!.code = 9;
  const first = await client.readState();
  (first.keymapNormal[39] as { code: number }).code = 8;
  const second = await client.readState();
  assert.deepEqual(second.keymapNormal[39], { kind: "key", mods: 0, code: 6 });
  assert.deepEqual(second.macros[0]!.events[0], { kind: "keyDown", code: 4 });
});

test("AjazzAk820ProHidClient reads battery and writes lighting/sleep/clock over 2.4G dongle", async () => {
  const device = fakeDongleDevice(32);
  const client = new AjazzAk820ProHidClient(device, noWait);

  const status = await client.readStatus();
  assert.equal(status.connectionType, "Wireless");
  assert.equal(status.batteryPercent, 78);

  await client.setLighting({
    effect: 0x0b,
    color: "#ff0000",
    rainbow: true,
    brightness: 5,
    speed: 3,
    direction: 0,
  });
  assert.equal(device.outputWrites.at(-1)![0], AJAZZ_WIRELESS_CMD.SET_LED_EFFECT);

  await client.setSystemSettings({ ...AJAZZ_AK820_PRO_DEFAULT_SYSTEM, sleep: 3 });
  await client.setSleepTimer(1);
  assert.equal(device.outputWrites.at(-1)![0], AJAZZ_WIRELESS_CMD.SET_SLEEP);
  assert.equal(device.outputWrites.at(-1)![9], 1);

  await client.syncClock(new Date(2026, 11, 17, 10, 30, 0));
  assert.equal(device.outputWrites.at(-1)![0], AJAZZ_WIRELESS_CMD.SYNC_TIME);
});

test("2.4G writes fail when the receiver never echoes or the send fails, but status still reads", async () => {
  const silent = fakeDongleDevice(32, "silent");
  const client = new AjazzAk820ProHidClient(silent, noWait);
  assert.equal((await client.readStatus()).batteryPercent, null);
  const before = silent.outputWrites.length;
  await assert.rejects(client.setBrightness(3), /did not answer/);
  assert.equal(silent.outputWrites.length - before, 3);
  assert.equal((await client.readState()).lighting.brightness, 5);

  const failing = new AjazzAk820ProHidClient(fakeDongleDevice(32, "reject"), noWait);
  await assert.rejects(failing.syncClock(), /send failed/);
});

test("2.4G macro upload sets the last chunk length from the unpadded macro data", async () => {
  const device = fakeDongleDevice(32);
  const macros = [macro(0, 3), macro(1, 2)];
  await new AjazzAk820ProHidClient(device, noWait).setKeymapAndMacros({}, {}, macros);
  const macroFrames = device.outputWrites.filter((frame) => frame[0] === AJAZZ_WIRELESS_CMD.MACROS);
  assert.equal(macroFrames.at(-1)![1], ajazzMacroDataLength(macros) % 28);
  assert.equal(macroFrames.slice(0, -1).every((frame) => frame[1] === 28), true);
});

test("screen upload checks the data interface, waits for each ack and closes what it opened", async () => {
  const rgb565 = new Uint8Array(128 * 128 * 2);
  const wired = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(wired, noWait);
  await assert.rejects(client.uploadScreen([{ rgb565, durationMs: 0 }], wired), /4096-byte 0xFF68/);
  assert.equal(wired.featureWrites.length, 0);

  const screen = fakeScreenDevice();
  const progress: number[] = [];
  await client.uploadScreen([{ rgb565, durationMs: 0 }], screen, (sent) => progress.push(sent));
  assert.equal(screen.blocks, 9);
  assert.equal(progress.at(-1), 9);
  assert.equal(screen.opened, false);
  assert.equal(isCommand(wired.featureWrites.at(-1)!, AJAZZ_LEGACY_CMD.COMMIT), true);

  const wrongAck = fakeScreenDevice([0x01, 0x5a, 0x03]);
  await assert.rejects(client.uploadScreen([{ rgb565, durationMs: 0 }], wrongAck), /No acknowledgement for screen block 1\/9/);

  const mute = fakeScreenDevice(null);
  await assert.rejects(client.uploadScreen([{ rgb565, durationMs: 0 }], mute), /No acknowledgement for screen block 1\/9/);
  assert.equal(mute.opened, false);
});

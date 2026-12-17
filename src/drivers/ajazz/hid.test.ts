import assert from "node:assert/strict";
import test from "node:test";

import {
  AJAZZ_AK820_PRO_DONGLE_PID,
  AJAZZ_AK820_PRO_LEGACY_USAGE_PAGE,
  AJAZZ_AK820_PRO_VENDOR_ID,
  AJAZZ_AK820_PRO_WIRED_PID,
  AJAZZ_AK820_PRO_WIRELESS_USAGE_PAGE,
  AJAZZ_LEGACY_CMD,
  AJAZZ_WIRELESS_CMD,
  ajazzWirelessChecksum,
} from "../../ajazz/index.js";
import { AjazzAk820ProHidClient } from "./hid.ts";

function fakeWiredDevice(): HIDDevice & { featureWrites: Uint8Array[] } {
  const featureWrites: Uint8Array[] = [];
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
      const view = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      featureWrites.push(Uint8Array.from(view));
    },
    receiveFeatureReport: async () => new DataView(new ArrayBuffer(64)),
    featureWrites,
  } as unknown as HIDDevice & { featureWrites: Uint8Array[] };
}

function fakeDongleDevice(outputBytes = 32): HIDDevice & { outputWrites: Uint8Array[] } {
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
        outputReports: [{ reportId: 0, items: [{ reportCount: outputBytes, reportSize: 8 }] }],
        inputReports: [{ reportId: 0, items: [{ reportCount: outputBytes, reportSize: 8 }] }],
        children: [],
      },
    ],
    open: async function () { this.opened = true; },
    close: async function () { this.opened = false; },
    addEventListener: (_type: string, fn: (event: HIDInputReportEvent) => void) => { listeners.add(fn); },
    removeEventListener: (_type: string, fn: (event: HIDInputReportEvent) => void) => { listeners.delete(fn); },
    sendReport: async (_id: number, data: BufferSource) => {
      const view = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      outputWrites.push(Uint8Array.from(view));
      const reply = new Uint8Array(32);
      reply[0] = view[0]!;
      reply[1] = view[1]!;
      reply[2] = view[2]!;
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

test("AjazzAk820ProHidClient matches wired 0xFF13 and 32-byte 2.4G dongle, rejects 64-byte dongle and 4096-byte screen nodes", () => {
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeWiredDevice()), true);
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeDongleDevice(32)), true);
  assert.equal(AjazzAk820ProHidClient.isSupported(fakeDongleDevice(64)), false);
  const screenOnlyNode = {
    vendorId: AJAZZ_AK820_PRO_VENDOR_ID,
    productId: AJAZZ_AK820_PRO_WIRED_PID,
    collections: [{
      usagePage: 0xff68,
      usage: 0x01,
      featureReports: [],
      outputReports: [{ reportId: 0, items: [{ reportCount: 4096, reportSize: 8 }] }],
      inputReports: [],
      children: [],
    }],
  } as unknown as HIDDevice;
  assert.equal(AjazzAk820ProHidClient.isSupported(screenOnlyNode), false);
});

test("AjazzAk820ProHidClient sends BEGIN -> LIGHTING -> DATA -> COMMIT -> SAVE on wired legacy", async () => {
  const device = fakeWiredDevice();
  const client = new AjazzAk820ProHidClient(device, async () => {});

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
    direction: 3,
  });

  assert.equal(device.featureWrites.length, 5);
  assert.equal(device.featureWrites[0]![1], AJAZZ_LEGACY_CMD.BEGIN);
  assert.equal(device.featureWrites[1]![1], AJAZZ_LEGACY_CMD.LIGHTING);
  assert.deepEqual([...device.featureWrites[2]!.slice(0, 4)], [0x01, 0x11, 0x22, 0x33]);
  assert.equal(device.featureWrites[3]![1], AJAZZ_LEGACY_CMD.COMMIT);
  assert.equal(device.featureWrites[4]![1], AJAZZ_LEGACY_CMD.SAVE);
});

test("AjazzAk820ProHidClient reads battery and writes lighting/sleep/clock over 2.4G dongle", async () => {
  const device = fakeDongleDevice(32);
  const client = new AjazzAk820ProHidClient(device, async () => {});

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

  await client.setSleepTimer(1);
  assert.equal(device.outputWrites.at(-1)![0], AJAZZ_WIRELESS_CMD.SET_SLEEP);

  await client.syncClock(new Date(2026, 11, 17, 10, 30, 0));
  assert.equal(device.outputWrites.at(-1)![0], AJAZZ_WIRELESS_CMD.SYNC_TIME);
});

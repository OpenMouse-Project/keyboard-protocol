import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_HFD_BLOCK_SIZE,
  AULA_HFD_COMMAND,
  AULA_HFD_CUSTOM_LIGHTING_MODE,
  AULA_HFD_MINI60_HE_MAX_RECEIVER_PID,
  AULA_HFD_MINI60_HE_MAX_USB_PID,
  AULA_HFD_POLLING_RATES,
  AULA_HFD_RECEIVER_REPORT_SIZE,
  AULA_HFD_RECEIVER_USAGE,
  AULA_HFD_RECEIVER_USAGE_PAGE,
  AULA_HFD_RX_MAGIC,
  AULA_HFD_SOCD_MODES,
  AULA_HFD_USB_REPORT_SIZE,
  AULA_HFD_USB_USAGE,
  AULA_HFD_USB_USAGE_PAGE,
  AULA_HFD_VENDOR_ID,
} from "@openmouse/keyboard-protocol/aula-hfd";
import { AulaHfdKeyboardHidClient } from "./hid.ts";

function collection(usagePage: number, usage: number): HIDCollectionInfo {
  return { usagePage, usage, inputReports: [], outputReports: [], featureReports: [], children: [] };
}

interface FakeHfdOptions {
  transport: "usb" | "receiver";
  injectNotifyBeforeReply?: boolean;
  ignoreGameModeWrite?: boolean;
  dropReads?: boolean;
}

function createFakeHfdDevice(options: FakeHfdOptions) {
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  const isReceiver = options.transport === "receiver";
  const reportSize = isReceiver ? AULA_HFD_RECEIVER_REPORT_SIZE : AULA_HFD_USB_REPORT_SIZE;
  const maxData = reportSize - 8;

  const deviceInfo = new Uint8Array(AULA_HFD_BLOCK_SIZE.deviceInfo);
  deviceInfo[4] = AULA_HFD_VENDOR_ID & 0xff;
  deviceInfo[5] = (AULA_HFD_VENDOR_ID >> 8) & 0xff;
  const pid = isReceiver ? AULA_HFD_MINI60_HE_MAX_RECEIVER_PID : AULA_HFD_MINI60_HE_MAX_USB_PID;
  deviceInfo[6] = pid & 0xff;
  deviceInfo[7] = (pid >> 8) & 0xff;
  deviceInfo[8] = 0x53; deviceInfo[9] = 0x01; // FW 1.53
  deviceInfo[17] = 92; // battery 92%

  const gameMode = new Uint8Array(AULA_HFD_BLOCK_SIZE.gameMode);
  gameMode[3] = 10;
  gameMode[5] = AULA_HFD_POLLING_RATES.indexOf(8000);
  gameMode[15] = 0x01; // hidden byte preserved on read-modify-write

  const lighting = new Uint8Array(AULA_HFD_BLOCK_SIZE.ledEffect);
  lighting[0] = 3; // Rainbow Wave
  lighting[9] = 5;
  lighting[10] = 3;
  lighting[4] = 0xff;
  lighting[14] = 0xaa;
  lighting[15] = 0x55;

  const customLed = new Uint8Array(AULA_HFD_BLOCK_SIZE.customLed);
  const keyMatrix = new Uint8Array(AULA_HFD_BLOCK_SIZE.keyMatrix);
  keyMatrix[0] = 0x0d; keyMatrix[3] = 0x01; // preserved factory entry
  const fnMatrix = new Uint8Array(AULA_HFD_BLOCK_SIZE.fnMatrix);
  const magneticRt = new Uint8Array(AULA_HFD_BLOCK_SIZE.magneticRt);
  magneticRt[34 * 8] = 5; // axisType = 5
  magneticRt[34 * 8 + 2] = 100; // 1.00 mm

  const commandLog: number[] = [];
  let opened = false;
  let notifySent = false;

  const storeForRead = (cmd: number): Uint8Array | null => {
    switch (cmd) {
      case AULA_HFD_COMMAND.getDeviceInfo: return deviceInfo;
      case AULA_HFD_COMMAND.getGameMode: return gameMode;
      case AULA_HFD_COMMAND.getKey: return keyMatrix;
      case AULA_HFD_COMMAND.getLedEffect: return lighting;
      case AULA_HFD_COMMAND.getCustomLed: return customLed;
      case AULA_HFD_COMMAND.getFnKey: return fnMatrix;
      case AULA_HFD_COMMAND.getMagneticRt: return magneticRt;
      default: return null;
    }
  };

  const storeForWrite = (cmd: number): Uint8Array | null => {
    switch (cmd) {
      case AULA_HFD_COMMAND.setGameMode: return options.ignoreGameModeWrite ? null : gameMode;
      case AULA_HFD_COMMAND.setKey: return keyMatrix;
      case AULA_HFD_COMMAND.setLedEffect: return lighting;
      case AULA_HFD_COMMAND.setCustomLed: return customLed;
      case AULA_HFD_COMMAND.setFnKey: return fnMatrix;
      case AULA_HFD_COMMAND.setMagneticRt: return magneticRt;
      default: return null;
    }
  };

  const emitReport = (bytes: Uint8Array): void => {
    const view = new DataView(bytes.buffer.slice(0));
    const event = { data: view, reportId: 0 } as unknown as HIDInputReportEvent;
    for (const listener of listeners) listener(event);
  };

  const device = {
    vendorId: AULA_HFD_VENDOR_ID,
    productId: pid,
    productName: "AULA MINI60HE MAX",
    opened,
    collections: [
      isReceiver
        ? collection(AULA_HFD_RECEIVER_USAGE_PAGE, AULA_HFD_RECEIVER_USAGE)
        : collection(AULA_HFD_USB_USAGE_PAGE, AULA_HFD_USB_USAGE),
    ],
    async open() { opened = true; device.opened = true; },
    async close() { opened = false; device.opened = false; },
    addEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.delete(listener);
    },
    async sendReport(_reportId: number, data: BufferSource) {
      const tx = data instanceof Uint8Array
        ? data
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const cmd = tx[1]!;
      const len = tx[2]!;
      const addr = tx[3]! | (tx[4]! << 8);
      const isLast = tx[6]!;
      commandLog.push(cmd);

      const writeStore = storeForWrite(cmd);
      if (writeStore) {
        const chunkLen = Math.min(len, maxData, writeStore.length - addr);
        if (chunkLen > 0) writeStore.set(tx.subarray(8, 8 + chunkLen), addr);
      }

      if (options.dropReads) return;

      if (options.injectNotifyBeforeReply && !notifySent) {
        notifySent = true;
        emitReport(new Uint8Array([0xfa, 0x01, 0x5c, 0x00]));
      }

      const rx = new Uint8Array(reportSize);
      rx[0] = AULA_HFD_RX_MAGIC;
      rx[1] = cmd;
      rx[2] = len;
      rx[3] = addr & 0xff;
      rx[4] = (addr >> 8) & 0xff;
      rx[6] = isLast;
      const readStore = storeForRead(cmd);
      if (readStore) {
        const chunkLen = Math.min(len, maxData, readStore.length - addr);
        if (chunkLen > 0) rx.set(readStore.subarray(addr, addr + chunkLen), 8);
      }
      queueMicrotask(() => emitReport(rx));
    },
  } as unknown as HIDDevice;

  return { device, commandLog, gameMode, magneticRt, keyMatrix, lighting };
}

test("AulaHfdKeyboardHidClient claims only verified MINI60HE MAX collections", () => {
  const usb = createFakeHfdDevice({ transport: "usb" });
  const rx = createFakeHfdDevice({ transport: "receiver" });
  assert.equal(AulaHfdKeyboardHidClient.isSupported(usb.device), true);
  assert.equal(AulaHfdKeyboardHidClient.isSupported(rx.device), true);

  const wrongCollection = {
    vendorId: AULA_HFD_VENDOR_ID,
    productId: AULA_HFD_MINI60_HE_MAX_USB_PID,
    collections: [collection(0x0001, 0x0006)],
  } as unknown as HIDDevice;
  assert.equal(AulaHfdKeyboardHidClient.isSupported(wrongCollection), false);

  const otherPid = {
    vendorId: AULA_HFD_VENDOR_ID,
    productId: 0x9999,
    collections: [collection(AULA_HFD_USB_USAGE_PAGE, AULA_HFD_USB_USAGE)],
  } as unknown as HIDDevice;
  assert.equal(AulaHfdKeyboardHidClient.isSupported(otherPid), false);
});

test("readStatus decodes identity, polling rate, battery, and lighting over 2.4 GHz while skipping 0xFA notifications", async () => {
  const { device } = createFakeHfdDevice({ transport: "receiver", injectNotifyBeforeReply: true });
  const client = new AulaHfdKeyboardHidClient(device);
  const status = await client.readStatus();

  assert.equal(status.brand, "AULA");
  assert.equal(status.connectionType, "Wireless");
  assert.equal(status.firmwareVersion, "1.53");
  assert.equal(status.batteryPercent, 92);
  assert.equal(status.pollingRateHz, 8000);
  assert.equal(status.brightness?.value, 5);
  assert.equal(status.lightingEffect, "3");
  await client.close();
});

test("USB wired read-modify-write setters preserve unknown bytes and verify read-back", async () => {
  const fake = createFakeHfdDevice({ transport: "usb" });
  const client = new AulaHfdKeyboardHidClient(fake.device);

  assert.equal(await client.setPollingRate(4000), 4000);
  assert.equal(fake.gameMode[15], 0x01);

  const customConfirmed = await client.setCustomLed([
    { slot: 49, red: 255, green: 0, blue: 0 },
    { slot: 51, red: 0, green: 100, blue: 255 },
  ]);
  assert.equal(customConfirmed[49]!.red, 255);
  assert.equal(customConfirmed[51]!.blue, 255);
  assert.equal(fake.lighting[0], AULA_HFD_CUSTOM_LIGHTING_MODE);

  const rtConfirmed = await client.setMagneticRt([
    { slot: 34, actuationMm: 0.2, rapidTriggerEnabled: true, pressRtMm: 0.05, releaseRtMm: 0.05 },
  ]);
  assert.equal(rtConfirmed[34]!.axisType, 5);
  assert.equal(rtConfirmed[34]!.actuationMm, 0.2);

  await client.setSocdPair({
    slot1: 49,
    slot2: 51,
    hidKey1: 0x04,
    hidKey2: 0x07,
    mode: AULA_HFD_SOCD_MODES.lastInputPriority,
  });
  const afterSocd = await client.readKeyMatrix("main");
  assert.equal(afterSocd[0]!.kind, "func");
  assert.equal(afterSocd[49]!.kind, "socd");
  assert.equal(afterSocd[51]!.kind, "socd");

  const afterClear = await client.clearSocd();
  assert.equal(afterClear[0]!.kind, "func");
  assert.equal(afterClear[49]!.kind, "default");

  await client.close();
});

test("ignores-write and silent-device failures surface clear errors", async () => {
  const ignored = createFakeHfdDevice({ transport: "receiver", ignoreGameModeWrite: true });
  const client1 = new AulaHfdKeyboardHidClient(ignored.device);
  await assert.rejects(() => client1.setPollingRate(1000), /did not persist/);
  await client1.close();

  const silent = createFakeHfdDevice({ transport: "receiver", dropReads: true });
  const client2 = new AulaHfdKeyboardHidClient(silent.device);
  await assert.rejects(() => client2.readStatus(), /timed out/);
  await client2.close();
});

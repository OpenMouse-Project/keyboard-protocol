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
  AULA_HFD_REPORT_ID,
  AULA_HFD_RX_MAGIC,
  AULA_HFD_SOCD_MODES,
  AULA_HFD_TX_MAGIC,
  AULA_HFD_USB_REPORT_SIZE,
  AULA_HFD_USB_USAGE,
  AULA_HFD_USB_USAGE_PAGE,
  AULA_HFD_VENDOR_ID,
} from "@openmouse/keyboard-protocol/aula-hfd";
import { AulaHfdKeyboardHidClient } from "./hfd-hid.ts";

function collection(usagePage: number, usage: number): HIDCollectionInfo {
  return { usagePage, usage, inputReports: [], outputReports: [], featureReports: [], children: [] };
}

interface FakeHfdOptions {
  transport: "usb" | "receiver";
  injectNotifyBeforeReply?: boolean;
  ignoreGameModeWrite?: boolean;
  ignoreLightingWrite?: boolean;
  ignoreMagneticRtWrite?: boolean;
  dropReads?: boolean;
  shortReadReplies?: boolean;
  openPromise?: Promise<void>;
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
      case AULA_HFD_COMMAND.setLedEffect: return options.ignoreLightingWrite ? null : lighting;
      case AULA_HFD_COMMAND.setCustomLed: return customLed;
      case AULA_HFD_COMMAND.setFnKey: return fnMatrix;
      case AULA_HFD_COMMAND.setMagneticRt: return options.ignoreMagneticRtWrite ? null : magneticRt;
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
    async open() {
      if (options.openPromise) await options.openPromise;
      opened = true;
      device.opened = true;
    },
    async close() { opened = false; device.opened = false; },
    addEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.delete(listener);
    },
    async sendReport(reportId: number, data: BufferSource) {
      assert.equal(reportId, AULA_HFD_REPORT_ID);
      const tx = data instanceof Uint8Array
        ? data
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      assert.equal(tx.length, reportSize);
      assert.equal(tx[0], AULA_HFD_TX_MAGIC);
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

      const readStore = storeForRead(cmd);
      if (readStore && options.shortReadReplies) {
        const shortRx = new Uint8Array([AULA_HFD_RX_MAGIC, cmd, 0, addr & 0xff, (addr >> 8) & 0xff, 0, isLast, 0]);
        queueMicrotask(() => emitReport(shortRx));
        return;
      }

      const rx = new Uint8Array(reportSize);
      rx[0] = AULA_HFD_RX_MAGIC;
      rx[1] = cmd;
      rx[2] = len;
      rx[3] = addr & 0xff;
      rx[4] = (addr >> 8) & 0xff;
      rx[6] = isLast;
      if (readStore) {
        const chunkLen = Math.min(len, maxData, readStore.length - addr);
        if (chunkLen > 0) rx.set(readStore.subarray(addr, addr + chunkLen), 8);
      }
      queueMicrotask(() => emitReport(rx));
    },
  } as unknown as HIDDevice;

  return { device, commandLog, gameMode, magneticRt, keyMatrix, lighting, customLed, listeners };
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
  await assert.rejects(() => client1.setGameMode({ sleepMinutes: 20 }), /did not persist/);
  await client1.close();

  const ignoredLight = createFakeHfdDevice({ transport: "usb", ignoreLightingWrite: true });
  const clientLight = new AulaHfdKeyboardHidClient(ignoredLight.device);
  await assert.rejects(() => clientLight.setLighting({ red: 80 }), /did not persist/);
  await assert.rejects(
    () => clientLight.setCustomLed([{ slot: 49, red: 255, green: 0, blue: 0 }], { brightness: 6 }),
    RangeError,
  );
  assert.equal(ignoredLight.commandLog.includes(AULA_HFD_COMMAND.setCustomLed), false);
  await assert.rejects(
    () => clientLight.setCustomLed([{ slot: 49, red: 255, green: 0, blue: 0 }], { brightness: 5 }),
    /did not persist/,
  );
  await clientLight.close();

  const ignoredRt = createFakeHfdDevice({ transport: "usb", ignoreMagneticRtWrite: true });
  const clientRt = new AulaHfdKeyboardHidClient(ignoredRt.device);
  await assert.rejects(
    () => clientRt.setMagneticRt([{ slot: 34, rapidTriggerEnabled: true, pressRtMm: 0.1, releaseRtMm: 0.1 }]),
    /did not persist/,
  );
  await clientRt.close();

  const validRt = createFakeHfdDevice({ transport: "usb" });
  const clientDupRt = new AulaHfdKeyboardHidClient(validRt.device);
  const dupResult = await clientDupRt.setMagneticRt([
    { slot: 34, actuationMm: 0.2 },
    { slot: 34, actuationMm: 0.3 },
  ]);
  assert.equal(dupResult[34]!.actuationMm, 0.3);
  await clientDupRt.close();

  const silent = createFakeHfdDevice({ transport: "receiver", dropReads: true });
  const client2 = new AulaHfdKeyboardHidClient(silent.device);
  await assert.rejects(() => client2.readStatus(), /timed out/);
  await client2.close();

  const shortReads = createFakeHfdDevice({ transport: "receiver", shortReadReplies: true });
  const clientShort = new AulaHfdKeyboardHidClient(shortReads.device);
  await assert.rejects(() => clientShort.readStatus(), /timed out/);
  await clientShort.close();
});

test("open/close serialize cleanly and unknown lighting mode yields null generic lightingEffect", async () => {
  let resolveOpen!: () => void;
  const openPromise = new Promise<void>((resolve) => {
    resolveOpen = resolve;
  });
  const pendingFake = createFakeHfdDevice({ transport: "usb", openPromise });
  const client = new AulaHfdKeyboardHidClient(pendingFake.device);
  const openTask = client.open();
  const closeTask = client.close();
  resolveOpen();
  await Promise.all([openTask, closeTask]);
  assert.equal(pendingFake.device.opened, false);
  assert.equal(pendingFake.listeners.size, 0);

  const customModeFake = createFakeHfdDevice({ transport: "usb" });
  customModeFake.lighting[0] = 21;
  const client2 = new AulaHfdKeyboardHidClient(customModeFake.device);
  const status = await client2.readStatus();
  assert.equal(status.lightingEffect, null);
  assert.equal(status.aulaHfd?.lighting.mode, 21);
  await client2.close();
});

test("2.4 GHz receiver exercises multi-chunk writes, preserves custom brightness, and round-trips keymap", async () => {
  const fake = createFakeHfdDevice({ transport: "receiver" });
  // Populate tricky untouched keymap slots before reading and modifying one key
  fake.keyMatrix.set([0x02, 0x02, 0x00, 0x00], 1 * 4); // modifier-only Shift
  fake.keyMatrix.set([0x01, 0x04, 0x00, 0x00], 2 * 4); // mouse param1 only
  fake.keyMatrix.set([0x02, 0x00, 0x04, 0x01], 3 * 4); // non-zero byte 3 -> raw
  fake.keyMatrix.set([0x03, 0xe9, 0x00, 0x01], 4 * 4); // consumer non-zero byte 3 -> raw

  const client = new AulaHfdKeyboardHidClient(fake.device);

  assert.equal(await client.setBrightness(2), 2);
  await client.setLightingEffect("5");
  assert.equal(fake.lighting[0], 5);

  const ledBefore = await client.readCustomLed();
  assert.equal(ledBefore.length, 128);
  const customAfter = await client.setCustomLed([
    { slot: 49, red: 10, green: 20, blue: 30 },
    { slot: 51, red: 40, green: 50, blue: 60 },
  ]);
  assert.equal(customAfter[49]!.green, 20);
  assert.equal(customAfter[51]!.blue, 60);
  assert.equal(fake.lighting[0], AULA_HFD_CUSTOM_LIGHTING_MODE);
  assert.equal(fake.lighting[9], 2);

  const rtBefore = await client.readMagneticRt();
  assert.equal(rtBefore[34]!.axisType, 5);
  const rtAfter = await client.setMagneticRt([
    { slot: 34, actuationMm: 0.35, rapidTriggerEnabled: true, pressRtMm: 0.08, releaseRtMm: 0.08, continuousRt: true },
  ]);
  assert.equal(rtAfter[34]!.actuationMm, 0.35);
  assert.equal(rtAfter[34]!.continuousRt, true);
  await assert.rejects(() => client.setMagneticRt([{ slot: 127, actuationMm: 0.5 }]), RangeError);

  const decodedMatrix = await client.readKeyMatrix("main");
  decodedMatrix[17] = { slot: 17, kind: "keyboard", hidUsage: 0x05, modMask: 0x00 };
  const confirmedMatrix = await client.setKeyMatrix(decodedMatrix, "main");
  assert.equal(confirmedMatrix[17]!.kind, "keyboard");
  assert.deepEqual(Array.from(fake.keyMatrix.subarray(1 * 4, 2 * 4)), [0x02, 0x02, 0x00, 0x00]);
  assert.deepEqual(Array.from(fake.keyMatrix.subarray(2 * 4, 3 * 4)), [0x01, 0x04, 0x00, 0x00]);
  assert.deepEqual(Array.from(fake.keyMatrix.subarray(3 * 4, 4 * 4)), [0x02, 0x00, 0x04, 0x01]);
  assert.deepEqual(Array.from(fake.keyMatrix.subarray(4 * 4, 5 * 4)), [0x03, 0xe9, 0x00, 0x01]);

  await client.close();
});

import assert from "node:assert/strict";
import test from "node:test";

import {
  BEE_CMD,
  BEE_CONFIG_USAGE,
  BEE_CONFIG_USAGE_PAGE,
  BEE_DONGLE_CHANNEL,
  BEE_VENDOR_ID,
  BEE_X80_MAX_DEVICE_ID,
  BEE_X80_MAX_DONGLE_PID,
  BEE_X80_MAX_WIRED_PID,
  buildBeeFrame,
  decodeBeeDeviceInfo,
  decodeBeeDongleStatus,
  decodeBeeMainLed,
  decodeBeePollingRate,
  decodeBeeSleepTimers,
  encodeBeeMainLed,
  encodeBeePollingRate,
  encodeBeeSelectKeyboard,
  encodeBeeSideLed,
  encodeBeeSingleKey,
  encodeBeeSleepTimers,
} from "./index.ts";
import { BeeX80MaxHidClient } from "../drivers/bee/hid.ts";

const BEE_COLLECTION = {
  usagePage: BEE_CONFIG_USAGE_PAGE,
  usage: BEE_CONFIG_USAGE,
  inputReports: [],
  outputReports: [],
  featureReports: [],
  children: [],
} as unknown as HIDCollectionInfo;

test("BIT7 and BIT8 checksums match live YC3121 hardware framing", () => {
  const getInfo = buildBeeFrame([BEE_CMD.getDeviceInfo], "bit7");
  assert.equal(getInfo.length, 64);
  assert.equal(getInfo[0], 0x8f);
  assert.equal(getInfo[7], (~0x8f) & 0xff);

  const mainLed = encodeBeeMainLed({
    mode: 4,
    brightness: 3,
    speed: 3,
    dazzling: true,
    direction: 1,
    r: 0xff,
    g: 0x80,
    b: 0x10,
  });
  assert.equal(mainLed[0], 0x07);
  assert.equal(mainLed[1], 4);
  assert.equal(mainLed[2], 3);
  assert.equal(mainLed[3], 1); // wire speed = 4 - 3
  assert.equal(mainLed[4], 0x17); // direction 1 << 4 | dazzling 7
  const sum8 = mainLed.subarray(0, 8).reduce((a, b) => a + b, 0);
  assert.equal(mainLed[8], (~sum8) & 0xff);

  const sideLed = encodeBeeSideLed({
    mode: 2,
    brightness: 4,
    speed: 2,
    dazzling: false,
    direction: 0,
    r: 0x11,
    g: 0x22,
    b: 0x33,
  });
  assert.equal(sideLed[0], 0x08);
  const sideSum = sideLed.subarray(0, 8).reduce((a, b) => a + b, 0);
  assert.equal(sideLed[8], (~sideSum) & 0xff);
});

test("dongle channel selection and 0xF7 status decode match 3151:4011 captures", () => {
  const sel = encodeBeeSelectKeyboard();
  assert.equal(sel[0], 0xf6);
  assert.equal(sel[1], BEE_DONGLE_CHANNEL.keyboard);
  assert.equal(sel[7], 0x00); // unchecksummed

  const awake = new Uint8Array(64);
  awake[0] = 0; // not charging
  awake[1] = 95; // 95%
  awake[3] = 0; // KB online
  awake[5] = 1; // RF ready
  awake[6] = 1; // KB paired
  assert.deepEqual(decodeBeeDongleStatus(awake), {
    charging: false,
    batteryPercent: 95,
    online: true,
    ready: true,
    paired: true,
  });

  const sleeping = new Uint8Array(awake);
  sleeping[3] = 1;
  assert.equal(decodeBeeDongleStatus(sleeping).online, false);
});

test("device info, polling rate, sleep timers, and single key round-trip cleanly", () => {
  const infoBuf = new Uint8Array(64);
  infoBuf[0] = 0x8f;
  infoBuf[1] = 0x84; // 1668 = 0x0684
  infoBuf[2] = 0x06;
  infoBuf[7] = 0x05; // 261 = 0x0105
  infoBuf[8] = 0x01;
  assert.deepEqual(decodeBeeDeviceInfo(infoBuf), {
    deviceId: BEE_X80_MAX_DEVICE_ID,
    firmwareVersion: "v261",
    rawVersion: 261,
  });

  const pollFrame = encodeBeePollingRate(0, 1000);
  assert.equal(pollFrame[0], 0x05);
  assert.equal(pollFrame[2], 0x01);
  const pollReply = new Uint8Array(64);
  pollReply[0] = 0x85;
  pollReply[2] = 0x02;
  assert.equal(decodeBeePollingRate(pollReply), 500);

  const sleepFrame = encodeBeeSleepTimers({
    light24gMin: 5,
    deep24gMin: 30,
    lightBtMin: 3,
    deepBtMin: 20,
  });
  const sleepReply = new Uint8Array(sleepFrame);
  sleepReply[0] = 0x97;
  assert.deepEqual(decodeBeeSleepTimers(sleepReply), {
    light24gMin: 5,
    deep24gMin: 30,
    lightBtMin: 3,
    deepBtMin: 20,
  });

  const keyFrame = encodeBeeSingleKey(1, false, 6, [0, 0, 0x04, 0]);
  assert.equal(keyFrame[0], 0x13);
  assert.equal(keyFrame[1], 1);
  assert.equal(keyFrame[2], 6);
  assert.equal(keyFrame[5], 0x04);
});

test("BeeX80MaxHidClient performs 2.4 GHz 0xF6 -> cmd -> 0xFC handshake and writes LED", async () => {
  const sent: Uint8Array[] = [];
  let pendingReply: Uint8Array = new Uint8Array(64);

  const dongleStatusReply = new Uint8Array(64);
  dongleStatusReply[1] = 95;
  dongleStatusReply[3] = 0;
  dongleStatusReply[5] = 1;
  dongleStatusReply[6] = 1;

  const infoReply = new Uint8Array(64);
  infoReply[0] = 0x8f;
  infoReply[1] = 0x84;
  infoReply[2] = 0x06;
  infoReply[7] = 0x05;
  infoReply[8] = 0x01;

  const profReply = new Uint8Array(64);
  profReply[0] = 0x84;
  profReply[1] = 0;

  const pollReply = new Uint8Array(64);
  pollReply[0] = 0x85;
  pollReply[2] = 0x01;

  const ledReply = new Uint8Array(64);
  ledReply[0] = 0x87;
  ledReply[1] = 2;
  ledReply[2] = 4;
  ledReply[3] = 2;
  ledReply[4] = 0x07;
  ledReply[5] = 0xff;
  ledReply[6] = 0xaa;
  ledReply[7] = 0x00;

  let stagedReply: Uint8Array = new Uint8Array(64);

  const fakeDevice = {
    vendorId: BEE_VENDOR_ID,
    productId: BEE_X80_MAX_DONGLE_PID,
    productName: "2.4G Wireless Keyboard",
    opened: false,
    collections: [BEE_COLLECTION],
    async open() {
      this.opened = true;
    },
    async close() {
      this.opened = false;
    },
    async sendFeatureReport(_id: number, data: BufferSource) {
      const view = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data as ArrayBuffer);
      const copy = Uint8Array.from(view);
      sent.push(copy);
      switch (copy[0]) {
        case 0xf7:
          pendingReply = dongleStatusReply;
          break;
        case 0x8f:
          stagedReply = infoReply;
          break;
        case 0x84:
          stagedReply = profReply;
          break;
        case 0x85:
          stagedReply = pollReply;
          break;
        case 0x87:
          stagedReply = ledReply;
          break;
        case 0xfc:
          pendingReply = stagedReply;
          break;
      }
    },
    async receiveFeatureReport() {
      return new DataView(pendingReply.buffer, pendingReply.byteOffset, pendingReply.byteLength);
    },
  } as unknown as HIDDevice;

  assert.equal(BeeX80MaxHidClient.isSupported(fakeDevice), true);
  // Wired 3151:4015 only matches Bee when productName identifies X80/Bee, keeping K85 unaffected.
  assert.equal(
    BeeX80MaxHidClient.isSupported({
      ...fakeDevice,
      productId: BEE_X80_MAX_WIRED_PID,
      productName: "X80",
    } as unknown as HIDDevice),
    true,
  );
  assert.equal(
    BeeX80MaxHidClient.isSupported({
      ...fakeDevice,
      productId: BEE_X80_MAX_WIRED_PID,
      productName: "K85",
    } as unknown as HIDDevice),
    false,
  );

  const client = new BeeX80MaxHidClient(fakeDevice);
  const status = await client.readStatus();

  assert.equal(status.brand, "Mechanical Bee");
  assert.equal(status.name, "Mechanical Bee X80 MAX");
  assert.equal(status.firmwareVersion, "v261");
  assert.equal(status.pollingRateHz, 1000);
  assert.equal(status.batteryPercent, 95);
  assert.equal(status.lightingEffect, "2");
  assert.deepEqual(status.brightness, { value: 4, min: 0, max: 4 });
  assert.ok(sent.some((f) => f[0] === 0xf6 && f[1] === 0x0a));
  assert.ok(sent.some((f) => f[0] === 0xfc));

  await client.setLightingEffect("4");
  const ledWrite = sent.find((f) => f[0] === 0x07);
  assert.ok(ledWrite);
  assert.equal(ledWrite[1], 4);
  const decoded = decodeBeeMainLed(new Uint8Array([0x87, ...ledWrite.subarray(1)]));
  assert.equal(decoded?.mode, 4);
});

test("encodeBeeSleepTimers rejects non-finite values with RangeError", () => {
  assert.throws(
    () => encodeBeeSleepTimers({ light24gMin: Number.NaN, deep24gMin: 20, lightBtMin: 5, deepBtMin: 20 }),
    RangeError,
  );
  assert.throws(
    () => encodeBeeSleepTimers({ light24gMin: 5, deep24gMin: Number.POSITIVE_INFINITY, lightBtMin: 5, deepBtMin: 20 }),
    RangeError,
  );
});

test("BeeX80MaxHidClient enforces verification on sleep, unknown profile, close, post-send failure, and immutable LED snapshots", async () => {
  let dongleOnline = false;
  let postWriteOffline = false;
  let activeProfileOnDevice = 2;
  let failProfileReads = false;
  const sent: Uint8Array[] = [];
  let pendingReply: Uint8Array = new Uint8Array(64);
  let stagedReply: Uint8Array = new Uint8Array(64);

  const makeDongleStatus = () => {
    const b = new Uint8Array(64);
    b[1] = 88;
    b[3] = dongleOnline ? 0 : 1;
    b[5] = 1;
    b[6] = 1;
    return b;
  };
  const infoReply = new Uint8Array(64);
  infoReply[0] = 0x8f;
  infoReply[1] = 0x84;
  infoReply[2] = 0x06;
  infoReply[7] = 0x05;
  infoReply[8] = 0x01;

  const pollReply = new Uint8Array(64);
  pollReply[0] = 0x85;
  pollReply[2] = 0x01;

  const ledReply = new Uint8Array(64);
  ledReply[0] = 0x87;
  ledReply[1] = 1;
  ledReply[2] = 4;
  ledReply[3] = 2;
  ledReply[5] = 0xff;

  const fakeDevice = {
    vendorId: BEE_VENDOR_ID,
    productId: BEE_X80_MAX_DONGLE_PID,
    productName: "2.4G Wireless Keyboard",
    opened: false,
    collections: [BEE_COLLECTION],
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    async sendFeatureReport(_id: number, data: BufferSource) {
      if (!this.opened) throw new Error("Device is closed");
      const view = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data as ArrayBuffer);
      const copy = Uint8Array.from(view);
      sent.push(copy);
      switch (copy[0]) {
        case 0xf7:
          pendingReply = makeDongleStatus();
          break;
        case 0x8f:
          stagedReply = infoReply;
          break;
        case 0x84: {
          if (failProfileReads) {
            stagedReply = new Uint8Array(64);
          } else {
            const p = new Uint8Array(64);
            p[0] = 0x84;
            p[1] = activeProfileOnDevice;
            stagedReply = p;
          }
          break;
        }
        case 0x85:
          stagedReply = pollReply;
          break;
        case 0x87:
          stagedReply = ledReply;
          break;
        case 0x04:
          activeProfileOnDevice = copy[1]!;
          if (postWriteOffline) dongleOnline = false;
          break;
        case 0xfc:
          pendingReply = stagedReply;
          break;
      }
    },
    async receiveFeatureReport() {
      if (!this.opened) throw new Error("Device is closed");
      return new DataView(pendingReply.buffer, pendingReply.byteOffset, pendingReply.byteLength);
    },
  } as unknown as HIDDevice;

  const client = new BeeX80MaxHidClient(fakeDevice);

  // 1. Sleeping keyboard must block unverified writes instead of falling through.
  await assert.rejects(() => client.setPollingRate(500), /verify/i);
  assert.equal(sent.some((f) => f[0] === 0x05), false);

  // 2. Wake up, but fail GET_PROFILE: readStatus reports null profile and setPollingRate refuses to guess 0.
  dongleOnline = true;
  failProfileReads = true;
  const stUnknown = await client.readStatus();
  assert.equal(stUnknown.activeProfile, null);
  await assert.rejects(() => client.setPollingRate(500), /did not answer command 0x84/);

  // 3. Once GET_PROFILE succeeds, setPollingRate targets the real profile (2) and works after close() too.
  failProfileReads = false;
  await client.setPollingRate(500);
  const pollWrite = sent.find((f) => f[0] === 0x05);
  assert.ok(pollWrite);
  assert.equal(pollWrite[1], 2);

  await client.close();
  assert.equal(fakeDevice.opened, false);
  await client.setPollingRate(1000);
  assert.equal(fakeDevice.opened, true);

  // 4. Post-send readiness failure invalidates cached profile so the next write re-reads profile 1 instead of using stale 2.
  postWriteOffline = true;
  await assert.rejects(() => client.setActiveProfile(1), /asleep/i);
  postWriteOffline = false;
  dongleOnline = true;
  sent.length = 0;
  await client.setPollingRate(500);
  const afterRecoveryWrite = sent.find((f) => f[0] === 0x05);
  assert.ok(afterRecoveryWrite);
  assert.equal(afterRecoveryWrite[1], 1);

  // 5. Mutating caller LED object after setMainLed must not corrupt subsequent setLightingEffect writes.
  const led = { mode: 1, brightness: 4, speed: 2, dazzling: false, direction: 0, r: 255, g: 10, b: 20 };
  const returned = await client.setMainLed(led);
  led.r = 17;
  returned.r = 99;
  sent.length = 0;
  await client.setLightingEffect("4");
  const effectWrite = sent.find((f) => f[0] === 0x07);
  assert.ok(effectWrite);
  assert.equal(effectWrite[5], 255);
});

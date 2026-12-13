import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_HFD_COMMAND,
  AULA_HFD_CUSTOM_LIGHTING_MODE,
  AULA_HFD_MINI60_HE_MAX_KEYS,
  AULA_HFD_POLLING_RATES,
  AULA_HFD_RECEIVER_REPORT_SIZE,
  AULA_HFD_RX_MAGIC,
  AULA_HFD_SOCD_MODES,
  AULA_HFD_TX_MAGIC,
  AULA_HFD_USB_REPORT_SIZE,
  applyAulaHfdSocdPair,
  assembleAulaHfdBlock,
  aulaHfdProduct,
  clearAulaHfdSocd,
  decodeAulaHfdCustomLed,
  decodeAulaHfdDeviceInfo,
  decodeAulaHfdGameMode,
  decodeAulaHfdKeyMatrix,
  decodeAulaHfdKeySlot,
  decodeAulaHfdLighting,
  decodeAulaHfdMagneticRt,
  decodeAulaHfdReply,
  encodeAulaHfdChunk,
  encodeAulaHfdCustomLed,
  encodeAulaHfdGameMode,
  encodeAulaHfdKeyMatrix,
  encodeAulaHfdLighting,
  encodeAulaHfdMagneticRt,
  encodeAulaHfdTransfer,
  extractAulaHfdSocdPairs,
} from "./index.ts";

test("AULA HFD product catalog identifies verified MINI60HE MAX USB and 2.4 GHz receiver", () => {
  const usb = aulaHfdProduct(0x0c45, 0x80a1);
  assert.ok(usb);
  assert.equal(usb.transport, "usb");
  assert.equal(usb.verified, true);

  const rx = aulaHfdProduct(0x0c45, 0xfefc);
  assert.ok(rx);
  assert.equal(rx.transport, "receiver");
  assert.equal(rx.verified, true);

  assert.equal(aulaHfdProduct(0x0c45, 0x9999), undefined);
  assert.equal(AULA_HFD_MINI60_HE_MAX_KEYS.length, 61);
});

test("AULA HFD chunk framing supports 32-byte receiver and 64-byte USB transfers", () => {
  const payload = new Uint8Array(56);
  payload[0] = 0x11;
  payload[55] = 0x99;

  const rxPackets = encodeAulaHfdTransfer({
    cmd: AULA_HFD_COMMAND.setGameMode,
    totalSize: 56,
    data: payload,
    reportSize: AULA_HFD_RECEIVER_REPORT_SIZE,
  });
  // 56 bytes in 24-byte chunks -> 24 + 24 + 8
  assert.equal(rxPackets.length, 3);
  assert.deepEqual(
    rxPackets.map((p) => [p.addr, p.length, p.isLast, p.packet.length]),
    [
      [0, 24, false, 32],
      [24, 24, false, 32],
      [48, 8, true, 32],
    ],
  );
  assert.equal(rxPackets[0]!.packet[0], AULA_HFD_TX_MAGIC);
  assert.equal(rxPackets[0]!.packet[1], AULA_HFD_COMMAND.setGameMode);
  assert.equal(rxPackets[2]!.packet[8 + 7], 0x99);

  const usbPackets = encodeAulaHfdTransfer({
    cmd: AULA_HFD_COMMAND.setGameMode,
    totalSize: 56,
    data: payload,
    reportSize: AULA_HFD_USB_REPORT_SIZE,
  });
  assert.equal(usbPackets.length, 1);
  assert.equal(usbPackets[0]!.length, 56);
  assert.equal(usbPackets[0]!.isLast, true);
  assert.equal(usbPackets[0]!.packet.length, 64);
  assert.equal(usbPackets[0]!.packet[8 + 55], 0x99);

  assert.throws(() => encodeAulaHfdChunk({ cmd: 0x10, chunkLen: 25, addr: 0, isLast: true, reportSize: 32 }), RangeError);
  assert.throws(() => encodeAulaHfdChunk({ cmd: 0x21, chunkLen: 2, addr: 0, isLast: true, payload: new Uint8Array([0x01]), reportSize: 32 }), RangeError);
  assert.throws(() => encodeAulaHfdTransfer({ cmd: 0x10, totalSize: 1, reportSize: 7 }), RangeError);
});

test("AULA HFD reply decoder distinguishes ACKs, 0xFA notifications, and malformed frames", () => {
  const ackFrame = new Uint8Array(32);
  ackFrame[0] = AULA_HFD_RX_MAGIC;
  ackFrame[1] = AULA_HFD_COMMAND.getDeviceInfo;
  ackFrame[2] = 24;
  ackFrame[3] = 0x18; // addr = 24
  ackFrame[6] = 1;
  ackFrame[8] = 0x42;

  const decoded = decodeAulaHfdReply(new DataView(ackFrame.buffer));
  assert.ok(decoded && decoded.kind === "ack");
  assert.equal(decoded.cmd, AULA_HFD_COMMAND.getDeviceInfo);
  assert.equal(decoded.addr, 24);
  assert.equal(decoded.isLast, true);
  assert.equal(decoded.data[0], 0x42);

  const assembled = assembleAulaHfdBlock([decoded], 56);
  assert.equal(assembled[24], 0x42);

  const notifyFrame = new Uint8Array([0xfa, 0x01, 0x50, 0x00]);
  assert.equal(decodeAulaHfdReply(notifyFrame)?.kind, "notify");
  assert.equal(decodeAulaHfdReply(new Uint8Array([0x55, 0x10])), null);
  assert.equal(decodeAulaHfdReply(new Uint8Array([0x12, 0x10, 0, 0, 0, 0, 0, 0])), null);

  // Out-of-order 1-byte replies must respect reply.length and not overwrite neighbors with trailing padding
  const reply1 = new Uint8Array(32).fill(0xee);
  reply1[0] = AULA_HFD_RX_MAGIC;
  reply1[1] = 0x13;
  reply1[2] = 1;
  reply1[3] = 1;
  reply1[4] = 0;
  reply1[8] = 0x22;
  const reply0 = new Uint8Array(32).fill(0xff);
  reply0[0] = AULA_HFD_RX_MAGIC;
  reply0[1] = 0x13;
  reply0[2] = 1;
  reply0[3] = 0;
  reply0[4] = 0;
  reply0[8] = 0x11;
  const noOverwrite = assembleAulaHfdBlock(
    [decodeAulaHfdReply(reply1)!, decodeAulaHfdReply(reply0)!].filter((r) => r.kind === "ack"),
    4,
  );
  assert.deepEqual(Array.from(noOverwrite), [0x11, 0x22, 0, 0]);
});

test("device info, game mode, and lighting codecs preserve unknown firmware bytes and validate ranges", () => {
  const devBuf = new Uint8Array(56);
  devBuf[4] = 0x45; devBuf[5] = 0x0c;
  devBuf[6] = 0xa1; devBuf[7] = 0x80;
  devBuf[8] = 0x53; devBuf[9] = 0x01; // v1.53 BCD
  devBuf[16] = 0x02;
  devBuf[17] = 85;
  devBuf[18] = 1;

  const info = decodeAulaHfdDeviceInfo(devBuf);
  assert.equal(info.vendorId, 0x0c45);
  assert.equal(info.productId, 0x80a1);
  assert.equal(info.firmwareVersion, "1.53");
  assert.equal(info.batteryPercent, 85);
  assert.equal(info.charging, true);

  // Hardware game mode fixture with hidden non-zero b[15] = 0x01 and upper lock bits 0x80
  const gameBase = new Uint8Array(56);
  gameBase[1] = 0x81;
  gameBase[3] = 10;
  gameBase[5] = AULA_HFD_POLLING_RATES.indexOf(8000);
  gameBase[15] = 0x01;
  gameBase[22] = 0x7a;

  const pollingOnly = encodeAulaHfdGameMode({ pollingRateHz: 4000 }, gameBase);
  assert.equal(pollingOnly[1], 0x81);
  const gameNext = encodeAulaHfdGameMode({ disableWinKey: true, pollingRateHz: 4000, topDeadzoneMm: 0.15, nkroEnabled: true }, gameBase);
  assert.equal(gameNext[1], 0x81);
  assert.equal(gameNext[15], 0x01);
  assert.equal(gameNext[22], 0x7a);
  const decodedGame = decodeAulaHfdGameMode(gameNext);
  assert.equal(decodedGame.disableWinKey, true);
  assert.equal(decodedGame.pollingRateHz, 4000);
  assert.equal(decodedGame.topDeadzoneMm, 0.15);
  assert.equal(decodedGame.nkroEnabled, true);
  assert.throws(() => encodeAulaHfdGameMode({ pollingRateHz: 3333 }, gameBase), RangeError);
  assert.throws(() => encodeAulaHfdGameMode({ sleepMinutes: 45 }, gameBase), RangeError);

  const lightBytes = encodeAulaHfdLighting({
    mode: AULA_HFD_CUSTOM_LIGHTING_MODE,
    red: 254,
    green: 128,
    blue: 25,
    brightness: 5,
    speed: 3,
    direction: 1,
    randomColor: false,
  });
  assert.equal(lightBytes[4], 0xff);
  assert.equal(lightBytes[14], 0xaa);
  assert.equal(lightBytes[15], 0x55);
  const lightDecoded = decodeAulaHfdLighting(lightBytes);
  assert.equal(lightDecoded.mode, 20);
  assert.equal(lightDecoded.red, 254);
  assert.equal(lightDecoded.brightness, 5);
  assert.throws(() => encodeAulaHfdLighting({ brightness: 6 }), RangeError);

  const led512 = encodeAulaHfdCustomLed([{ slot: 49, red: 255, green: 0, blue: 0 }]);
  assert.equal(decodeAulaHfdCustomLed(led512)[49]!.red, 255);
});

test("magnetic RT codec preserves axisType and validates travel bounds", () => {
  const rtBase = new Uint8Array(1024);
  rtBase[34 * 8] = 5; // W physical axisType = 5
  rtBase[34 * 8 + 1] = 0x81; // continuousRt + unknown bit 7
  rtBase[34 * 8 + 2] = 100; // 1.00 mm
  rtBase[34 * 8 + 4] = 10; // press RT 0.10 mm
  rtBase[34 * 8 + 6] = 10; // release RT 0.10 mm
  rtBase[49 * 8] = 5; // A physical axisType = 5
  rtBase[49 * 8 + 1] = 0x82; // rampageMode + unknown bit 7 (RT off)
  rtBase[49 * 8 + 2] = 100; // 1.00 mm

  const actuationOnly = encodeAulaHfdMagneticRt([{ slot: 34, actuationMm: 0.35 }], rtBase);
  assert.equal(actuationOnly[34 * 8 + 1], 0x81);

  const patched = encodeAulaHfdMagneticRt([
    { slot: 34, actuationMm: 0.25, rapidTriggerEnabled: true, pressRtMm: 0.05, releaseRtMm: 0.08, continuousRt: true },
    { slot: 49, actuationMm: 0.4 },
  ], rtBase);

  const decoded = decodeAulaHfdMagneticRt(patched);
  assert.equal(patched[34 * 8 + 1], 0x81);
  assert.equal(decoded[34]!.axisType, 5);
  assert.equal(decoded[34]!.actuationMm, 0.25);
  assert.equal(decoded[34]!.rapidTriggerEnabled, true);
  assert.equal(decoded[34]!.pressRtMm, 0.05);
  assert.equal(decoded[34]!.releaseRtMm, 0.08);
  assert.equal(decoded[34]!.continuousRt, true);
  assert.equal(patched[49 * 8 + 1], 0x82);
  assert.equal(decoded[49]!.axisType, 5);
  assert.equal(decoded[49]!.actuationMm, 0.4);
  assert.equal(decoded[49]!.rapidTriggerEnabled, false);
  assert.equal(decoded[49]!.rampageMode, true);

  assert.throws(() => encodeAulaHfdMagneticRt([{ slot: 127, actuationMm: 0.5 }], rtBase), RangeError);
  assert.throws(() => encodeAulaHfdMagneticRt([{ slot: 34, actuationMm: 0.02 }], rtBase), RangeError);
  assert.throws(() => encodeAulaHfdMagneticRt([{ slot: 34, actuationMm: 0.5, rapidTriggerEnabled: true, pressRtMm: 0.01 }], rtBase), RangeError);
});

test("keymap and SOCD codecs preserve special firmware slots and cleanly toggle SOCD", () => {
  const mat = new Uint8Array(512);
  // Real hardware FN system function on Esc (0x0D 00 00 01) + special 0xAF on Caps (slot 48)
  mat[0] = 0x0d; mat[3] = 0x01;
  mat[48 * 4] = 0x02; mat[48 * 4 + 2] = 0xaf;
  // Hardware SOCD A <-> D (0B 03 04 07) on slots 49 and 51
  const withAd = applyAulaHfdSocdPair(mat, {
    slot1: 49,
    slot2: 51,
    hidKey1: 0x04,
    hidKey2: 0x07,
    mode: AULA_HFD_SOCD_MODES.lastInputPriority,
  });

  const pairs = extractAulaHfdSocdPairs(withAd);
  assert.equal(pairs.length, 1);
  assert.deepEqual(pairs[0], {
    slot1: 49,
    slot2: 51,
    hidKey1: 0x04,
    hidKey2: 0x07,
    mode: 3,
  });

  const withRemap = encodeAulaHfdKeyMatrix([
    { slot: 17, kind: "consumer", usage: 0x00e9 },
    { slot: 81, kind: "disabled" },
  ], withAd);

  assert.equal(decodeAulaHfdKeySlot(withRemap, 0).kind, "func");
  assert.equal(decodeAulaHfdKeySlot(withRemap, 48).kind, "keyboard");
  assert.equal(decodeAulaHfdKeySlot(withRemap, 17).kind, "consumer");
  assert.equal(decodeAulaHfdKeySlot(withRemap, 81).kind, "disabled");
  assert.equal(decodeAulaHfdKeyMatrix(withRemap)[49]!.kind, "socd");

  // Updating same pair or adding disjoint pair succeeds; overlapping pair rejects cleanly
  const samePairUpdated = applyAulaHfdSocdPair(withAd, {
    slot1: 49,
    slot2: 51,
    hidKey1: 0x04,
    hidKey2: 0x07,
    mode: AULA_HFD_SOCD_MODES.cancel,
  });
  assert.equal(extractAulaHfdSocdPairs(samePairUpdated)[0]!.mode, 4);

  const disjointAdded = applyAulaHfdSocdPair(samePairUpdated, {
    slot1: 34,
    slot2: 50,
    hidKey1: 0x1a,
    hidKey2: 0x16,
    mode: AULA_HFD_SOCD_MODES.lastInputPriority,
  });
  assert.equal(extractAulaHfdSocdPairs(disjointAdded).length, 2);

  assert.throws(() => applyAulaHfdSocdPair(withAd, {
    slot1: 49,
    slot2: 50,
    hidKey1: 0x04,
    hidKey2: 0x16,
    mode: AULA_HFD_SOCD_MODES.lastInputPriority,
  }), RangeError);

  assert.throws(() => applyAulaHfdSocdPair(withAd, {
    slot1: 34,
    slot2: 50,
    hidKey1: 0x04,
    hidKey2: 0x07,
    mode: AULA_HFD_SOCD_MODES.lastInputPriority,
  }), RangeError);

  assert.throws(() => encodeAulaHfdKeyMatrix([{ slot: 49, kind: "keyboard", hidUsage: 0x104, modMask: 0 }], mat), RangeError);
  assert.throws(() => encodeAulaHfdKeyMatrix([{ slot: 49, kind: "consumer", usage: 0x10000 }], mat), RangeError);
  assert.throws(() => encodeAulaHfdKeyMatrix([{ slot: 49, kind: "socd", mode: 3.5, hidKey1: 0x04, hidKey2: 0x07 }], mat), RangeError);

  const cleared = clearAulaHfdSocd(withRemap);
  assert.equal(extractAulaHfdSocdPairs(cleared).length, 0);
  assert.equal(decodeAulaHfdKeySlot(cleared, 49).kind, "default");
  assert.equal(decodeAulaHfdKeySlot(cleared, 51).kind, "default");
  // Preserves all non-SOCD remaps & system entries
  assert.equal(decodeAulaHfdKeySlot(cleared, 0).kind, "func");
  assert.equal(decodeAulaHfdKeySlot(cleared, 17).kind, "consumer");
  assert.equal(decodeAulaHfdKeySlot(cleared, 81).kind, "disabled");
});

test("decodeAulaHfdKeyMatrix then encodeAulaHfdKeyMatrix round-trips arbitrary 4-byte slots losslessly", () => {
  const edgePatterns: ReadonlyArray<readonly [number, number, number, number]> = [
    [0x00, 0x00, 0x00, 0x00],
    [0x00, 0x01, 0x00, 0x00],
    [0x01, 0x04, 0x00, 0x00],
    [0x01, 0x00, 0x02, 0x00],
    [0x01, 0x04, 0x00, 0x01],
    [0x02, 0x00, 0x00, 0x00],
    [0x02, 0x02, 0x00, 0x00],
    [0x02, 0x00, 0x04, 0x01],
    [0x03, 0xe9, 0x00, 0x00],
    [0x03, 0xe9, 0x00, 0x01],
    [0x0b, 0x00, 0x04, 0x07],
    [0x0b, 0x03, 0x04, 0x07],
    [0x0b, 0x05, 0x04, 0x07],
    [0x0d, 0x00, 0x00, 0x01],
  ];

  const edgeMatrix = new Uint8Array(512);
  edgePatterns.forEach((pattern, slot) => {
    edgeMatrix.set(pattern, slot * 4);
  });
  const modifierOnly = decodeAulaHfdKeySlot(edgeMatrix, 6);
  assert.equal(modifierOnly.kind, "keyboard");
  assert.equal(decodeAulaHfdKeySlot(edgeMatrix, 2).kind, "mouse");
  assert.equal(decodeAulaHfdKeySlot(edgeMatrix, 7).kind, "raw");
  assert.deepEqual(encodeAulaHfdKeyMatrix(decodeAulaHfdKeyMatrix(edgeMatrix)), edgeMatrix);

  const paramTuples: ReadonlyArray<readonly [number, number, number]> = [
    [0x00, 0x00, 0x00],
    [0x04, 0x00, 0x00],
    [0x00, 0x04, 0x00],
    [0x01, 0x04, 0x07],
    [0x05, 0x10, 0x02],
    [0xff, 0xfe, 0xfd],
  ];
  for (const [p1, p2, p3] of paramTuples) {
    for (let blockBase = 0; blockBase < 256; blockBase += 128) {
      const mat = new Uint8Array(512);
      for (let slot = 0; slot < 128; slot += 1) {
        const pageType = blockBase + slot;
        mat.set([pageType, p1, p2, p3], slot * 4);
      }
      assert.deepEqual(encodeAulaHfdKeyMatrix(decodeAulaHfdKeyMatrix(mat)), mat);
    }
  }
});

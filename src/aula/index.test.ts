import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_COMMAND,
  AULA_HERO_68_XS_KEYS,
  AULA_HERO_68_XS_MODEL_ID,
  AULA_INFO_PARAM,
  AULA_PARAM,
  aulaCodeToPollingRate,
  aulaLayerSystem,
  aulaPollingRateToCode,
  decodeAulaAdvancedKey,
  decodeAulaAdvancedKeyCaps,
  decodeAulaBattery,
  decodeAulaDeadzoneRecords,
  decodeAulaFirmwareVersion,
  decodeAulaKeyRgbRecords,
  decodeAulaKeymapRecords,
  decodeAulaLighting,
  decodeAulaMacroCapacity,
  decodeAulaMacroTable,
  decodeAulaModelId,
  decodeAulaRapidTriggerRecords,
  decodeAulaReport09,
  decodeAulaTravelRecords,
  decodeAulaV3Event,
  decodeAulaV3Reply,
  encodeAulaAck,
  encodeAulaAdvancedKey,
  encodeAulaDeadzoneRecords,
  encodeAulaKeyRgbRecords,
  encodeAulaKeymapRecords,
  encodeAulaLighting,
  encodeAulaMacroKeycode,
  encodeAulaMacroTable,
  encodeAulaRapidTriggerRecords,
  encodeAulaTravelRecords,
  encodeAulaV3Request,
  fragmentAulaPacket,
  AULA_F75_KEY_COUNT,
  AULA_F75_MATRIX_SLOTS,
  applyAulaF75KeymapPatch,
  applyAulaF75LedPatch,
  applyAulaF75PalettePatch,
  applyAulaF75RgbPatch,
  decodeAulaF75BatteryPush,
  decodeAulaF75Keymap,
  decodeAulaF75Led,
  decodeAulaF75Palettes,
  decodeAulaF75Power,
  decodeAulaF75Rgb,
  decodeAulaF75WiredFrame,
  encodeAulaF75Rgb,
  encodeAulaF75WiredRequest,
  isAulaF75Identity,
  aulaF99ProChecksum,
  decodeAulaF99ProFrame,
  encodeAulaF99ProFrame,
  encodeAulaF99ProReadRequest,
  fragmentAulaF99ProWrite,
  AULA_F99_PRO_LIGHTING_PAGE_SIZE,
  applyAulaF99ProLightingPatch,
  decodeAulaF99ProLightingPage,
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

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.trim().split(/\s+/).map((byte) => Number.parseInt(byte, 16)));
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
}

test("AULA Report 0x09 fragmentation and ACK match captured hardware frames", () => {
  const txPacket = encodeAulaV3Request({
    cmd: AULA_COMMAND.readInfo,
    param: AULA_INFO_PARAM.modelId,
    data: [0, 0, 0, 0, 0, 0],
  });
  const { fragments, nextSeq } = fragmentAulaPacket(txPacket, 1);
  assert.equal(fragments.length, 5);
  assert.equal(nextSeq, 6);

  // §2.1 captured TX fragment 1/5 (without leading 0x09 report ID) and ACK
  assert.equal(
    toHex(fragments[0]!.frame),
    "66 05 01 8E 09 82 01 00 01 00 06 00 00 00 00 00 00 00 8D",
  );
  assert.equal(
    toHex(encodeAulaAck(1, 5, 1)),
    "66 05 01 80 EC 00 00 00 00 00 00 00 00 00 00 00 00 00 00",
  );

  // Decode with and without leading report ID 0x09
  const decodedTx = decodeAulaReport09(fromHex("09 66 05 01 8e 09 82 01 00 01 00 06 00 00 00 00 00 00 00 8d"));
  assert.equal(decodedTx?.kind, "data");
  if (decodedTx?.kind === "data") {
    assert.equal(decodedTx.seq, 1);
    assert.equal(decodedTx.total, 5);
    assert.equal(decodedTx.index, 1);
    assert.equal(decodedTx.data.length, 14);
  }
  const decodedAck = decodeAulaReport09(fromHex("09 66 05 01 80 ec 00 00 00 00 00 00 00 00 00 00 00 00 00 00"));
  assert.deepEqual(decodedAck, { kind: "ack", seq: 1, total: 5, index: 1 });

  // §2.2 receiver link events
  assert.deepEqual(
    decodeAulaReport09(fromHex("09 0A 01 00 04 02 00 00 00 00 00 00 00 00 00 00 00 00 00 1A")),
    { kind: "receiver-link", connected: false },
  );
  assert.deepEqual(
    decodeAulaReport09(fromHex("09 0A 01 00 04 02 01 00 00 00 00 00 00 00 00 00 00 00 00 1B")),
    { kind: "receiver-link", connected: true },
  );

  // Bad checksum is rejected
  const bad = fromHex("09 66 05 01 80 ed 00 00 00 00 00 00 00 00 00 00 00 00 00 00");
  assert.equal(decodeAulaReport09(bad), null);
});

test("AULA V3 business packets match Appendix B captures byte-for-byte", () => {
  // 82 01: Model ID
  const tx8201 = encodeAulaV3Request({ cmd: 0x82, param: 0x01, data: [0, 0, 0, 0, 0, 0] });
  assert.equal(
    toHex(tx8201),
    "09 82 01 00 01 00 06 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 6C",
  );
  const rx8201 = decodeAulaV3Reply(fromHex(
    "82 01 00 01 00 06 12 00 00 00 00 10 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 4A",
  ));
  assert.ok(rx8201);
  const model = decodeAulaModelId(rx8201.payload);
  assert.equal(model.id, AULA_HERO_68_XS_MODEL_ID);
  assert.equal(model.hex, "120000000010");

  // 82 02: Firmware version
  const tx8202 = encodeAulaV3Request({ cmd: 0x82, param: 0x02, data: [0, 0] });
  assert.equal(tx8202[63], 0x6f);
  const rx8202 = decodeAulaV3Reply(fromHex(
    "82 02 00 01 00 02 17 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 57",
  ));
  assert.ok(rx8202);
  assert.deepEqual(decodeAulaFirmwareVersion(rx8202.payload), { raw: 0x0117, label: "V1.170" });

  // 84 01 & 84 06: Main & side lighting
  assert.equal(encodeAulaV3Request({ cmd: 0x84, param: AULA_PARAM.mainLighting })[63], 0x70);
  const rx8401 = decodeAulaV3Reply(fromHex(
    "84 01 00 01 00 07 09 07 FF 00 00 0C 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 4D",
  ));
  assert.ok(rx8401);
  assert.deepEqual(decodeAulaLighting(rx8401.payload), {
    mode: 9,
    colorful: true,
    r: 255,
    g: 0,
    b: 0,
    brightness: 12,
    speed: 1,
  });

  assert.equal(encodeAulaV3Request({ cmd: 0x84, param: AULA_PARAM.sideLighting })[63], 0x6b);
  const rx8406 = decodeAulaV3Reply(fromHex(
    "84 06 00 01 00 07 01 07 00 00 00 02 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 59",
  ));
  assert.ok(rx8406);
  assert.deepEqual(decodeAulaLighting(rx8406.payload), {
    mode: 1,
    colorful: true,
    r: 0,
    g: 0,
    b: 0,
    brightness: 2,
    speed: 1,
  });

  // 83 00: Esc keymap read
  const tx8300 = encodeAulaV3Request({ cmd: 0x83, param: 0x00, data: [0x00, 0x01] });
  assert.equal(tx8300[63], 0x6f);
  const rx8300 = decodeAulaV3Reply(fromHex(
    "83 00 00 01 00 06 00 01 00 00 00 29 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 42",
  ));
  assert.ok(rx8300);
  assert.deepEqual(decodeAulaKeymapRecords(rx8300.payload), [{ keyId: 0x0001, keycode: 0x00000029 }]);

  // 99 00: Esc RT read
  const tx9900 = encodeAulaV3Request({ cmd: 0x99, param: 0x00, data: [0x00, 0x01] });
  assert.equal(tx9900[63], 0x59);
  const rx9900 = decodeAulaV3Reply(fromHex(
    "99 00 00 01 00 08 00 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 53",
  ));
  assert.ok(rx9900);
  assert.deepEqual(decodeAulaRapidTriggerRecords(rx9900.payload), [{
    keyId: 0x0001,
    enabled: false,
    pressUm: 0,
    releaseUm: 0,
  }]);

  // FE 05: Unsolicited battery event
  const rxFe05 = decodeAulaV3Reply(fromHex(
    "FE 05 2B 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 C8",
  ));
  assert.ok(rxFe05);
  assert.deepEqual(decodeAulaV3Event(rxFe05), {
    kind: "battery",
    percent: 43,
    charging: false,
    full: false,
    statusByte: 0,
  });
});

test("AULA codecs round-trip capabilities, magnetic trigger settings, advanced keys and macros", () => {
  assert.equal(AULA_HERO_68_XS_KEYS.length, 68);
  assert.equal(aulaLayerSystem(1, 1), 0x05);
  assert.equal(aulaPollingRateToCode(8000), 0x04);
  assert.equal(aulaCodeToPollingRate(0x04), 8000);
  assert.throws(() => aulaPollingRateToCode(3000), RangeError);

  assert.equal(decodeAulaMacroCapacity(Uint8Array.from([0x00, 0x00, 0x10, 0x00])), 4096);
  assert.deepEqual(decodeAulaBattery(Uint8Array.from([0x2b, 0x00])), {
    percent: 43,
    charging: false,
    full: false,
    statusByte: 0,
  });
  const advCaps = decodeAulaAdvancedKeyCaps(Uint8Array.from([0x01, 0x7f]));
  assert.equal(advCaps.tgl && advCaps.mt && advCaps.dks && advCaps.socd && advCaps.mpt && advCaps.end && advCaps.rs, true);

  // Lighting range validation
  assert.deepEqual(
    encodeAulaLighting("main", { mode: 17, colorful: true, r: 255, g: 0, b: 0, brightness: 12, speed: 2 }),
    [17, 7, 255, 0, 0, 12, 2],
  );
  assert.throws(() => encodeAulaLighting("side", { mode: 1, colorful: true, r: 0, g: 0, b: 0, brightness: 5, speed: 1 }), RangeError);

  // Travel, deadzone, RT, keymap, RGB round-trips
  const travelBytes = encodeAulaTravelRecords([{ keyId: 0x0001, travelUm: 200 }])[0]!;
  assert.deepEqual(travelBytes, [0x00, 0x01, 0x00, 0xc8, 0x00]);
  assert.deepEqual(decodeAulaTravelRecords(Uint8Array.from(travelBytes)), [{ keyId: 0x0001, travelUm: 200 }]);

  const dzBytes = encodeAulaDeadzoneRecords([{ keyId: 0x0001, topUm: 26, bottomUm: 25, enabled: false }])[0]!;
  assert.deepEqual(dzBytes, [0x00, 0x01, 0x00, 0x1a, 0x00, 0x19, 0x00, 0x00]);
  assert.deepEqual(decodeAulaDeadzoneRecords(Uint8Array.from(dzBytes)), [
    { keyId: 0x0001, topUm: 26, bottomUm: 25, enabled: false },
  ]);

  const rtBytes = encodeAulaRapidTriggerRecords([{ keyId: 0x0067, enabled: true, pressUm: 100, releaseUm: 100 }])[0]!;
  assert.deepEqual(decodeAulaRapidTriggerRecords(Uint8Array.from(rtBytes)), [
    { keyId: 0x0067, enabled: true, pressUm: 100, releaseUm: 100 },
  ]);

  const kmBytes = encodeAulaKeymapRecords([{ keyId: 0x0067, keycode: 0x0000004b }])[0]!;
  assert.deepEqual(decodeAulaKeymapRecords(Uint8Array.from(kmBytes)), [{ keyId: 0x0067, keycode: 0x0000004b }]);

  const rgbBytes = encodeAulaKeyRgbRecords([{ keyId: 0x0067, r: 1, g: 0, b: 0 }])[0]!;
  assert.deepEqual(decodeAulaKeyRgbRecords(Uint8Array.from(rgbBytes)), [{ keyId: 0x0067, r: 1, g: 0, b: 0 }]);

  // Advanced keys round-trip
  const socd = encodeAulaAdvancedKey({ type: "socd", keyIds: [0x002b, 0x002d], responseMode: 1 });
  assert.deepEqual(decodeAulaAdvancedKey(socd.aux, Uint8Array.from(socd.data)), {
    type: "socd",
    keyIds: [0x002b, 0x002d],
    responseMode: 1,
  });

  // Action macro table round-trip and erased table
  assert.deepEqual(decodeAulaMacroTable(Uint8Array.from([0xff, 0xff])), []);
  const macroBytes = encodeAulaMacroTable([{
    name: "test",
    actions: [
      { release: false, kind: 0, delayMs: 25, code: 0x04 },
      { release: true, kind: 0, delayMs: 0, code: 0x04 },
    ],
  }]);
  assert.deepEqual(decodeAulaMacroTable(macroBytes), [{
    name: "test",
    actions: [
      { release: false, kind: 0, delayMs: 25, code: 0x04 },
      { release: true, kind: 0, delayMs: 0, code: 0x04 },
    ],
  }]);
  assert.equal(encodeAulaMacroKeycode(0, 1, 2), 0x03010200);
});

function lightingPage(): Uint8Array {
  const page = new Uint8Array(AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  page[0x09] = 0;
  page[0x0a] = 1;
  page[0x3a] = 4;
  page[0x3b] = 0x20;
  page[126] = 0x5a;
  page[127] = 0xa5;
  return page;
}

test("F75 feature reports accept short and padded replies with either report ID convention", () => {
  for (const [hex, command, param, length] of [
    ["06 82 01 00 01 00 06 00 03 00 00 00 00 cd", 0x82, 1, 6],
    ["06 87 02 00 01 00 02 00 64 11", 0x87, 2, 2],
  ] as const) {
    const captured = fromHex(hex);
    const request = encodeAulaF75WiredRequest(command, param);
    assert.equal(request.length, 519);
    assert.deepEqual(request.slice(0, 7), captured.slice(1, 8));
    const padded = new Uint8Array(520);
    padded.set(captured);
    for (const reply of [captured, padded]) {
      for (const offset of [0, 1]) {
        const frame = decodeAulaF75WiredFrame(new DataView(reply.buffer, offset));
        assert.deepEqual(frame, { command, param, payload: captured.slice(8) });
        assert.equal(frame?.payload.length, length);
      }
    }
    assert.equal(decodeAulaF75WiredFrame(captured.slice(0, -1)), null);
    for (const index of [0, 2, 3, 4, 5, 6, 7]) {
      const invalid = captured.slice();
      invalid[index] ^= 1;
      assert.equal(decodeAulaF75WiredFrame(invalid), null);
    }
  }
  const rgb = new Uint8Array(378).fill(7);
  const write = encodeAulaF75WiredRequest(6, 0, rgb);
  assert.deepEqual(decodeAulaF75WiredFrame(write)?.payload, rgb);
  assert.deepEqual(decodeAulaF75WiredFrame(Uint8Array.of(6, ...write))?.payload, rgb);
  assert.throws(() => encodeAulaF75WiredRequest(3, 0, rgb));
  assert.throws(() => encodeAulaF75WiredRequest(0x83, 2));
  for (const command of [0x11, 0x08, 0x05]) assert.throws(() => encodeAulaF75WiredRequest(command));
});

test("F75 matches the entire identity prefix, and power flags do not imply active charging", () => {
  const identity = fromHex("03 00 00 00 00 cd 01 00 00 00");
  assert.ok(isAulaF75Identity(identity));
  assert.ok(isAulaF75Identity(identity.slice(0, 6)));
  assert.equal(isAulaF75Identity(identity.slice(0, 5)), false);
  for (let i = 0; i < 6; i++) {
    const wrong = identity.slice();
    wrong[i] ^= 1;
    assert.equal(isAulaF75Identity(wrong), false);
  }
  assert.deepEqual(decodeAulaF75Power(fromHex("64 11")), {
    batteryPercent: 100, externalPower: true, batteryPresent: true, rawFlags: 17,
  });
  assert.throws(() => decodeAulaF75Power(fromHex("65 01")));
  assert.throws(() => decodeAulaF75Power(fromHex("64")));
});

test("shared receiver handles sub-indexes, legacy writes, both rejection bits and unsolicited power", () => {
  assert.deepEqual(encodeAulaF99ProReadRequest(0x41, 1),
    fromHex("13 41 01 00 10 00 00 00 00 00 00 00 00 00 00 00 00 00 00 65"));
  const fn = encodeAulaF99ProFrame({ command: 0x41, sub: 1, operation: "read", total: 36, index: 35, payload: new Uint8Array(14) });
  assert.equal(fn[4], 0x1e);
  assert.equal(decodeAulaF99ProFrame(fn.subarray(1))?.sub, 1);
  assert.equal(decodeAulaF99ProFrame(encodeAulaF99ProReadRequest(0x41, 15))?.sub, 15);
  assert.throws(() => encodeAulaF99ProReadRequest(0x41, 16));
  const legacy = fragmentAulaF99ProWrite(4, new Uint8Array(128));
  assert.equal(legacy.length, 10);
  assert.equal(decodeAulaF99ProFrame(legacy[0]!)?.operation, "write");
  const large = fragmentAulaF99ProWrite(4, new Uint8Array(255 * 14));
  const last = decodeAulaF99ProFrame(large[254]!);
  assert.equal(last?.total, 255);
  assert.equal(last?.rejected, false);
  for (const index of [1, 2]) {
    const rejected = fn.slice();
    rejected[index] |= 0x80;
    rejected[19] = aulaF99ProChecksum(rejected, 19);
    const reply = decodeAulaF99ProFrame(rejected);
    assert.equal(reply?.rejected, true);
    assert.equal(reply?.command, 0x41);
    assert.equal(reply?.total, 36);
  }
  const push = fromHex("13 0a 01 00 04 05 64 01 00 00 00 00 00 00 00 00 00 00 00 8c");
  assert.deepEqual(decodeAulaF75BatteryPush(decodeAulaF99ProFrame(push)!), {
    batteryPercent: 100, externalPower: false, batteryPresent: true, rawFlags: 1,
  });
  push[6] = 0;
  assert.equal(decodeAulaF99ProFrame(push), null);
});

test("F75 LED writes touch only requested fields and use the selected effect's own slot", () => {
  const page = fromHex(`
    00 03 03 02 00 00 04 04 07 00 08 20 01 00 00 00 00 00 01 00 02 01 00 ff 02 00 00 00 01 00 03 01
    00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 ff ff 09 37 09 37 09 37
    09 37 09 07 09 37 09 37 03 07 09 37 09 37 05 14 09 37 09 37 09 37 09 37 09 37 09 37 09 37 09 37
    09 37 07 47 07 47 07 44 07 44 07 44 07 44 07 44 07 44 07 44 04 09 04 04 04 04 04 04 04 04 5a a5
  `);
  assert.deepEqual(decodeAulaF75Led(page), {
    effect: 8, brightness: 3, speed: 0, color: 7, winLock: false, sideMode: 1,
    sleepSeconds: 60, knobMode: 0, osMode: 0, wirelessFlag: 0,
  });
  const expected = page.slice();
  expected[10] = 32;
  expected[120] = 5;
  assert.deepEqual(applyAulaF75LedPatch(page, { effect: 32, brightness: 5 }), expected);
  assert.equal(applyAulaF75LedPatch(page, { effect: 1, color: 0 })[59], 0x30);
  assert.equal(applyAulaF75LedPatch(page, { speed: 4 })[73], 0x47);
  const off = applyAulaF75LedPatch(page, { effect: 0 });
  assert.equal(off[58], 9);
  assert.equal(decodeAulaF75Led(off).brightness, 0);
  assert.throws(() => applyAulaF75LedPatch(off, { brightness: 3 }), /Off/);
  const settings = applyAulaF75LedPatch(page, { sleepSeconds: 300, winLock: true, knobMode: 1, osMode: 2, sideMode: 3 });
  assert.deepEqual([14, 15, 18, 24, 26, 27].map(i => settings[i]), [0, 1, 3, 10, 1, 2]);
  for (const patch of [{ effect: 9 }, { effect: 35 }, { brightness: 10 }, { color: 8 }, { speed: -1 },
    { sideMode: 4 }, { osMode: 3 }, { knobMode: 2 }, ...[0, 30, 61, 1230].map(sleepSeconds => ({ sleepSeconds }))]) {
    assert.throws(() => applyAulaF75LedPatch(page, patch), RangeError);
  }
  assert.equal(page[10], 8);
  page[126] = 0;
  assert.throws(() => applyAulaF75LedPatch(page, {}), /marker/);
});

test("F75 RGB planes, palettes and both keymap formats preserve unrelated bytes", () => {
  const rgb = new Uint8Array(378);
  rgb[261] = 255;
  const colors = decodeAulaF75Rgb(rgb);
  assert.deepEqual(colors[9], { slot: 9, r: 0, g: 0, b: 255 });
  assert.deepEqual(encodeAulaF75Rgb(colors), rgb);
  const patched = applyAulaF75RgbPatch(rgb, [
    { slot: 0, r: 0xaa, g: 0, b: 0 }, { slot: 14, r: 0, g: 0x55, b: 0 }, { slot: 9, r: 0, g: 0, b: 0xcc },
  ]);
  assert.deepEqual([patched[0], patched[140], patched[261]], [0xaa, 0x55, 0xcc]);
  assert.throws(() => applyAulaF75RgbPatch(rgb, [{ slot: 1, r: 256, g: 2, b: 3 }]));
  const palette = new Uint8Array(512);
  palette.set(fromHex("03 00 00 00 00 cd 01"), 483);
  palette.set(fromHex("5a a5 00 10 00 00"), 506);
  const entry = { palette: 1, color: 0, r: 254, g: 1, b: 2 };
  const next = applyAulaF75PalettePatch(palette, [entry]);
  assert.deepEqual(next.slice(21, 24), fromHex("fe 01 02"));
  assert.deepEqual(next.slice(483), palette.slice(483));
  assert.deepEqual(decodeAulaF75Palettes(next)[7], entry);
  assert.deepEqual(decodeAulaF75Palettes(next.slice(0, 490)), decodeAulaF75Palettes(next));
  assert.throws(() => applyAulaF75PalettePatch(palette, [{ ...entry, palette: 23 }]));
  assert.throws(() => applyAulaF75PalettePatch(palette.slice(0, 490), []));
  const map = new Uint8Array(512);
  map[53 * 4] = 0x0d;
  map.set([0x5a, 0xa5], 510);
  const changed = applyAulaF75KeymapPatch(map, [{ slot: 120, keycode: 4 }, { slot: 125, keycode: 0xffffffff }]);
  assert.equal(changed[483], 4);
  assert.deepEqual(changed.slice(504), map.slice(504));
  assert.equal(decodeAulaF75Keymap(changed)[53]?.keycode, 0x0d000000);
  assert.deepEqual(decodeAulaF75Keymap(changed.slice(0, 504)), decodeAulaF75Keymap(changed));
  assert.equal(Object.keys(AULA_F75_MATRIX_SLOTS).length, AULA_F75_KEY_COUNT + 3);
  assert.equal(AULA_F75_MATRIX_SLOTS[53], "Fn");
  assert.equal(AULA_F75_MATRIX_SLOTS[59], "RCtrl");
  assert.equal(AULA_F75_MATRIX_SLOTS[84], "Knob");
  assert.throws(() => applyAulaF75KeymapPatch(map, [{ slot: 126, keycode: 0 }]));
  map[504] = 1;
  assert.throws(() => applyAulaF75KeymapPatch(map, []), /tail/);
});

test("F99 Pro lighting pages require the exact fixed page size and marker", () => {
  const page = lightingPage();
  assert.equal(decodeAulaF99ProLightingPage(page).brightness, 4);

  const oversized = new Uint8Array(page.length + 2);
  oversized.set(page);
  oversized[128] = 0x5a;
  oversized[129] = 0xa5;
  assert.throws(() => decodeAulaF99ProLightingPage(oversized), /exactly 128 bytes/);
  assert.throws(() => applyAulaF99ProLightingPatch(oversized, { brightness: 5 }), /exactly 128 bytes/);

  const invalidMarker = page.slice();
  invalidMarker[126] = 0;
  assert.throws(() => decodeAulaF99ProLightingPage(invalidMarker), /invalid marker/);
});

test("F99 Pro lighting patches preserve a valid fixed-page marker", () => {
  const page = lightingPage();
  page[80] = 0x31;
  const patched = applyAulaF99ProLightingPatch(page, { brightness: 7 });
  assert.equal(patched.length, AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  assert.equal(patched[80], 0x31);
  assert.equal(patched[126], 0x5a);
  assert.equal(patched[127], 0xa5);
  assert.equal(decodeAulaF99ProLightingPage(patched).brightness, 7);
});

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

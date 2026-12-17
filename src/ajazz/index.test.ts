import assert from "node:assert/strict";
import test from "node:test";

import {
  AJAZZ_LEGACY_CMD,
  AJAZZ_VENDOR_CMD,
  AJAZZ_WIRELESS_CMD,
  ajazzLegacyBeginPacket,
  ajazzLegacyClockDataPacket,
  ajazzLegacyLightingCmdPacket,
  ajazzLegacyLightingDataPacket,
  ajazzSystemDataPacket,
  ajazzVendorFrame,
  ajazzVendorLightingPayload,
  ajazzWirelessChecksum,
  ajazzWirelessClockPayload,
  ajazzWirelessFrame,
  ajazzWirelessLightingPayload,
  ajazzWirelessSystemPayload,
  ajazzMacroDataLength,
  ajazzSum16,
  isAjazzWirelessEcho,
  isAjazzWirelessReply,
  parseAjazzWirelessBattery,
  ajazzColorTable,
  ajazzEncodeMacroBlock,
  ajazzKeyTable,
  ajazzRgbaToRgb565,
  ajazzScreenBlocks,
  AJAZZ_SCREEN_FRAME_BYTES,
} from "./index.ts";

test("encodes legacy 0xFF13 lighting, sleep, and clock packets", () => {
  const begin = ajazzLegacyBeginPacket(1);
  assert.equal(begin.length, 64);
  assert.equal(begin[0], 0x04);
  assert.equal(begin[1], AJAZZ_LEGACY_CMD.BEGIN);
  assert.equal(begin[8], 1);

  const cmd = ajazzLegacyLightingCmdPacket();
  assert.equal(cmd[0], 0x04);
  assert.equal(cmd[1], AJAZZ_LEGACY_CMD.LIGHTING);
  assert.equal(cmd[8], 1);

  const data = ajazzLegacyLightingDataPacket({
    effect: 0x01,
    color: "#ff8020",
    rainbow: false,
    brightness: 4,
    speed: 2,
    direction: 3,
  });
  assert.deepEqual([...data.slice(0, 4)], [0x01, 0xff, 0x80, 0x20]);
  assert.equal(data[8], 0);
  assert.equal(data[9], 4);
  assert.equal(data[10], 2);
  assert.equal(data[11], 3);
  assert.deepEqual([...data.slice(14, 16)], [0xaa, 0x55]);

  const system = ajazzSystemDataPacket({ blockWin: true, blockAltF4: false, blockAltTab: true, fnToggle: true, sleep: 2, response: 4 });
  assert.deepEqual([...system.slice(1, 9)], [1, 1, 0, 1, 1, 2, 0, 4]);
  assert.deepEqual([...system.slice(62, 64)], [0xaa, 0x55]);

  const clock = ajazzLegacyClockDataPacket(new Date(2026, 11, 17, 10, 30, 45));
  assert.deepEqual([...clock.slice(1, 9)], [0x01, 0x5a, 26, 12, 17, 10, 30, 45]);
  assert.deepEqual([...clock.slice(62, 64)], [0xaa, 0x55]);
});

test("encodes vendor 0xAA lighting frame with 1..6 slider shift", () => {
  const payload = ajazzVendorLightingPayload({
    effect: 0x0b,
    color: "#00ff88",
    rainbow: true,
    brightness: 5,
    speed: 0,
    direction: 1,
  });
  assert.equal(payload[4], 0xff);
  assert.equal(payload[9], 6);
  assert.equal(payload[10], 1);
  assert.deepEqual([...payload.slice(14, 16)], [0xaa, 0x55]);

  const frame = ajazzVendorFrame(AJAZZ_VENDOR_CMD.SET_LED_EFFECT, payload);
  assert.equal(frame.length, 64);
  assert.equal(frame[0], AJAZZ_VENDOR_CMD.MAGIC_OUT);
  assert.equal(frame[1], AJAZZ_VENDOR_CMD.SET_LED_EFFECT);
  assert.equal(frame[2], 16);
  assert.equal(frame[6], 1);
  assert.deepEqual([...frame.slice(8, 24)], [...payload]);
});

test("encodes 2.4 GHz wireless 32-byte frames and validates replies + battery", () => {
  const payload = ajazzWirelessLightingPayload({
    effect: 0x01,
    color: "#ff0000",
    rainbow: true,
    brightness: 5,
    speed: 3,
    direction: 0,
  });
  assert.deepEqual(
    [...payload],
    [0x01, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x05, 0x03, 0x00, 0x00, 0x00, 0xaa, 0x55],
  );

  const frame = ajazzWirelessFrame(AJAZZ_WIRELESS_CMD.SET_LED_EFFECT, payload);
  assert.equal(frame.length, 32);
  assert.equal(frame[0], AJAZZ_WIRELESS_CMD.SET_LED_EFFECT);
  assert.equal(frame[1], 16);
  assert.equal(frame[2], 0);
  assert.equal(frame[31], ajazzWirelessChecksum(frame));

  const system = ajazzWirelessSystemPayload({ blockWin: true, blockAltF4: false, blockAltTab: false, fnToggle: false, sleep: 3, response: 5 });
  assert.equal(system[2], 1);
  assert.equal(system[6], 3);
  assert.equal(system[8], 5);
  assert.deepEqual([...system.slice(14, 16)], [0xaa, 0x55]);

  const clock = ajazzWirelessClockPayload(new Date(2026, 10, 2, 21, 45, 23));
  assert.deepEqual([...clock.slice(1, 9)], [0x01, 0x5a, 26, 11, 2, 21, 45, 23]);
  assert.equal(clock[10], 1); // Monday
  assert.equal(ajazzWirelessClockPayload(new Date(2026, 11, 20, 9, 0, 0))[10], 0);

  const pingReply = new Uint8Array(32);
  pingReply[0] = AJAZZ_WIRELESS_CMD.PING;
  pingReply[1] = 1;
  pingReply[3] = 85;
  pingReply[31] = ajazzWirelessChecksum(pingReply);
  assert.equal(isAjazzWirelessReply(pingReply, AJAZZ_WIRELESS_CMD.PING), true);
  assert.equal(parseAjazzWirelessBattery(pingReply), 85);

  const echo = new Uint8Array(32);
  echo.set(frame.subarray(0, 3));
  assert.equal(isAjazzWirelessEcho(echo, frame), true);
  echo[2] = 1;
  assert.equal(isAjazzWirelessEcho(echo, frame), false);
  assert.equal(isAjazzWirelessEcho(new Uint8Array(2), frame), false);
});

test("sums upload bytes into the 16-bit value the keyboard reports on COMMIT", () => {
  assert.equal(ajazzSum16(new Uint8Array([1, 2, 3])), 6);
  assert.equal(ajazzSum16(new Uint8Array(300).fill(0xff)), (300 * 0xff) & 0xffff);
});

test("macro block places each macro at its id slot and rejects bad ids", () => {
  const macro = (id: number) => ({ id, name: `M${id}`, mode: "once" as const, repeatCount: 1, events: [{ kind: "keyDown" as const, code: 4 }] });
  const block = ajazzEncodeMacroBlock([macro(7), macro(2)], 64);
  assert.equal(block[0] | (block[1] << 8), 0);
  assert.equal(block[7 * 4] | (block[7 * 4 + 1] << 8), 400);
  assert.equal(block[2 * 4] | (block[2 * 4 + 1] << 8), 412);
  assert.equal(ajazzMacroDataLength([macro(7), macro(2)]), 424);
  assert.equal(ajazzMacroDataLength([]), 400);
  assert.throws(() => ajazzEncodeMacroBlock([macro(3), macro(3)], 64), RangeError);
  assert.throws(() => ajazzEncodeMacroBlock([macro(100)], 64), RangeError);
  assert.throws(() => ajazzEncodeMacroBlock([macro(-1)], 28), RangeError);
});

test("encodes per-key RGB table, screen RGB565 blocks, keymap table, and macro block", () => {
  const colorTable = ajazzColorTable({ 39: "#ff0080" }); // W key
  assert.equal(colorTable.length, 576);
  assert.deepEqual([...colorTable.slice(39 * 4, 39 * 4 + 4)], [39, 0xff, 0x00, 0x80]);
  assert.deepEqual([...colorTable.slice(574, 576)], [0xaa, 0x55]);

  const rgba = new Uint8Array(128 * 128 * 4);
  rgba[0] = 255; rgba[1] = 0; rgba[2] = 0; rgba[3] = 255; // red pixel 0
  rgba[4] = 0; rgba[5] = 0; rgba[6] = 255; rgba[7] = 255; // blue pixel 1
  const rgb565 = ajazzRgbaToRgb565(rgba);
  assert.equal(rgb565.length, AJAZZ_SCREEN_FRAME_BYTES);
  assert.deepEqual([...rgb565.slice(0, 4)], [0x00, 0xf8, 0x1f, 0x00]);

  const blocks = ajazzScreenBlocks([{ rgb565, durationMs: 0 }]);
  assert.equal(blocks.length, 9);
  assert.equal(blocks[0]![0], 1);
  assert.equal(blocks[0]![1], 1);
  assert.equal(blocks[8]![4095], 0xff);

  const keyTable = ajazzKeyTable({
    39: { kind: "key", mods: 0x01, code: 0x06 }, // Ctrl+C
    56: { kind: "macro", macroId: 0, mode: "once", count: 1 },
  });
  assert.equal(keyTable.length, 576);
  assert.deepEqual([...keyTable.slice(39 * 4, 39 * 4 + 4)], [0x02, 0x01, 0x06, 0x00]);
  assert.deepEqual([...keyTable.slice(56 * 4, 56 * 4 + 4)], [0x06, 0x00, 0x00, 0x01]);
  assert.deepEqual([...keyTable.slice(574, 576)], [0xaa, 0x55]);

  const macroBlock = ajazzEncodeMacroBlock([
    {
      id: 0,
      name: "Test",
      mode: "once",
      repeatCount: 1,
      events: [
        { kind: "keyDown", code: 0x04 },
        { kind: "delay", ms: 20 },
        { kind: "keyUp", code: 0x04 },
      ],
    },
  ], 64);
  assert.equal(macroBlock.length % 64, 0);
  assert.equal(macroBlock[0] | (macroBlock[1] << 8), 400);
  assert.equal(macroBlock[400] | (macroBlock[401] << 8), 3);
  assert.deepEqual([...macroBlock.slice(408, 412)], [0, 0, 0x04, 0xb0]);
  assert.deepEqual([...macroBlock.slice(412, 416)], [20, 0, 0, 0x50]);
  assert.deepEqual([...macroBlock.slice(416, 420)], [0, 0, 0x04, 0x30]);
  assert.deepEqual([...macroBlock.slice(macroBlock.length - 2)], [0xaa, 0x55]);
});

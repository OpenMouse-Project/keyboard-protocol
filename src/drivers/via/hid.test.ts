import assert from "node:assert/strict";
import test from "node:test";

import { ViaHidClient, ViaUnhandledError } from "./hid.ts";
import { VIA_COMMAND, VIA_REPORT_LENGTH, decodeViaKeymap, encodeViaKeymap } from "@openmouse/keyboard-protocol/via";

const MATRIX = { rows: 2, cols: 3 };

let boards = 0;

class FakeViaBoard {
  vendorId = 0xfeed;
  productId = ++boards;
  productName = "Test VIA Board";
  opened = false;
  collections = [{ usagePage: 0xff60, usage: 0x61, inputReports: [], outputReports: [], featureReports: [], children: [] }];
  protocol = 9;
  firmware = [0, 0, 1, 2];
  layoutOptions = [0, 0, 0, 3];
  customMax = 255;
  keymap = encodeViaKeymap([[4, 5, 6, 7, 8, 9], [0x5100, 0x5101, 0x5102, 0x5103, 0x5104, 0x5105]]);
  macros = [0x61, 0x62, 0, 0x63, 0, ...new Array<number>(11).fill(0)];
  custom = new Map<string, number[]>([["3,1", [128]], ["3,2", [5]], ["3,4", [10, 200]]]);
  unhandled = new Set<number>([0x06]);
  corruptKeymapWrites = false;
  silent = false;
  ignored = new Set<number>();
  ignoredValues = new Set<number>();
  answerLate = false;
  sent: number[][] = [];
  private held: Uint8Array<ArrayBuffer>[] = [];
  private listeners = new Set<(event: HIDInputReportEvent) => void>();

  async open(): Promise<void> { this.opened = true; }
  async close(): Promise<void> { this.opened = false; }
  addEventListener(_type: "inputreport", listener: (event: HIDInputReportEvent) => void): void { this.listeners.add(listener); }
  removeEventListener(_type: "inputreport", listener: (event: HIDInputReportEvent) => void): void { this.listeners.delete(listener); }

  async sendReport(_reportId: number, source: BufferSource): Promise<void> {
    const request = new Uint8Array(source instanceof ArrayBuffer ? source : source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength));
    this.sent.push([...request]);
    if (this.silent) return;
    const reply = this.respond(request);
    if (this.ignored.has(request[0]!) || (request[0] === VIA_COMMAND.getKeyboardValue && this.ignoredValues.has(request[1]!))) {
      if (this.answerLate) this.held.push(reply);
      return;
    }
    for (const frame of [...this.held.splice(0), reply]) {
      const event = { reportId: 0, data: new DataView(frame.buffer), device: this } as unknown as HIDInputReportEvent;
      for (const listener of this.listeners) listener(event);
    }
  }

  private respond(request: Uint8Array): Uint8Array<ArrayBuffer> {
    const reply = new Uint8Array(VIA_REPORT_LENGTH);
    reply.set(request);
    const [command, a = 0, b = 0, c = 0] = request;
    const offset = (a << 8) | b;
    const keyAt = (a * 6 + b * 3 + c) * 2;
    switch (command) {
      case VIA_COMMAND.getProtocolVersion: reply.set([this.protocol >> 8, this.protocol & 0xff], 1); break;
      case VIA_COMMAND.getKeyboardValue:
        if (this.unhandled.has(a)) reply[0] = 0xff;
        else if (a === 0x04) reply.set(this.firmware, 2);
        else if (a === 0x02) reply.set(this.layoutOptions, 2);
        else if (a === 0x01) reply.set([0, 0, 0x03, 0xe8], 2);
        else if (a === 0x03) reply.set(this.protocol >= 13 ? [request[2]!, 0x00, 0x05, 0x01, 0x00] : [0x00, 0x05, 0x01, 0x00], 2);
        break;
      case VIA_COMMAND.setKeyboardValue: if (a === 0x02) this.layoutOptions = [...request.slice(2, 6)]; break;
      case VIA_COMMAND.getLayerCount: reply[1] = 2; break;
      case VIA_COMMAND.getKeymapBuffer: reply.set(this.keymap.slice(offset, offset + c), 4); break;
      case VIA_COMMAND.setKeymapBuffer: {
        const data = request.slice(4, 4 + c);
        if (this.corruptKeymapWrites) data[0] = (data[0]! + 1) & 0xff;
        this.keymap.splice(offset, c, ...data);
        break;
      }
      case VIA_COMMAND.getKeycode: reply.set(this.keymap.slice(keyAt, keyAt + 2), 4); break;
      case VIA_COMMAND.setKeycode: this.keymap.splice(keyAt, 2, request[4]!, request[5]!); break;
      case VIA_COMMAND.macroGetCount: reply[1] = 3; break;
      case VIA_COMMAND.macroGetBufferSize: reply.set([0, this.macros.length], 1); break;
      case VIA_COMMAND.macroGetBuffer: reply.set(this.macros.slice(offset, offset + c), 4); break;
      case VIA_COMMAND.macroSetBuffer: this.macros.splice(offset, c, ...request.slice(4, 4 + c)); break;
      case VIA_COMMAND.customMenuGet: {
        const value = this.custom.get(`${a},${b}`);
        if (value) reply.set(value, 3); else reply[0] = 0xff;
        break;
      }
      case VIA_COMMAND.customMenuSet: {
        const key = `${a},${b}`;
        this.custom.set(key, [...request.slice(3, 3 + (this.custom.get(key)?.length ?? 1))].map((byte) => Math.min(byte, this.customMax)));
        break;
      }
      default: reply[0] = 0xff;
    }
    return reply;
  }
}

const client = (board: FakeViaBoard) => new ViaHidClient(board as unknown as HIDDevice);

test("the VIA client recognises the raw HID collection, nested or not", () => {
  const board = new FakeViaBoard();
  assert.ok(ViaHidClient.isSupported(board as unknown as HIDDevice));
  board.collections = [{ usagePage: 1, usage: 6, inputReports: [], outputReports: [], featureReports: [], children: board.collections }];
  assert.ok(ViaHidClient.isSupported(board as unknown as HIDDevice));
  board.collections = [];
  assert.equal(ViaHidClient.isSupported(board as unknown as HIDDevice), false);
});

test("readStatus reports identity and leaves unsupported values null", async () => {
  const status = await client(new FakeViaBoard()).readStatus();
  assert.equal(status.brand, "VIA");
  assert.equal(status.name, "Test VIA Board");
  assert.deepEqual(status.via, {
    protocolVersion: 9,
    layerCount: 2,
    firmwareVersion: 0x0102,
    keycodesVersion: null,
    layoutOptions: 3,
    uptimeMs: 1000,
    macroCount: 3,
    macroBufferSize: 16,
  });
  assert.deepEqual(status.firmware, ["VIA protocol 9", "Firmware 258"]);
  assert.equal(status.connectionType, "Wired");
  assert.equal(status.ui?.statusNote, undefined);
});

test("a receiver is reported as wireless from its product name", async () => {
  for (const productName of ["2.4G Receiver", "Keyboard Dongle", "Keychron Link", "Wireless Board"]) {
    const board = new FakeViaBoard();
    board.productName = productName;
    assert.equal((await client(board).readStatus()).connectionType, "Wireless", productName);
  }
  const board = new FakeViaBoard();
  board.productName = "Linkin Board";
  assert.equal((await client(board).readStatus()).connectionType, "Wired");
});

test("a firmware version of 0 means the maker never set one and is reported as unknown", async () => {
  const board = new FakeViaBoard();
  board.firmware = [0, 0, 0, 0];
  const status = await client(board).readStatus();
  assert.equal(status.firmwareVersion, null);
  assert.deepEqual(status.firmware, ["VIA protocol 9"]);
});

test("layout options are written as a 32-bit value and read back", async () => {
  const board = new FakeViaBoard();
  const via = client(board);
  assert.equal(await via.setLayoutOptions(0x00000105), 0x105);
  assert.deepEqual(board.layoutOptions, [0, 0, 1, 5]);
  assert.equal((await via.readStatus()).via?.layoutOptions, 0x105);
});

test("the keymap reads back as one array per layer", async () => {
  const keymap = await client(new FakeViaBoard()).readKeymap(MATRIX);
  assert.deepEqual(keymap, [[4, 5, 6, 7, 8, 9], [0x5100, 0x5101, 0x5102, 0x5103, 0x5104, 0x5105]]);
});

test("writeKeymap sends buffer chunks and confirms by read-back", async () => {
  const board = new FakeViaBoard();
  const next = [[10, 11, 12, 13, 14, 15], [16, 17, 18, 19, 20, 21]];
  await client(board).writeKeymap(next, MATRIX);
  assert.deepEqual(decodeViaKeymap([...board.keymap], 2, 2, 3), next);
  assert.equal(board.sent.filter((frame) => frame[0] === VIA_COMMAND.setKeymapBuffer).length, 1);
});

test("writeKeymap rejects a board whose read-back differs and a wrong-sized layer", async () => {
  const board = new FakeViaBoard();
  board.corruptKeymapWrites = true;
  await assert.rejects(client(board).writeKeymap([[1, 2, 3, 4, 5, 6]], MATRIX), /read-back/);
  await assert.rejects(client(new FakeViaBoard()).writeKeymap([[1, 2]], MATRIX), RangeError);
});

test("setKeycode confirms a single key", async () => {
  const board = new FakeViaBoard();
  assert.equal(await client(board).setKeycode(1, 1, 2, 0x1234), 0x1234);
  assert.equal(await client(board).readKeycode(1, 1, 2), 0x1234);
});

test("macros read as raw bytes per macro and rewrite with read-back", async () => {
  const board = new FakeViaBoard();
  const via = client(board);
  assert.deepEqual((await via.readMacros()).macros, [[0x61, 0x62], [0x63], []]);
  await via.writeMacros([[0x41], [], [0x42, 0x43]]);
  assert.deepEqual((await via.readMacros()).macros, [[0x41], [], [0x42, 0x43]]);
  await assert.rejects(via.writeMacros([[1]]), RangeError);
});

test("custom values are read and written through the custom menu channel", async () => {
  const via = client(new FakeViaBoard());
  assert.deepEqual(await via.readCustomValue([3, 4], 2), [10, 200]);
  await via.setCustomValue([3, 1], [64]);
  assert.deepEqual(await via.readCustomValue([3, 1], 1), [64]);
  await assert.rejects(via.readCustomValue([9, 9], 1), ViaUnhandledError);
});

test("a custom value the board clamps is reported as the board holds it, not as an error", async () => {
  const board = new FakeViaBoard();
  board.customMax = 100;
  const via = client(board);
  assert.deepEqual(await via.setCustomValue([3, 1], [200]), [100]);
  assert.deepEqual(await via.readCustomValue([3, 1], 1), [100]);
  assert.deepEqual(await via.setCustomValue([3, 1], [50]), [50]);
  assert.deepEqual(await via.setCustomValue([3, 1], [200], false), [200]);
});

test("a silent board times out and the session refuses further commands", async () => {
  const board = new FakeViaBoard();
  board.silent = true;
  const via = client(board);
  await assert.rejects(via.readKeycode(0, 0, 0), /did not answer/);
  board.silent = false;
  await assert.rejects(via.readKeycode(0, 0, 0), /Reconnect/);
});

test("a board that never answers keyboard values connects with them unknown and stays usable", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.getKeyboardValue);
  const via = client(board);
  const status = await via.readStatus();
  assert.deepEqual(status.via, {
    protocolVersion: 9,
    layerCount: 2,
    firmwareVersion: null,
    keycodesVersion: null,
    layoutOptions: null,
    uptimeMs: null,
    macroCount: 3,
    macroBufferSize: 16,
  });
  await via.readStatus();
  await via.readStatus();
  assert.equal(board.sent.filter((frame) => frame[0] === VIA_COMMAND.getKeyboardValue).length, 2);
  assert.deepEqual(await via.readKeymap(MATRIX), [[4, 5, 6, 7, 8, 9], [0x5100, 0x5101, 0x5102, 0x5103, 0x5104, 0x5105]]);
  await assert.rejects(via.setLayoutOptions(1), /did not answer/);
  await assert.rejects(via.readKeymap(MATRIX), /Reconnect/);
});

test("a board that never answers the protocol version still fails", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.getProtocolVersion);
  const via = client(board);
  await assert.rejects(via.readStatus(), /did not answer/);
  await assert.rejects(via.readStatus(), /Reconnect/);
});

test("a macro count that times out skips the buffer size read", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.macroGetCount);
  const status = await client(board).readStatus();
  assert.equal(status.via?.macroCount, null);
  assert.equal(status.via?.macroBufferSize, null);
  assert.equal(board.sent.some((frame) => frame[0] === VIA_COMMAND.macroGetBufferSize), false);
});

test("a late reply to a timed-out status read is not taken as the answer to a later request", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.getKeyboardValue);
  board.unhandled.add(0x02);
  board.answerLate = true;
  const status = await client(board).readStatus();
  assert.equal(status.via?.layoutOptions, null);
  assert.equal(status.via?.macroCount, 3);
});

test("a late reply that reaches a new connection to the same board is dropped there too", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.getKeyboardValue);
  board.ignored.add(VIA_COMMAND.macroGetCount);
  board.unhandled.add(0x02);
  board.answerLate = true;
  const first = client(board);
  await first.readStatus();
  await first.close();
  const status = await client(board).readStatus();
  assert.equal(status.via?.protocolVersion, 9);
  assert.equal(status.via?.layerCount, 2);
});

const valueReads = (board: FakeViaBoard) => board.sent.filter((frame) => frame[0] === VIA_COMMAND.getKeyboardValue).map((frame) => frame[1]);

test("a status read that timed out twice in a row is not sent again by a new client for a board with the same ids", async () => {
  const first = new FakeViaBoard();
  const second = new FakeViaBoard();
  const third = new FakeViaBoard();
  second.productId = third.productId = first.productId;
  for (const board of [first, second, third]) {
    board.ignored.add(VIA_COMMAND.getKeyboardValue);
    assert.equal((await client(board).readStatus()).via?.layoutOptions, null);
  }
  assert.equal(valueReads(first).length + valueReads(second).length, 2);
  assert.equal(valueReads(third).length, 0);
  const other = new FakeViaBoard();
  assert.equal((await client(other).readStatus()).via?.layoutOptions, 3);
});

test("layout options are read first and survive a board that ignores the firmware and keycodes versions", async () => {
  const first = new FakeViaBoard();
  const second = new FakeViaBoard();
  const third = new FakeViaBoard();
  second.productId = third.productId = first.productId;
  for (const board of [first, second, third]) {
    board.ignoredValues = new Set([0x04, 0x06]);
    const status = await client(board).readStatus();
    assert.equal(status.via?.layoutOptions, 3);
    assert.equal(status.via?.firmwareVersion, null);
    assert.equal(status.via?.keycodesVersion, null);
    assert.equal(status.via?.uptimeMs, 1000);
  }
  assert.deepEqual(valueReads(first), [0x02, 0x04, 0x06, 0x01]);
  assert.deepEqual(valueReads(second), [0x02, 0x04, 0x06, 0x01]);
  assert.deepEqual(valueReads(third), [0x02, 0x01]);
});

test("one dropped layout options reply does not hide the layout from the next client", async () => {
  const board = new FakeViaBoard();
  for (const dropped of [true, false, true, false]) {
    board.ignoredValues = new Set(dropped ? [0x02] : []);
    assert.equal((await client(board).readStatus()).via?.layoutOptions, dropped ? null : 3);
  }
  assert.deepEqual(valueReads(board), [0x02, 0x02, 0x04, 0x06, 0x01, 0x02, 0x02, 0x04, 0x06, 0x01]);
});

test("an explicit unhandled reply resets the count of dropped layout options replies", async () => {
  const board = new FakeViaBoard();
  board.unhandled.add(0x02);
  for (const dropped of [true, false, true, true, true]) {
    board.ignoredValues = new Set(dropped ? [0x02] : []);
    assert.equal((await client(board).readStatus()).via?.layoutOptions, null);
  }
  assert.deepEqual(valueReads(board), [0x02, 0x02, 0x04, 0x06, 0x01, 0x02, 0x02]);
});

test("a status read that fails partway still counts its timeouts", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.getKeyboardValue);
  const send = board.sendReport.bind(board);
  let unplug = true;
  board.sendReport = async (reportId, source) => {
    const request = source instanceof ArrayBuffer ? new Uint8Array(source) : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    if (unplug && request[0] === VIA_COMMAND.macroGetCount) {
      unplug = false;
      throw new Error("The device was unplugged.");
    }
    return send(reportId, source);
  };
  await assert.rejects(client(board).readStatus(), /unplugged/);
  for (let index = 0; index < 3; index += 1) await client(board).readStatus();
  assert.deepEqual(valueReads(board), [0x02, 0x02]);
});

test("a board that never answers keyboard values costs two of them per session", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.getKeyboardValue);
  for (let index = 0; index < 3; index += 1) assert.equal((await client(board).readStatus()).via?.layoutOptions, null);
  assert.deepEqual(valueReads(board), [0x02, 0x02]);
});

test("a board that answers the macro count but never the buffer size stops being asked for both", async () => {
  const board = new FakeViaBoard();
  board.ignored.add(VIA_COMMAND.macroGetBufferSize);
  for (let index = 0; index < 3; index += 1) await client(board).readStatus();
  const macroReads = board.sent.filter((frame) => frame[0] === VIA_COMMAND.macroGetCount || frame[0] === VIA_COMMAND.macroGetBufferSize).map((frame) => frame[0]);
  assert.deepEqual(macroReads, [VIA_COMMAND.macroGetCount, VIA_COMMAND.macroGetBufferSize, VIA_COMMAND.macroGetCount, VIA_COMMAND.macroGetBufferSize]);
});

test("the switch matrix reads as one big-endian bit mask per row", async () => {
  const board = new FakeViaBoard();
  const client = new ViaHidClient(board as unknown as HIDDevice);
  await client.open();
  assert.deepEqual(await client.readSwitchMatrix(2, 9), [5, 256]);
  await assert.rejects(client.readSwitchMatrix(40, 8), RangeError);
});

test("protocol 13 pages the switch matrix: the request names the first row and the reply echoes it", async () => {
  const board = new FakeViaBoard();
  board.protocol = 13;
  const client = new ViaHidClient(board as unknown as HIDDevice);
  await client.open();
  assert.deepEqual(await client.readSwitchMatrix(2, 9), [5, 256]);
  const request = board.sent.filter((frame) => frame[0] === VIA_COMMAND.getKeyboardValue && frame[1] === 0x03).at(-1)!;
  assert.equal(request[2], 0);
});

test("a macro upload holds playback with a non-zero last byte and releases it only when every chunk is in", async () => {
  const board = new FakeViaBoard();
  const via = client(board);
  await via.writeMacros([[0x41], [], [0x42, 0x43]]);
  const writes = board.sent.filter((frame) => frame[0] === VIA_COMMAND.macroSetBuffer);
  const last = board.macros.length - 1;
  assert.deepEqual([writes[0]!.slice(1, 5)], [[last >> 8, last & 0xff, 1, 0xff]]);
  assert.deepEqual(writes.at(-1)!.slice(1, 5), [last >> 8, last & 0xff, 1, 0]);
  assert.equal(board.macros[last], 0);
});

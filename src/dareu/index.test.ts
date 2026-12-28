import assert from "node:assert/strict";
import test from "node:test";
import {
  DAREU_CONFIG_USAGE,
  DAREU_CONFIG_USAGE_PAGE,
  DAREU_EK75_PRO_DONGLE_PID,
  DAREU_EK75_PRO_USB_PID,
  DAREU_EXTENSION_ACTIONS,
  DAREU_TARGET_DONGLE,
  DAREU_VENDOR_ID,
  decodeDareuMacroEvents,
  describeDareuKeyBinding,
  encodeDareuMacroEvents,
} from "./index.ts";
import { DareuKeyboardHidClient } from "../drivers/dareu/hid.ts";

function makeMockDevice(opts: {
  productId?: number;
  pairedPid?: number;
  dongleStatusByte?: number;
  hasFeature?: boolean;
  failActiveProfile?: boolean;
  failMacroMemoryWriteOnce?: boolean;
  corruptMacroReadbackOnce?: boolean;
  staleSingleKeyOnce?: boolean;
  initialMacroIds?: number[];
  initialMacroName?: Uint8Array;
  refuseMacroNameRead?: boolean;
  refuseMacroNameWrite?: boolean;
  connected?: boolean;
  silent?: boolean;
} = {}): HIDDevice & { sent: Uint8Array[]; macroMem: Uint8Array; macroName: Uint8Array; macroIds: number[] } {
  const sent: Uint8Array[] = [];
  let lastCmdClass = 0;
  let lastCmd = 0;
  let lastProfile = 2;
  let lastRegion = 1;
  let lastHdrSize = 0;
  let lastPayload = new Uint8Array(64);
  let failMemOnce = opts.failMacroMemoryWriteOnce ?? false;
  let corruptReadbackOnce = opts.corruptMacroReadbackOnce ?? false;
  let sawMacroWrite = false;
  let staleKeyOnce = opts.staleSingleKeyOnce ?? false;
  const macroIds = [...(opts.initialMacroIds ?? [1])];
  let macroMem = new Uint8Array([4, 0x04, 10, 20, 5, 0x04]);
  let macroName = opts.initialMacroName ?? new TextEncoder().encode("Test");

  const dev = {
    vendorId: DAREU_VENDOR_ID,
    productId: opts.productId ?? DAREU_EK75_PRO_USB_PID,
    productName: "EK75 PRO",
    opened: false,
    collections: [
      {
        usagePage: DAREU_CONFIG_USAGE_PAGE,
        usage: DAREU_CONFIG_USAGE,
        featureReports: opts.hasFeature === false ? [] : [{ reportId: 0, items: [] }],
        inputReports: [],
        outputReports: [],
        children: [],
      },
    ],
    sent,
    get macroMem() {
      return macroMem;
    },
    get macroName() {
      return macroName;
    },
    get macroIds() {
      return macroIds;
    },
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    async sendFeatureReport(_reportId: number, data: BufferSource) {
      const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array((data as ArrayBufferView).buffer);
      sent.push(bytes);
      lastHdrSize = bytes[1]!;
      lastCmdClass = bytes[2]!;
      lastCmd = bytes[3]!;
      lastProfile = bytes[4]!;
      lastRegion = bytes[6]!;
      lastPayload = bytes;
      // Macro SET NAME (class 6, cmd 4): [id, total, offset, data...]
      if (lastCmdClass === 6 && lastCmd === 4 && !opts.refuseMacroNameWrite) {
        const total = bytes[7]!;
        const offset = bytes[8]!;
        const chunkLen = Math.min(48, total - offset);
        if (offset === 0) macroName = new Uint8Array(total);
        macroName.set(bytes.subarray(9, 9 + chunkLen), offset);
      }
      // Macro SET MEMORY (class 6, cmd 5): [id, totalHi, totalLo, offHi, offLo, data...]
      if (lastCmdClass === 6 && lastCmd === 5) {
        if (failMemOnce) {
          failMemOnce = false;
          throw new Error("Simulated flash write error");
        }
        const total = (bytes[7]! << 8) | bytes[8]!;
        const offset = (bytes[9]! << 8) | bytes[10]!;
        const chunkLen = Math.min(48, total - offset);
        if (offset === 0) macroMem = new Uint8Array(total);
        macroMem.set(bytes.subarray(11, 11 + chunkLen), offset);
        sawMacroWrite = true;
      }
      // Macro CREATE (class 6, cmd 2)
      if (lastCmdClass === 6 && lastCmd === 2) {
        const id = bytes[6]!;
        if (!macroIds.includes(id)) macroIds.push(id);
      }
      // Macro DELETE (class 6, cmd 3)
      if (lastCmdClass === 6 && lastCmd === 3) {
        const id = bytes[6]!;
        const idx = macroIds.indexOf(id);
        if (idx >= 0) macroIds.splice(idx, 1);
        macroMem = new Uint8Array(0);
        macroName = new Uint8Array(0);
      }
    },
    async receiveFeatureReport() {
      const rx = new Uint8Array(64).fill(0);
      if (opts.silent) return new DataView(rx.buffer);
      if (lastCmdClass === 6 && ((opts.refuseMacroNameRead && lastCmd === 0x84) || (opts.refuseMacroNameWrite && lastCmd === 4))) {
        rx[0] = 0x13;
        rx[2] = lastCmdClass;
        rx[3] = lastCmd;
        return new DataView(rx.buffer);
      }
      if (opts.failActiveProfile && lastCmdClass === 5 && lastCmd === 0x83) {
        rx[0] = 0x05;
        rx[2] = lastCmdClass;
        rx[3] = lastCmd;
        return new DataView(rx.buffer);
      }
      rx[0] = opts.productId === DAREU_EK75_PRO_DONGLE_PID ? (opts.dongleStatusByte ?? 0x12) : 0x02;
      rx[2] = lastCmdClass;
      rx[3] = lastCmd;
      rx[4] = lastProfile;
      if (lastCmdClass === 0 && lastCmd === 0x80) {
        rx[6] = 1; rx[7] = 0; rx[8] = 6;
      } else if (lastCmdClass === 0 && lastCmd === 0x82) {
        const sn = "0123456789ABCDEF";
        for (let i = 0; i < sn.length; i++) rx[6 + i] = sn.charCodeAt(i);
      } else if (lastCmdClass === 0 && lastCmd === 0x84) {
        rx[6] = 0; rx[7] = 1;
      } else if (lastCmdClass === 0 && lastCmd === 0xa0) {
        // GetWirelessConnectState: [count=1, status=1, pidHi, pidLo]
        const pid = opts.pairedPid ?? DAREU_EK75_PRO_USB_PID;
        rx[6] = 1;
        rx[7] = opts.connected === false ? 0 : 1;
        rx[8] = (pid >> 8) & 0xff;
        rx[9] = pid & 0xff;
      } else if (lastCmdClass === 5 && lastCmd === 0x83) {
        rx[4] = 2;
      } else if (lastCmdClass === 1 && lastCmd === 0x83) {
        const keyId = lastPayload[6]!;
        const layer = lastPayload[7]!;
        if (staleKeyOnce) {
          staleKeyOnce = false;
          rx[6] = keyId + 1;
          rx[7] = layer;
          rx[8] = 99;
        } else {
          rx[6] = keyId;
          rx[7] = layer;
          rx[8] = 2;
          rx[9] = 0x04;
        }
      } else if (lastCmdClass === 7 && lastCmd === 0x80) {
        rx[6] = 1; rx[7] = 80; rx[8] = 100; rx[9] = 0;
      } else if (lastCmdClass === 7 && lastCmd === 0x82) {
        rx[6] = 1; rx[7] = 0x00; rx[8] = 0xb4;
      } else if (lastCmdClass === 3 && lastCmd === 0x82) {
        rx[6] = lastRegion; rx[7] = 1; rx[8] = 0; rx[9] = 0; rx[10] = 0;
      } else if (lastCmdClass === 3 && lastCmd === 0x83) {
        rx[6] = lastRegion; rx[7] = 120;
      } else if (lastCmdClass === 6 && lastCmd === 0x81) {
        // ID_LIST GetMultiPacketCmd (lenBytes=1, prefix=[])
        if (lastHdrSize === 1) {
          rx[6] = macroIds.length;
        } else {
          const total = lastPayload[6]!;
          const offset = lastPayload[7]!;
          const chunk = Math.min(48, total - offset);
          rx[6] = total;
          rx[7] = offset;
          for (let i = 0; i < chunk; i++) rx[8 + i] = macroIds[offset + i] ?? 0;
        }
      } else if (lastCmdClass === 6 && lastCmd === 0x84) {
        // NAME GetMultiPacketCmd (lenBytes=1, prefix=[id])
        rx[6] = lastPayload[6]!;
        if (lastHdrSize === 1) {
          rx[7] = macroName.length;
        } else {
          const total = lastPayload[7]!;
          const offset = lastPayload[8]!;
          const chunk = Math.min(48, total - offset);
          rx[7] = total;
          rx[8] = offset;
          rx.set(macroName.subarray(offset, offset + chunk), 9);
        }
      } else if (lastCmdClass === 6 && lastCmd === 0x85) {
        // MEMORY GetMultiPacketCmd (lenBytes=2, prefix=[id])
        rx[6] = lastPayload[6]!;
        if (lastHdrSize === 1) {
          rx[7] = (macroMem.length >> 8) & 0xff;
          rx[8] = macroMem.length & 0xff;
        } else {
          const total = (lastPayload[7]! << 8) | lastPayload[8]!;
          const offset = (lastPayload[9]! << 8) | lastPayload[10]!;
          const chunk = Math.min(48, total - offset);
          rx[7] = (total >> 8) & 0xff;
          rx[8] = total & 0xff;
          rx[9] = (offset >> 8) & 0xff;
          rx[10] = offset & 0xff;
          rx.set(macroMem.subarray(offset, offset + chunk), 11);
          if (corruptReadbackOnce && sawMacroWrite && offset === 0 && chunk > 0) {
            corruptReadbackOnce = false;
            rx[11] = (rx[11]! ^ 0xff) & 0xff;
          }
        }
      }
      return new DataView(rx.buffer);
    },
  };
  return dev as unknown as HIDDevice & { sent: Uint8Array[]; macroMem: Uint8Array; macroName: Uint8Array; macroIds: number[] };
}

test("Win Lock functionId 44 is removed and labeled Factory Reset", () => {
  assert.equal(DAREU_EXTENSION_ACTIONS.some((a) => a.functionId === 44), false);
  assert.equal(describeDareuKeyBinding(44, [2, 0, 0, 0, 0]), "Factory Reset");
});

test("Dareu macro encoder/decoder round-trips events and flags unknown raw tails", () => {
  const events = [
    { kind: "keyDown" as const, usage: 0x04 },
    { kind: "delay" as const, ms: 300 },
    { kind: "mouse" as const, mask: 1 },
    { kind: "delay" as const, ms: 70000 },
    { kind: "keyUp" as const, usage: 0x04 },
  ];
  const encoded = encodeDareuMacroEvents(events);
  assert.deepEqual(decodeDareuMacroEvents(encoded), events);

  const tail = decodeDareuMacroEvents(new Uint8Array([4, 0x04, 99, 1, 2]));
  assert.deepEqual(tail[1], { kind: "raw", bytes: [99, 1, 2], unknownLength: true });
});

test("DareuKeyboardHidClient refuses profile writes when active profile cannot be read", async () => {
  const dev = makeMockDevice({ failActiveProfile: true });
  const client = new DareuKeyboardHidClient(dev);
  await assert.rejects(() => client.readWorkspace());
  await assert.rejects(() => client.setSleep(true, 180));
  await assert.rejects(() => client.writeLightingRegion(1, 1, 0, 0, 120, []));
});

test("DareuKeyboardHidClient verifies paired PID on 2.4G dongle and accepts 0x12 status", async () => {
  const okDev = makeMockDevice({
    productId: DAREU_EK75_PRO_DONGLE_PID,
    pairedPid: DAREU_EK75_PRO_USB_PID,
    dongleStatusByte: 0x12,
  });
  const okClient = new DareuKeyboardHidClient(okDev);
  const id = await okClient.readIdentity();
  assert.equal(id.firmwareVersion, "v1.0.6");
  // First command queries receiver (0xA0) with target 0; subsequent commands use dongle target 0x10.
  assert.equal(okDev.sent[0]![0], 0x00);
  assert.equal(okDev.sent[0]![3], 0xa0);
  for (const pkt of okDev.sent.slice(1)) {
    assert.equal(pkt[0], DAREU_TARGET_DONGLE);
  }

  const badDev = makeMockDevice({
    productId: DAREU_EK75_PRO_DONGLE_PID,
    pairedPid: 0x0101,
  });
  const badClient = new DareuKeyboardHidClient(badDev);
  await assert.rejects(() => badClient.readIdentity(), /unsupported keyboard PID/i);
});

test("setActiveProfile accepts zero-based slot (0..2) and writes one-based profileId (1..3)", async () => {
  const dev = makeMockDevice();
  const client = new DareuKeyboardHidClient(dev);
  await assert.rejects(() => client.setActiveProfile(-1), RangeError);
  await assert.rejects(() => client.setActiveProfile(3), RangeError);
  await client.setActiveProfile(0);
  const setPkt = dev.sent.find((p) => p[2] === 5 && p[3] === 3);
  assert.ok(setPkt);
  assert.equal(setPkt![4], 1);
});

test("resetProfile accepts the same zero-based slots as setActiveProfile", async () => {
  const dev = makeMockDevice();
  const client = new DareuKeyboardHidClient(dev);
  for (const slot of [-1, 3, 1.5, 257]) {
    await assert.rejects(() => client.resetProfile(slot), RangeError);
  }
  assert.equal(dev.sent.length, 0);
  await client.resetProfile(1);
  const resets = dev.sent.filter((p) => p[2] === 5 && p[3] === 5);
  assert.deepEqual(resets.map((p) => p[4]), [2]);
});

test("writes stop after the receiver reports another keyboard", async () => {
  const opts = { productId: DAREU_EK75_PRO_DONGLE_PID, pairedPid: DAREU_EK75_PRO_USB_PID };
  const dev = makeMockDevice(opts);
  const client = new DareuKeyboardHidClient(dev);
  await client.readStatus();
  opts.pairedPid = 0x0101;
  await assert.rejects(() => client.resetProfile(0), /unsupported keyboard PID/i);
  await assert.rejects(() => client.setKeyAssign(1, 0, 2, [4, 0, 0, 0, 0]));
  await assert.rejects(() => client.setSleep(true, 180));
  await assert.rejects(() => client.writeLightingRegion(1, 1, 0, 0, 120, []));
  await assert.rejects(() => client.setPollingRate(500));
  await assert.rejects(() => client.saveMacroData(1, []));
  assert.deepEqual(dev.sent.filter((p) => (p[3]! & 0x80) === 0), []);
});

test("identity and polling requests use the vendor sizes and the active profile", async () => {
  const dev = makeMockDevice();
  const client = new DareuKeyboardHidClient(dev);
  await assert.rejects(() => client.setPollingRate(500), /active profile/i);
  await client.readStatus();
  await client.setPollingRate(500);
  const header = (cmd: number) => Array.from(dev.sent.find((p) => p[2] === 0 && p[3] === cmd)!.subarray(1, 5));
  assert.deepEqual(header(0x80), [3, 0, 0x80, 0]);
  assert.deepEqual(header(0x82), [3, 0, 0x82, 0]);
  assert.deepEqual(header(0x84), [2, 0, 0x84, 2]);
  assert.deepEqual(header(0x04), [2, 0, 0x04, 2]);
});

test("a switched off or silent keyboard is reported as out of range or not answering", async () => {
  const off = new DareuKeyboardHidClient(makeMockDevice({ productId: DAREU_EK75_PRO_DONGLE_PID, connected: false }));
  await assert.rejects(() => off.readStatus(), /out of range/);
  const silent = new DareuKeyboardHidClient(makeMockDevice({ silent: true }));
  await assert.rejects(() => silent.readStatus(), /did not answer/);
});

test("saveMacroData keeps a macro name when the stored name cannot be read", async () => {
  const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
  const events = [{ kind: "keyDown" as const, usage: 0x05 }];

  const unread = makeMockDevice({ refuseMacroNameRead: true });
  await new DareuKeyboardHidClient(unread).saveMacroData(1, events);
  assert.equal(text(unread.macroName), "Macro 1");

  const zeroed = makeMockDevice({ initialMacroName: new Uint8Array(7) });
  await new DareuKeyboardHidClient(zeroed).saveMacroData(1, events);
  assert.equal(text(zeroed.macroName), "Macro 1");

  const opts = { refuseMacroNameRead: false };
  const known = makeMockDevice(opts);
  const client = new DareuKeyboardHidClient(known);
  await client.readWorkspace();
  await client.readMacros();
  opts.refuseMacroNameRead = true;
  await client.saveMacroData(1, events);
  assert.equal(text(known.macroName), "Test");

  const refused = makeMockDevice({ initialMacroIds: [], refuseMacroNameWrite: true });
  const macros = await new DareuKeyboardHidClient(refused).saveMacroData(5, events);
  assert.deepEqual(macros.map((m) => [m.id, m.nameKnown, m.events]), [[5, false, events]]);
});

test("closing at any point of a macro save never leaves a damaged macro", async () => {
  const events = Array.from({ length: 35 }, (_, i) => ({ kind: i % 2 ? "keyUp" as const : "keyDown" as const, usage: 0x09 }));
  const saved = encodeDareuMacroEvents(events);
  for (const productId of [DAREU_EK75_PRO_USB_PID, DAREU_EK75_PRO_DONGLE_PID]) {
    for (let closeAt = 1; closeAt <= 24; closeAt += 1) {
      const dev = makeMockDevice({ productId, pairedPid: DAREU_EK75_PRO_USB_PID });
      const before = new Uint8Array(dev.macroMem);
      const client = new DareuKeyboardHidClient(dev);
      let closing: Promise<void> | null = null;
      const send = dev.sendFeatureReport.bind(dev);
      dev.sendFeatureReport = async (reportId, data) => {
        await send(reportId, data);
        if (dev.sent.length === closeAt) closing = client.close();
      };
      const wrote = await client.saveMacroData(1, events).then(() => true, () => false);
      await closing;
      const where = `0x${productId.toString(16)} closed at packet ${closeAt}`;
      assert.deepEqual(dev.macroIds, [1], where);
      assert.deepEqual(Array.from(dev.macroMem), Array.from(wrote ? saved : before), where);
      assert.equal(new TextDecoder().decode(dev.macroName), "Test", where);
    }
  }
});

test("macro changes refuse IDs outside 1..255 before anything is sent", async () => {
  const dev = makeMockDevice();
  const client = new DareuKeyboardHidClient(dev);
  for (const id of [0, -1, 1.5, 256, 257]) {
    await assert.rejects(() => client.saveMacroData(id, []), RangeError);
    await assert.rejects(() => client.renameMacro(id, "Name"), RangeError);
    await assert.rejects(() => client.deleteMacro(id), RangeError);
  }
  assert.equal(dev.sent.length, 0);
});

test("createMacro refuses an already-used slot ID", async () => {
  const dev = makeMockDevice({ initialMacroIds: [1, 3] });
  const client = new DareuKeyboardHidClient(dev);
  await assert.rejects(() => client.createMacro(1, "Duplicate"), /already in use/i);
});

test("saveMacroData uses [id, total, offset, data] framing and rolls back on read-back mismatch", async () => {
  const dev = makeMockDevice({ initialMacroIds: [1] });
  const client = new DareuKeyboardHidClient(dev);
  const nextEvents = [
    { kind: "keyDown" as const, usage: 0x05 },
    { kind: "delay" as const, ms: 25 },
    { kind: "keyUp" as const, usage: 0x05 },
  ];
  const macros = await client.saveMacroData(1, nextEvents);
  assert.deepEqual(macros[0]?.events, nextEvents);

  const memSet = dev.sent.find((p) => p[2] === 6 && p[3] === 5);
  assert.ok(memSet);
  const expected = encodeDareuMacroEvents(nextEvents);
  assert.equal(memSet![1], expected.length + 1 + 4);
  assert.equal(memSet![6], 1);
  assert.equal(memSet![7], (expected.length >> 8) & 0xff);
  assert.equal(memSet![8], expected.length & 0xff);
  assert.equal(memSet![9], 0);
  assert.equal(memSet![10], 0);
  assert.deepEqual(Array.from(memSet!.subarray(11, 11 + expected.length)), Array.from(expected));

  const badDev = makeMockDevice({ initialMacroIds: [1], corruptMacroReadbackOnce: true });
  const original = new Uint8Array(badDev.macroMem);
  const badClient = new DareuKeyboardHidClient(badDev);
  await assert.rejects(() => badClient.saveMacroData(1, nextEvents), /read-back verification failed/i);
  assert.deepEqual(badDev.macroMem, original);
});

test("readSingleKey skips stale reply with mismatched key ID", async () => {
  const dev = makeMockDevice({ staleSingleKeyOnce: true });
  const client = new DareuKeyboardHidClient(dev);
  await client.readWorkspace();
  const binding = await client.readSingleKey(10, 0);
  assert.equal(binding.keyId, 10);
  assert.equal(binding.functionId, 2);
});

test("DareuKeyboardHidClient rejects unsupported input-only devices", () => {
  const dev = makeMockDevice({ hasFeature: false });
  assert.equal(DareuKeyboardHidClient.isSupported(dev), false);
});

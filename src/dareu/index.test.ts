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
  hasFeature?: boolean;
  failActiveProfile?: boolean;
  failMacroMemoryWriteOnce?: boolean;
} = {}): HIDDevice & { sent: Uint8Array[] } {
  const sent: Uint8Array[] = [];
  let lastCmdClass = 0;
  let lastCmd = 0;
  let lastProfile = 2;
  let lastRegion = 1;
  let failMemOnce = opts.failMacroMemoryWriteOnce ?? false;
  let macroMem = new Uint8Array([4, 0x04, 10, 20, 5, 0x04]);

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
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    async sendFeatureReport(_reportId: number, data: BufferSource) {
      const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array((data as ArrayBufferView).buffer);
      sent.push(bytes);
      lastCmdClass = bytes[2]!;
      lastCmd = bytes[3]!;
      lastProfile = bytes[4]!;
      lastRegion = bytes[6]!;
      if (lastCmdClass === 6 && lastCmd === 5 && bytes[1] >= 4) {
        if (failMemOnce) {
          failMemOnce = false;
          throw new Error("Simulated flash write error");
        }
        const offset = (bytes[7]! << 8) | bytes[8]!;
        const len = bytes[9]!;
        const next = new Uint8Array(Math.max(macroMem.length, offset + len));
        next.set(macroMem);
        next.set(bytes.subarray(10, 10 + len), offset);
        macroMem = next;
      }
      if (lastCmdClass === 6 && lastCmd === 3) {
        macroMem = new Uint8Array(0);
      }
    },
    async receiveFeatureReport() {
      const rx = new Uint8Array(64).fill(0);
      if (opts.failActiveProfile && lastCmdClass === 5 && lastCmd === 0x83) {
        rx[0] = 0x05;
        rx[2] = lastCmdClass;
        rx[3] = lastCmd;
        return new DataView(rx.buffer);
      }
      rx[0] = 0x02;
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
      } else if (lastCmdClass === 5 && lastCmd === 0x83) {
        rx[4] = 2;
      } else if (lastCmdClass === 7 && lastCmd === 0x80) {
        rx[6] = 1; rx[7] = 80; rx[8] = 100; rx[9] = 0;
      } else if (lastCmdClass === 7 && lastCmd === 0x82) {
        rx[6] = 1; rx[7] = 0x00; rx[8] = 0xb4;
      } else if (lastCmdClass === 3 && lastCmd === 0x82) {
        rx[6] = lastRegion; rx[7] = 1; rx[8] = 0; rx[9] = 0; rx[10] = 0;
      } else if (lastCmdClass === 3 && lastCmd === 0x83) {
        rx[6] = lastRegion; rx[7] = 120;
      } else if (lastCmdClass === 6 && lastCmd === 0x81) {
        rx[6] = 1; rx[7] = 1;
      } else if (lastCmdClass === 6 && lastCmd === 0x85) {
        rx[6] = 1;
        rx[7] = (macroMem.length >> 8) & 0xff;
        rx[8] = macroMem.length & 0xff;
      }
      return new DataView(rx.buffer);
    },
  };
  return dev as unknown as HIDDevice & { sent: Uint8Array[] };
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

test("DareuKeyboardHidClient keeps targetId 0x10 on the 2.4G dongle", async () => {
  const dev = makeMockDevice({ productId: DAREU_EK75_PRO_DONGLE_PID });
  const client = new DareuKeyboardHidClient(dev);
  await client.readIdentity();
  assert.ok(dev.sent.length > 0);
  for (const pkt of dev.sent) {
    assert.equal(pkt[0], DAREU_TARGET_DONGLE);
  }
});

test("DareuKeyboardHidClient rejects unsupported input-only devices", () => {
  const dev = makeMockDevice({ hasFeature: false });
  assert.equal(DareuKeyboardHidClient.isSupported(dev), false);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_F99_PRO_COMMAND,
  AULA_F99_PRO_FRAME_DATA_SIZE,
  AULA_F99_PRO_LIGHTING_PAGE_SIZE,
  AULA_F99_PRO_RECEIVER_PID,
  AULA_F99_PRO_REPORT_ID,
  AULA_F99_PRO_USAGE,
  AULA_F99_PRO_USAGE_PAGE,
  AULA_F99_PRO_VENDOR_ID,
  decodeAulaF99ProFrame,
  encodeAulaF99ProFrame,
} from "@openmouse/keyboard-protocol/aula-f99pro";
import { AulaF99ProHidClient } from "./f99pro-hid.ts";

function createFakeReceiver(options: { mutateUnrelatedByteAfterWrite?: boolean } = {}): HIDDevice {
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  const page = new Uint8Array(AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  page[0x09] = 1;
  page[0x0a] = 19;
  page[0x75] = 3;
  page[0x70] = 0x2a;
  page[126] = 0x5a;
  page[127] = 0xa5;
  let opened = false;
  let writeTotal = 0;
  const writeChunks = new Map<number, Uint8Array>();
  let hasMutated = false;

  const emit = (frame: Uint8Array) => {
    const event = {
      reportId: AULA_F99_PRO_REPORT_ID,
      data: new DataView(frame.buffer, frame.byteOffset, frame.byteLength),
    } as unknown as HIDInputReportEvent;
    for (const listener of listeners) listener(event);
  };

  const sendReadReply = (command: number, payload: Uint8Array) => {
    const total = Math.max(1, Math.ceil(payload.length / AULA_F99_PRO_FRAME_DATA_SIZE));
    for (let index = 0; index < total; index += 1) {
      const start = index * AULA_F99_PRO_FRAME_DATA_SIZE;
      const frame = encodeAulaF99ProFrame({
        command,
        operation: "read",
        total,
        index,
        payload: payload.subarray(start, start + AULA_F99_PRO_FRAME_DATA_SIZE),
      });
      queueMicrotask(() => emit(frame));
    }
  };

  return {
    vendorId: AULA_F99_PRO_VENDOR_ID,
    productId: AULA_F99_PRO_RECEIVER_PID,
    productName: "2.4G Wireless Receiver",
    get opened() { return opened; },
    collections: [{
      usagePage: AULA_F99_PRO_USAGE_PAGE,
      usage: AULA_F99_PRO_USAGE,
      type: 1,
      children: [],
      inputReports: [],
      outputReports: [],
      featureReports: [],
    }],
    async open() { opened = true; },
    async close() { opened = false; },
    addEventListener(_type: string, listener: EventListenerOrEventListenerObject) {
      if (typeof listener === "function") listeners.add(listener as (event: HIDInputReportEvent) => void);
    },
    removeEventListener(_type: string, listener: EventListenerOrEventListenerObject) {
      if (typeof listener === "function") listeners.delete(listener as (event: HIDInputReportEvent) => void);
    },
    async sendReport(reportId: number, data: BufferSource) {
      assert.equal(reportId, AULA_F99_PRO_REPORT_ID);
      const bytes = data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const packet = decodeAulaF99ProFrame(bytes);
      assert.ok(packet);
      if (packet.operation === "read") {
        const response = packet.command === AULA_F99_PRO_COMMAND.readIdentity
          ? Uint8Array.from([0, 0, 0, 0, 0, 0x58])
          : packet.command === AULA_F99_PRO_COMMAND.readBattery
            ? Uint8Array.from([50, 0x10])
            : page.slice();
        sendReadReply(packet.command, response);
        return;
      }

      writeTotal = packet.total;
      writeChunks.set(packet.index, packet.payload);
      if (writeChunks.size !== writeTotal) return;
      const length = Array.from(writeChunks.values()).reduce((sum, chunk) => sum + chunk.length, 0);
      const writtenPage = new Uint8Array(length);
      let offset = 0;
      for (let index = 0; index < writeTotal; index += 1) {
        const chunk = writeChunks.get(index)!;
        writtenPage.set(chunk, offset);
        offset += chunk.length;
      }
      page.set(writtenPage);
      writeChunks.clear();
      if (options.mutateUnrelatedByteAfterWrite && !hasMutated) {
        page[0x70] ^= 1;
        hasMutated = true;
      }
    },
  } as unknown as HIDDevice;
}

test("F99 Pro write verification rejects changes to any page byte, including custom lighting", async () => {
  const client = new AulaF99ProHidClient(createFakeReceiver({ mutateUnrelatedByteAfterWrite: true }));
  await assert.rejects(() => client.setLighting({ brightness: 7 }), /did not confirm the lighting change/);
  await client.close();
});

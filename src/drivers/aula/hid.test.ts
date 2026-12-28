import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_COMMAND,
  AULA_CONFIG_USAGE,
  AULA_CONFIG_USAGE_PAGE,
  AULA_HERO_68_XS_RECEIVER_PID,
  AULA_HERO_68_XS_USB_PID,
  AULA_INFO_PARAM,
  AULA_PARAM,
  AULA_REPORT_ID,
  AULA_VENDOR_ID,
  aulaV3Checksum,
  decodeAulaReport09,
  decodeAulaV3Reply,
  encodeAulaAck,
  fragmentAulaPacket,
  type AulaV3Event,
  type AulaF99ProFrame,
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
} from "@openmouse/keyboard-protocol/aula";
import {
  AulaKeyboardHidClient,
  AulaF75WiredHidClient,
  AulaF99ProHidClient,
  AulaHfdKeyboardHidClient,
} from "./hid.ts";

function buildReplyBody(options: {
  cmd: number;
  param?: number;
  aux?: number;
  pages?: number;
  page?: number;
  len?: number;
  data?: readonly number[];
}): Uint8Array {
  const body = new Uint8Array(63);
  body[0] = options.cmd & 0xff;
  body[1] = (options.param ?? 0) & 0xff;
  body[2] = (options.aux ?? 0) & 0xff;
  body[3] = (options.pages ?? 1) & 0xff;
  body[4] = (options.page ?? 0) & 0xff;
  const data = options.data ?? [];
  body[5] = (options.len ?? data.length) & 0xff;
  for (let i = 0; i < data.length; i += 1) body[6 + i] = data[i]! & 0xff;
  body[62] = aulaV3Checksum(body);
  return body;
}

function createFakeAulaDevice(options: {
  modelBytes?: readonly number[];
  dropFirstAck?: boolean;
  wired?: boolean;
} = {}) {
  const listeners = new Set<(event: HIDInputReportEvent) => void>();
  let rxChunks: Uint8Array[] = [];
  let devSeq = 1;
  let droppedOnce = false;
  let currentModelBytes: readonly number[] = options.modelBytes ?? [0x12, 0x00, 0x00, 0x00, 0x00, 0x10];
  const seenCommands: Array<{ cmd: number; param: number }> = [];

  // Mutable device state mirroring HERO 68 XS firmware 0x0117
  let pollingCode = 0x00; // 1000 Hz
  let activeProfile = 0;
  let systemMode = 0;
  let mainLight = [0x11, 0x07, 0xff, 0x00, 0x00, 0x0c, 0x02];
  let sideLight = [0x01, 0x07, 0x00, 0x00, 0x00, 0x02, 0x01];
  const keymap = new Map<number, number>([[0x0001, 0x00000029], [0x0067, 0x0000004e]]);
  const travel = new Map<number, number>([[0x0001, 200], [0x0067, 200]]);
  const rt = new Map<number, [number, number, number]>([[0x0001, [0, 0, 0]], [0x0067, [0, 0, 0]]]);
  const dz = new Map<number, [number, number, number]>([[0x0001, [26, 25, 0]], [0x0067, [26, 25, 0]]]);
  const keyRgb = new Map<number, [number, number, number]>([[0x0001, [0, 0, 0]], [0x0067, [0, 0, 0]]]);
  const advKey = new Map<number, { aux: number; data: number[] }>();

  const emitRaw = (frame: Uint8Array) => {
    const event = {
      reportId: AULA_REPORT_ID,
      data: new DataView(frame.buffer, frame.byteOffset, frame.byteLength),
    } as unknown as HIDInputReportEvent;
    for (const listener of listeners) listener(event);
  };

  const sendBody = (body: Uint8Array) => {
    if (options.wired) {
      queueMicrotask(() => emitRaw(body));
      return;
    }

    const { fragments, nextSeq } = fragmentAulaPacket(body, devSeq);
    devSeq = nextSeq;
    for (const fragment of fragments) {
      queueMicrotask(() => emitRaw(fragment.frame));
    }
  };

  const handleRequestBody = (body: Uint8Array) => {
    const cmd = body[0]!;
    const param = body[1]!;
    seenCommands.push({ cmd, param });
    const aux = body[2]!;
    const pages = body[3]!;
    const page = body[4]!;
    const len = body[5]!;
    const payload = body.subarray(6, 6 + len);

    if (cmd === AULA_COMMAND.readInfo) {
      switch (param) {
        case AULA_INFO_PARAM.modelId:
          return sendBody(buildReplyBody({ cmd, param, data: currentModelBytes }));
        case AULA_INFO_PARAM.firmwareVersion:
          return sendBody(buildReplyBody({ cmd, param, data: [0x17, 0x01] }));
        case AULA_INFO_PARAM.macroCapacity:
          return sendBody(buildReplyBody({ cmd, param, len: 0, data: [0x00, 0x00, 0x10, 0x00] }));
        case AULA_INFO_PARAM.advancedKeyCaps:
          return sendBody(buildReplyBody({ cmd, param, len: 0, data: [0x01, 0x7f] }));
        case AULA_INFO_PARAM.minRtUm:
        case AULA_INFO_PARAM.travelStepUm:
          return sendBody(buildReplyBody({ cmd, param, len: 0, data: [5] }));
        case AULA_INFO_PARAM.extendedCaps:
          return sendBody(buildReplyBody({ cmd, param, len: 0, data: [] }));
        default:
          return sendBody(buildReplyBody({ cmd, param, len: 0, data: [1] }));
      }
    }

    if (cmd === AULA_COMMAND.readBattery) {
      return sendBody(buildReplyBody({ cmd, param, data: [0x2b, 0x00] }));
    }

    if (cmd === AULA_COMMAND.readProfile) {
      return sendBody(buildReplyBody({ cmd, param, len: 0, data: [activeProfile] }));
    }
    if (cmd === AULA_COMMAND.writeProfile) {
      activeProfile = payload[0]!;
      return sendBody(buildReplyBody({ cmd, param, data: [activeProfile] }));
    }

    if (cmd === AULA_COMMAND.readParam) {
      switch (param) {
        case AULA_PARAM.mainLighting:
          return sendBody(buildReplyBody({ cmd, param, data: mainLight }));
        case AULA_PARAM.sideLighting:
          return sendBody(buildReplyBody({ cmd, param, data: sideLight }));
        case AULA_PARAM.systemMode:
          return sendBody(buildReplyBody({ cmd, param, data: [systemMode] }));
        case AULA_PARAM.pollingRate:
          return sendBody(buildReplyBody({ cmd, param, data: [pollingCode] }));
        case AULA_PARAM.sleepTimeout:
          return sendBody(buildReplyBody({ cmd, param, data: [0x00, 0x78] }));
        case AULA_PARAM.winLock:
          return sendBody(buildReplyBody({ cmd, param, data: [0x00] }));
        case AULA_PARAM.comboOptimization:
        case AULA_PARAM.autoCalibration:
        case AULA_PARAM.lowPower:
          return sendBody(buildReplyBody({ cmd, param, data: [0x01] }));
        default:
          return sendBody(buildReplyBody({ cmd, param, data: [] }));
      }
    }

    if (cmd === AULA_COMMAND.writeParam) {
      if (param === AULA_PARAM.pollingRate) pollingCode = payload[0]!;
      if (param === AULA_PARAM.systemMode) systemMode = payload[0]!;
      if (param === AULA_PARAM.mainLighting) {
        const echoed = [...payload];
        mainLight = [...payload];
        // Simulate firmware 0x0117 normalizing speed to 0 on Custom mode (0x13) read-back.
        if (mainLight[0] === 0x13) mainLight[6] = 0x00;
        return sendBody(buildReplyBody({ cmd, param, data: echoed }));
      }
      if (param === AULA_PARAM.sideLighting) sideLight = [...payload];
      return sendBody(buildReplyBody({ cmd, param, data: [...payload] }));
    }

    if (cmd === AULA_COMMAND.readKeymap) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const kc = keymap.get(id) ?? 0;
        out.push(payload[i]!, payload[i + 1]!, (kc >>> 24) & 0xff, (kc >>> 16) & 0xff, (kc >>> 8) & 0xff, kc & 0xff);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeKeymap) {
      for (let i = 0; i + 6 <= payload.length; i += 6) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const kc = ((payload[i + 2]! << 24) | (payload[i + 3]! << 16) | (payload[i + 4]! << 8) | payload[i + 5]!) >>> 0;
        keymap.set(id, kc);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }

    if (cmd === AULA_COMMAND.readTravel) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const um = travel.get(id) ?? 200;
        out.push(payload[i]!, payload[i + 1]!, (um >> 8) & 0xff, um & 0xff, 0);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeTravel) {
      for (let i = 0; i + 5 <= payload.length; i += 5) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        travel.set(id, (payload[i + 2]! << 8) | payload[i + 3]!);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }

    if (cmd === AULA_COMMAND.readRapidTrigger) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const [en, press, rel] = rt.get(id) ?? [0, 0, 0];
        out.push(payload[i]!, payload[i + 1]!, en, (press >> 8) & 0xff, press & 0xff, (rel >> 8) & 0xff, rel & 0xff, 0);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeRapidTrigger) {
      for (let i = 0; i + 8 <= payload.length; i += 8) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        rt.set(id, [payload[i + 2]!, (payload[i + 3]! << 8) | payload[i + 4]!, (payload[i + 5]! << 8) | payload[i + 6]!]);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }

    if (cmd === AULA_COMMAND.readDeadzone) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const [top, bot, en] = dz.get(id) ?? [26, 25, 0];
        out.push(payload[i]!, payload[i + 1]!, (top >> 8) & 0xff, top & 0xff, (bot >> 8) & 0xff, bot & 0xff, 0, en);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeDeadzone) {
      for (let i = 0; i + 8 <= payload.length; i += 8) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        dz.set(id, [(payload[i + 2]! << 8) | payload[i + 3]!, (payload[i + 4]! << 8) | payload[i + 5]!, payload[i + 7]!]);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }

    if (cmd === AULA_COMMAND.readKeyRgb) {
      const out: number[] = [];
      for (let i = 0; i + 2 <= payload.length; i += 2) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        const [r, g, b] = keyRgb.get(id) ?? [0, 0, 0];
        out.push(payload[i]!, payload[i + 1]!, r, g, b);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: out }));
    }
    if (cmd === AULA_COMMAND.writeKeyRgb) {
      for (let i = 0; i + 5 <= payload.length; i += 5) {
        const id = (payload[i]! << 8) | payload[i + 1]!;
        keyRgb.set(id, [payload[i + 2]!, payload[i + 3]!, payload[i + 4]!]);
      }
      return sendBody(buildReplyBody({ cmd, param, pages, page, data: [...payload] }));
    }

    if (cmd === AULA_COMMAND.writeAdvancedKey) {
      const id = (payload[0]! << 8) | payload[1]!;
      advKey.set(id, { aux, data: [...payload] });
      return sendBody(buildReplyBody({ cmd, param, aux, data: [...payload] }));
    }
    if (cmd === AULA_COMMAND.readAdvancedKey) {
      const id = (payload[0]! << 8) | payload[1]!;
      const stored = advKey.get(id);
      return sendBody(buildReplyBody({
        cmd,
        param,
        aux: stored?.aux ?? 0,
        data: stored?.data ?? [payload[0]!, payload[1]!],
      }));
    }
  };

  const hid = {
    vendorId: AULA_VENDOR_ID,
    productId: options.wired ? AULA_HERO_68_XS_USB_PID : AULA_HERO_68_XS_RECEIVER_PID,
    productName: options.wired ? "HERO 68 XS" : "Beiying Tech 8K Wireless Receiver",
    opened: false,
    collections: [{
      usagePage: AULA_CONFIG_USAGE_PAGE,
      usage: AULA_CONFIG_USAGE,
      inputReports: [],
      outputReports: [],
      featureReports: [],
      children: [],
    }],
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    addEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: HIDInputReportEvent) => void) {
      if (type === "inputreport") listeners.delete(listener);
    },
    async sendReport(reportId: number, data: BufferSource) {
      assert.equal(reportId, AULA_REPORT_ID);
      const raw = new Uint8Array(data as ArrayBuffer);
      if (options.wired) {
        assert.equal(raw.length, 63, "USB sends one V3 body per report");
        assert.ok(decodeAulaV3Reply(raw), "USB sends the body with a valid V3 checksum");
        queueMicrotask(() => handleRequestBody(raw));
        return;
      }

      const frame = decodeAulaReport09(raw);
      assert.ok(frame, "host must only send valid Report 0x09 frames");
      if (frame.kind !== "data") return;

      if (options.dropFirstAck && !droppedOnce) {
        droppedOnce = true;
        return;
      }

      // Immediately ACK valid fragment
      const ack = encodeAulaAck(frame.seq, frame.total, frame.index);
      queueMicrotask(() => emitRaw(ack));

      if (frame.index === 1) rxChunks = [frame.data];
      else rxChunks.push(frame.data);

      if (frame.index === frame.total) {
        const totalLen = rxChunks.reduce((sum, chunk) => sum + chunk.length, 0);
        const full = new Uint8Array(totalLen);
        let offset = 0;
        for (const chunk of rxChunks) {
          full.set(chunk, offset);
          offset += chunk.length;
        }
        rxChunks = [];
        // Host sends 0x09 || B[0..62]
        assert.equal(full[0], AULA_REPORT_ID);
        queueMicrotask(() => handleRequestBody(full.subarray(1)));
      }
    },
  } as unknown as HIDDevice;

  return {
    hid,
    emitRaw,
    sendBody,
    seenCommands,
    setModelBytes(bytes: readonly number[]) { currentModelBytes = bytes; },
  };
}

test("AulaKeyboardHidClient reads full HERO 68 XS status and recovers from a dropped fragment ACK", async () => {
  const { hid } = createFakeAulaDevice({ dropFirstAck: true });
  assert.equal(AulaKeyboardHidClient.isSupported(hid), true);

  const client = new AulaKeyboardHidClient(hid);
  const status = await client.readStatus();
  assert.equal(status.brand, "AULA");
  assert.equal(status.name, "AULA HERO 68 XS");
  assert.equal(status.connectionType, "Wireless");
  assert.equal(status.connectionDetail, "2.4 GHz 8K receiver");
  assert.equal(status.firmwareVersion, "V1.170");
  assert.equal(status.activeProfile, 0);
  assert.equal(status.profileCount, 3);
  assert.equal(status.aula?.modelId, "120000000010");
  assert.equal(status.aula?.battery?.percent, 43);
  assert.equal(status.batteryPercent, 43);
  assert.equal(status.batteryState, "Discharging");
  assert.equal(status.aula?.pollingRateHz, 1000);
  assert.equal(status.aula?.macroCapacityBytes, 4096);
  assert.equal(status.aula?.minRtUm, 5);
  assert.equal(status.aula?.travelStepUm, 5);
  assert.equal(status.aula?.mainLighting?.mode, 17);
  assert.equal(status.aula?.sideLighting?.mode, 1);
  assert.equal(status.aula?.verified, true);
  assert.equal(status.pollingRateHz, 1000);
  assert.deepEqual(status.supportedPollingRates, [125, 250, 500, 1000, 2000, 4000, 8000]);
  assert.equal(status.brightness?.max, 20);
  assert.equal(status.brightness?.value, status.aula?.mainLighting?.brightness);
  assert.equal(status.lightingEffect, "17");
  assert.equal(status.lightingEffects?.some((effect) => effect.label === "Custom"), false);
  await client.close();
});

test("AulaKeyboardHidClient exchanges whole V3 reports over USB and verifies the model before writing", async () => {
  const { hid, sendBody, seenCommands, setModelBytes } = createFakeAulaDevice({
    wired: true,
    modelBytes: [0, 0, 0, 0, 0, 1],
  });
  const client = new AulaKeyboardHidClient(hid);
  await assert.rejects(() => client.setPollingRate(8000), /Unsupported AULA model ID .* on USB/);
  assert.deepEqual(seenCommands, [{ cmd: AULA_COMMAND.readInfo, param: AULA_INFO_PARAM.modelId }]);
  setModelBytes([0x12, 0, 0, 0, 0, 0x10]);

  const events: AulaV3Event[] = [];
  client.onEvent((event) => events.push(event));
  sendBody(buildReplyBody({ cmd: 0xfe, param: 0x05, aux: 0x26, pages: 0x10 }));
  const status = await client.readStatus();
  assert.deepEqual(events, [{ kind: "battery", percent: 38, charging: true, full: false, statusByte: 0x10 }]);
  assert.equal(status.connectionType, "Wired");
  assert.equal(status.connectionDetail, "USB");
  assert.equal(status.aula?.connected, true);
  assert.equal(status.aula?.modelId, "120000000010");
  assert.equal(status.firmwareVersion, "V1.170");
  assert.equal(await client.setPollingRate(8000), 8000);
  assert.deepEqual(seenCommands.slice(-2), [
    { cmd: AULA_COMMAND.writeParam, param: AULA_PARAM.pollingRate },
    { cmd: AULA_COMMAND.readParam, param: AULA_PARAM.pollingRate },
  ]);
  await client.close();
});

test("AulaKeyboardHidClient sets brightness and effect while keeping the other lighting values", async () => {
  const { hid } = createFakeAulaDevice();
  const before = (await new AulaKeyboardHidClient(hid).readStatus()).aula?.mainLighting;
  const client = new AulaKeyboardHidClient(hid);
  const [brightness] = await Promise.all([client.setBrightness(7), client.setLightingEffect("2")]);
  assert.equal(brightness, 7);
  const after = (await client.readStatus()).aula?.mainLighting;
  assert.equal(after?.brightness, 7);
  assert.equal(after?.mode, 2);
  assert.equal(after?.speed, before?.speed);
  await assert.rejects(() => client.setBrightness(21), RangeError);
  await assert.rejects(() => client.setLightingEffect("19"), RangeError);
  await client.close();
});

test("AulaKeyboardHidClient rejects an unrecognised model ID on the shared 8K receiver", async () => {
  const { hid, seenCommands } = createFakeAulaDevice({ modelBytes: [0x99, 0x00, 0x00, 0x00, 0x00, 0x01] });
  const client = new AulaKeyboardHidClient(hid);
  await assert.rejects(() => client.readStatus(), /Unsupported AULA model ID/);
  // Direct writes without a successful readStatus() must also verify model ID and send no writes.
  await assert.rejects(() => client.setPollingRate(8000), /Unsupported AULA model ID/);
  await assert.rejects(() => client.setActiveProfile(1), /Unsupported AULA model ID/);
  assert.equal(
    seenCommands.some(({ cmd }) => cmd === AULA_COMMAND.writeParam || cmd === AULA_COMMAND.writeProfile),
    false,
    "no write command may be sent to an unverified model on the shared 8K receiver",
  );
  await client.close();
});

test("AulaKeyboardHidClient re-verifies model ID after a receiver link change", async () => {
  const { hid, emitRaw, seenCommands, setModelBytes } = createFakeAulaDevice();
  const client = new AulaKeyboardHidClient(hid);
  await client.readStatus();
  assert.equal(await client.setPollingRate(8000), 8000);

  // Simulate another keyboard pairing to the same 8K receiver after a link drop/reconnect.
  setModelBytes([0x99, 0x00, 0x00, 0x00, 0x00, 0x02]);
  emitRaw(Uint8Array.from([0x0a, 0x01, 0x00, 0x04, 0x02, 0x00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x1a]));
  emitRaw(Uint8Array.from([0x0a, 0x01, 0x00, 0x04, 0x02, 0x01, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x1b]));

  const writesBefore = seenCommands.filter(({ cmd }) => cmd === AULA_COMMAND.writeParam).length;
  await assert.rejects(() => client.setPollingRate(1000), /Unsupported AULA model ID/);
  const writesAfter = seenCommands.filter(({ cmd }) => cmd === AULA_COMMAND.writeParam).length;
  assert.equal(writesAfter, writesBefore, "no write command may be sent after link change to another model");
  await client.close();
});

test("AulaKeyboardHidClient verifies writes via independent read-back", async () => {
  const { hid } = createFakeAulaDevice();
  const client = new AulaKeyboardHidClient(hid);
  await client.readStatus();

  // Polling rate & profile & system
  assert.equal(await client.setPollingRate(8000), 8000);
  assert.equal(await client.setActiveProfile(1), 1);
  assert.equal(await client.setSystemMode("macOS"), "macOS");

  // Main lighting Custom mode (0x13) normalizes speed to 0 on independent read-back
  const customLight = await client.setLighting("main", {
    mode: 0x13,
    colorful: false,
    r: 255,
    g: 0,
    b: 0,
    brightness: 12,
    speed: 2,
  });
  assert.equal(customLight.mode, 0x13);
  assert.equal(customLight.speed, 0);

  // Per-key travel, RT, deadzone, keymap, RGB, and advanced key
  assert.deepEqual(await client.setKeyTravel(0, 0, [{ keyId: 0x0067, travelUm: 205 }]), [
    { keyId: 0x0067, travelUm: 205 },
  ]);
  assert.deepEqual(
    await client.setRapidTrigger(0, 0, [{ keyId: 0x0067, enabled: true, pressUm: 100, releaseUm: 100 }]),
    [{ keyId: 0x0067, enabled: true, pressUm: 100, releaseUm: 100 }],
  );
  assert.deepEqual(
    await client.setDeadzone([{ keyId: 0x0067, topUm: 31, bottomUm: 25, enabled: false }]),
    [{ keyId: 0x0067, topUm: 31, bottomUm: 25, enabled: false }],
  );
  assert.deepEqual(await client.setKeymap(0, 0, [{ keyId: 0x0067, keycode: 0x0000004b }]), [
    { keyId: 0x0067, keycode: 0x0000004b },
  ]);
  assert.deepEqual(await client.setPerKeyRgb([{ keyId: 0x0067, r: 1, g: 0, b: 0 }]), [
    { keyId: 0x0067, r: 1, g: 0, b: 0 },
  ]);
  await client.setAdvancedKey(0, 0, { type: "tgl", keyId: 0x0067, keycode: 0x0000004e, delayMs: 50 });
  assert.deepEqual(await client.readAdvancedKey(0, 0, 0x0067), {
    type: "tgl",
    keyId: 0x0067,
    keycode: 0x0000004e,
    delayMs: 50,
  });

  await client.close();
});

test("AulaKeyboardHidClient dispatches unsolicited receiver-link and FE 05 battery events", async () => {
  const { hid, emitRaw, sendBody } = createFakeAulaDevice();
  const client = new AulaKeyboardHidClient(hid);
  const events: AulaV3Event[] = [];
  client.onEvent((event) => events.push(event));
  await client.open();

  // §2.2 receiver disconnect event
  emitRaw(Uint8Array.from([0x0a, 0x01, 0x00, 0x04, 0x02, 0x00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x1a]));
  // Appendix B FE 05 battery event
  const fe05 = new Uint8Array(63);
  fe05[0] = 0xfe;
  fe05[1] = 0x05;
  fe05[2] = 0x2b;
  fe05[3] = 0x00;
  fe05[62] = aulaV3Checksum(fe05);
  sendBody(fe05);
  await new Promise((resolve) => setTimeout(resolve, 10));

  assert.deepEqual(events[0], { kind: "link", connected: false });
  assert.deepEqual(events[1], { kind: "battery", percent: 43, charging: false, full: false, statusByte: 0 });
  await client.close();
});

test("AulaKeyboardHidClient does not cache a model ID read across a receiver link change", async () => {
  const { hid, emitRaw, seenCommands } = createFakeAulaDevice();
  const send = hid.sendReport.bind(hid);
  let linked = false;
  hid.sendReport = async (reportId: number, data: BufferSource) => {
    await send(reportId, data);
    if (!linked) {
      linked = true;
      emitRaw(Uint8Array.from([0x0a, 0x01, 0x00, 0x04, 0x02, 0x01, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x1b]));
    }
  };
  const client = new AulaKeyboardHidClient(hid);
  await assert.rejects(() => client.setPollingRate(8000), /link changed/);
  assert.equal(seenCommands.some(({ cmd }) => cmd === AULA_COMMAND.writeParam), false);
  assert.equal(await client.setPollingRate(8000), 8000);
  await client.close();
});

test("AulaKeyboardHidClient reports a failed send once, with no unhandled rejection", async () => {
  const { hid } = createFakeAulaDevice();
  hid.sendReport = async () => { throw new Error("USB write failed"); };
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
  process.on("unhandledRejection", onUnhandled);
  try {
    await assert.rejects(() => new AulaKeyboardHidClient(hid).readStatus(), /USB write failed/);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

function f75LedPage(): Uint8Array {
  const page = new Uint8Array(128);
  page[10] = 8;
  page[24] = 2;
  page.set([0xff, 0xff, 9, 0x37], 56);
  page.set([3, 7], 72);
  page.set([0x5a, 0xa5], 126);
  return page;
}

function fakeF75Usb() {
  const info = Uint8Array.of(3, 0, 0, 0, 0, 0xcd);
  const led = f75LedPage();
  const base = new Uint8Array(512);
  base.set([0x5a, 0xa5], 510);
  const fn = base.slice();
  const palette = new Uint8Array(512);
  palette.set([3, 0, 0, 0, 0, 0xcd, 1], 483);
  palette.set([0x5a, 0xa5, 0, 0x10], 506);
  const power = Uint8Array.of(100, 17);
  const pages = new Map([
    [0x82, info], [0x87, power], [0x84, led], [0x83, base],
    [0x86, new Uint8Array(378)], [0x8a, palette], [0x85, new Uint8Array(512)],
  ]);
  const requests: number[] = [];
  const stale: Uint8Array[] = [];
  let reply = new Uint8Array();
  let opened = false;
  const device = {
    vendorId: 0x258a, productId: 0x010c, collections: [collection(0xff00, 1)],
    get opened() { return opened; },
    async open() { opened = true; },
    async close() { opened = false; },
    async sendFeatureReport(id: number, data: Uint8Array) {
      assert.equal(opened, true);
      assert.equal(id, 6);
      assert.equal(data.length, 519);
      const [cmd, param] = data;
      requests.push(cmd!);
      const page = (cmd! | 0x80) === 0x83 && param === 1 ? fn : pages.get(cmd! | 0x80);
      assert.ok(page);
      assert.deepEqual([...data.slice(2, 7)], [0, 1, 0, page.length & 255, page.length >> 8]);
      if (cmd! < 0x80) {
        page.set(data.subarray(7, 7 + page.length));
        return;
      }
      const withId = cmd === 0x82 || cmd === 0x83;
      reply = new Uint8Array(7 + page.length + Number(withId));
      if (withId) reply[0] = 6;
      reply.set(data.subarray(0, 7), Number(withId));
      reply.set(page, 7 + Number(withId));
    },
    async receiveFeatureReport(id: number) {
      assert.equal(id, 6);
      const bytes = stale.shift() ?? reply;
      return new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    },
  } as unknown as HIDDevice;
  return { device, base, fn, led, palette, info, power, requests, stale };
}

test("F75 USB retries empty and stale replies, checks identity and serializes verified page writes", async () => {
  const { device, base, fn, led, palette, requests, stale } = fakeF75Usb();
  stale.push(new Uint8Array(), Uint8Array.of(0x87, 2, 0, 1, 0, 2, 0, 100, 17));
  const client = new AulaF75WiredHidClient(device);
  const status = await client.readStatus();
  assert.deepEqual(requests, [0x82, 0x82, 0x82, 0x87, 0x84]);
  assert.equal(status.ui?.family, "aula-f75");
  assert.equal(status.connectionType, "Wired");
  assert.equal(status.batteryState, "Full");
  assert.equal(status.aulaF75?.externalPower, true);
  assert.equal(status.lightingEffect, "8");
  assert.equal(status.lightingEffects?.find(effect => effect.id === "32")?.label, "Custom");
  await Promise.all([client.setBrightness(4), client.setSettings({ sleepSeconds: 300 })]);
  assert.deepEqual(requests.slice(-8), [0x82, 0x84, 4, 0x84, 0x82, 0x84, 4, 0x84]);
  assert.equal(led[72], 4);
  assert.equal(led[24], 10);
  assert.equal(led[56], 255);
  await client.setLightingEffect("32");
  assert.equal((await client.readState()).effect, 32);
  await assert.rejects(client.setSettings({ sleepSeconds: 0 }), /sleep/);
  await assert.rejects(client.setLightingEffect("9"), /effect/);
  await client.setCustomRgb([{ slot: 14, r: 0, g: 85, b: 0 }]);
  assert.equal((await client.readCustomRgb())[14]?.g, 85);
  const tail = palette.slice(483);
  await client.setPaletteColors([{ palette: 1, color: 0, r: 254, g: 1, b: 2 }]);
  assert.equal((await client.readPalettes())[7]?.r, 254);
  assert.deepEqual(palette.slice(483), tail);
  await client.setKeymap(0, [{ slot: 120, keycode: 4 }]);
  await client.setKeymap(1, [{ slot: 120, keycode: 5 }]);
  assert.equal((await client.readKeymap(1))[120]?.keycode, 5);
  assert.equal(base[483], 4);
  assert.equal(fn[483], 5);
  assert.equal((await client.readMacroStore()).length, 512);
  await client.close();
  assert.equal(device.opened, false);
});

test("F75 USB rereads an all-zero page before it changes one key color", async () => {
  const { device, requests } = fakeF75Usb();
  const client = new AulaF75WiredHidClient(device);
  await client.setCustomRgb([{ slot: 3, r: 10, g: 20, b: 30 }, { slot: 90, r: 40, g: 50, b: 60 }]);
  const receive = device.receiveFeatureReport;
  let empty = 2;
  device.receiveFeatureReport = async (id) => {
    const view = await receive(id);
    if (requests.at(-1) !== 0x86 || empty === 0) return view;
    empty--;
    const bytes = new Uint8Array(view.byteLength);
    bytes.set(new Uint8Array(view.buffer, view.byteOffset, 7));
    return new DataView(bytes.buffer);
  };
  requests.length = 0;
  const colors = await client.setCustomRgb([{ slot: 14, r: 0, g: 85, b: 0 }]);
  assert.deepEqual(requests, [0x82, 0x86, 0x86, 0x86, 6, 0x86]);
  assert.deepEqual(colors[3], { slot: 3, r: 10, g: 20, b: 30 });
  assert.deepEqual(colors[14], { slot: 14, r: 0, g: 85, b: 0 });
  assert.deepEqual(colors[90], { slot: 90, r: 40, g: 50, b: 60 });
  await client.close();
});

test("F75 USB still accepts a page that is really all zero, after waiting longer each time", async (t) => {
  const { device, requests } = fakeF75Usb();
  const client = new AulaF75WiredHidClient(device);
  const delays: number[] = [];
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (run: () => void, ms: number) => {
    delays.push(ms);
    return timeout(run, ms);
  });
  const colors = await client.readCustomRgb();
  assert.deepEqual(delays, [30, 30, 80, 320]);
  assert.deepEqual(requests, [0x82, 0x86, 0x86, 0x86]);
  assert.ok(colors.every(({ r, g, b }) => r === 0 && g === 0 && b === 0));
  await client.close();
});

test("F75 USB reports no brightness while the lighting is off", async () => {
  const { device } = fakeF75Usb();
  const client = new AulaF75WiredHidClient(device);
  await client.setLightingEffect("0");
  const off = await client.readStatus();
  assert.equal(off.lightingEffect, "0");
  assert.equal(off.brightness, null);
  await client.setLightingEffect("8");
  assert.deepEqual((await client.readStatus()).brightness, { value: 3, min: 0, max: 9 });
  await client.close();
});

test("F75 USB hides 0% battery when external power is active", async () => {
  const { device, power } = fakeF75Usb();
  power[0] = 0;
  const client = new AulaF75WiredHidClient(device);
  const status = await client.readStatus();
  assert.equal(status.batteryPercent, null);
  assert.equal(status.batteryState, "Unknown");
  assert.equal(status.aulaF75?.batteryPercent, 0);
  assert.equal(status.aulaF75?.externalPower, true);
  await client.close();
});

test("F75 USB gates every transaction and fails on unrelated read-back changes without repeating writes", async () => {
  const { device, info, requests, led } = fakeF75Usb();
  const client = new AulaF75WiredHidClient(device);
  info[0] = 0;
  await assert.rejects(client.readStatus(), /identify/);
  await assert.rejects(client.setBrightness(4), /identify/);
  await assert.rejects(client.setKeymap(1, [{ slot: 120, keycode: 4 }]), /identify/);
  assert.deepEqual(requests, [0x82, 0x82, 0x82]);
  info[0] = 3;
  const send = device.sendFeatureReport;
  device.sendFeatureReport = async (id, data) => {
    await send(id, data);
    if (requests.at(-1) === 4) led[56] = 0;
  };
  await assert.rejects(client.setLighting({ brightness: 4 }), /read-back mismatch/);
  assert.deepEqual(requests.slice(3), [0x82, 0x84, 4, 0x84]);
  await client.close();
});

test("F75 USB waits for a second read-back if the first poll still returns the pre-write page", async () => {
  const { device, requests, led } = fakeF75Usb();
  const client = new AulaF75WiredHidClient(device);
  const originalReceive = device.receiveFeatureReport;
  let staleReadsRemaining = 1;
  device.receiveFeatureReport = async (id) => {
    const view = await originalReceive(id);
    if (requests.at(-1) === 0x84 && requests.includes(4) && staleReadsRemaining > 0) {
      staleReadsRemaining--;
      const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice();
      bytes[7 + 72] = 3;
      return new DataView(bytes.buffer);
    }
    return view;
  };
  const updated = await client.setLighting({ brightness: 5 });
  assert.equal(updated.brightness, 5);
  assert.equal(led[72], 5);
  assert.deepEqual(requests, [0x82, 0x84, 4, 0x84, 0x84]);
  await client.close();
});

function createFakeReceiver(options: {
  mutateUnrelatedByteAfterWrite?: boolean;
  dropFirstLightingChunk?: boolean;
  changeLightingBeforeRetry?: boolean;
  respond?: (packet: AulaF99ProFrame, emit: (frame: Uint8Array) => void) => boolean;
} = {}): HIDDevice {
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
  let lightingReads = 0;

  const emit = (frame: Uint8Array) => {
    const event = {
      reportId: AULA_F99_PRO_REPORT_ID,
      data: new DataView(frame.buffer, frame.byteOffset, frame.byteLength),
    } as unknown as HIDInputReportEvent;
    for (const listener of listeners) listener(event);
  };

  const sendReadReply = (command: number, payload: Uint8Array) => {
    const lighting = command === AULA_F99_PRO_COMMAND.readLightingPage;
    if (lighting) lightingReads++;
    if (lighting && lightingReads === 2 && options.changeLightingBeforeRetry) payload[0x70] ^= 1;
    const total = Math.max(1, Math.ceil(payload.length / AULA_F99_PRO_FRAME_DATA_SIZE));
    for (let index = 0; index < total; index += 1) {
      if (lighting && lightingReads === 1 && options.dropFirstLightingChunk && index === 0) continue;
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
      if (options.respond?.(packet, emit)) return;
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

function fakeF75Radio(options: { dropBattery?: boolean; conflict?: boolean; identityEvent?: number[] | null } = {}) {
  const requests: number[] = [];
  const identity = Uint8Array.of(3, 0, 0, 0, 0, 0xcd, 1, 0, 0, 0);
  const led = f75LedPage();
  led[14] = 1;
  const rgb = new Uint8Array(378);
  rgb[261] = 255;
  const keymap = new Uint8Array(504);
  keymap.set([0x0d, 0, 0, 0], 53 * 4);
  const pages = new Map([
    [5, identity], [0x4a, Uint8Array.of(100, 1)], [0x44, led], [0x41, keymap],
    [0x42, rgb], [0x49, new Uint8Array(490)], [0x43, new Uint8Array(512)],
  ]);
  let fnAttempts = 0;
  let rgbAttempts = 0;
  let sendInput: (frame: Uint8Array) => void;
  const device = createFakeReceiver({
    respond(packet, emit) {
      sendInput = emit;
      const { command, sub } = packet;
      requests.push(command);
      assert.equal(packet.payload.length, 0);
      const page = pages.get(command);
      assert.ok(page);
      if (command === 0x4a && options.dropBattery) return true;
      const total = Math.ceil(page.length / 14);
      let missing: number[] = [];
      if (command === 0x41) {
        keymap[3] = sub === 1 ? 4 : 0x29;
        if (sub === 1) {
          if (++fnAttempts === 1) missing = [2, 18, 21, 25];
          // A late base-layer chunk must never satisfy a pending Fn request.
          emit(encodeAulaF99ProFrame({ command, sub: 0, index: 0, total, payload: new Uint8Array(14) }));
        }
      }
      if (command === 0x42) {
        missing = ++rgbAttempts === 1 ? [9, 11] : [2, 4, 12];
        if (options.conflict && rgbAttempts === 2) page[0] = 1;
      }
      for (let index = 0; index < total; index++) {
        if (missing.includes(index)) continue;
        emit(encodeAulaF99ProFrame({ command, sub, total, index, payload: page.subarray(index * 14, index * 14 + 14) }));
      }
      if (command === 5 && options.identityEvent !== null) notify(options.identityEvent ?? [5, 100, 1, 0]);
      return true;
    },
  });
  function notify(payload: number[]) {
    sendInput(encodeAulaF99ProFrame({ command: 0x0a, total: 1, index: 0, payload }));
  }
  return { client: new AulaF99ProHidClient(device), requests, identity, notify };
}

test("F75 receiver fails fast on silent identity probes without retrying", async () => {
  const requests: number[] = [];
  const client = new AulaF99ProHidClient(createFakeReceiver({
    respond({ command }) {
      requests.push(command);
      return true;
    },
  }));
  await assert.rejects(client.readStatus(), /did not answer\./);
  assert.deepEqual(requests, [5]);
  await client.close();
});

test("F75 receiver identifies the board, handles battery pushes and never sends writes", async () => {
  for (const dropBattery of [false, true]) {
    const { client, requests } = fakeF75Radio({ dropBattery });
    const status = await client.readStatus();
    assert.equal(status.name, "AULA F75");
    assert.equal(status.ui?.family, "aula-f75");
    assert.match(status.ui?.statusNote ?? "", /Read-only.*USB/);
    assert.equal(status.connectionDetail, "2.4 GHz receiver");
    assert.equal(status.batteryPercent, 100);
    assert.equal(status.batteryState, "Full");
    assert.equal(status.aulaF75?.wirelessFlag, 1);
    assert.equal(status.aulaF75?.externalPower, false);
    assert.equal(status.brightness?.value, 3);
    assert.equal(status.lightingEffects?.find(effect => effect.id === "8")?.label, "Twinkle");
    assert.equal(requests.filter(command => command === 0x4a).length, 1);
    await assert.rejects(client.setLighting({ brightness: 1 }), /Read-only.*USB/);
    assert.equal(requests.at(-1), 5);
    assert.ok(!requests.includes(4));
    await client.close();
  }
});

test("F75 keeps a pre-read battery push across identity checks on the same link", async () => {
  const { client, notify } = fakeF75Radio({ dropBattery: true, identityEvent: null });
  await client.readF75Keymap(0);
  notify([5, 42, 1, 0]);
  await client.readF75Palettes();
  assert.equal((await client.readStatus()).batteryPercent, 42);
  await client.close();
});

test("F75 discards the previous keyboard's battery push even when a new link has the same identity", async () => {
  const { client, notify } = fakeF75Radio({ dropBattery: true, identityEvent: null });
  await client.readF75Keymap(0);
  notify([5, 42, 1, 0]);
  notify([2, 0, 0, 0]);
  notify([2, 1, 0, 0]);
  await assert.rejects(client.readStatus(), /did not answer/);
  notify([5, 73, 1, 0]);
  assert.equal((await client.readF75State()).batteryPercent, 73);
  await client.close();
});

test("F75 drops cached power on identity changes and receiver reopen", async () => {
  const { client, notify, identity } = fakeF75Radio({ dropBattery: true, identityEvent: null });
  await client.readF75Keymap(0);
  notify([5, 42, 1, 0]);
  identity[9] = 1;
  await assert.rejects(client.readStatus(), /did not answer/);
  notify([5, 73, 1, 0]);
  await client.device.close();
  await assert.rejects(client.readStatus(), /did not answer/);
  await client.close();
});

test("F75 cannot restore a cached push if the link changes during identification", async () => {
  const options = { dropBattery: true, identityEvent: [5, 42, 1, 0] };
  const { client } = fakeF75Radio(options);
  assert.equal((await client.readStatus()).batteryPercent, 42);
  // The reply has resolved, but identify() has not resumed yet.
  options.identityEvent = [2, 1, 0, 0];
  await assert.rejects(client.readStatus(), /link changed during identification/);
  await client.close();
});

test("F75 receiver matches Fn sub-index and merges complementary bursts for full-page reads", async () => {
  const { client, requests } = fakeF75Radio();
  assert.equal((await client.readF75Keymap(0))[0]?.keycode, 0x29);
  assert.equal((await client.readF75Keymap(1))[0]?.keycode, 4);
  assert.equal((await client.readF75CustomRgb())[9]?.b, 255);
  assert.equal((await client.readF75Palettes()).length, 161);
  assert.equal((await client.readF75MacroStore()).length, 512);
  assert.deepEqual(requests, [5, 0x41, 5, 0x41, 0x41, 5, 0x42, 0x42, 5, 0x49, 5, 0x43]);
  await client.close();
  const conflicting = fakeF75Radio({ conflict: true });
  await assert.rejects(conflicting.client.readF75CustomRgb(), /Inconsistent/);
  await conflicting.client.close();
});

test("receiver refuses unknown identities and checks the pairing before direct F99 Pro writes", async () => {
  const { client, requests, identity } = fakeF75Radio();
  identity[0] = 0;
  await assert.rejects(client.setLighting({ brightness: 4 }), /did not identify/);
  await assert.rejects(client.readStatus(), /did not identify/);
  assert.deepEqual(requests, [5, 5]);
  await client.close();

  let pairedF75 = false;
  const commands: number[] = [];
  const receiver = new AulaF99ProHidClient(createFakeReceiver({
    respond({ command }, emit) {
      commands.push(command);
      if (!pairedF75 || command !== 5) return false;
      emit(encodeAulaF99ProFrame({ command, total: 1, index: 0, payload: [3, 0, 0, 0, 0, 0xcd] }));
      return true;
    },
  }));
  assert.equal((await receiver.setLighting({ brightness: 7 })).brightness, 7);
  assert.deepEqual(commands.slice(0, 3), [5, 0x44, 4]);
  assert.equal((await receiver.readStatus()).ui?.family, "aula-f99pro");
  await assert.rejects(receiver.readF75Keymap(0), /not an F75/);
  pairedF75 = true;
  commands.length = 0;
  await assert.rejects(receiver.setLighting({ brightness: 8 }), /USB/);
  assert.deepEqual(commands, [5]);
  await receiver.close();
});

test("F99 Pro checks later retry fragments before writing even when the first fills the only gap", async () => {
  let writes = 0;
  const client = new AulaF99ProHidClient(createFakeReceiver({
    dropFirstLightingChunk: true,
    changeLightingBeforeRetry: true,
    respond(packet) {
      if (packet.operation === "write") writes++;
      return false;
    },
  }));
  await assert.rejects(client.setLighting({ brightness: 7 }), /Inconsistent AULA receiver fragments/);
  assert.equal(writes, 0);
  await client.close();
});

test("F99 Pro accepts a complete lighting retry when the repeated fragments match", async () => {
  const client = new AulaF99ProHidClient(createFakeReceiver({ dropFirstLightingChunk: true }));
  await client.setLighting({ brightness: 7 });
  await client.close();
});

test("F99 Pro write verification rejects changes to any page byte, including custom lighting", async () => {
  const client = new AulaF99ProHidClient(createFakeReceiver({ mutateUnrelatedByteAfterWrite: true }));
  await assert.rejects(() => client.setLighting({ brightness: 7 }), /did not confirm the lighting change/);
  await client.close();
});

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

import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeM484AntiShake, decodeM484Capabilities, decodeM484IdentityPage, decodeM484KeySettings, decodeM484Lighting,
  decodeM484LightingModes, decodeM484TravelLimits, decodeM484TravelSample, encodeM484Request,
  m484MatrixAddress, REDRAGON_K721WRB_LAYOUT, WRAITH_W75_LAYOUT,
} from "./index.ts";

test("the captured global anti-shake reply returns an opaque value", () => {
  const frame = encodeM484Request([0x21, 0, 0, 0, 2, 0x0a, 3]);
  assert.equal(decodeM484AntiShake(frame), 3);
  assert.equal(decodeM484AntiShake(frame.subarray(0, 7)), undefined);
  for (const prefix of [[0x21, 0, 0, 0, 1, 0], [0x21, 0, 0, 0, 2, 9, 3], [0x21, 0, 0, 1, 2, 0x0a, 3]]) {
    assert.equal(decodeM484AntiShake(encodeM484Request(prefix)), undefined);
  }
});

test("reports have exactly 63 payload bytes and reject overflow or non-bytes", () => {
  const request = encodeM484Request([0x21, 0, 0, 0, 0x18, 5, 2, 2]);
  assert.equal(request.length, 63);
  assert.deepEqual(Array.from(request.slice(0, 8)), [0x21, 0, 0, 0, 0x18, 5, 2, 2]);
  assert.ok(request.slice(8).every(byte => byte === 0));
  for (const prefix of [[], [256], [-1], [1.5], Array(64).fill(0)]) {
    assert.throws(() => encodeM484Request(prefix), RangeError);
  }
});

test("identification uses both pages and only the first NUL-terminated build string", () => {
  const offset = [0x0d, 0, 0, 0, 0x32];
  const ascii = (value: string) => Array.from(new TextEncoder().encode(value));
  assert.deepEqual(decodeM484IdentityPage(encodeM484Request([...offset, ...ascii("M484,22,KB,FR,7272USZAXNHJHERGB,V1_13_00")])), {
    page: 0, fields: {
      board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR",
      product: "7272USZAXNHJHERGB", firmware: "V1_13_00",
    },
  });
  const build = encodeM484Request([0x0d, 0, 0, 1, 0x32, ...ascii("Aug 19 2024,13:42:28\x00\x00Aug ")]);
  assert.deepEqual(decodeM484IdentityPage(build), { page: 1, build: "Aug 19 2024 13:42:28" });
  assert.equal(decodeM484IdentityPage(build.subarray(0, 36)), undefined);
  build[4] = 59;
  assert.equal(decodeM484IdentityPage(build), undefined);
  assert.equal(decodeM484IdentityPage(encodeM484Request([...offset, ...ascii("M484,22,KB,FR")])), undefined);
});

test("M82 layout preserves physical slots, factory usages and the knob", () => {
  const { keys } = REDRAGON_K721WRB_LAYOUT;
  assert.equal(keys.length, 82);
  assert.equal(new Set(keys.map(key => key.index)).size, keys.length);
  assert.deepEqual(Object.fromEntries(keys.filter(key => [0, 15, 46, 68, 69, 70, 80].includes(key.index))
    .map(key => [key.code, key.index])), {
    Escape: 0, RotaryKnob: 15, KeyW: 46, KeyA: 68, KeyS: 69, KeyD: 70, Enter: 80,
  });
  assert.deepEqual(m484MatrixAddress(46), { row: 2, column: 2 });
  assert.deepEqual(m484MatrixAddress(80), { row: 3, column: 14 });
  assert.throws(() => m484MatrixAddress(132), RangeError);
  const knob = keys.find(key => key.index === 15)!;
  assert.equal(knob.shape, "knob");
  assert.equal(knob.factoryUsage, null);
  const w = keys.find(key => key.index === 46)!;
  assert.equal(w.factoryUsage, 0x1a);
  assert.ok(!keys.some(key => key.index === 1));
  assert.ok(keys.every(key => key.x + key.width <= 653 && key.y + key.height <= 265));
});

test("legacy magnetic replies decode split words, distinct rapid thresholds and async travel", () => {
  const limits = encodeM484Request([0x21, 0, 0, 0, 2, 4, 40]);
  assert.deepEqual(decodeM484TravelLimits(limits, false), { maximumSteps: 40, stepMm: 0.1, minimumReportedSteps: null });
  const settings = encodeM484Request([0x21, 0, 0, 0, 4, 5, 0x0d, 1, 2, 3, 4, 1, 2, 3, 4]);
  assert.deepEqual(decodeM484KeySettings(settings), {
    mode: 0x0d, actuationSteps: 0x101, secondaryActuationSteps: 0x202, rapidPressSteps: 0x303, rapidReleaseSteps: 0x404,
  });
  const sample = encodeM484Request([0x21, 0, 0, 0, 3, 1, 3, 2, 0x1b]);
  assert.deepEqual(decodeM484TravelSample(sample), { index: 68, row: 3, column: 2, steps: 27 });
  assert.equal(decodeM484KeySettings(sample), undefined);
  assert.equal(decodeM484KeySettings(settings.subarray(0, 12)), undefined);
  sample[7] = 22;
  assert.equal(decodeM484TravelSample(sample), undefined);
});

test("status and lighting respect lengths, capture flags and the empty side-effect list", () => {
  const status = encodeM484Request([1, 0, 0, 0, 6, 0, 2, 1, 0, 100]);
  assert.deepEqual(decodeM484Capabilities(status), {
    flags: 0, extendedFlags: 0, perKeyCalibration: false, customLighting: false, switchSelection: false,
    pollingRate: false, deadZones: false, highPrecision: false, nativeGamepad: false,
    advertisedPrcs: false, advertisedRs: false, advertisedRkrt: false,
  });
  status[17] = 0x1f;
  status[14] = 1;
  status[18] = 0x1d;
  assert.equal(decodeM484Capabilities(status)?.pollingRate, true);
  assert.equal(decodeM484Capabilities(status)?.highPrecision, true);
  assert.equal(decodeM484Capabilities(status)?.nativeGamepad, true);
  assert.equal(decodeM484Capabilities(status)?.advertisedPrcs, true);
  assert.equal(decodeM484Capabilities(status)?.advertisedRs, true);
  assert.equal(decodeM484Capabilities(status)?.advertisedRkrt, true);
  status[14] = 2;
  assert.equal(decodeM484Capabilities(status)?.advertisedPrcs, false);
  status[4] = 5;
  assert.equal(decodeM484Capabilities(status), undefined);
  assert.deepEqual(decodeM484LightingModes(encodeM484Request([2, 0, 0, 0, 4, 0xa5, 0x5a, 4, 4]), true),
    { effects: [], maxSpeed: 4, maxBrightness: 4 });
  const lighting = encodeM484Request([7, 0, 0, 0, 12, 2, 0, 3, 255, 0, 0, 0, 0, 0, 0, 1, 0]);
  assert.deepEqual(decodeM484Lighting(lighting)?.foreground, { r: 255, g: 0, b: 0 });
  assert.equal(decodeM484Lighting(lighting)?.enabled, true);
  for (const length of [11, 13]) {
    lighting[4] = length;
    assert.equal(decodeM484Lighting(lighting), undefined);
    lighting[0] = 8;
    assert.equal(decodeM484Lighting(lighting, true), undefined);
    lighting[0] = 7;
  }
});

const identityPage = (page: 0 | 1, text: string) =>
  encodeM484Request([0x0d, 0, 0, page, 0x32, ...new TextEncoder().encode(text)]);

test("the W75 identity pages decode, including its dotted firmware", () => {
  assert.deepEqual(decodeM484IdentityPage(identityPage(0, "M484,22,KB,ML,GM081XHERGB,V1.13.12")), {
    page: 0, fields: {
      board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "ML",
      product: "GM081XHERGB", firmware: "V1.13.12",
    },
  });
  assert.deepEqual(decodeM484IdentityPage(identityPage(1, "Apr  9 2025,14:22:32")),
    { page: 1, build: "Apr  9 2025 14:22:32" });
});

test("dots are rejected outside the firmware field", () => {
  for (const text of [
    "M4.84,22,KB,ML,GM081XHERGB,V1.13.12",
    "M484,22,KB,M.L,GM081XHERGB,V1.13.12",
    "M484,22,KB,ML,GM081.XHERGB,V1.13.12",
    "M484,22,KB,ML,GM081XHERGB,V1 13",
    "M484,22,KB,ML,GM081XHERGB,",
  ]) assert.equal(decodeM484IdentityPage(identityPage(0, text)), undefined, text);
});

test("the W75 layout has 81 switches at the vendor slots", () => {
  const { keys, width, height } = WRAITH_W75_LAYOUT;
  assert.equal(keys.length, 81);
  assert.equal(new Set(keys.map(key => key.index)).size, 81);
  for (const key of keys) {
    assert.equal(key.shape, "key", key.code);
    assert.ok(key.x >= 0 && key.y >= 0 && key.x + key.width <= width && key.y + key.height <= height, key.code);
  }
  const at = (index: number) => keys.find(key => key.index === index);
  for (const [index, code, usage] of [
    [0, "Escape", 0x29], [15, "Delete", 0x4c], [37, "Home", 0x4a], [59, "PageUp", 0x4b], [81, "PageDown", 0x4e],
    [102, "ArrowUp", 0x52], [121, "KeyFn", null], [122, "ControlRight", 0xe4], [125, "ArrowRight", 0x4f],
  ] as const) {
    assert.equal(at(index)?.code, code, `slot ${index}`);
    assert.equal(at(index)?.factoryUsage, usage, `usage at ${index}`);
  }
  for (const index of [16, 17, 18, 19, 20, 21, 103]) assert.equal(at(index), undefined, `slot ${index}`);
  const differs = new Set([15, 37, 59, 81, 103]);
  for (const key of REDRAGON_K721WRB_LAYOUT.keys) {
    if (differs.has(key.index) || !at(key.index)) continue;
    assert.equal(at(key.index)!.factoryUsage, key.factoryUsage, `shared slot ${key.index}`);
  }
});

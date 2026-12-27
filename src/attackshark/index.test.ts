import assert from "node:assert/strict";
import test from "node:test";
import {
  RY5088_FEATURE_REPORT_SIZE,
  ry5088BuildGetInfo,
  ry5088BuildMagneticReadPage,
  ry5088BuildMagneticWritePage,
  ry5088CountsPerMm,
  ry5088DecodeDeviceInfo,
  ry5088DecodeMagneticReadPage,
} from "./index.ts";

test("R82 HE GET_INFOR request is a checksummed 64-byte feature report", () => {
  const request = ry5088BuildGetInfo();
  assert.equal(request.length, RY5088_FEATURE_REPORT_SIZE);
  assert.equal(request[0], 0x8f);
  assert.equal(request.subarray(0, 8).reduce((sum, byte) => sum + byte, 0) & 0xff, 0xff);
});

test("GET_INFOR decodes the captured R82 HE id and revision", () => {
  const reply = new Uint8Array(64);
  reply.set([0x8f, 0x1c, 0x0b, 0, 0, 0, 0, 0x07, 0x05]);
  const info = ry5088DecodeDeviceInfo(reply);
  assert.deepEqual(info, { deviceId: 2844, firmwareVersion: 0x0507 });
});

test("GET_INFOR leaves a missing or zero firmware version unknown", () => {
  const reply = new Uint8Array(64);
  reply.set([0x8f, 0x56, 0x0b, 0, 0, 0, 0x07]);
  assert.deepEqual(ry5088DecodeDeviceInfo(reply), { deviceId: 2902, firmwareVersion: null });
  reply.set([0x07, 0x05], 7);
  assert.deepEqual(ry5088DecodeDeviceInfo(reply.subarray(0, 8)), { deviceId: 2902, firmwareVersion: null });
  assert.equal(ry5088DecodeDeviceInfo(reply.subarray(0, 9)).firmwareVersion, 0x0507);
});

test("the travel scale follows the firmware version", () => {
  const scales = [0x02ff, 0x0300, 0x04ff, 0x0500, 0x0507].map(ry5088CountsPerMm);
  assert.deepEqual(scales, [10, 100, 100, 200, 200]);
});

test("GET_INFOR rejects a short or unrelated response", () => {
  assert.throws(() => ry5088DecodeDeviceInfo(new Uint8Array(7)), /invalid identity/);
  assert.throws(() => ry5088DecodeDeviceInfo(new Uint8Array(8)), /invalid identity/);
});

test("actuation read page uses the observed 0xE5 feature-report frame", () => {
  const request = ry5088BuildMagneticReadPage(0, 0);
  assert.deepEqual([...request.subarray(0, 8)], [0xe5, 0, 1, 0, 0, 0, 0, 0x19]);
  assert.throws(() => ry5088BuildMagneticReadPage(2, 0), /Only the R82 HE actuation and release columns/);
});

test("actuation write page matches the captured 1.4 mm values and checksum", () => {
  const values = Array.from({ length: 128 }, () => 280);
  const frame = ry5088BuildMagneticWritePage(0, 0, values);
  assert.deepEqual([...frame.subarray(0, 10)], [0x65, 0, 1, 0, 0, 0, 0, 0x99, 0x18, 0x01]);
  assert.equal(frame.subarray(0, 8).reduce((sum, byte) => sum + byte, 0) & 0xff, 0xff);
});

test("actuation write commits the last page and refuses unsafe columns", () => {
  const values = Array.from({ length: 128 }, (_, index) => index === 0 ? 0 : 20 + index);
  const lastPage = ry5088BuildMagneticWritePage(0, 4, values, true);
  assert.deepEqual([...lastPage.subarray(0, 10)], [0x65, 0, 1, 4, 1, 0, 0, 0x94, 132, 0]);
  assert.throws(() => ry5088BuildMagneticWritePage(0, 5, values), /page must be 0–4/);
  assert.throws(() => ry5088BuildMagneticWritePage(0, 0, values.slice(1)), /exactly 128/);
  assert.throws(() => ry5088BuildMagneticWritePage(0, 0, values.map((value, index) => index === 0 ? 65536 : value)), /zero for unused slots/);
  assert.throws(() => ry5088BuildMagneticWritePage(2, 0, values), /Only the R82 HE actuation and release columns/);
});

test("actuation write page keeps its default range unless another one is given", () => {
  const column = (value: number) => Array.from({ length: 128 }, () => value);
  for (const value of [20, 660]) ry5088BuildMagneticWritePage(0, 0, column(value));
  for (const value of [19, 661]) assert.throws(() => ry5088BuildMagneticWritePage(0, 0, column(value)), /20-660 counts/);
  const range = { minCount: 10, maxCount: 330 };
  for (const value of [0, 10, 330]) ry5088BuildMagneticWritePage(0, 0, column(value), false, range);
  for (const value of [9, 331]) assert.throws(() => ry5088BuildMagneticWritePage(0, 0, column(value), false, range), /10-330 counts/);
});

test("actuation read page decodes 32 little-endian values", () => {
  const report = new Uint8Array(64);
  report.set([0x18, 0x01, 0x2c, 0x01]);
  const values = ry5088DecodeMagneticReadPage(report);
  assert.equal(values.length, 32);
  assert.deepEqual(values.slice(0, 2), [280, 300]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { encodeM484Request as frame, M484Session, type M484ReportTransport } from "./index.ts";
import { encodeM484KeyWrite, encodeM484LightingWrite } from "./writes.ts";

const original = { mode: 0x0d, actuationSteps: 5, secondaryActuationSteps: 5, rapidPressSteps: 1, rapidReleaseSteps: 2 };
const lightRegister = [2, 0, 3, 255, 0, 0, 0, 0, 0, 5, 1, 0];

test("captured D write selects exactly row 3, column 4 and preserves the split threshold words", () => {
  const request = frame(encodeM484KeyWrite(70, { mode: 0x0d, actuationSteps: 1, secondaryActuationSteps: 1, rapidPressSteps: 1, rapidReleaseSteps: 3 }));
  assert.deepEqual(request, frame([0x21, 0, 0, 0, 0x18, 0x0d, 0, 0, 0, 0, 8, ...Array(17).fill(0), 1, 1, 1, 3]));
  const high = encodeM484KeyWrite(46, { ...original, actuationSteps: 0x105, secondaryActuationSteps: 0x206 });
  assert.deepEqual(high.slice(28, 36), [5, 6, 1, 2, 1, 2, 0, 0]);
  assert.throws(() => encodeM484KeyWrite(46, { ...original, mode: 3 }));
  assert.deepEqual(encodeM484LightingWrite(lightRegister), [7, 0, 0, 0, 14, ...lightRegister, 0, 0]);
  assert.throws(() => encodeM484LightingWrite([...lightRegister, 4]));
});

class Transport implements M484ReportTransport {
  private listener?: (reportId: number, payload: Uint8Array) => void;
  key = { ...original };
  lighting = lightRegister.slice();
  keyWrites: Uint8Array[] = [];
  lightingWrites: Uint8Array[] = [];
  ignoreChange = false;
  firmware = "V1_13_00";

  onInputReport(listener: (reportId: number, payload: Uint8Array) => void) {
    this.listener = listener;
    return () => { this.listener = undefined; };
  }

  async sendReport(id: number, request: Uint8Array) {
    const reply = (bytes: number[]) => this.listener?.(id, frame(bytes));
    const opcode = request[0];
    const sub = request[5];
    if (opcode === 13) {
      reply([13, 0, 0, 0, 50, ...Buffer.from(`M484,22,KB,FR,7272USZAXNHJHERGB,${this.firmware}`)]);
      reply([13, 0, 0, 1, 50, ...Buffer.from("Aug 19 2024,13:42:28")]);
    } else if (opcode === 1) {
      reply([1, 0, 0, 0, 6, 0, 2, 1, 0, 100]);
    } else if (opcode === 0x21 && sub === 4) {
      reply([0x21, 0, 0, 0, 2, 4, 40]);
    } else if (opcode === 0x21 && sub === 5) {
      assert.deepEqual([...request.slice(6, 8)], [0, 3]);
      const { mode, actuationSteps, secondaryActuationSteps, rapidPressSteps, rapidReleaseSteps } = this.key;
      reply([0x21, 0, 0, 0, 4, 5, mode, actuationSteps, secondaryActuationSteps, rapidPressSteps, rapidReleaseSteps]);
    } else if (opcode === 0x21) {
      this.keyWrites.push(request);
      assert.deepEqual([...request.slice(6, 28)], [0, 0, 0, 1, ...Array(18).fill(0)]);
      const [actuationSteps, secondaryActuationSteps, rapidPressSteps, rapidReleaseSteps] = request.slice(28, 32);
      if (!this.ignoreChange) this.key = { mode: sub!, actuationSteps: actuationSteps!, secondaryActuationSteps: secondaryActuationSteps!, rapidPressSteps: rapidPressSteps!, rapidReleaseSteps: rapidReleaseSteps! };
      reply([0x21, 0, 0, 0, 3, 1, 3, 2, 24]);
      reply([0x21, 0, 0, 0, 1, 0]);
    } else if (opcode === 0x0a) {
      reply([0x0a, 0, 0, 0, 5, 2, 0xa5, 0x5a, 4, 4]);
    } else if (opcode === 7 && request[1] === 1) {
      reply([7, 0, 0, 0, 12, ...this.lighting]);
    } else if (opcode === 7) {
      this.lightingWrites.push(request);
      if (!this.ignoreChange) this.lighting = [...request.slice(5, 17)];
    } else {
      assert.fail(`unexpected opcode ${opcode}`);
    }
  }
}

test("key updates target one slot and read-modify-write independent thresholds", async () => {
  const transport = new Transport();
  const session = new M484Session(transport);
  assert.deepEqual(await session.updateKeySettings(3, { actuationSteps: 6 }), { ...original, actuationSteps: 6, secondaryActuationSteps: 6 });
  const results = await Promise.all([
    session.updateKeySettings(3, { rapidPressSteps: 2 }),
    session.updateKeySettings(3, { rapidReleaseSteps: 3 }),
  ]);
  assert.equal(results[1]?.rapidPressSteps, 2);
  assert.equal(results[1]?.rapidReleaseSteps, 3);
  assert.equal((await session.updateKeySettings(3, { rapidTrigger: false })).mode, 0);
  assert.deepEqual(await session.updateKeySettings(3, { actuationSteps: 5, rapidTrigger: true, rapidPressSteps: 1, rapidReleaseSteps: 2 }), original);
  assert.equal(transport.keyWrites.length, 5);
  await assert.rejects(session.updateKeySettings(15, { actuationSteps: 6 }), /no magnetic key settings/);
  await assert.rejects(session.updateKeySettings(3, { rapidReleaseSteps: 50 }), /outside/);
  await assert.rejects(session.updateKeySettings(3, { rapidTrigger: false, rapidReleaseSteps: 2 }), /enable rapid trigger/i);
  transport.key.mode = 0x0c;
  await assert.rejects(session.updateKeySettings(3, { actuationSteps: 6 }), /read-only/);
  transport.key.mode = 0x0d;
  transport.key.secondaryActuationSteps = 7;
  await assert.rejects(session.updateKeySettings(3, { actuationSteps: 6 }), /distinct actuation/);
  assert.equal(transport.keyWrites.length, 5);
});

test("ACK alone cannot verify a key write, and a mismatch can be checked without faulting", async () => {
  const transport = new Transport();
  const session = new M484Session(transport);
  transport.ignoreChange = true;
  await assert.rejects(session.updateKeySettings(3, { actuationSteps: 6 }), /did not confirm/);
  assert.equal(session.faulted, false);
  assert.deepEqual(await session.updateKeySettings(3, { actuationSteps: 5, rapidTrigger: true, rapidPressSteps: 1, rapidReleaseSteps: 2 }), original);
  assert.equal(transport.keyWrites.length, 1);
});

test("main lighting preserves direction and colour mode and verifies read-back", async () => {
  const transport = new Transport();
  const session = new M484Session(transport);
  const updated = lightRegister.slice();
  updated[1] = 1;
  assert.deepEqual((await session.setLightingBrightness(1)).raw, updated);
  assert.deepEqual(transport.lightingWrites[0], frame([7, 0, 0, 0, 14, ...updated]));
  transport.ignoreChange = true;
  await assert.rejects(session.setLightingBrightness(2), /did not confirm/);
  transport.ignoreChange = false;
  assert.deepEqual((await session.setLightingBrightness(0)).raw, lightRegister);
  await assert.rejects(session.setLightingBrightness(5), /out of range/);
  assert.equal(transport.lightingWrites.length, 3);
});

test("writes require the reference firmware", async () => {
  const transport = new Transport();
  transport.firmware = "V1_14_00";
  const session = new M484Session(transport);
  await assert.rejects(session.updateKeySettings(3, { actuationSteps: 6 }), /verified firmware/);
  await assert.rejects(session.setLightingBrightness(1), /verified firmware/);
  assert.equal(transport.keyWrites.length + transport.lightingWrites.length, 0);
});

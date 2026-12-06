import assert from "node:assert/strict";
import { test } from "node:test";
import { createM484ManagedKeymap, encodeM484ManagedKeymap, parseM484ManagedKeymap } from "./managed-keymap.ts";
import { encodeM484OrdinaryBinding, m484FactoryKeymap, withM484KeymapBinding } from "./keymap-pages.ts";
import { planM484CleanKeymapTrial } from "./keymap-upload.ts";
import { uploadM484ManagedReports } from "./managed-upload.ts";
import type { M484ReportTransport } from "./session.ts";

const identity = { board: "M484", hardwareCode: "22", deviceClass: "KB", makerCode: "FR",
  product: "7272USZAXNHJHERGB", firmware: "V1_13_00", build: "Aug 19 2024 13:42:28" };
const base = m484FactoryKeymap(identity)!.base;
const image = () => createM484ManagedKeymap(identity, base);
const plan = () => encodeM484ManagedKeymap(image(), identity);

test("managed image matches the hardware-tested full trial and supports JSON recovery", () => {
  const candidate = createM484ManagedKeymap(identity, withM484KeymapBinding(base, 14,
    encodeM484OrdinaryBinding({ kind: "keyboard", usage: 0x68 })));
  const trial = planM484CleanKeymapTrial(identity, "full", "replace-with-clean-managed-baseline");
  assert.deepEqual(encodeM484ManagedKeymap(candidate, identity), trial.apply);
  assert.deepEqual(plan(), trial.restore);
  assert.deepEqual(parseM484ManagedKeymap(JSON.parse(JSON.stringify(candidate)), identity), candidate);
  assert.deepEqual([...encodeM484OrdinaryBinding({ kind: "combination", modifier: 0xe0, usage: 4 })], [0x13, 0xe0, 4, 0]);
  assert.throws(() => encodeM484OrdinaryBinding({ kind: "combination", modifier: 4, usage: 4 }), /Invalid/);
});

test("rejects incomplete, reserved, sparse, foreign and unsupported images", () => {
  const clean = image();
  assert.throws(() => parseM484ManagedKeymap({ ...clean, base: clean.base.slice(1) }, identity));
  assert.throws(() => parseM484ManagedKeymap({ ...clean, base: [...base].map((v, i) => i === 57 ? 0 : v) }, identity));
  assert.throws(() => createM484ManagedKeymap(identity, withM484KeymapBinding(base, 121, Uint8Array.of(0, 4, 0, 0))), /reserved/);
  assert.throws(() => createM484ManagedKeymap(identity, withM484KeymapBinding(base, 90, Uint8Array.of(0x17, 0, 0, 0))), /Unsupported/);
  assert.throws(() => parseM484ManagedKeymap({ ...clean, fn: clean.fn.map((v, i) => i === 1 ? 4 : v) }, identity), /Nonempty/);
  assert.throws(() => parseM484ManagedKeymap({ ...clean, macros: clean.macros.slice(1) }, identity), /Incomplete/);
  assert.throws(() => parseM484ManagedKeymap(clean, { ...identity, build: "other" }));
});

function transport(failAt = -1, silent = false) {
  let listener: ((id: number, bytes: Uint8Array) => void) | undefined;
  const sent: Uint8Array[] = [];
  const io: M484ReportTransport = {
    async sendReport(id, frame) {
      if (sent.length === failAt) throw new Error("Disconnected");
      sent.push(frame.slice());
      if (!silent && !(frame[0] === 0x19 && frame[1] === 0 && frame[3] === 1)) {
        const ack = new Uint8Array(63); ack[0] = frame[0]!;
        listener?.(id, ack);
      }
    },
    onInputReport(fn) { listener = fn; return () => { listener = undefined; }; },
  };
  return { io, sent, detached: () => !listener };
}

test("complete upload tolerates one missing macro reply and sends only ordinary status probes afterward", async () => {
  const fake = transport();
  const frames = plan();
  const receipt = await uploadM484ManagedReports(fake.io, frames, frame => fake.io.sendReport(1, frame), async () => {});
  assert.equal(receipt.sent, 110);
  assert.deepEqual(receipt.acks, { keymap: 20, macro: 49, advanced: 40 });
  assert.equal(receipt.macroWaitTimeouts, 1);
  assert.deepEqual(fake.sent.slice(0, 110), frames);
  assert.deepEqual(fake.sent.slice(110).map(frame => frame[0]), [1, 1, 1]);
  assert.ok(fake.detached());
});

test("interruptions stop without replay and silent stages fail", async () => {
  for (const fake of [transport(31), transport(-1, true)]) {
    await assert.rejects(uploadM484ManagedReports(fake.io, plan(), frame => fake.io.sendReport(1, frame), async () => {}));
    assert.ok(fake.detached());
  }
});

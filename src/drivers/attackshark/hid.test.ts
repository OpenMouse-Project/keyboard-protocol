import assert from "node:assert/strict";
import test from "node:test";
import { AttackSharkR82HEKeyboardHidClient } from "./hid.ts";
import { createSupportedClient, deviceBrand } from "../registry.ts";
import { ATTACK_SHARK_HID_FILTERS, SUPPORTED_HID_FILTERS } from "../vendors.ts";

class FakeR82 {
  vendorId = 0x3151;
  productId = 0x502d;
  productName = "USB Keyboard";
  opened = false;
  collections = [{ usagePage: 0xffff, usage: 0x0002, inputReports: [], outputReports: [], featureReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 64 }] }], children: [] }];
  sent: Uint8Array[] = [];
  deviceId = 2844;
  firmwareVersion = 0x0507;
  actuation = Array.from({ length: 128 }, () => 300);
  release = Array.from({ length: 128 }, () => 250);
  stuckSlot = -1;
  bleedSlot = -1;
  lagging = false;
  lateAt = -1;
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  async sendFeatureReport(reportId: number, data: BufferSource) {
    assert.equal(reportId, 0);
    const frame = Uint8Array.from(data as Uint8Array);
    this.sent.push(frame);
    if (frame[0] !== 0x65) return;
    const first = frame[2] === 1 ? (frame[3] ?? 0) * 28 : frame[3] ?? 0;
    const count = frame[2] === 1 ? 28 : 1;
    for (let index = 0; index < count && first + index < 128; index += 1) {
      if (first + index === this.stuckSlot) continue;
      this.column(frame)[first + index] = (frame[8 + index * 2] ?? 0) | ((frame[9 + index * 2] ?? 0) << 8);
    }
    if (this.bleedSlot >= 0) this.column(frame)[this.bleedSlot] = 111;
  }
  column(frame: Uint8Array) { return frame[1] === 1 ? this.release : this.actuation; }
  framesOf(command: number) { return this.sent.filter((frame) => frame[0] === command); }
  async receiveFeatureReport() {
    const request = this.sent.at(this.lagging || this.sent.length === this.lateAt ? -2 : -1);
    const reply = new Uint8Array(64);
    if (request?.[0] === 0xe5) {
      const first = (request[3] ?? 0) * 32;
      for (let index = 0; index < 32; index += 1) {
        const value = this.column(request)[first + index] ?? 0;
        reply[index * 2] = value & 0xff;
        reply[index * 2 + 1] = value >>> 8;
      }
    } else if (request?.[0] === 0x84) {
      reply.set([0x84, 0, 0, 0, 0, 0, 0, 0x7b]);
    } else if (request?.[0] === 0x8a) {
      for (let index = 0; index < 16; index += 1) reply[index * 4 + 2] = (request[3] ?? 0) * 16 + index;
    } else {
      reply.set([0x8f, this.deviceId & 0xff, this.deviceId >> 8, 0, 0, 0, 0, this.firmwareVersion & 0xff, this.firmwareVersion >> 8]);
    }
    return new DataView(reply.buffer);
  }
  get hid(): HIDDevice { return this as unknown as HIDDevice; }
}

function connect(deviceId: number, firmwareVersion: number) {
  const fake = new FakeR82();
  fake.deviceId = deviceId;
  fake.firmwareVersion = firmwareVersion;
  return { fake, client: new AttackSharkR82HEKeyboardHidClient(fake.hid) };
}

const SETTINGS_OPERATIONS: ((client: AttackSharkR82HEKeyboardHidClient) => Promise<unknown>)[] = [
  (client) => client.readActuationTravel(),
  (client) => client.readReleaseTravel(),
  (client) => client.readKeymap(),
  (client) => client.writeActuationSlot(10, 200),
  (client) => client.writeReleaseSlot(10, 200),
  (client) => client.writeActuationSlots([{ slot: 10, count: 200 }, { slot: 11, count: 200 }]),
  (client) => client.writeReleaseSlots([{ slot: 10, count: 200 }, { slot: 11, count: 200 }]),
  (client) => client.writeActuationTravel(Array.from({ length: 128 }, () => 280)),
];

test("the exact R82 HE configuration interface is registered and named after identity confirmation", async () => {
  const fake = new FakeR82();
  assert.equal(AttackSharkR82HEKeyboardHidClient.isSupported(fake.hid), true);
  assert.deepEqual(ATTACK_SHARK_HID_FILTERS, [
    { vendorId: 0x3151, productId: 0x502d, usagePage: 0xffff, usage: 2 },
    { vendorId: 0x3151, productId: 0x4015, usagePage: 0xffff, usage: 2 },
  ]);
  assert.ok(SUPPORTED_HID_FILTERS.some((filter) => filter.vendorId === 0x3151 && filter.productId === 0x502d));
  const client = createSupportedClient(fake.hid);
  assert.ok(client instanceof AttackSharkR82HEKeyboardHidClient);
  assert.equal(deviceBrand(client), "Attack Shark");
  const status = await client.readStatus();
  assert.equal(status.name, "Attack Shark R82 HE");
  assert.equal(status.firmwareVersion, "5.07");
  assert.equal(status.connectionType, "Wired");
  assert.equal(status.ui.settingsReady, true);
  assert.equal(status.ui.statusNote, undefined);
  assert.deepEqual(status.attackshark, { model: "r82he", countsPerMm: 200, minCount: 20, maxCount: 660 });
  assert.equal(fake.sent[0]?.[0], 0x8f);
});

test("the shared vendor ID or a mismatched internal model ID is not enough", async () => {
  const unrelated = new FakeR82();
  unrelated.productId = 0x5030;
  assert.equal(AttackSharkR82HEKeyboardHidClient.isSupported(unrelated.hid), false);
  unrelated.productId = 0x502d;
  unrelated.deviceId = 2268;
  const client = new AttackSharkR82HEKeyboardHidClient(unrelated.hid);
  await assert.rejects(client.readStatus(), /unexpected keyboard model/);
});

test("the X68 HE on the same USB ID is named and its settings follow the firmware scale", async () => {
  const cases = [
    { version: 0x0300, label: "3.00", countsPerMm: 100, minCount: 10, maxCount: 330 },
    { version: 0x0314, label: "3.14", countsPerMm: 100, minCount: 10, maxCount: 330 },
    { version: 0x04ff, label: "4.ff", countsPerMm: 100, minCount: 10, maxCount: 330 },
    { version: 0x0500, label: "5.00", countsPerMm: 200, minCount: 20, maxCount: 660 },
  ];
  for (const [deviceId, model, name] of [[2902, "x68he", "Attack Shark X68 HE"], [2844, "r82he", "Attack Shark R82 HE"]] as const) {
    for (const { version, label, ...scale } of cases) {
      const status = await connect(deviceId, version).client.readStatus();
      assert.equal(status.brand, "Attack Shark");
      assert.equal(status.name, name);
      assert.equal(status.firmwareVersion, label);
      assert.equal(status.ui?.settingsReady, true);
      assert.equal(status.ui?.statusNote, undefined);
      assert.deepEqual(status.attackshark, { model, ...scale });
    }
  }
});

test("firmware below 3.00 is named, and none of its settings are read or written", async () => {
  for (const [deviceId, name] of [[2902, "Attack Shark X68 HE"], [2844, "Attack Shark R82 HE"]] as const) {
    const { fake, client } = connect(deviceId, 0x02ff);
    const status = await client.readStatus();
    assert.equal(status.name, name);
    assert.equal(status.firmwareVersion, "2.ff");
    assert.equal(status.ui?.settingsReady, false);
    assert.match(status.ui?.statusNote ?? "", /on firmware 2\.ff yet/);
    assert.equal(status.attackshark, null);
    for (const operation of SETTINGS_OPERATIONS) {
      const fresh = new AttackSharkR82HEKeyboardHidClient(fake.hid);
      await assert.rejects(operation(fresh), new RegExp(`settings of the ${name} yet`));
      await assert.rejects(operation(fresh), new RegExp(`settings of the ${name} yet`));
    }
    assert.ok(fake.sent.every((frame) => frame[0] === 0x8f));
  }
});

test("an unknown firmware version keeps the R82 HE scale and leaves the X68 HE settings off", async () => {
  const r82 = await connect(2844, 0).client.readStatus();
  assert.equal(r82.firmwareVersion, null);
  assert.equal(r82.ui?.settingsReady, true);
  assert.deepEqual(r82.attackshark, { model: "r82he", countsPerMm: 200, minCount: 20, maxCount: 660 });

  const { fake, client } = connect(2902, 0);
  const x68 = await client.readStatus();
  assert.equal(x68.name, "Attack Shark X68 HE");
  assert.equal(x68.firmwareVersion, null);
  assert.equal(x68.ui?.settingsReady, false);
  assert.match(x68.ui?.statusNote ?? "", /couldn't read this keyboard's firmware version/);
  assert.equal(x68.attackshark, null);
  for (const operation of SETTINGS_OPERATIONS) {
    await assert.rejects(operation(client), /settings of the Attack Shark X68 HE yet/);
  }
  assert.ok(fake.sent.every((frame) => frame[0] === 0x8f));
});

test("the X68 HE keymap and both travel columns are read", async () => {
  const { client } = connect(2902, 0x0314);
  const keymap = await client.readKeymap();
  assert.deepEqual(keymap.map((entry) => entry.usage), Array.from({ length: 128 }, (_, slot) => slot));
  assert.ok((await client.readActuationTravel()).every((value) => value === 300));
  assert.ok((await client.readReleaseTravel()).every((value) => value === 250));
});

test("travel limits follow the scale of the connected keyboard", async () => {
  const cases = [
    { deviceId: 2902, version: 0x0314, refused: [9, 331, 100.5], accepted: [10, 330], message: /Attack Shark X68 HE .*0\.1 to 3\.3 mm in 0\.01 mm steps/ },
    { deviceId: 2844, version: 0x0507, refused: [19, 661], accepted: [20, 660], message: /Attack Shark R82 HE .*0\.1 to 3\.3 mm in 0\.005 mm steps/ },
  ];
  for (const { deviceId, version, refused, accepted, message } of cases) {
    const { fake, client } = connect(deviceId, version);
    for (const count of refused) {
      await assert.rejects(client.writeActuationSlot(9, count), message);
      await assert.rejects(client.writeReleaseSlot(9, count), message);
      await assert.rejects(client.writeActuationSlots([{ slot: 8, count: 200 }, { slot: 9, count }]), message);
      await assert.rejects(client.writeReleaseSlots([{ slot: 8, count: 200 }, { slot: 9, count }]), message);
      await assert.rejects(client.writeActuationTravel(Array.from({ length: 128 }, () => count)), message);
    }
    assert.ok(fake.sent.every((frame) => frame[0] === 0x8f));
    for (const count of accepted) {
      assert.equal((await client.writeActuationSlot(9, count))[9], count);
      assert.equal((await client.writeReleaseSlot(9, count))[9], count);
      assert.equal((await client.writeActuationSlots([{ slot: 8, count: 200 }, { slot: 9, count }]))[9], count);
      const column = Array.from({ length: 128 }, (_, slot) => slot === 0 ? 0 : count);
      assert.deepEqual(await client.writeActuationTravel(column), column);
    }
  }
});

test("a single change uses the verified single-slot write on its own column", async () => {
  const { fake, client } = connect(2902, 0x0314);
  const release = await client.writeReleaseSlots([{ slot: 41, count: 120 }]);
  assert.equal(release[41], 120);
  assert.equal(fake.release[41], 120);
  assert.ok(fake.actuation.every((value) => value === 300));
  const writes = fake.framesOf(0x65);
  assert.equal(writes.length, 1);
  assert.deepEqual([...writes[0]!.subarray(0, 5)], [0x65, 1, 0, 41, 1]);
  assert.equal(fake.framesOf(0xe5).length, 8);
});

test("batched changes keep every other slot as read and commit only on the last page", async () => {
  for (const [subop, write] of [
    [0, "writeActuationSlots"],
    [1, "writeReleaseSlots"],
  ] as const) {
    const { fake, client } = connect(2902, 0x0314);
    const column = subop === 0 ? fake.actuation : fake.release;
    const other = subop === 0 ? fake.release : fake.actuation;
    const otherBefore = [...other];
    column[0] = 0;
    column[5] = 3;
    column[60] = 0xffff;
    column[127] = 900;
    const expected = [...column];
    expected[9] = 120;
    expected[41] = 330;
    const confirmed = await client[write]([{ slot: 9, count: 120 }, { slot: 41, count: 330 }]);
    assert.deepEqual(confirmed, expected);
    assert.deepEqual(column, expected);
    assert.deepEqual(other, otherBefore);
    assert.deepEqual(
      fake.sent.filter((frame) => frame[0] !== 0x8f).map((frame) => [...frame.subarray(0, 5)]),
      [
        ...[0, 1, 2, 3, 0, 1, 2, 3].map((page) => [0xe5, subop, 1, page, 0]),
        ...[0, 1, 2, 3, 4].map((page) => [0x65, subop, 1, page, page === 4 ? 1 : 0]),
        ...[0, 1, 2, 3].map((page) => [0xe5, subop, 1, page, 0]),
      ],
    );
  }
});

test("a late reply before a batched write stops it with nothing written", async () => {
  for (const write of ["writeActuationSlots", "writeReleaseSlots"] as const) {
    for (let lateAt = 3; lateAt <= 12; lateAt += 1) {
      const { fake, client } = connect(2902, 0x0314);
      fake.actuation = Array.from({ length: 128 }, (_, slot) => 100 + slot);
      fake.release = Array.from({ length: 128 }, (_, slot) => 100 + slot);
      await client.readStatus();
      fake.lateAt = lateAt;
      await assert.rejects(client[write]([{ slot: 9, count: 120 }, { slot: 15, count: 130 }]), /nothing was changed|invalid identity/);
      assert.equal(fake.framesOf(0x65).length, 0);
    }
  }
});

test("a keyboard that always answers one request late is never written in a batch", async () => {
  const { fake, client } = connect(2902, 0x0314);
  fake.actuation = Array.from({ length: 128 }, (_, slot) => (slot < 96 ? 100 + slot : 0));
  await client.readActuationTravel();
  fake.lagging = true;
  await assert.rejects(client.writeActuationSlots([{ slot: 9, count: 120 }, { slot: 15, count: 130 }]), /invalid identity/);
  assert.equal(fake.framesOf(0x65).length, 0);
});

test("a single write that also changes another slot fails", async () => {
  const { fake, client } = connect(2902, 0x0314);
  fake.bleedSlot = 10;
  await assert.rejects(client.writeActuationSlot(9, 120), /changed another magnetic slot unexpectedly/);
});

test("changing the batch after the call does not change what is written", async () => {
  const { fake, client } = connect(2902, 0x0314);
  const changes = [{ slot: 1, count: 110 }, { slot: 2, count: 120 }];
  const pending = client.writeActuationSlots(changes);
  changes[0]!.count = 330;
  changes[1]!.slot = 7;
  await pending;
  assert.deepEqual(fake.actuation.slice(0, 8), [300, 110, 120, 300, 300, 300, 300, 300]);
});

test("a full column is checked against the firmware the keyboard reports at that moment", async () => {
  const { fake, client } = connect(2844, 0x0507);
  await client.readStatus();
  fake.firmwareVersion = 0x0314;
  await assert.rejects(client.writeActuationTravel(Array.from({ length: 128 }, () => 600)), /0\.01 mm steps/);
  assert.equal(fake.framesOf(0x65).length, 0);
});

test("batched writes started together run one after the other", async () => {
  const { fake, client } = connect(2902, 0x0314);
  await Promise.all([
    client.writeActuationSlots([{ slot: 1, count: 110 }, { slot: 2, count: 120 }]),
    client.writeActuationSlots([{ slot: 3, count: 130 }, { slot: 4, count: 140 }]),
  ]);
  assert.deepEqual(fake.actuation.slice(0, 6), [300, 110, 120, 130, 140, 300]);
});

test("a write that does not read back as intended fails", async () => {
  const { fake, client } = connect(2902, 0x0314);
  fake.stuckSlot = 41;
  await assert.rejects(client.writeActuationSlots([{ slot: 9, count: 120 }, { slot: 41, count: 130 }]), /X68 HE did not confirm the magnetic values/);
  await assert.rejects(client.writeReleaseSlots([{ slot: 41, count: 130 }]), /X68 HE did not confirm the selected magnetic value/);
});

test("bad batches are refused before any frame is sent", async () => {
  const { fake, client } = connect(2902, 0x0314);
  await client.readStatus();
  fake.sent.length = 0;
  const batches: [{ slot: number; count: number }[], RegExp][] = [
    [[], /at least one/],
    [[{ slot: 9, count: 120 }, { slot: 9, count: 130 }], /only be changed once/],
    [[{ slot: 9, count: 120 }, { slot: 128, count: 130 }], /must be 0-127/],
    [[{ slot: -1, count: 120 }], /must be 0-127/],
    [[{ slot: 1.5, count: 120 }], /must be 0-127/],
    [[{ slot: 9, count: 120 }, { slot: 10, count: 331 }], /0\.1 to 3\.3 mm/],
    [[{ slot: 9, count: 0 }], /0\.1 to 3\.3 mm/],
  ];
  for (const [changes, message] of batches) {
    await assert.rejects(client.writeActuationSlots(changes), message);
    await assert.rejects(client.writeReleaseSlots(changes), message);
  }
  assert.ok(fake.sent.every((frame) => frame[0] === 0x8f));
});

test("slot writes check travel limits against the firmware reported before each write", async () => {
  const { fake, client } = connect(2902, 0x0500);
  await client.readStatus();
  fake.firmwareVersion = 0x0314;
  const changes = [{ slot: 8, count: 200 }, { slot: 9, count: 600 }];
  await assert.rejects(client.writeActuationSlot(9, 600), /0\.1 to 3\.3 mm/);
  await assert.rejects(client.writeReleaseSlot(9, 600), /0\.1 to 3\.3 mm/);
  await assert.rejects(client.writeActuationSlots(changes), /0\.1 to 3\.3 mm/);
  await assert.rejects(client.writeReleaseSlots(changes), /0\.1 to 3\.3 mm/);
  assert.equal(fake.framesOf(0x65).length, 0);
});

test("actuation columns read and write through 0xE5/0x65 with a final commit", async () => {
  const fake = new FakeR82();
  const client = new AttackSharkR82HEKeyboardHidClient(fake.hid);
  const values = await client.readActuationTravel();
  assert.equal(values.length, 128);
  assert.ok(values.every((value) => value === 300));

  await client.writeActuationTravel(Array.from({ length: 128 }, () => 280));
  const writes = fake.sent.filter((frame) => frame[0] === 0x65);
  assert.equal(writes.length, 5);
  assert.ok(writes.slice(0, 4).every((frame) => frame[4] === 0));
  assert.equal(writes[4]?.[3], 4);
  assert.equal(writes[4]?.[4], 1);
  assert.ok(fake.actuation.every((value) => value === 280));
});

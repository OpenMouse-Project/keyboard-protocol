import type { KeyboardStatus } from "../keyboard-types.ts";
import {
  ATTACK_SHARK_R82_HE_CONFIG_USAGE,
  ATTACK_SHARK_R82_HE_CONFIG_USAGE_PAGE,
  RY5088_FEATURE_REPORT_ID,
  RY5088_MAGNETIC_ACTUATION_SUBOP,
  RY5088_MAGNETIC_RELEASE_SUBOP,
  RY5088_MAGNETIC_READ_PAGE_COUNT,
  RY5088_MAGNETIC_SLOT_COUNT,
  RY5088_MAGNETIC_WRITE_PAGE_COUNT,
  RY5088_KEYMAP_PAGE_COUNT,
  RY5088_KEYMAP_SLOT_COUNT,
  ry5088BuildMagneticReadPage,
  ry5088BuildMagneticWritePage,
  ry5088BuildMagneticWriteSlot,
  ry5088BuildGetProfile,
  ry5088BuildKeymapReadPage,
  ry5088DecodeProfile,
  ry5088DecodeKeymapReadPage,
  ry5088DecodeMagneticReadPage,
  ATTACK_SHARK_R82_HE_DEVICE_ID,
  ATTACK_SHARK_R82_HE_PRODUCT_ID,
  ATTACK_SHARK_VENDOR_ID,
  ATTACK_SHARK_X68_HE_DEVICE_ID,
  type AttackSharkKeymapEntry,
  type AttackSharkSlotChange,
  type Ry5088CountRange,
  ry5088BuildGetInfo,
  ry5088CountsPerMm,
  ry5088DecodeDeviceInfo,
} from "../../attackshark/index.ts";

type Ry5088Settings = NonNullable<KeyboardStatus["attackshark"]>;

interface Ry5088Model {
  id: Ry5088Settings["model"];
  name: string;
  unknownVersionCountsPerMm: number | null;
}

const RY5088_MODELS = new Map<number, Ry5088Model>([
  [ATTACK_SHARK_R82_HE_DEVICE_ID, { id: "r82he", name: "Attack Shark R82 HE", unknownVersionCountsPerMm: 200 }],
  [ATTACK_SHARK_X68_HE_DEVICE_ID, { id: "x68he", name: "Attack Shark X68 HE", unknownVersionCountsPerMm: null }],
]);
const MIN_SETTINGS_VERSION = 0x0300;
const ANY_COUNT: Ry5088CountRange = { minCount: 0, maxCount: 0xffff };

function formatVersion(version: number): string {
  return `${(version >> 8).toString(16)}.${(version & 0xff).toString(16).padStart(2, "0")}`;
}

function settingsFor(model: Ry5088Model, version: number | null): Ry5088Settings | null {
  if (version !== null && version < MIN_SETTINGS_VERSION) return null;
  const countsPerMm = version === null ? model.unknownVersionCountsPerMm : ry5088CountsPerMm(version);
  if (countsPerMm === null) return null;
  return { model: model.id, countsPerMm, minCount: countsPerMm / 10, maxCount: countsPerMm * 33 / 10 };
}

function travelRange({ countsPerMm, minCount, maxCount }: Ry5088Settings): string {
  return `${minCount / countsPerMm} to ${maxCount / countsPerMm} mm in ${1 / countsPerMm} mm steps`;
}

function isCountInRange(count: number | undefined, { minCount, maxCount }: Ry5088CountRange): boolean {
  return Number.isInteger(count) && count! >= minCount && count! <= maxCount;
}

export class AttackSharkR82HEKeyboardHidClient {
  readonly device: HIDDevice;
  private model: Ry5088Model | undefined;
  private settings: Ry5088Settings | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(device: HIDDevice) { this.device = device; }

  private serialized<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => undefined);
    return next;
  }

  static isSupported(device: HIDDevice): boolean {
    return device.vendorId === ATTACK_SHARK_VENDOR_ID
      && device.productId === ATTACK_SHARK_R82_HE_PRODUCT_ID
      && this.hasConfigCollection(device.collections);
  }

  private static hasConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
    return collections.some((collection) =>
      (collection.usagePage === ATTACK_SHARK_R82_HE_CONFIG_USAGE_PAGE && collection.usage === ATTACK_SHARK_R82_HE_CONFIG_USAGE)
      || this.hasConfigCollection(collection.children));
  }

  async open(): Promise<void> {
    if (!AttackSharkR82HEKeyboardHidClient.isSupported(this.device)) throw new Error("Not an Attack Shark R82 HE configuration interface.");
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    if (this.device.opened) await this.device.close();
  }

  readStatus(): Promise<KeyboardStatus> {
    return this.serialized(() => this.readStatusInternal());
  }

  private async readStatusInternal(): Promise<KeyboardStatus> {
    await this.open();
    await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, ry5088BuildGetInfo());
    const view = await this.device.receiveFeatureReport(RY5088_FEATURE_REPORT_ID);
    const response = new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice();
    const identity = ry5088DecodeDeviceInfo(response);
    const model = RY5088_MODELS.get(identity.deviceId);
    this.model = model;
    this.settings = model ? settingsFor(model, identity.firmwareVersion) : null;
    if (!model) {
      throw new Error(`The R82 HE USB ID answered as an unexpected keyboard model (${identity.deviceId}).`);
    }
    const firmwareVersion = identity.firmwareVersion === null ? null : formatVersion(identity.firmwareVersion);
    const unavailableNote = firmwareVersion === null
      ? "OpenMouse couldn't read this keyboard's firmware version, so it can't change its settings."
      : `OpenMouse can't change this keyboard's settings on firmware ${firmwareVersion} yet.`;
    return {
      brand: "Attack Shark",
      name: model.name,
      ui: {
        family: "ry5088",
        defaultDisplayName: model.name,
        settingsReady: this.settings !== null,
        statusNote: this.settings ? undefined : unavailableNote,
      },
      connectionType: "Wired",
      connectionDetail: "USB",
      firmware: [],
      firmwareVersion,
      layout: null,
      serial: null,
      activeProfile: null,
      profileCount: null,
      profileNames: [],
      attackshark: this.settings,
    };
  }

  private async requireSettings(): Promise<Ry5088Settings> {
    if (!this.model) await this.readStatusInternal();
    if (!this.settings) throw new Error(`OpenMouse can't read or change the settings of the ${this.model?.name} yet.`);
    return this.settings;
  }

  /** Reads the R82 HE's 128 per-key actuation values as raw firmware counts. */
  async readActuationTravel(): Promise<number[]> {
    return this.serialized(() => this.readMagneticTravel(RY5088_MAGNETIC_ACTUATION_SUBOP));
  }

  /** Reads the R82 HE's 128 per-key release-point values as raw firmware counts. */
  async readReleaseTravel(): Promise<number[]> {
    return this.serialized(() => this.readMagneticTravel(RY5088_MAGNETIC_RELEASE_SUBOP));
  }

  private async readMagneticTravel(subop: number): Promise<number[]> {
    await this.requireSettings();
    await this.open();
    const values: number[] = [];
    for (let page = 0; page < RY5088_MAGNETIC_READ_PAGE_COUNT; page += 1) {
      await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, ry5088BuildMagneticReadPage(subop, page));
      const view = await this.device.receiveFeatureReport(RY5088_FEATURE_REPORT_ID);
      values.push(...ry5088DecodeMagneticReadPage(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)));
    }
    return values.slice(0, RY5088_MAGNETIC_SLOT_COUNT);
  }

  /** Reads the active profile's base keymap. No keyboard settings are written. */
  async readKeymap(osLayer = 0): Promise<AttackSharkKeymapEntry[]> {
    return this.serialized(async () => {
      await this.requireSettings();
      await this.open();
      await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, ry5088BuildGetProfile());
      const profileView = await this.device.receiveFeatureReport(RY5088_FEATURE_REPORT_ID);
      const profile = ry5088DecodeProfile(new Uint8Array(profileView.buffer, profileView.byteOffset, profileView.byteLength));
      const entries: AttackSharkKeymapEntry[] = [];
      for (let page = 0; page < RY5088_KEYMAP_PAGE_COUNT; page += 1) {
        await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, ry5088BuildKeymapReadPage(profile, page, osLayer));
        const view = await this.device.receiveFeatureReport(RY5088_FEATURE_REPORT_ID);
        entries.push(...ry5088DecodeKeymapReadPage(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)));
      }
      return entries.slice(0, RY5088_KEYMAP_SLOT_COUNT);
    });
  }

  /** Writes one actuation slot and verifies that every other slot stayed unchanged. */
  async writeActuationSlot(slot: number, count: number): Promise<number[]> {
    return this.writeMagneticSlots(RY5088_MAGNETIC_ACTUATION_SUBOP, [{ slot, count }]);
  }

  /** Writes one release-point slot and verifies all other release slots stayed unchanged. */
  async writeReleaseSlot(slot: number, count: number): Promise<number[]> {
    return this.writeMagneticSlots(RY5088_MAGNETIC_RELEASE_SUBOP, [{ slot, count }]);
  }

  async writeActuationSlots(changes: readonly AttackSharkSlotChange[]): Promise<number[]> {
    return this.writeMagneticSlots(RY5088_MAGNETIC_ACTUATION_SUBOP, changes);
  }

  async writeReleaseSlots(changes: readonly AttackSharkSlotChange[]): Promise<number[]> {
    return this.writeMagneticSlots(RY5088_MAGNETIC_RELEASE_SUBOP, changes);
  }

  private async writeMagneticSlots(subop: number, changes: readonly AttackSharkSlotChange[]): Promise<number[]> {
    const snapshot = changes.map(({ slot, count }) => ({ slot, count }));
    if (snapshot.length === 0) throw new RangeError("Choose at least one Attack Shark key to change.");
    if (snapshot.some(({ slot }) => !Number.isInteger(slot) || slot < 0 || slot >= RY5088_MAGNETIC_SLOT_COUNT)) {
      throw new RangeError("Attack Shark key slots must be 0-127.");
    }
    if (new Set(snapshot.map(({ slot }) => slot)).size !== snapshot.length) {
      throw new RangeError("Each Attack Shark key slot can only be changed once per write.");
    }
    return this.serialized(async () => {
      await this.readStatusInternal();
      const settings = await this.requireSettings();
      if (snapshot.some(({ count }) => !isCountInRange(count, settings))) {
        throw new RangeError(`${this.model?.name} travel must be ${travelRange(settings)}.`);
      }
      if (snapshot.length === 1) return this.writeMagneticSlot(subop, snapshot[0]!);
      const values = await this.readSettledColumn(subop);
      const refreshed = await this.requireSettings();
      if (snapshot.some(({ count }) => !isCountInRange(count, refreshed))) {
        throw new RangeError(`${this.model?.name} travel must be ${travelRange(refreshed)}.`);
      }
      for (const { slot, count } of snapshot) values[slot] = count;
      return this.writeMagneticColumn(subop, values, ANY_COUNT);
    });
  }

  private async readSettledColumn(subop: number): Promise<number[]> {
    const first = await this.readMagneticTravel(subop);
    await this.readStatusInternal();
    const second = await this.readMagneticTravel(subop);
    await this.readStatusInternal();
    if (second.some((value, index) => value !== first[index])) {
      throw new Error(`The ${this.model?.name} gave different values on two reads, so nothing was changed. Try again.`);
    }
    return second;
  }

  private async writeMagneticSlot(subop: number, { slot, count }: AttackSharkSlotChange): Promise<number[]> {
    const before = await this.readMagneticTravel(subop);
    await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, ry5088BuildMagneticWriteSlot(subop, slot, count));
    const after = await this.readMagneticTravel(subop);
    if (after[slot] !== count) throw new Error(`The ${this.model?.name} did not confirm the selected magnetic value.`);
    if (after.some((value, index) => index !== slot && value !== before[index])) {
      throw new Error(`The ${this.model?.name} changed another magnetic slot unexpectedly.`);
    }
    return after;
  }

  private async writeMagneticColumn(subop: number, values: readonly number[], range: Ry5088CountRange): Promise<number[]> {
    for (let page = 0; page < RY5088_MAGNETIC_WRITE_PAGE_COUNT; page += 1) {
      const frame = ry5088BuildMagneticWritePage(subop, page, values, page === RY5088_MAGNETIC_WRITE_PAGE_COUNT - 1, range);
      await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, frame);
    }
    const confirmed = await this.readMagneticTravel(subop);
    if (confirmed.some((value, index) => value !== values[index])) {
      throw new Error(`The ${this.model?.name} did not confirm the magnetic values after writing.`);
    }
    return confirmed;
  }

  /** Writes all 128 actuation values and commits them only on the final page. */
  async writeActuationTravel(values: readonly number[]): Promise<number[]> {
    const snapshot = Array.from(values);
    if (snapshot.length !== RY5088_MAGNETIC_SLOT_COUNT) throw new RangeError("Attack Shark magnetic columns must contain exactly 128 values.");
    return this.serialized(async () => {
      await this.readStatusInternal();
      const settings = await this.requireSettings();
      if (snapshot.some((value) => value !== 0 && !isCountInRange(value, settings))) {
        throw new RangeError(`${this.model?.name} actuation must be zero for unused slots or ${travelRange(settings)}.`);
      }
      return this.writeMagneticColumn(RY5088_MAGNETIC_ACTUATION_SUBOP, snapshot, settings);
    });
  }
}

/** @deprecated Use AttackSharkR82HEKeyboardHidClient. */
export { AttackSharkR82HEKeyboardHidClient as Ry5088KeyboardHidClient };


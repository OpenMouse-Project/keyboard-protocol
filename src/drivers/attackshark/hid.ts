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
  RY5088_KEYMAP_ENTRIES_PER_PAGE,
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
  IROK_MG68_DEVICE_ID,
  IROK_MG68_KEY_MODE,
  IROK_MG68_KEYS,
  IROK_MG68_MAG_READ_PAGES_U16,
  IROK_MG68_MAG_READ_PAGES_U8,
  IROK_MG68_MAG_SUBOP,
  IROK_MG68_SLOT_COUNT,
  IROK_MG68_COMMAND,
  IROK_MG68_CUSTOM_COLOR_EFFECT,
  irokMg68BuildCalibrationToggle,
  irokMg68BuildCustomColorChunks,
  irokMg68BuildFactoryReset,
  irokMg68BuildFnReadPage,
  irokMg68BuildFnWriteSlot,
  irokMg68BuildGetCharging,
  irokMg68BuildGetKeyboardInfo,
  irokMg68BuildGetLighting,
  irokMg68BuildGetPollingRate,
  irokMg68BuildGetSleep,
  irokMg68BuildKeymapReadSlot,
  irokMg68BuildKeymapWriteSlot,
  irokMg68BuildMacroReadPage,
  irokMg68BuildMacroWriteChunks,
  irokMg68BuildMagReadPage,
  irokMg68BuildMagReadSlot,
  irokMg68BuildMagWritePagesU16,
  irokMg68BuildMagWritePagesU8,
  irokMg68BuildMagWriteSlotU16,
  irokMg68BuildMagWriteSlotU8,
  irokMg68BuildSetKeyboardInfo,
  irokMg68BuildSetLighting,
  irokMg68BuildSetPollingRate,
  irokMg68BuildSetSleep,
  irokMg68DecodeCharging,
  irokMg68DecodeDksFlag,
  irokMg68DecodeKeyboardInfo,
  irokMg68DecodeKeymapSlot,
  irokMg68DecodeLighting,
  irokMg68DecodeMacro,
  irokMg68DecodeMagPageU16,
  irokMg68DecodeMagPageU8,
  irokMg68DecodePollingRate,
  irokMg68DecodeSleep,
  irokMg68EncodeDksFlag,
  type IrokMg68Charging,
  type IrokMg68DksAction,
  type IrokMg68KeyEntry,
  type IrokMg68KeyboardInfo,
  type IrokMg68Lighting,
  type IrokMg68Macro,
  type IrokMg68MacroStep,
  type IrokMg68SleepTime,
} from "../../attackshark/index.ts";

type Ry5088Settings = NonNullable<KeyboardStatus["attackshark"]>;
type Mg68Entry = readonly [number, number, number, number];

function sameEntry(stored: AttackSharkKeymapEntry | undefined, [kind, modifier, usage, extra]: Mg68Entry): boolean {
  return stored?.kind === kind && stored.modifier === modifier && stored.usage === usage && stored.extra === extra;
}

interface Ry5088Model {
  id: Ry5088Settings["model"] | "mg68";
  brand: string;
  family: string;
  name: string;
  unknownVersionCountsPerMm: number | null;
}

const RY5088_MODELS = new Map<number, Ry5088Model>([
  [ATTACK_SHARK_R82_HE_DEVICE_ID, { id: "r82he", brand: "Attack Shark", family: "ry5088", name: "Attack Shark R82 HE", unknownVersionCountsPerMm: 200 }],
  [ATTACK_SHARK_X68_HE_DEVICE_ID, { id: "x68he", brand: "Attack Shark", family: "ry5088", name: "Attack Shark X68 HE", unknownVersionCountsPerMm: null }],
  [IROK_MG68_DEVICE_ID, { id: "mg68", brand: "IROK", family: "irok-mg68", name: "IROK MG68", unknownVersionCountsPerMm: 100 }],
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
  if (model.id === "mg68") {
    return { model: "r82he", countsPerMm, minCount: 1, maxCount: Math.round(countsPerMm * 3.4) };
  }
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
    const isIrok = model.id === "mg68";
    return {
      brand: model.brand,
      name: model.name,
      ui: {
        family: model.family,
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
      attackshark: isIrok ? null : this.settings,
      irok: isIrok && this.settings ? {
        model: "mg68",
        deviceId: identity.deviceId,
        countsPerMm: this.settings.countsPerMm,
        minCount: this.settings.minCount,
        maxCount: this.settings.maxCount,
      } : null,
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
      const request = ry5088BuildMagneticReadPage(subop, page);
      if (this.model?.id === "mg68") {
        values.push(...ry5088DecodeMagneticReadPage(await this.readMagFrame(request)));
        continue;
      }
      await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, request);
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

  private readSettledColumn(subop: number): Promise<number[]> {
    return this.readSettled(() => this.readMagneticTravel(subop));
  }

  private async readSettled(read: () => Promise<number[]>): Promise<number[]> {
    const first = await read();
    await this.readStatusInternal();
    const second = await read();
    await this.readStatusInternal();
    if (second.some((value, index) => value !== first[index])) {
      throw new Error(`The ${this.model?.name} gave different values on two reads, so nothing was changed. Try again.`);
    }
    return second;
  }

  private async settle(ms: number): Promise<void> {
    if (this.model?.id === "mg68") await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async writeMagneticSlot(subop: number, { slot, count }: AttackSharkSlotChange): Promise<number[]> {
    const before = await this.readMagneticTravel(subop);
    await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, ry5088BuildMagneticWriteSlot(subop, slot, count));
    await this.settle(200);
    const after = await this.readMagneticTravel(subop);
    if (after[slot] !== count) throw new Error(`The ${this.model?.name} did not confirm the selected magnetic value.`);
    if (after.some((value, index) => index !== slot && value !== before[index])) {
      throw new Error(`The ${this.model?.name} changed another magnetic slot unexpectedly.`);
    }
    return after;
  }

  private async writeMagneticColumn(subop: number, values: readonly number[], range: Ry5088CountRange): Promise<number[]> {
    for (let page = 0; page < RY5088_MAGNETIC_WRITE_PAGE_COUNT; page += 1) {
      const isLast = page === RY5088_MAGNETIC_WRITE_PAGE_COUNT - 1;
      const frame = ry5088BuildMagneticWritePage(subop, page, values, isLast, range);
      if (this.model?.id === "mg68") {
        await this.xfer(frame, isLast ? 200 : 20);
      } else {
        await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, frame);
      }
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

  private async requireMg68(): Promise<Ry5088Settings> {
    const settings = await this.requireSettings();
    if (this.model?.id !== "mg68") {
      throw new Error(`This operation is only supported on the IROK MG68 (connected: ${this.model?.name ?? "unknown"}).`);
    }
    return settings;
  }

  private async readActiveProfile(): Promise<number> {
    for (const waitMs of [15, 40, 100]) {
      const profile = ry5088DecodeProfile(await this.xfer(ry5088BuildGetProfile(), waitMs));
      if (profile !== 0) return profile;
    }
    return 0;
  }

  private async xfer(frame: Uint8Array<ArrayBuffer>, waitMs = 15): Promise<Uint8Array> {
    await this.open();
    await this.device.sendFeatureReport(RY5088_FEATURE_REPORT_ID, frame);
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    const view = await this.device.receiveFeatureReport(RY5088_FEATURE_REPORT_ID);
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice();
  }

  private async readMagFrame(request: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
    for (const waitMs of [15, 40, 100]) {
      const reply = await this.xfer(request, waitMs);
      if (reply.subarray(0, 8).some((byte, index) => byte !== request[index])) return reply;
    }
    throw new Error(`The ${this.model?.name} did not answer with its magnetic values. Try again.`);
  }

  private notConfirmed(what: string): Error {
    return new Error(`The ${this.model?.name} did not confirm ${what}.`);
  }

  private async confirm(what: string, stored: () => Promise<boolean>): Promise<void> {
    for (const waitMs of [0, 40, 100]) {
      await this.settle(waitMs);
      if (await stored()) return;
    }
    throw this.notConfirmed(what);
  }

  private confirmMagSlot(subop: number, slot: number, bytes: readonly number[], what: string): Promise<void> {
    return this.confirm(what, async () => {
      const stored = await this.readMagFrame(irokMg68BuildMagReadSlot(subop, slot));
      return bytes.every((byte, index) => stored[index] === byte);
    });
  }

  private async readKeymapEntry(slot: number, layer: number, profile: number, waitMs = 15): Promise<IrokMg68KeyEntry> {
    if (layer > 0) return irokMg68DecodeKeymapSlot(await this.xfer(irokMg68BuildKeymapReadSlot(slot, layer, profile), waitMs));
    const page = Math.floor(slot / RY5088_KEYMAP_ENTRIES_PER_PAGE);
    return ry5088DecodeKeymapReadPage(await this.xfer(ry5088BuildKeymapReadPage(profile, page, layer), waitMs))[slot % RY5088_KEYMAP_ENTRIES_PER_PAGE]!;
  }

  private async confirmKeymapEntry(slot: number, layer: number, profile: number, entry: Mg68Entry): Promise<IrokMg68KeyEntry> {
    for (const waitMs of [15, 40, 100]) {
      const stored = await this.readKeymapEntry(slot, layer, profile, waitMs);
      if (sameEntry(stored, entry)) return stored;
    }
    throw this.notConfirmed("the key assignment");
  }

  private async writeKeymapLayers(slot: number, entries: readonly Mg68Entry[], frames: readonly Uint8Array<ArrayBuffer>[], profile: number): Promise<void> {
    for (const [layer, frame] of frames.entries()) await this.xfer(frame, layer === frames.length - 1 ? 200 : 20);
    for (const [layer, entry] of entries.entries()) await this.confirmKeymapEntry(slot, layer, profile, entry);
  }

  private async planKeyModes(changes: readonly (readonly [slot: number, mode: number])[]): Promise<() => Promise<void>> {
    const wanted = await this.readSettled(() => this.readMagU8Internal(IROK_MG68_MAG_SUBOP.keyMode));
    const all = [...changes];
    const opposing = (slot: number) => {
      const mode = (wanted[slot] ?? 0) & 0x0f;
      return mode >= IROK_MG68_KEY_MODE.kme && mode <= IROK_MG68_KEY_MODE.kmeBFirst;
    };
    if (changes.some(([slot]) => opposing(slot))) {
      const partners = await this.readSettled(() => this.readMagU8Internal(IROK_MG68_MAG_SUBOP.kmePair));
      for (const [slot] of changes) {
        const partner = partners[slot]!;
        if (opposing(slot) && opposing(partner) && partners[partner] === slot && !all.some(([other]) => other === partner)) {
          all.push([partner, IROK_MG68_KEY_MODE.normal]);
        }
      }
    }
    await this.requireMg68();
    const frames = all.map(([slot, mode], index) => {
      const value = ((wanted[slot] ?? 0) & IROK_MG68_KEY_MODE.rtFlag) | mode;
      const frame = irokMg68BuildMagWriteSlotU8(IROK_MG68_MAG_SUBOP.keyMode, slot, [value], index === all.length - 1);
      wanted[slot] = value;
      return frame;
    });
    return async () => {
      for (const [index, frame] of frames.entries()) await this.xfer(frame, index === frames.length - 1 ? 200 : 25);
      await this.confirm("the key modes", async () => {
        const stored = await this.readMagU8Internal(IROK_MG68_MAG_SUBOP.keyMode);
        return stored.every((value, slot) => value === wanted[slot]);
      });
    };
  }

  async readPollingRate(): Promise<number | null> {
    return this.serialized(async () => {
      await this.requireMg68();
      return irokMg68DecodePollingRate(await this.xfer(irokMg68BuildGetPollingRate()));
    });
  }

  async setPollingRate(hz: number): Promise<number> {
    return this.serialized(async () => {
      await this.requireMg68();
      await this.xfer(irokMg68BuildSetPollingRate(hz), 120);
      const confirmed = irokMg68DecodePollingRate(await this.xfer(irokMg68BuildGetPollingRate()));
      if (confirmed !== hz) throw new Error(`The keyboard reported ${confirmed ?? "no"} Hz instead of ${hz} Hz.`);
      return confirmed;
    });
  }

  async readLighting(): Promise<IrokMg68Lighting> {
    return this.serialized(async () => {
      await this.requireMg68();
      return irokMg68DecodeLighting(await this.xfer(irokMg68BuildGetLighting()));
    });
  }

  async setLighting(lighting: IrokMg68Lighting): Promise<IrokMg68Lighting> {
    return this.serialized(async () => {
      await this.requireMg68();
      await this.xfer(irokMg68BuildSetLighting(lighting), 100);
      const confirmed = irokMg68DecodeLighting(await this.xfer(irokMg68BuildGetLighting()));
      if (confirmed.effect !== lighting.effect || confirmed.brightness !== lighting.brightness) {
        throw new Error("The keyboard did not confirm the lighting change.");
      }
      return confirmed;
    });
  }

  async setCustomKeyColors(colors: ReadonlyMap<number, { r: number; g: number; b: number }>): Promise<IrokMg68Lighting> {
    return this.serialized(async () => {
      await this.requireMg68();
      const chunks = irokMg68BuildCustomColorChunks(colors);
      const current = irokMg68DecodeLighting(await this.xfer(irokMg68BuildGetLighting()));
      if (current.effect !== IROK_MG68_CUSTOM_COLOR_EFFECT) {
        await this.xfer(irokMg68BuildSetLighting({
          effect: IROK_MG68_CUSTOM_COLOR_EFFECT,
          speed: 0,
          brightness: current.brightness || 4,
          direction: 0,
          rainbow: false,
          rgb: { r: 0, g: 0, b: 0 },
        }), 80);
      }
      for (let i = 0; i < chunks.length; i += 1) {
        await this.xfer(chunks[i]!, i === chunks.length - 1 ? 100 : 20);
      }
      return irokMg68DecodeLighting(await this.xfer(irokMg68BuildGetLighting()));
    });
  }

  async readKeyboardInfo(): Promise<IrokMg68KeyboardInfo> {
    return this.serialized(async () => {
      await this.requireMg68();
      return irokMg68DecodeKeyboardInfo(await this.xfer(irokMg68BuildGetKeyboardInfo()));
    });
  }

  async setKeyboardInfo(patch: { touchGuard?: boolean; rtStabilization?: number }): Promise<IrokMg68KeyboardInfo> {
    return this.serialized(async () => {
      await this.requireMg68();
      const current = irokMg68DecodeKeyboardInfo(await this.xfer(irokMg68BuildGetKeyboardInfo()));
      await this.xfer(irokMg68BuildSetKeyboardInfo(current.raw, patch), 120);
      const confirmed = irokMg68DecodeKeyboardInfo(await this.xfer(irokMg68BuildGetKeyboardInfo()));
      if (patch.touchGuard !== undefined && confirmed.touchGuard !== patch.touchGuard) {
        throw new Error("The keyboard did not confirm the Touch Guard setting.");
      }
      if (patch.rtStabilization !== undefined && confirmed.rtStabilization !== patch.rtStabilization) {
        throw new Error("The keyboard did not confirm the RT stabilization setting.");
      }
      return confirmed;
    });
  }

  async readCharging(): Promise<IrokMg68Charging> {
    return this.serialized(async () => {
      await this.requireMg68();
      return irokMg68DecodeCharging(await this.xfer(irokMg68BuildGetCharging()));
    });
  }

  async readSleepTime(): Promise<IrokMg68SleepTime> {
    return this.serialized(async () => {
      await this.requireMg68();
      return irokMg68DecodeSleep(await this.xfer(irokMg68BuildGetSleep()));
    });
  }

  async setSleepTime(patch: { bluetooth?: number; wireless24?: number }): Promise<IrokMg68SleepTime> {
    return this.serialized(async () => {
      await this.requireMg68();
      const current = irokMg68DecodeSleep(await this.xfer(irokMg68BuildGetSleep()));
      await this.xfer(irokMg68BuildSetSleep(current.raw, patch), 100);
      const confirmed = irokMg68DecodeSleep(await this.xfer(irokMg68BuildGetSleep()));
      if ((patch.bluetooth ?? confirmed.bluetooth) !== confirmed.bluetooth || (patch.wireless24 ?? confirmed.wireless24) !== confirmed.wireless24) {
        throw this.notConfirmed("the sleep timer");
      }
      return confirmed;
    });
  }

  async readFnKeymap(): Promise<AttackSharkKeymapEntry[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const entries: AttackSharkKeymapEntry[] = [];
      for (let page = 0; page < RY5088_KEYMAP_PAGE_COUNT; page += 1) {
        entries.push(...ry5088DecodeKeymapReadPage(await this.xfer(irokMg68BuildFnReadPage(page))));
      }
      return entries.slice(0, IROK_MG68_SLOT_COUNT);
    });
  }

  async writeFnSlot(slot: number, entry: readonly [number, number, number, number]): Promise<AttackSharkKeymapEntry[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      await this.xfer(irokMg68BuildFnWriteSlot(slot, entry), 120);
      const entries: AttackSharkKeymapEntry[] = [];
      for (let page = 0; page < RY5088_KEYMAP_PAGE_COUNT; page += 1) {
        entries.push(...ry5088DecodeKeymapReadPage(await this.xfer(irokMg68BuildFnReadPage(page))));
      }
      if (!sameEntry(entries[slot], entry)) throw this.notConfirmed("the Fn key assignment");
      return entries.slice(0, IROK_MG68_SLOT_COUNT);
    });
  }

  async readKeymapSlot(slot: number, layer = 0): Promise<IrokMg68KeyEntry> {
    return this.serialized(async () => {
      await this.requireMg68();
      const profile = await this.readActiveProfile();
      return irokMg68DecodeKeymapSlot(await this.xfer(irokMg68BuildKeymapReadSlot(slot, layer, profile)));
    });
  }

  async writeKeymapSlot(slot: number, entry: readonly [number, number, number, number], layer = 0, commit = true): Promise<IrokMg68KeyEntry> {
    return this.serialized(async () => {
      await this.requireMg68();
      const profile = await this.readActiveProfile();
      const frame = irokMg68BuildKeymapWriteSlot(slot, entry, layer, commit, profile);
      await this.xfer(frame, commit ? 200 : 20);
      return commit ? this.confirmKeymapEntry(slot, layer, profile, entry) : this.readKeymapEntry(slot, layer, profile);
    });
  }

  private async readMagU16Internal(subop: number): Promise<number[]> {
    const out: number[] = [];
    for (let page = 0; page < IROK_MG68_MAG_READ_PAGES_U16; page += 1) {
      out.push(...irokMg68DecodeMagPageU16(await this.readMagFrame(irokMg68BuildMagReadPage(subop, page))));
    }
    return out.slice(0, IROK_MG68_SLOT_COUNT);
  }

  private async readMagU8Internal(subop: number): Promise<number[]> {
    const out: number[] = [];
    for (let page = 0; page < IROK_MG68_MAG_READ_PAGES_U8; page += 1) {
      out.push(...irokMg68DecodeMagPageU8(await this.readMagFrame(irokMg68BuildMagReadPage(subop, page))));
    }
    return out.slice(0, IROK_MG68_SLOT_COUNT);
  }

  async readMagnetU16(subop: number): Promise<number[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const read = () => this.readMagU16Internal(subop);
      return subop === IROK_MG68_MAG_SUBOP.liveTravel || subop === IROK_MG68_MAG_SUBOP.liveRawValue ? read() : this.readSettled(read);
    });
  }

  async readMagnetU8(subop: number): Promise<number[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      return this.readSettled(() => this.readMagU8Internal(subop));
    });
  }

  async readMagnetSlot(subop: number, slot: number): Promise<Uint8Array> {
    return this.serialized(async () => {
      await this.requireMg68();
      return this.readMagFrame(irokMg68BuildMagReadSlot(subop, slot));
    });
  }

  async writeMagnetSlotU16(subop: number, slot: number, value: number, commit = true): Promise<number[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const frame = irokMg68BuildMagWriteSlotU16(subop, slot, value, commit);
      await this.xfer(frame, commit ? 200 : 20);
      const after = await this.readMagU16Internal(subop);
      if (after[slot] !== value) throw new Error("The keyboard did not confirm the magnetic value.");
      return after;
    });
  }

  async writeMagnetSlotU8(subop: number, slot: number, bytes: readonly number[], commit = true): Promise<number[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const frame = irokMg68BuildMagWriteSlotU8(subop, slot, bytes, commit);
      await this.xfer(frame, commit ? 200 : 20);
      if (commit) await this.confirmMagSlot(subop, slot, bytes, "the magnetic value");
      return this.readMagU8Internal(subop);
    });
  }

  async writeMagnetColumnU16(subop: number, values: readonly number[], commit = true): Promise<number[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const pages = irokMg68BuildMagWritePagesU16(subop, values, commit);
      for (let i = 0; i < pages.length; i += 1) {
        await this.xfer(pages[i]!, i === pages.length - 1 && commit ? 200 : 20);
      }
      const stored = await this.readMagU16Internal(subop);
      if (commit && stored.some((value, slot) => value !== values[slot])) throw this.notConfirmed("the magnetic values");
      return stored;
    });
  }

  async writeMagnetColumnU8(subop: number, values: readonly number[], commit = true): Promise<number[]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const pages = irokMg68BuildMagWritePagesU8(subop, values, commit);
      for (let i = 0; i < pages.length; i += 1) {
        await this.xfer(pages[i]!, i === pages.length - 1 && commit ? 200 : 20);
      }
      const stored = await this.readMagU8Internal(subop);
      if (commit && stored.some((value, slot) => value !== values[slot])) throw this.notConfirmed("the magnetic values");
      return stored;
    });
  }

  async readRapidTriggerPress(): Promise<number[]> { return this.readMagnetU16(IROK_MG68_MAG_SUBOP.rtPressTravel); }
  async readRapidTriggerRelease(): Promise<number[]> { return this.readMagnetU16(IROK_MG68_MAG_SUBOP.rtReleaseTravel); }
  async readDeadzone(): Promise<number[]> { return this.readMagnetU16(IROK_MG68_MAG_SUBOP.deadzone); }
  async readKeyModes(): Promise<number[]> { return this.readMagnetU8(IROK_MG68_MAG_SUBOP.keyMode); }
  async readLiveTravel(): Promise<number[]> { return this.readMagnetU16(IROK_MG68_MAG_SUBOP.liveTravel); }
  async readLiveRawValues(): Promise<number[]> { return this.readMagnetU16(IROK_MG68_MAG_SUBOP.liveRawValue); }

  async setDksKey(
    slot: number,
    config: {
      pressCount: number;
      actions: readonly [readonly [number, number, number, number], readonly [number, number, number, number], readonly [number, number, number, number], readonly [number, number, number, number]];
      flags: readonly [
        readonly [IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction],
        readonly [IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction],
        readonly [IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction],
        readonly [IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction, IrokMg68DksAction],
      ];
    },
  ): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      const profile = await this.readActiveProfile();
      const writeModes = await this.planKeyModes([[slot, IROK_MG68_KEY_MODE.dks]]);
      const keymapFrames = [0, 1, 2, 3].map((layer) =>
        irokMg68BuildKeymapWriteSlot(slot, config.actions[layer]!, layer, layer === 3, profile));
      const pressFrame = irokMg68BuildMagWriteSlotU16(IROK_MG68_MAG_SUBOP.dynamicPressTravel, slot, config.pressCount, false);
      const flagBytes = config.flags.map((row) => irokMg68EncodeDksFlag(row));
      const flagFrame = irokMg68BuildMagWriteSlotU8(IROK_MG68_MAG_SUBOP.dynamicKeyFlag, slot, flagBytes, false);
      await this.writeKeymapLayers(slot, config.actions, keymapFrames, profile);
      await this.xfer(pressFrame, 25);
      await this.xfer(flagFrame, 25);
      await writeModes();
      await this.confirmMagSlot(IROK_MG68_MAG_SUBOP.dynamicPressTravel, slot, [config.pressCount & 0xff, config.pressCount >>> 8], "the dynamic key travel");
      await this.confirmMagSlot(IROK_MG68_MAG_SUBOP.dynamicKeyFlag, slot, flagBytes, "the dynamic key actions");
    });
  }

  async readDksFlags(slot: number): Promise<IrokMg68DksAction[][]> {
    return this.serialized(async () => {
      await this.requireMg68();
      const raw = await this.readMagFrame(irokMg68BuildMagReadSlot(IROK_MG68_MAG_SUBOP.dynamicKeyFlag, slot));
      return [0, 1, 2, 3].map((i) => irokMg68DecodeDksFlag(raw[i] ?? 0));
    });
  }

  async setMtKey(
    slot: number,
    config: {
      tap: readonly [number, number, number, number];
      hold: readonly [number, number, number, number];
      durationSteps: number;
    },
  ): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      const profile = await this.readActiveProfile();
      const writeModes = await this.planKeyModes([[slot, IROK_MG68_KEY_MODE.mt]]);
      const tapFrame = irokMg68BuildKeymapWriteSlot(slot, config.tap, 0, false, profile);
      const holdFrame = irokMg68BuildKeymapWriteSlot(slot, config.hold, 1, true, profile);
      const durFrame = irokMg68BuildMagWriteSlotU8(IROK_MG68_MAG_SUBOP.mtLongPressTime, slot, [config.durationSteps], false);
      await this.writeKeymapLayers(slot, [config.tap, config.hold], [tapFrame, holdFrame], profile);
      await this.xfer(durFrame, 25);
      await writeModes();
      await this.confirmMagSlot(IROK_MG68_MAG_SUBOP.mtLongPressTime, slot, [config.durationSteps], "the hold time");
    });
  }

  async setTglKey(slot: number, action: readonly [number, number, number, number], continuous = false): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      const profile = await this.readActiveProfile();
      const writeModes = await this.planKeyModes([[slot, continuous ? IROK_MG68_KEY_MODE.tglContinue : IROK_MG68_KEY_MODE.tgl]]);
      const keyFrame = irokMg68BuildKeymapWriteSlot(slot, action, 0, true, profile);
      await this.writeKeymapLayers(slot, [action], [keyFrame], profile);
      await writeModes();
    });
  }

  async setKmePair(
    slotA: number,
    slotB: number,
    mode: "off" | "last" | "a-first" | "b-first" | "neutral",
  ): Promise<void> {
    return this.serialized(async () => {
      if (slotA === slotB) throw new RangeError("Opposing keys must be two different keys.");
      await this.requireMg68();
      const code = mode === "off" ? IROK_MG68_KEY_MODE.normal
        : mode === "neutral" ? IROK_MG68_KEY_MODE.kmeNeutral
          : mode === "a-first" ? IROK_MG68_KEY_MODE.kmeAFirst
            : mode === "b-first" ? IROK_MG68_KEY_MODE.kmeBFirst
              : IROK_MG68_KEY_MODE.kme;
      const partnerCode = mode === "a-first" ? IROK_MG68_KEY_MODE.kmeBFirst
        : mode === "b-first" ? IROK_MG68_KEY_MODE.kmeAFirst
          : code;
      const pairs = mode === "off" ? [] : [[slotA, slotB], [slotB, slotA]] as const;
      const writeModes = await this.planKeyModes([[slotA, code], [slotB, partnerCode]]);
      const pairFrames = pairs.map(([slot, partner]) => irokMg68BuildMagWriteSlotU8(IROK_MG68_MAG_SUBOP.kmePair, slot, [partner], false));
      for (const frame of pairFrames) await this.xfer(frame, 25);
      await writeModes();
      for (const [slot, partner] of pairs) await this.confirmMagSlot(IROK_MG68_MAG_SUBOP.kmePair, slot, [partner], "the opposing keys");
    });
  }

  async clearAdvancedKey(slot: number, defaultHid: number): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      const profile = await this.readActiveProfile();
      const writeModes = await this.planKeyModes([[slot, IROK_MG68_KEY_MODE.normal]]);
      const factoryHid = IROK_MG68_KEYS.find((key) => key.slot === slot)?.hid || defaultHid;
      const entries: Mg68Entry[] = [[0, 0, defaultHid, 0], [0, 0, factoryHid, 0], [0, 0, factoryHid, 0]];
      const keyFrames = entries.map((entry, layer) => irokMg68BuildKeymapWriteSlot(slot, entry, layer, layer === 2, profile));
      await this.writeKeymapLayers(slot, entries, keyFrames, profile);
      await writeModes();
    });
  }

  async readMacro(slot: number): Promise<IrokMg68Macro> {
    return this.serialized(async () => {
      await this.requireMg68();
      const pages: Uint8Array[] = [];
      for (let page = 0; page < 4; page += 1) {
        pages.push(await this.xfer(irokMg68BuildMacroReadPage(slot, page)));
      }
      return irokMg68DecodeMacro(pages);
    });
  }

  async writeMacro(slot: number, steps: readonly IrokMg68MacroStep[], repeatMode: 0 | 1 | 2 = 0, repeatCount = 1): Promise<IrokMg68Macro> {
    return this.serialized(async () => {
      await this.requireMg68();
      const chunks = irokMg68BuildMacroWriteChunks(slot, steps, repeatMode, repeatCount);
      for (let i = 0; i < chunks.length; i += 1) {
        await this.xfer(chunks[i]!, i === chunks.length - 1 ? 200 : 25);
      }
      const pages: Uint8Array[] = [];
      for (let page = 0; page < 4; page += 1) {
        pages.push(await this.xfer(irokMg68BuildMacroReadPage(slot, page)));
      }
      const stored = irokMg68DecodeMacro(pages);
      const sameSteps = stored.steps.length === steps.length && stored.steps.every(({ hid, press, delayMs }, index) => {
        const step = steps[index]!;
        return hid === step.hid && press === step.press && delayMs === step.delayMs;
      });
      if (!sameSteps || stored.repeatCount !== (repeatMode === 1 ? repeatCount : 1)) throw this.notConfirmed("the macro");
      return stored;
    });
  }

  async startCalibration(): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      await this.xfer(irokMg68BuildCalibrationToggle(true), 100);
    });
  }

  async endCalibration(): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      await this.xfer(irokMg68BuildCalibrationToggle(false), 150);
    });
  }

  async factoryReset(): Promise<void> {
    return this.serialized(async () => {
      await this.requireMg68();
      await this.xfer(irokMg68BuildFactoryReset(), 2000);
    });
  }
}

export { IROK_MG68_COMMAND };

/** @deprecated Use AttackSharkR82HEKeyboardHidClient. */
export { AttackSharkR82HEKeyboardHidClient as Ry5088KeyboardHidClient };


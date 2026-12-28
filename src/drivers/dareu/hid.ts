import type { KeyboardStatus } from "../keyboard-types.ts";
import {
  DAREU_CMD_CLASS,
  DAREU_DATA_INDEX,
  DAREU_DEV_CMD,
  DAREU_EK75_BACKLIGHT_EFFECT_IDS,
  DAREU_EK75_KEYS,
  DAREU_EK75_PRO_DONGLE_PID,
  DAREU_EK75_PRO_USB_PID,
  DAREU_GET_CMD,
  DAREU_KEY_CMD,
  DAREU_LED_CMD,
  DAREU_LIGHT_EFFECTS,
  DAREU_MACRO_CMD,
  DAREU_POLLING_MAP,
  DAREU_POWER_CMD,
  DAREU_PROFILE_CMD,
  DAREU_REPORT_SIZE,
  DAREU_SET_CMD,
  DAREU_TARGET_DONGLE,
  DAREU_TARGET_WIRED,
  DAREU_VENDOR_ID,
  decodeDareuMacroEvents,
  encodeDareuMacroEvents,
  hasDareuConfigCollection,
  normalizeDareuReport,
  parseDareuSerial,
  type DareuKeyBinding,
  type DareuLedRegionState,
  type DareuMacroEvent,
  type DareuMacroInfo,
  type DareuWorkspace,
} from "../../dareu/index.js";

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export interface DareuIdentity {
  brand: "Dareu";
  name: string;
  firmwareVersion: string | null;
  serial: string | null;
  connectionMode: "usb" | "2.4g";
}

/**
 * WebHID / Bridge transport client for the Dareu EK75 PRO.
 *
 * Safety invariants:
 * - Never guesses an active profile when GET active profile fails; writes are refused until verified.
 * - Clears verified active profile on close() and before profile switches.
 * - Never switches a 2.4 GHz dongle (`0x0042`) back to target `0x00`; dongle traffic always uses `0x10`.
 * - Serializes macro multi-step sequences and backs up raw flash bytes before DELETE so rollback is lossless.
 */
export class DareuKeyboardHidClient {
  readonly family = "dareu" as const;
  readonly brand = "Dareu";
  readonly device: HIDDevice;
  readonly isDongle: boolean;
  private readonly targetId: number;
  private activeProfileId: number | null = null;
  private profileEpoch = 0;
  private identityConfirmed = false;
  private lastWorkspace: DareuWorkspace | null = null;
  private txChain: Promise<unknown> = Promise.resolve();
  private macroOpChain: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(device: HIDDevice) {
    this.device = device;
    this.isDongle = device.productId === DAREU_EK75_PRO_DONGLE_PID;
    this.targetId = this.isDongle ? DAREU_TARGET_DONGLE : DAREU_TARGET_WIRED;
  }

  static isSupported(device: HIDDevice): boolean {
    if (device.vendorId !== DAREU_VENDOR_ID) return false;
    if (device.productId !== DAREU_EK75_PRO_USB_PID && device.productId !== DAREU_EK75_PRO_DONGLE_PID) return false;
    return hasDareuConfigCollection(device.collections);
  }

  get name(): string {
    return this.identityConfirmed ? "Dareu EK75 PRO" : (this.device.productName || "Dareu EK75 PRO");
  }

  async open(): Promise<void> {
    this.closed = false;
    if (!this.device.opened) await this.device.open();
  }

  async close(): Promise<void> {
    this.closed = true;
    this.profileEpoch += 1;
    this.activeProfileId = null;
    if (this.device.opened) await this.device.close();
  }

  private requireActiveProfile(): number {
    if (this.activeProfileId === null || this.activeProfileId <= 0) {
      throw new Error("Dareu active profile could not be verified; refusing to access profile settings.");
    }
    return this.activeProfileId;
  }

  private withMacroLock<T>(op: () => Promise<T>): Promise<T> {
    const next = this.macroOpChain.then(op, op);
    this.macroOpChain = next.catch(() => undefined);
    return next;
  }

  private markMacrosStale(): void {
    if (this.lastWorkspace) {
      this.lastWorkspace = { ...this.lastWorkspace, macrosStale: true };
    }
  }

  private transact(
    hdrSize: number,
    cmdClass: number,
    cmd: number,
    profileId = 0,
    payload: readonly number[] = [],
  ): Promise<Uint8Array> {
    const run = () => this.transactUnlocked(hdrSize, cmdClass, cmd, profileId, payload);
    const next = this.txChain.then(run, run);
    this.txChain = next.catch(() => undefined);
    return next;
  }

  private async transactUnlocked(
    hdrSize: number,
    cmdClass: number,
    cmd: number,
    profileId = 0,
    payload: readonly number[] = [],
  ): Promise<Uint8Array> {
    if (this.closed) {
      throw new Error("Dareu HID device was closed.");
    }
    if (!this.device.opened) await this.device.open();
    const pkt = new Uint8Array(DAREU_REPORT_SIZE).fill(0);
    // Always use this.targetId (0x10 on 2.4G dongle, 0x00 on wired USB).
    // Never fall back to target 0x00 on the dongle when the keyboard is asleep or off.
    pkt[DAREU_DATA_INDEX.HDR_STATUS] = this.targetId;
    pkt[DAREU_DATA_INDEX.HDR_SIZE] = hdrSize;
    pkt[DAREU_DATA_INDEX.HDR_CLASS] = cmdClass;
    pkt[DAREU_DATA_INDEX.HDR_COMMAND] = cmd;
    pkt[DAREU_DATA_INDEX.HDR_PROFILE] = profileId;
    for (let i = 0; i < payload.length && DAREU_DATA_INDEX.PAYLOAD_BASE + i < DAREU_REPORT_SIZE; i++) {
      pkt[DAREU_DATA_INDEX.PAYLOAD_BASE + i] = payload[i]! & 0xff;
    }

    await this.device.sendFeatureReport(0, pkt);
    const pollDelay = this.isDongle ? 15 : 4;
    const maxAttempts = this.isDongle ? 45 : 35;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (this.closed) {
        throw new Error("Dareu HID device was closed.");
      }
      await wait(pollDelay);
      const view = await this.device.receiveFeatureReport(0);
      const rx = normalizeDareuReport(view);
      const status = rx[DAREU_DATA_INDEX.HDR_STATUS] ?? 0;
      const rxClass = rx[DAREU_DATA_INDEX.HDR_CLASS] ?? 0;
      const rxCmd = rx[DAREU_DATA_INDEX.HDR_COMMAND] ?? 0;
      if (status === 0x01) continue; // busy
      if (status === 0x02 && rxClass === cmdClass && rxCmd === cmd) {
        return rx;
      }
      if (status !== 0 && rxClass === cmdClass && rxCmd === cmd) {
        throw new Error(`Dareu HID error status 0x${status.toString(16)} for cmd 0x${cmdClass.toString(16)}/0x${cmd.toString(16)}.`);
      }
    }
    throw new Error(`Dareu HID command 0x${cmdClass.toString(16)}/0x${cmd.toString(16)} timed out.`);
  }

  async readIdentity(): Promise<DareuIdentity> {
    const fwRaw = await this.transact(0, DAREU_CMD_CLASS.DEVICE, DAREU_DEV_CMD.FW_VER | DAREU_GET_CMD);
    const fw = `v${fwRaw[DAREU_DATA_INDEX.PAYLOAD_BASE] ?? 0}.${fwRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] ?? 0}.${fwRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 2] ?? 0}`;
    const snRaw = await this.transact(0, DAREU_CMD_CLASS.DEVICE, DAREU_DEV_CMD.SN | DAREU_GET_CMD).catch(() => null);
    this.identityConfirmed = true;
    return {
      brand: "Dareu",
      name: "Dareu EK75 PRO",
      firmwareVersion: fw,
      serial: snRaw ? parseDareuSerial(snRaw) : null,
      connectionMode: this.isDongle ? "2.4g" : "usb",
    };
  }

  async readStatus(): Promise<KeyboardStatus> {
    const identity = await this.readIdentity();
    const ws = await this.readWorkspace();
    const bat = ws.battery;
    const batteryPercent = bat
      ? Math.max(0, Math.min(100, Math.round(bat.maxLevel > 0 ? (bat.level / bat.maxLevel) * 100 : bat.level)))
      : null;
    const batteryState: KeyboardStatus["batteryState"] = !bat
      ? "Unknown"
      : bat.status === 2
        ? "Charging"
        : bat.status === 3
          ? "Full"
          : "Discharging";
    const mainRegion = ws.regions.find((r) => r.regionId === 1) ?? null;
    return {
      brand: "Dareu",
      name: identity.name,
      ui: {
        family: "dareu",
        settingsReady: true,
        defaultDisplayName: identity.name,
      },
      connectionType: this.isDongle ? "Wireless" : "Wired",
      connectionDetail: this.isDongle ? "2.4 GHz receiver · 0x000C" : "USB · 0x000C feature reports",
      firmware: identity.firmwareVersion ? [identity.firmwareVersion] : [],
      firmwareVersion: identity.firmwareVersion,
      layout: "75% (83-key)",
      serial: identity.serial,
      activeProfile: ws.profileId >= 1 && ws.profileId <= 3 ? ws.profileId - 1 : null,
      profileCount: 3,
      profileNames: ["Profile 1", "Profile 2", "Profile 3"],
      batteryPercent,
      batteryState,
      brightness: mainRegion
        ? { value: Math.round((mainRegion.brightness / 255) * 100), min: 0, max: 100 }
        : null,
      lightingEffects: mainRegion
        ? mainRegion.effectList.map((id) => ({
            id: String(id),
            label: DAREU_LIGHT_EFFECTS.find((e) => e.id === id)?.name ?? `Effect ${id}`,
          }))
        : DAREU_LIGHT_EFFECTS.map(({ id, name }) => ({ id: String(id), label: name })),
      lightingEffect: mainRegion ? String(mainRegion.effect) : null,
    };
  }

  private async readActiveProfile(): Promise<number> {
    const epoch = ++this.profileEpoch;
    this.activeProfileId = null;
    const profRaw = await this.transact(0, DAREU_CMD_CLASS.PROFILE, DAREU_PROFILE_CMD.ACTIVE | DAREU_GET_CMD);
    const id = profRaw[DAREU_DATA_INDEX.HDR_PROFILE] ?? 0;
    if (id <= 0) {
      throw new Error("Dareu keyboard returned an invalid active profile ID.");
    }
    if (epoch !== this.profileEpoch || this.closed) {
      throw new Error("Dareu active profile read was invalidated.");
    }
    this.activeProfileId = id;
    return id;
  }

  async readPolling(): Promise<{ currentHz: number | null; supportedHz: number[] }> {
    const raw = await this.transact(0, DAREU_CMD_CLASS.DEVICE, DAREU_DEV_CMD.POLLING_PERIOD | DAREU_GET_CMD);
    const period = raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] ?? 0;
    const match = DAREU_POLLING_MAP.find(([p]) => p === period);
    return {
      currentHz: match ? match[1] : null,
      supportedHz: DAREU_POLLING_MAP.map(([, hz]) => hz),
    };
  }

  async setPollingRate(hz: number): Promise<void> {
    const entry = DAREU_POLLING_MAP.find(([, rate]) => rate === hz);
    if (!entry) throw new RangeError(`Unsupported Dareu polling rate: ${hz} Hz.`);
    await this.transact(2, DAREU_CMD_CLASS.DEVICE, DAREU_DEV_CMD.POLLING_PERIOD | DAREU_SET_CMD, 0, [0, entry[0]]);
  }

  async setSleep(enabled: boolean, seconds: number): Promise<void> {
    const profileId = this.requireActiveProfile();
    const sec = Math.max(0, Math.min(65535, Math.round(seconds)));
    await this.transact(3, DAREU_CMD_CLASS.POWER, DAREU_POWER_CMD.TIME_2_SLEEP | DAREU_SET_CMD, profileId, [
      enabled ? 1 : 0,
      (sec >> 8) & 0xff,
      sec & 0xff,
    ]);
  }

  async setActiveProfile(profileId: number): Promise<DareuWorkspace> {
    this.profileEpoch += 1;
    this.activeProfileId = null;
    await this.transact(0, DAREU_CMD_CLASS.PROFILE, DAREU_PROFILE_CMD.ACTIVE | DAREU_SET_CMD, profileId);
    await wait(this.isDongle ? 600 : 150);
    if (this.lastWorkspace) {
      this.lastWorkspace = { ...this.lastWorkspace, keymapLayer0: {}, keymapLayer1: {} };
    }
    return this.readWorkspace();
  }

  async resetProfile(profileId: number): Promise<DareuWorkspace> {
    await this.transact(0, DAREU_CMD_CLASS.PROFILE, DAREU_PROFILE_CMD.RESET | DAREU_SET_CMD, profileId);
    await wait(this.isDongle ? 600 : 200);
    if (this.lastWorkspace) {
      this.lastWorkspace = { ...this.lastWorkspace, keymapLayer0: {}, keymapLayer1: {} };
    }
    return this.readWorkspace();
  }

  async readRegion(regionId: number): Promise<DareuLedRegionState> {
    return this.readRegionForProfile(regionId, this.requireActiveProfile());
  }

  private async readRegionForProfile(regionId: number, profileId: number): Promise<DareuLedRegionState> {
    const attrRaw = await this.transact(1, DAREU_CMD_CLASS.LIGHTING, DAREU_LED_CMD.ATTRIBUTE | DAREU_GET_CMD, 0, [regionId]).catch(() => null);
    const attrIds: number[] = [];
    if (attrRaw) {
      const count = attrRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 5] ?? 0;
      for (let i = 0; i < count && DAREU_DATA_INDEX.PAYLOAD_BASE + 6 + i < attrRaw.length; i++) {
        const id = attrRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 6 + i]!;
        if (id < 13 || id > 18) attrIds.push(id);
      }
    }
    const effRaw = await this.transact(1, DAREU_CMD_CLASS.LIGHTING, DAREU_LED_CMD.EFFECT | DAREU_GET_CMD, profileId, [regionId]);
    const briRaw = await this.transact(2, DAREU_CMD_CLASS.LIGHTING, DAREU_LED_CMD.BRIGHTNESS | DAREU_GET_CMD, profileId, [regionId]);
    const colorCount = effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 4] ?? 0;
    const colorList: [number, number, number][] = [];
    for (let i = 0; i < colorCount && DAREU_DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i + 2 < effRaw.length; i++) {
      colorList.push([
        effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i] ?? 255,
        effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i + 1] ?? 255,
        effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 5 + 3 * i + 2] ?? 255,
      ]);
    }
    return {
      regionId,
      effect: effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] ?? 1,
      flag: effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 2] ?? 0,
      speed: effRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 3] ?? 0,
      color: colorList[0] ?? [255, 255, 255],
      colorList,
      brightness: briRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] ?? 120,
      effectList: attrIds.length
        ? attrIds
        : regionId === 1
          ? [...DAREU_EK75_BACKLIGHT_EFFECT_IDS]
          : DAREU_LIGHT_EFFECTS.map((e) => e.id),
    };
  }

  async writeLightingRegion(
    regionId: number,
    effect: number,
    flag: number,
    speed: number,
    brightness: number,
    colorList: readonly (readonly [number, number, number])[],
  ): Promise<void> {
    if (colorList.length > 17) {
      throw new RangeError(`Dareu lighting supports at most 17 colors per report (got ${colorList.length}).`);
    }
    const profileId = this.requireActiveProfile();
    const payload: number[] = [regionId, effect, flag, speed, colorList.length];
    for (const c of colorList) {
      payload.push(c[0], c[1], c[2]);
    }
    await this.transact(5 + 3 * colorList.length, DAREU_CMD_CLASS.LIGHTING, DAREU_LED_CMD.EFFECT | DAREU_SET_CMD, profileId, payload);
    await this.transact(2, DAREU_CMD_CLASS.LIGHTING, DAREU_LED_CMD.BRIGHTNESS | DAREU_SET_CMD, profileId, [
      regionId,
      brightness,
    ]);
  }

  async readSingleKey(keyId: number, layer: 0 | 1, explicitProfileId?: number): Promise<DareuKeyBinding> {
    const profileId = explicitProfileId ?? this.requireActiveProfile();
    const raw = await this.transact(
      8,
      DAREU_CMD_CLASS.KEY,
      DAREU_KEY_CMD.ASSIGN | DAREU_GET_CMD,
      profileId,
      [keyId, layer, 0, 0, 0, 0, 0, 0],
    );
    return {
      keyId,
      layer,
      functionId: raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 2] ?? 0,
      data: [
        raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 3] ?? 0,
        raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 4] ?? 0,
        raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 5] ?? 0,
        raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 6] ?? 0,
        raw[DAREU_DATA_INDEX.PAYLOAD_BASE + 7] ?? 0,
      ],
    };
  }

  async readKeymap(layer: 0 | 1): Promise<Record<number, DareuKeyBinding>> {
    const profileId = this.requireActiveProfile();
    const map: Record<number, DareuKeyBinding> = {};
    const ids = DAREU_EK75_KEYS.map((k) => k.id);
    const chunkSize = this.isDongle ? 4 : 7;

    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const payload: number[] = [chunk.length];
      for (const keyId of chunk) {
        payload.push(keyId, layer, 0, 0, 0, 0, 0, 0);
      }

      let raw: Uint8Array | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          raw = await this.transact(
            8 * chunk.length + 1,
            DAREU_CMD_CLASS.KEY,
            DAREU_KEY_CMD.BULK_ASSIGN | DAREU_GET_CMD,
            profileId,
            payload,
          );
          break;
        } catch {
          await wait(this.isDongle ? 45 : 15);
        }
      }

      if (raw) {
        for (let j = 0; j < chunk.length; j++) {
          const base = DAREU_DATA_INDEX.PAYLOAD_BASE + 8 * j;
          map[chunk[j]!] = {
            keyId: chunk[j]!,
            layer,
            functionId: raw[base + 3] ?? 0,
            data: [
              raw[base + 4] ?? 0,
              raw[base + 5] ?? 0,
              raw[base + 6] ?? 0,
              raw[base + 7] ?? 0,
              raw[base + 8] ?? 0,
            ],
          };
        }
      } else {
        for (const keyId of chunk) {
          try {
            map[keyId] = await this.readSingleKey(keyId, layer, profileId);
          } catch {
            // Keep missing key unset so caller can distinguish unread from factory default.
          }
        }
      }
    }
    return map;
  }

  async setKeyAssign(
    keyId: number,
    layer: 0 | 1,
    functionId: number,
    data: readonly [number, number, number, number, number],
  ): Promise<void> {
    const profileId = this.requireActiveProfile();
    await this.transact(8, DAREU_CMD_CLASS.KEY, DAREU_KEY_CMD.ASSIGN | DAREU_SET_CMD, profileId, [
      keyId,
      layer,
      functionId,
      data[0],
      data[1],
      data[2],
      data[3],
      data[4],
    ]);
  }

  private async getMultiPacket(
    profileId: number,
    cmdClass: number,
    cmd: number,
    prefix: readonly number[],
    lenBytes: 1 | 2,
  ): Promise<Uint8Array> {
    const query = await this.transact(1, cmdClass, cmd | DAREU_GET_CMD, profileId, prefix);
    const base = DAREU_DATA_INDEX.PAYLOAD_BASE + prefix.length;
    const total =
      lenBytes === 1
        ? (query[base] ?? 0)
        : ((query[base] ?? 0) << 8) | (query[base + 1] ?? 0);
    const out = new Uint8Array(total);
    let offset = 0;
    const blockSize = 48;
    while (offset < total) {
      const len = Math.min(blockSize, total - offset);
      const args = [...prefix, (offset >> 8) & 0xff, offset & 0xff, len];
      const rx = await this.transact(args.length, cmdClass, cmd | DAREU_GET_CMD, profileId, args);
      const dataBase = DAREU_DATA_INDEX.PAYLOAD_BASE + args.length;
      for (let i = 0; i < len && dataBase + i < rx.length; i++) {
        out[offset + i] = rx[dataBase + i]!;
      }
      offset += len;
    }
    return out;
  }

  private async setMultiPacket(
    profileId: number,
    cmdClass: number,
    cmd: number,
    prefix: readonly number[],
    data: Uint8Array,
    lenBytes: 1 | 2,
  ): Promise<void> {
    const header =
      lenBytes === 1
        ? [...prefix, data.length & 0xff]
        : [...prefix, (data.length >> 8) & 0xff, data.length & 0xff];
    await this.transact(header.length, cmdClass, cmd | DAREU_SET_CMD, profileId, header);
    let offset = 0;
    const blockSize = 48;
    while (offset < data.length) {
      const len = Math.min(blockSize, data.length - offset);
      const chunk = data.subarray(offset, offset + len);
      const payload = [...prefix, (offset >> 8) & 0xff, offset & 0xff, len, ...chunk];
      await this.transact(payload.length, cmdClass, cmd | DAREU_SET_CMD, profileId, payload);
      offset += len;
    }
  }

  private async readMacrosUnlocked(): Promise<DareuMacroInfo[]> {
    const idRaw = await this.transact(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.ID_LIST | DAREU_GET_CMD);
    const count = idRaw[DAREU_DATA_INDEX.PAYLOAD_BASE] ?? 0;
    const list: DareuMacroInfo[] = [];
    const decoder = new TextDecoder();
    for (let i = 0; i < count && DAREU_DATA_INDEX.PAYLOAD_BASE + 1 + i < idRaw.length; i++) {
      const id = idRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1 + i]!;
      if (id === 0) continue;
      let name = `Macro ${id}`;
      let nameKnown = false;
      try {
        const nameBytes = await this.getMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.NAME, [id], 1);
        const decoded = decoder.decode(nameBytes).replace(/\0+$/, "").trim();
        if (decoded) {
          name = decoded;
          nameKnown = true;
        }
      } catch {
        // Keep fallback name if firmware does not return name bytes.
      }
      const memBytes = await this.getMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.MEMORY, [id], 2);
      list.push({
        id,
        name,
        nameKnown,
        sizeBytes: memBytes.length,
        events: decodeDareuMacroEvents(memBytes),
      });
    }
    if (this.lastWorkspace) {
      this.lastWorkspace = { ...this.lastWorkspace, macros: list, macrosStale: false };
    }
    return list;
  }

  async readMacros(): Promise<DareuMacroInfo[]> {
    return this.withMacroLock(() => this.readMacrosUnlocked());
  }

  async createMacro(id: number, name: string): Promise<DareuMacroInfo[]> {
    const macroId = Math.max(1, Math.min(255, Math.round(id)));
    const encoded = new TextEncoder().encode(name.trim() || `Macro ${macroId}`);
    if (encoded.length > 255) {
      throw new RangeError(`Dareu macro name too long (${encoded.length} UTF-8 bytes; max 255).`);
    }
    return this.withMacroLock(async () => {
      this.markMacrosStale();
      await this.transact(3, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.CREATE | DAREU_SET_CMD, 0, [macroId, 0x01, 0x00]);
      if (encoded.length > 0) {
        await this.setMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.NAME, [macroId], encoded, 1);
      }
      return this.readMacrosUnlocked();
    });
  }

  async renameMacro(id: number, name: string): Promise<DareuMacroInfo[]> {
    const cleanName = name.trim() || `Macro ${id}`;
    const encoded = new TextEncoder().encode(cleanName);
    if (encoded.length > 255) {
      throw new RangeError(`Dareu macro name too long (${encoded.length} UTF-8 bytes; max 255).`);
    }
    return this.withMacroLock(async () => {
      this.markMacrosStale();
      await this.setMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.NAME, [id], encoded, 1);
      const macros = await this.readMacrosUnlocked();
      const patched = macros.map((m) => (m.id === id ? { ...m, name: cleanName, nameKnown: true } : m));
      if (this.lastWorkspace) {
        this.lastWorkspace = { ...this.lastWorkspace, macros: patched, macrosStale: false };
      }
      return patched;
    });
  }

  /**
   * Saves macro event data to onboard flash. Captures raw device bytes and name
   * directly from the keyboard before DELETE so partial-write rollback is lossless.
   */
  async saveMacroData(id: number, events: readonly DareuMacroEvent[]): Promise<DareuMacroInfo[]> {
    const encoded = encodeDareuMacroEvents(events);
    if (encoded.length > 0xffff) {
      throw new RangeError(`Dareu macro payload too large (${encoded.length} bytes; max 65535).`);
    }

    return this.withMacroLock(async () => {
      const idRaw = await this.transact(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.ID_LIST | DAREU_GET_CMD);
      const count = idRaw[DAREU_DATA_INDEX.PAYLOAD_BASE] ?? 0;
      let existsOnDevice = false;
      for (let i = 0; i < count && DAREU_DATA_INDEX.PAYLOAD_BASE + 1 + i < idRaw.length; i++) {
        if (idRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1 + i] === id) {
          existsOnDevice = true;
          break;
        }
      }

      let backupBytes: Uint8Array | null = null;
      let backupNameBytes: Uint8Array | null = null;
      if (existsOnDevice) {
        backupBytes = await this.getMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.MEMORY, [id], 2);
        try {
          const rawName = await this.getMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.NAME, [id], 1);
          if (rawName.length > 0) backupNameBytes = rawName;
        } catch {
          // Leave backupNameBytes null if firmware does not return name bytes.
        }
      }

      this.markMacrosStale();
      const allocLen = Math.max(encoded.length, 1);
      await this.transact(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.DELETE | DAREU_SET_CMD, 0, [id]).catch(() => undefined);
      try {
        await this.transact(3, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.CREATE | DAREU_SET_CMD, 0, [
          id,
          (allocLen >> 8) & 0xff,
          allocLen & 0xff,
        ]);
        if (backupNameBytes && backupNameBytes.length > 0) {
          await this.setMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.NAME, [id], backupNameBytes, 1);
        }
        if (encoded.length > 0) {
          await this.setMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.MEMORY, [id], encoded, 2);
        }
      } catch (err) {
        if (backupBytes !== null) {
          try {
            const restoreLen = Math.max(backupBytes.length, 1);
            await this.transact(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.DELETE | DAREU_SET_CMD, 0, [id]).catch(() => undefined);
            await this.transact(3, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.CREATE | DAREU_SET_CMD, 0, [
              id,
              (restoreLen >> 8) & 0xff,
              restoreLen & 0xff,
            ]);
            if (backupNameBytes && backupNameBytes.length > 0) {
              try {
                await this.setMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.NAME, [id], backupNameBytes, 1);
              } catch {
                // Still restore macro events even if restoring the name fails; keep macrosStale = true.
              }
            }
            if (backupBytes.length > 0) {
              await this.setMultiPacket(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.MEMORY, [id], backupBytes, 2);
            }
          } catch {
            // Keep macrosStale = true
          }
        }
        throw err;
      }

      return this.readMacrosUnlocked();
    });
  }

  async deleteMacro(id: number): Promise<DareuMacroInfo[]> {
    return this.withMacroLock(async () => {
      this.markMacrosStale();
      await this.transact(0, DAREU_CMD_CLASS.MACRO, DAREU_MACRO_CMD.DELETE | DAREU_SET_CMD, 0, [id]);
      return this.readMacrosUnlocked();
    });
  }

  async readWorkspace(): Promise<DareuWorkspace> {
    const profileId = await this.readActiveProfile();
    const polling = await this.readPolling().catch(() => ({ currentHz: null, supportedHz: [] }));
    const modeRaw = await this.transact(2, DAREU_CMD_CLASS.KEY, DAREU_KEY_CMD.WIN_LOCK_MAC_STATUS | DAREU_GET_CMD, profileId).catch(() => null);
    const winMacMode: 0 | 1 | null = modeRaw ? (modeRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] === 1 ? 1 : 0) : null;
    const batRaw = await this.transact(3, DAREU_CMD_CLASS.POWER, DAREU_POWER_CMD.BAT_STATUS | DAREU_GET_CMD).catch(() => null);
    const sleepRaw = await this.transact(3, DAREU_CMD_CLASS.POWER, DAREU_POWER_CMD.TIME_2_SLEEP | DAREU_GET_CMD, profileId).catch(() => null);
    const r1 = await this.readRegionForProfile(1, profileId).catch(() => null);
    const r4 = await this.readRegionForProfile(4, profileId).catch(() => null);

    const regions: DareuLedRegionState[] = [];
    if (r1) regions.push(r1);
    if (r4) regions.push(r4);

    const ws: DareuWorkspace = {
      profileId,
      pollingRateHz: polling.currentHz,
      winMacMode,
      connectionMode: this.isDongle ? "2.4g" : "usb",
      battery: batRaw
        ? {
            status: batRaw[DAREU_DATA_INDEX.PAYLOAD_BASE] ?? 0,
            level: batRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] ?? 0,
            maxLevel: batRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 2] ?? 100,
            critical: batRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 3] ?? 0,
          }
        : null,
      sleep: sleepRaw
        ? {
            enabled: (sleepRaw[DAREU_DATA_INDEX.PAYLOAD_BASE] ?? 0) !== 0,
            seconds: ((sleepRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 1] ?? 0) << 8) | (sleepRaw[DAREU_DATA_INDEX.PAYLOAD_BASE + 2] ?? 0),
          }
        : null,
      regions,
      keymapLayer0: this.lastWorkspace?.profileId === profileId ? this.lastWorkspace.keymapLayer0 : {},
      keymapLayer1: this.lastWorkspace?.profileId === profileId ? this.lastWorkspace.keymapLayer1 : {},
      macros: this.lastWorkspace?.macros ?? [],
      macrosStale: this.lastWorkspace?.macrosStale,
    };
    this.lastWorkspace = ws;
    return ws;
  }
}

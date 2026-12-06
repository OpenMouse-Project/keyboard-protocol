import { matchesM484BackupIdentity, parseM484SettingsBackup, type M484SettingsBackup } from "./backup.ts";
import {
  decodeM484AntiShake, decodeM484Capabilities, decodeM484FnMask, decodeM484KeySettings, decodeM484Lighting,
  decodeM484LightingModes, decodeM484PollingRate, decodeM484TravelLimits, decodeM484TravelSample, isM484WritableTriggerMode, m484TriggerRanges,
  M484_TRIGGER_MODE, type M484Capabilities, type M484KeySettings,
} from "./configuration.ts";
import { decodeM484IdentityPage, type M484Identity } from "./identity.ts";
import { M484_MATRIX_COLUMNS, m484MatrixAddress } from "./matrix.ts";
import { canWriteM484Configuration, identifyM484Model, m484WritablePollingRates, type M484Model } from "./models.ts";
import { encodeM484Request, M484_COMMAND, M484_MAGNETIC, M484_REPORT_ID } from "./packets.ts";
import {
  decodeM484MagneticAck, encodeM484KeyWrite, encodeM484LightingWrite, m484LightingWriteRegister,
  planM484LightingRestore, planM484LightingUpdate, sameM484Register, type M484KeyPatch, type M484LightingPatch,
} from "./writes.ts";

import { encodeM484ManagedKeymap, parseM484ManagedKeymap, validateM484ManagedTravel, validateM484ManagedFn, hasM484ManagedRapidSwitch, type M484ManagedKeymap } from "./managed-keymap.ts";
import { uploadM484ManagedReports } from "./managed-upload.ts";
import { decodeM484RawHallRow, type M484RawHallRow } from "./raw-hall.ts";
import { decodeM484CalibrationReport, m484CalibrationRequest, type M484CalibrationReport } from "./calibration.ts";

export interface M484ReportTransport {
  sendReport(reportId: number, payload: Uint8Array<ArrayBuffer>): Promise<void>;
  onInputReport(listener: (reportId: number, payload: Uint8Array) => void): () => void;
}

export interface M484Identification {
  identity: M484Identity;
  model: M484Model;
}

type Decoded<T extends (...args: never[]) => unknown> = NonNullable<ReturnType<T>>;
export type M484TravelSample = Decoded<typeof decodeM484TravelSample>;

export interface M484Configuration {
  capabilities: Decoded<typeof decodeM484Capabilities>;
  lighting: Decoded<typeof decodeM484Lighting>;
  lightingModes: Decoded<typeof decodeM484LightingModes>;
  sideLighting: { state: Decoded<typeof decodeM484Lighting>; modes: Decoded<typeof decodeM484LightingModes> } | null;
  fnMask: readonly number[];
  travelLimits: Decoded<typeof decodeM484TravelLimits>;
  pollingRateHz: number | null;
  keys: readonly (M484KeySettings & { index: number })[];
}

function sameKeySettings(a: M484KeySettings, b: M484KeySettings): boolean {
  return a.mode === b.mode && a.actuationSteps === b.actuationSteps
    && a.secondaryActuationSteps === b.secondaryActuationSteps
    && a.rapidPressSteps === b.rapidPressSteps && a.rapidReleaseSteps === b.rapidReleaseSteps;
}

/** Serialized exchange on the M484 vendor interface. One session per open handle. */
export class M484Session {
  private queue: Promise<unknown> = Promise.resolve();
  private cancelTransaction?: (error: Error) => void;
  private identification?: M484Identification;
  private failed = false;
  private stopMonitoring?: () => void;

  constructor(private readonly transport: M484ReportTransport, private readonly timeoutMs = 1000) {}

  get faulted(): boolean { return this.failed; }

  close(): void {
    this.failed = true;
    this.stopMonitoring?.();
    this.cancelTransaction?.(new Error("M484 session closed."));
  }

  private serialized<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private request<T>(prefix: readonly number[], decode: (frame: Uint8Array) => T | undefined, cleanup?: boolean): Promise<T>;
  private request(prefix: readonly number[], decode?: undefined, cleanup?: boolean): Promise<void>;
  private async request<T>(prefix: readonly number[], decode?: (frame: Uint8Array) => T | undefined, cleanup = false): Promise<T | void> {
    if (this.failed && !cleanup) throw new Error("Reconnect the keyboard before reading M484 reports.");
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = decode ? new Promise<T>(resolve => {
        stop = this.transport.onInputReport((reportId, frame) => {
          if (reportId !== M484_REPORT_ID) return;
          const result = decode(frame);
          if (result !== undefined) resolve(result);
        });
      }) : Promise.resolve();
      const deadline = new Promise<never>((_, reject) => {
        this.cancelTransaction = reject;
        timer = setTimeout(() => reject(new Error(
          `M484 timed out waiting for ${prefix.map(byte => byte.toString(16).padStart(2, "0")).join(" ")}.`
        )), this.timeoutMs);
      });
      const send = Promise.resolve().then(() => {
        if (this.failed && !cleanup) throw new Error("M484 session closed.");
        return this.transport.sendReport(M484_REPORT_ID, encodeM484Request(prefix));
      });
      const [result] = await Promise.race([Promise.all([reply, send]), deadline]);
      return result;
    } catch (error) {
      // Replies have no transaction ID. In particular, a late 0x21/05 could
      // be mistaken for the next key's reply because it has no matrix address.
      this.failed = true;
      throw error;
    } finally {
      clearTimeout(timer);
      stop?.();
      this.cancelTransaction = undefined;
    }
  }

  private async identifyDevice(): Promise<M484Identification> {
    if (this.failed) throw new Error("Reconnect the keyboard before reading M484 reports.");
    if (this.identification) return this.identification;

    let fields: Omit<M484Identity, "build"> | undefined;
    let build: string | undefined;
    const identity = await this.request([M484_COMMAND.identity], frame => {
      const part = decodeM484IdentityPage(frame);
      if (part?.page === 0) fields = part.fields;
      if (part?.page === 1) build = part.build;
      if (fields && build) return { ...fields, build };
    });
    const model = identifyM484Model(identity);
    if (!model) {
      this.failed = true;
      throw new Error(`Unsupported M484 keyboard product: ${identity.product}.`);
    }
    return this.identification = { identity, model };
  }

  identify(): Promise<M484Identification> {
    return this.serialized(() => this.identifyDevice());
  }

  private async writableModel(): Promise<M484Model> {
    const { identity, model } = await this.identifyDevice();
    if (!canWriteM484Configuration(identity)) {
      throw new Error("M484 writes require the verified firmware.");
    }
    return model;
  }

  private readKey(index: number): Promise<M484KeySettings> {
    const { row, column } = m484MatrixAddress(index);
    return this.request([M484_COMMAND.magnetic, 0, 0, 0, 0x18, M484_MAGNETIC.keySettings, row, column], decodeM484KeySettings);
  }

  private async readTravelLimits(capabilities: M484Capabilities) {
    return this.request(
      [M484_COMMAND.magnetic, 0, 0, 0, 0x18, M484_MAGNETIC.travelLimits],
      frame => decodeM484TravelLimits(frame, capabilities.highPrecision),
    );
  }

  private prepareKeyUpdate(current: M484KeySettings, update: M484KeyPatch, limits: M484Configuration["travelLimits"]): M484KeySettings {
    if (!isM484WritableTriggerMode(current.mode)) throw new Error("This M484 trigger mode is read-only.");
    const { actuationSteps, rapidTrigger, rapidLinked, rapidPressSteps, rapidReleaseSteps } = update;
    if (actuationSteps !== undefined && current.actuationSteps !== current.secondaryActuationSteps) {
      throw new Error("The keyboard reports two distinct actuation fields.");
    }
    let mode = current.mode;
    if (rapidTrigger === false) mode = M484_TRIGGER_MODE.off;
    if (rapidTrigger === true && mode === M484_TRIGGER_MODE.off) mode = M484_TRIGGER_MODE.independent;
    if (mode === M484_TRIGGER_MODE.off && (rapidLinked !== undefined || rapidPressSteps !== undefined || rapidReleaseSteps !== undefined)) {
      throw new RangeError("Enable rapid trigger before changing its mode or thresholds.");
    }
    if (rapidLinked !== undefined) mode = rapidLinked ? M484_TRIGGER_MODE.linked : M484_TRIGGER_MODE.independent;
    const inRange = (value: number | undefined, min: number, max: number) => value === undefined
      || (Number.isInteger(value) && value >= min && value <= max);
    const ranges = m484TriggerRanges(limits);
    if (!inRange(actuationSteps, ranges.actuationMin, ranges.actuationMax)
      || !inRange(rapidPressSteps, ranges.rapidMin, ranges.rapidMax)
      || !inRange(rapidReleaseSteps, ranges.rapidMin, ranges.rapidMax)) {
      throw new RangeError("M484 thresholds are outside the device's travel range.");
    }
    const linked = mode === M484_TRIGGER_MODE.linked;
    if (linked && rapidPressSteps !== undefined && rapidReleaseSteps !== undefined && rapidPressSteps !== rapidReleaseSteps) {
      throw new RangeError("Linked M484 rapid trigger requires equal thresholds.");
    }
    if (linked && current.mode === mode && rapidPressSteps === undefined && rapidReleaseSteps === undefined
      && current.rapidPressSteps !== current.rapidReleaseSteps) {
      throw new Error("The keyboard reports two distinct linked thresholds.");
    }
    const shared = rapidPressSteps ?? rapidReleaseSteps ?? current.rapidPressSteps;
    if (linked && !inRange(shared, ranges.rapidMin, ranges.rapidMax)) {
      throw new RangeError("M484 thresholds are outside the device's travel range.");
    }
    return {
      mode,
      actuationSteps: actuationSteps ?? current.actuationSteps,
      secondaryActuationSteps: actuationSteps ?? current.secondaryActuationSteps,
      rapidPressSteps: linked ? shared : rapidPressSteps ?? current.rapidPressSteps,
      rapidReleaseSteps: linked ? shared : rapidReleaseSteps ?? current.rapidReleaseSteps,
    };
  }

  updateKeySettings(index: number, patch: M484KeyPatch): Promise<M484KeySettings> {
    return this.updateKeysSettings([index], patch).then(([settings]) => {
      const { index: _, ...fields } = settings!;
      return fields;
    });
  }

  private async writeKey(index: number, expected: M484KeySettings): Promise<void> {
    await this.request(encodeM484KeyWrite(index, expected), decodeM484MagneticAck);
    if (!sameKeySettings(expected, await this.readKey(index))) {
      throw new Error(`M484 key ${index} did not confirm the requested settings.`);
    }
  }

  /** Preflight the selection, then apply the patch to each key's own complete record. */
  updateKeysSettings(indices: readonly number[], patch: M484KeyPatch): Promise<readonly (M484KeySettings & { index: number })[]> {
    const targets = [...new Set(indices)];
    const update = { ...patch };
    return this.serialized(async () => {
      const model = await this.writableModel();
      if (!targets.length || targets.some(index => !model.layout.keys.some(key => key.index === index && key.shape === "key"))) {
        throw new RangeError("Choose positions with M484 magnetic key settings.");
      }
      const capabilities = await this.request([M484_COMMAND.status], decodeM484Capabilities);
      const limits = await this.readTravelLimits(capabilities);
      const plans = [];
      for (const index of targets) {
        const current = await this.readKey(index);
        const expected = this.prepareKeyUpdate(current, update, limits);
        plans.push({ index, expected, changed: !sameKeySettings(expected, current) });
      }
      const results = [];
      for (const { index, expected, changed } of plans) {
        if (changed) await this.writeKey(index, expected);
        results.push({ ...expected, index });
      }
      return results;
    });
  }

  setLightingBrightness(brightness: number): Promise<Decoded<typeof decodeM484Lighting>> {
    return this.updateLighting({ brightness });
  }

  private readLighting() {
    return this.request([M484_COMMAND.lighting, 1], decodeM484Lighting);
  }

  private async writeLighting(register: readonly number[]) {
    await this.request(encodeM484LightingWrite(register));
    await new Promise(resolve => setTimeout(resolve, 100));
    return this.readLighting();
  }

  /** Read, patch only physically verified fields, and confirm the complete main lighting register. */
  updateLighting(patch: M484LightingPatch): Promise<Decoded<typeof decodeM484Lighting>> {
    const update = {
      ...patch,
      ...(patch.foreground ? { foreground: { ...patch.foreground } } : {}),
      ...(patch.background ? { background: { ...patch.background } } : {}),
    };
    return this.serialized(async () => {
      const { identity } = await this.identifyDevice();
      if (!canWriteM484Configuration(identity)) throw new Error("M484 writes require the verified firmware.");
      const modes = await this.request([M484_COMMAND.lightingModes], decodeM484LightingModes);
      const current = await this.readLighting();
      const { request, expected } = planM484LightingUpdate(identity, current.raw, modes, update);
      if (sameM484Register(current.raw, expected)) return current;
      const confirmed = await this.writeLighting(request);
      if (sameM484Register(confirmed.raw, expected)) return confirmed;
      if (!sameM484Register(confirmed.raw, current.raw)) {
        try {
          const restored = await this.writeLighting(m484LightingWriteRegister(current.raw));
          if (!sameM484Register(restored.raw, current.raw)) throw new Error("Restored register differs from the original.");
        } catch (error) {
          this.failed = true;
          throw new Error("M484 lighting did not confirm the edit or verify restoration.", { cause: error });
        }
        throw new Error("M484 lighting did not confirm the requested register. Original lighting restored.");
      }
      throw new Error("M484 lighting did not confirm the requested register.");
    });
  }

  private readPollingRate() {
    return this.request([M484_COMMAND.magnetic, 0, 0, 0, 1, M484_MAGNETIC.pollingRate], decodeM484PollingRate);
  }

  private async writePollingRate(hz: number): Promise<number> {
    await this.request([M484_COMMAND.magnetic, 0, 0, 0, 0, M484_MAGNETIC.pollingRate, 1, hz / 1000]);
    await new Promise(resolve => setTimeout(resolve, 100));
    const confirmed = await this.readPollingRate();
    if (confirmed !== hz) throw new Error("M484 polling rate did not confirm the requested value.");
    return confirmed;
  }

  /** Apply a physically verified rate code and read it back from the keyboard. */
  setPollingRate(hz: number): Promise<number> {
    return this.serialized(async () => {
      const { identity } = await this.identifyDevice();
      const supported = m484WritablePollingRates(identity);
      if (!supported.includes(hz)) throw new RangeError("The M484 polling rate has not been verified for this firmware.");
      const current = await this.readPollingRate();
      if (current === hz) return current;
      if (!supported.includes(current)) throw new Error("The current polling rate cannot be restored by this driver.");
      return this.writePollingRate(hz);
    });
  }

  private readAntiShakeNow(): Promise<number> {
    return this.request([M484_COMMAND.magnetic, 0, 0, 0, 0x18, M484_MAGNETIC.antiShake, 0], decodeM484AntiShake);
  }

  /** Read the global sensor stability setting on the verified K721WRB firmware. */
  readAntiShake(): Promise<number> {
    return this.serialized(async () => {
      await this.writableModel();
      return this.readAntiShakeNow();
    });
  }

  /** Write a hardware-verified register value; confirm readback and preserve other settings. */
  setAntiShake(value: number): Promise<number> {
    if (!Number.isInteger(value) || value < 0 || value > 7) {
      return Promise.reject(new RangeError("M484 anti-shake requires an integer from 0 to 7."));
    }
    return this.serialized(async () => {
      await this.writableModel();
      const original = await this.readAntiShakeNow();
      if (original > 7) throw new Error("The current M484 anti-shake value cannot be restored.");
      if (original === value) return original;
      const before = await this.readConfigurationNow();
      const write = async (target: number) => {
        await this.request([M484_COMMAND.magnetic, 0, 0, 0, 0x18, M484_MAGNETIC.antiShake, 1, target]);
        await new Promise(resolve => setTimeout(resolve, 100));
        return this.readAntiShakeNow();
      };
      try {
        const confirmed = await write(value);
        if (confirmed === value && JSON.stringify(await this.readConfigurationNow()) === JSON.stringify(before)) {
          return confirmed;
        }
        if (confirmed !== original && await write(original) !== original) throw new Error("Anti-shake restoration did not match.");
        if (JSON.stringify(await this.readConfigurationNow()) !== JSON.stringify(before)) throw new Error("Readable settings changed.");
      } catch (error) {
        this.failed = true;
        throw new Error("M484 anti-shake write or restoration could not be verified. Reconnect and check the settings.", { cause: error });
      }
      throw new Error("M484 anti-shake change not confirmed. Original settings were verified.");
    });
  }

  /** Native all-key calibration. Original coefficients cannot be read or restored.
   * Keep the progress observer installed before start and until a terminal reply.
   */
  calibrateAll(authorization: "experimental-all-key-calibration", signal: AbortSignal,
    listener: (report: M484CalibrationReport) => void): Promise<"finished" | "stopped" | "failed"> {
    if (authorization !== "experimental-all-key-calibration") return Promise.reject(new Error("Explicit M484 calibration authorization required."));
    return this.serialized(async () => {
      if (signal.aborted) return "stopped";
      await this.writableModel();
      if (signal.aborted) return "stopped";
      let resolveTerminal!: (report: Exclude<M484CalibrationReport, { kind: "progress" }>) => void;
      const terminal = new Promise<Exclude<M484CalibrationReport, { kind: "progress" }>>(resolve => { resolveTerminal = resolve; });
      let result: Exclude<M484CalibrationReport, { kind: "progress" }> | undefined;
      let cancel!: () => void;
      const cancelled = new Promise<void>(resolve => { cancel = resolve; });
      this.stopMonitoring = cancel;
      signal.addEventListener("abort", cancel, { once: true });
      const detach = this.transport.onInputReport((id, frame) => {
        if (id !== M484_REPORT_ID || result) return;
        const report = decodeM484CalibrationReport(frame);
        if (!report) return;
        if (report.kind !== "progress") { result = report; resolveTerminal(report); }
        listener(report);
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      let startAttempted = false;
      let stopAttempted = false;
      const stopAndConfirm = async () => {
        stopAttempted = true;
        await this.request(m484CalibrationRequest(true), undefined, true);
        return Promise.race([terminal, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("M484 calibration stop was not confirmed.")), this.timeoutMs);
        })]);
      };
      try {
        if (signal.aborted) return "stopped";
        startAttempted = true;
        await this.request(m484CalibrationRequest(false));
        // A bounded user operation, not a per-report deadline: the firmware
        // may be silent while waiting for the user to press the next key.
        const deadline = new Promise<void>(resolve => { timer = setTimeout(resolve, 300_000); });
        await Promise.race([terminal, cancelled, deadline]);
        clearTimeout(timer);
        if (result) return result.kind === "finished" ? "finished" : "failed";
        const ended = await stopAndConfirm();
        return ended.kind === "finished" ? "stopped" : "failed";
      } catch (error) {
        // An interrupted calibration may have changed coefficients. Do not
        // automatically retry or advertise a successful rollback.
        clearTimeout(timer);
        if (startAttempted && !stopAttempted && !result) {
          await stopAndConfirm().catch(() => undefined);
        }
        this.failed = true;
        throw new Error("M484 calibration state is uncertain. Reconnect and verify keyboard behavior.", { cause: error });
      } finally {
        clearTimeout(timer);
        detach();
        signal.removeEventListener("abort", cancel);
        this.stopMonitoring = undefined;
      }
    });
  }

  /** Monitor selected positions until aborted. Wait for this call before releasing the transport. */
  monitorTravel(indices: number | readonly number[], signal: AbortSignal, listener: (sample: M484TravelSample) => void): Promise<void> {
    const targets = new Set(typeof indices === "number" ? [indices] : indices);
    return this.serialized(async () => {
      if (signal.aborted) return;
      const model = await this.writableModel();
      if (!targets.size || [...targets].some(index => !model.layout.keys.some(key => key.index === index && key.shape === "key"))) {
        throw new RangeError("Choose positions with M484 analog travel.");
      }
      if (signal.aborted) return;
      const mask = Array<number>(M484_MATRIX_COLUMNS).fill(0);
      for (const index of targets) {
        const { row, column } = m484MatrixAddress(index);
        mask[column] = (mask[column] ?? 0) | 1 << row;
      }
      const header = [M484_COMMAND.magnetic, 0, 0, 0, 0x18];
      let detach: (() => void) | undefined;
      const stopped = new Promise<void>(resolve => { this.stopMonitoring = resolve; });
      const stop = this.stopMonitoring!;
      signal.addEventListener("abort", stop, { once: true });
      try {
        await this.request([...header, M484_MAGNETIC.startTravel, ...mask], decodeM484MagneticAck);
        if (!signal.aborted && !this.failed) {
          detach = this.transport.onInputReport((reportId, frame) => {
            if (reportId !== M484_REPORT_ID) return;
            const sample = decodeM484TravelSample(frame);
            if (sample && targets.has(sample.index)) listener(sample);
          });
          await stopped;
        }
      } finally {
        detach?.();
        signal.removeEventListener("abort", stop);
        this.stopMonitoring = undefined;
        // An arm acknowledgement can be lost after the device starts streaming.
        await this.request([...header, M484_MAGNETIC.stopTravel], decodeM484MagneticAck, true);
      }
    });
  }

  /** Volatile raw sensor diagnostic; exclusive and limited to the verified identity. */
  monitorRawHall(signal: AbortSignal, listener: (row: M484RawHallRow) => void): Promise<void> {
    return this.serialized(async () => {
      if (signal.aborted) return;
      await this.writableModel();
      if (signal.aborted) return;
      const header = [M484_COMMAND.rawHall, 0, 0, 0, 1];
      let resolveFirst!: () => void;
      const first = new Promise<void>(resolve => { resolveFirst = resolve; });
      const stopped = new Promise<void>(resolve => { this.stopMonitoring = resolve; });
      const stop = this.stopMonitoring!;
      let startupTimer: ReturnType<typeof setTimeout> | undefined;
      let rows = 0;
      let capturing = true;
      let attempted = false;
      const detach = this.transport.onInputReport((reportId, frame) => {
        if (reportId !== M484_REPORT_ID) return;
        const row = decodeM484RawHallRow(frame);
        if (!row) return;
        rows++;
        resolveFirst();
        if (capturing && !signal.aborted) listener(row);
      });
      signal.addEventListener("abort", stop, { once: true });
      try {
        if (signal.aborted || this.failed) return;
        attempted = true;
        await this.request([...header, 1]);
        const timeout = new Promise<never>((_, reject) => {
          startupTimer = setTimeout(() => reject(new Error("No M484 raw Hall reports received.")), 2000);
        });
        await Promise.race([first, stopped, timeout]);
        clearTimeout(startupTimer);
        await stopped;
      } finally {
        capturing = false;
        clearTimeout(startupTimer);
        try {
          if (attempted) {
            // There is no acknowledgement. Allow in-flight reports to drain,
            // then check a quiet window before allowing another operation.
            await this.request([...header, 0], undefined, true);
            await new Promise(resolve => setTimeout(resolve, 250));
            const drained = rows;
            await new Promise(resolve => setTimeout(resolve, 250));
            if (rows !== drained) {
              this.failed = true;
              throw new Error("M484 raw Hall stream did not stop. Reconnect the keyboard.");
            }
          }
        } finally {
          detach();
          signal.removeEventListener("abort", stop);
          this.stopMonitoring = undefined;
        }
      }
    });
  }

  /** Explicit whole-image replacement. Transport success is not keymap readback. */
  async applyManagedKeymap(input: M484ManagedKeymap, authorization: "replace-both-maps-and-banks" | "replace-with-experimental-rapid-switch") {
    if (authorization !== "replace-both-maps-and-banks" && authorization !== "replace-with-experimental-rapid-switch") throw new Error("Explicit M484 replacement authorization required.");
    // Copy/validate before queuing so edits cannot race a waiting operation.
    const image = parseM484ManagedKeymap(input, input.identity);
    if (hasM484ManagedRapidSwitch(image) && authorization !== "replace-with-experimental-rapid-switch") {
      throw new Error("Experimental Rapid Switch requires explicit authorization.");
    }
    return this.serialized(async () => {
      const { identity } = await this.identifyDevice();
      const frames = encodeM484ManagedKeymap(image, identity);
      const before = await this.readConfigurationNow();
      const limits = before.travelLimits;
      if (hasM484ManagedRapidSwitch(image) && !before.capabilities.advertisedRs) {
        throw new Error("Rapid Switch is not advertised by this M484 firmware.");
      }
      validateM484ManagedFn(image, before.fnMask);
      validateM484ManagedTravel(image, (limits.minimumReportedSteps ?? 1) * limits.stepMm, limits.maximumSteps * limits.stepMm);
      const antiShake = await this.readAntiShakeNow();
      try {
        const receipt = await uploadM484ManagedReports(this.transport, frames, frame => this.request([...frame]));
        const configuration = await this.readConfigurationNow();
        if (JSON.stringify(before) !== JSON.stringify(configuration) || antiShake !== await this.readAntiShakeNow()) {
          throw new Error("Readable M484 settings changed during the keymap upload.");
        }
        return { configuration, receipt, verification: "submitted-not-readback" as const };
      } catch (error) {
        // Unknown partial state: no blind replay or automatic rollback.
        this.failed = true;
        throw new Error("M484 keymap upload could not be confirmed. Reconnect and use a known managed recovery image or Fn+Esc.", { cause: error });
      }
    });
  }

  /** Restore supported settings as a single operation and check every write. */
  async restoreSettings(input: M484SettingsBackup): Promise<M484Configuration> {
    const backup = parseM484SettingsBackup(input);
    return this.serialized(async () => {
      const { identity } = await this.identifyDevice();
      if (!canWriteM484Configuration(identity) || !matchesM484BackupIdentity(backup, identity)) {
        throw new Error("The backup requires the same M484 board, firmware and build.");
      }
      const before = await this.readConfigurationNow();
      const keys = new Map(backup.keys.map(key => [key.index, key]));
      if (keys.size !== before.keys.length || before.keys.some(key => !keys.has(key.index))) {
        throw new Error("The backup key layout differs from the keyboard.");
      }
      type Step = { apply: () => Promise<unknown>; rollback: () => Promise<unknown> };
      const steps: Step[] = [];
      for (const original of before.keys) {
        const target = keys.get(original.index)!;
        if (sameKeySettings(original, target)) continue;
        const forward = this.planKeyRestore(original, target, before.travelLimits);
        const reverse = this.planKeyRestore(target, original, before.travelLimits);
        const write = async (records: readonly M484KeySettings[]) => {
          for (const record of records) await this.writeKey(original.index, record);
        };
        steps.push({ apply: () => write(forward), rollback: () => write(reverse) });
      }
      if (!sameM484Register(before.lighting.raw, backup.lighting)) {
        const forward = planM484LightingRestore(identity, before.lighting.raw, backup.lighting, before.lightingModes);
        const reverse = planM484LightingRestore(identity, backup.lighting, before.lighting.raw, before.lightingModes);
        const write = async (plans: typeof forward) => {
          for (const { request, expected } of plans) {
            if (!sameM484Register((await this.writeLighting(request)).raw, expected)) {
              throw new Error("M484 lighting did not confirm the requested register.");
            }
          }
        };
        steps.push({ apply: () => write(forward), rollback: () => write(reverse) });
      }
      if (before.pollingRateHz !== backup.pollingRateHz) {
        const current = before.pollingRateHz;
        const target = backup.pollingRateHz;
        const rates = m484WritablePollingRates(identity);
        if (current === null || target === null || !rates.includes(current) || !rates.includes(target)) {
          throw new Error("The backup polling rate cannot be restored by verified writes.");
        }
        steps.push({ apply: () => this.writePollingRate(target), rollback: () => this.writePollingRate(current) });
      }
      if (steps.length === 0) return before;

      const attempted: Step[] = [];
      try {
        for (const step of steps) {
          attempted.push(step);
          await step.apply();
        }
        const after = await this.readConfigurationNow();
        const expected = { ...before, lighting: after.lighting, pollingRateHz: backup.pollingRateHz, keys: after.keys };
        if (!sameM484Register(after.lighting.raw, backup.lighting) || JSON.stringify(after) !== JSON.stringify(expected)
          || after.keys.length !== keys.size || after.keys.some(key => {
            const target = keys.get(key.index);
            return !target || !sameKeySettings(key, target);
          })) {
          throw new Error("The keyboard did not confirm the restored configuration.");
        }
        return after;
      } catch (error) {
        let restored = !this.faulted;
        for (const step of attempted.reverse()) {
          if (this.faulted) break;
          try { await step.rollback(); } catch { restored = false; }
        }
        if (restored) {
          try {
            restored = JSON.stringify(await this.readConfigurationNow()) === JSON.stringify(before);
          } catch { restored = false; }
        }
        if (!restored) this.failed = true;
        throw new Error(restored ? "Restore failed. The original settings were verified."
          : "Restore failed and the original settings could not be verified.", { cause: error });
      }
    });
  }

  private planKeyRestore(from: M484KeySettings, to: M484KeySettings, limits: M484Configuration["travelLimits"]): readonly M484KeySettings[] {
    if (!isM484WritableTriggerMode(to.mode)) throw new Error("The backup contains a read-only M484 trigger mode.");
    if (to.mode === M484_TRIGGER_MODE.off
      && (from.rapidPressSteps !== to.rapidPressSteps || from.rapidReleaseSteps !== to.rapidReleaseSteps)) {
      // Edit the saved thresholds while rapid trigger is active, then disable it.
      const active = { ...to, mode: M484_TRIGGER_MODE.independent };
      return [...this.planKeyRestore(from, active, limits), ...this.planKeyRestore(active, to, limits)];
    }
    const patch: M484KeyPatch = {};
    if (from.mode !== to.mode) {
      patch.rapidTrigger = to.mode !== M484_TRIGGER_MODE.off;
      if (patch.rapidTrigger) patch.rapidLinked = to.mode === M484_TRIGGER_MODE.linked;
    }
    if (from.actuationSteps !== to.actuationSteps) patch.actuationSteps = to.actuationSteps;
    if (from.rapidPressSteps !== to.rapidPressSteps) patch.rapidPressSteps = to.rapidPressSteps;
    if (from.rapidReleaseSteps !== to.rapidReleaseSteps) patch.rapidReleaseSteps = to.rapidReleaseSteps;
    if (!sameKeySettings(this.prepareKeyUpdate(from, patch, limits), to)) {
      throw new Error("A backup key record cannot be reproduced by verified edits.");
    }
    return [to];
  }

  readConfiguration(): Promise<M484Configuration> {
    return this.serialized(() => this.readConfigurationNow());
  }

  private async readConfigurationNow(): Promise<M484Configuration> {
    const { model, identity } = await this.identifyDevice();
    const capabilities = await this.request([M484_COMMAND.status], decodeM484Capabilities);
    const fnMask = await this.request([M484_COMMAND.fnMask], decodeM484FnMask);
    const lightingModes = await this.request([M484_COMMAND.lightingModes], decodeM484LightingModes);
    const sideModes = await this.request([M484_COMMAND.sideLightingModes], frame => decodeM484LightingModes(frame, true));
    const lighting = await this.readLighting();
    const sideLighting = sideModes.effects.length ? {
      modes: sideModes,
      state: await this.request([M484_COMMAND.sideLighting, 1], frame => decodeM484Lighting(frame, true)),
    } : null;
    const travelLimits = await this.readTravelLimits(capabilities);
    const keys = [];
    for (const { index, shape } of model.layout.keys) {
      const settings = await this.readKey(index);
      // The vendor requests the knob slot too. It returns a stub trigger
      // record, while the knob has no supported magnetic controls.
      if (shape === "key") keys.push({ index, ...settings });
    }
    // This catalogued firmware answers the query even with the legacy
    // polling capability bit clear. Other firmware still follows the flag.
    const pollingRateHz = capabilities.pollingRate || canWriteM484Configuration(identity)
      ? await this.readPollingRate() : null;
    return { capabilities, fnMask, lightingModes, lighting, sideLighting, travelLimits, keys, pollingRateHz };
  }
}

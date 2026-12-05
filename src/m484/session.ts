import {
  decodeM484Capabilities, decodeM484FnMask, decodeM484KeySettings, decodeM484Lighting,
  decodeM484LightingModes, decodeM484PollingRate, decodeM484TravelLimits, decodeM484TravelSample, isM484WritableTriggerMode, m484TriggerRanges,
  M484_TRIGGER_MODE, type M484Capabilities, type M484KeySettings,
} from "./configuration.ts";
import { decodeM484IdentityPage, type M484Identity } from "./identity.ts";
import { M484_MATRIX_COLUMNS, m484MatrixAddress } from "./matrix.ts";
import { canWriteM484Configuration, identifyM484Model, m484WritableLighting, m484WritablePollingRates, type M484Model } from "./models.ts";
import { encodeM484Request, M484_COMMAND, M484_MAGNETIC, M484_REPORT_ID } from "./packets.ts";
import {
  decodeM484MagneticAck, encodeM484KeyWrite, encodeM484LightingWrite, patchM484LightingRegister, type M484KeyPatch, type M484LightingPatch,
} from "./writes.ts";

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
  private request(prefix: readonly number[]): Promise<void>;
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
        if (changed) {
          await this.request(encodeM484KeyWrite(index, expected), decodeM484MagneticAck);
          const confirmed = await this.readKey(index);
          if (!sameKeySettings(expected, confirmed)) throw new Error(`M484 key ${index} did not confirm the requested settings.`);
        }
        results.push({ ...expected, index });
      }
      return results;
    });
  }

  setLightingBrightness(brightness: number): Promise<Decoded<typeof decodeM484Lighting>> {
    return this.updateLighting({ brightness });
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
      const readLighting = () => this.request([M484_COMMAND.lighting, 1], decodeM484Lighting);
      const current = await readLighting();
      const verified = m484WritableLighting(identity, current.effect);
      const expected = patchM484LightingRegister(current.raw, modes, update, verified.fields, verified.effects);
      const matches = (actual: readonly number[], register: readonly number[]) => actual.length === register.length
        && actual.every((value, index) => value === register[index]);
      if (matches(current.raw, expected)) return current;
      const writeRegister = async (register: readonly number[]) => {
        await this.request(encodeM484LightingWrite(register));
        await new Promise(resolve => setTimeout(resolve, 100));
        return readLighting();
      };
      const confirmed = await writeRegister(expected);
      if (matches(confirmed.raw, expected)) return confirmed;
      if (!matches(confirmed.raw, current.raw)) {
        try {
          const restored = await writeRegister(current.raw);
          if (!matches(restored.raw, current.raw)) throw new Error("Restored register differs from the original.");
        } catch (error) {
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

  /** Apply a physically verified rate code and read it back from the keyboard. */
  setPollingRate(hz: number): Promise<number> {
    return this.serialized(async () => {
      const { identity } = await this.identifyDevice();
      const supported = m484WritablePollingRates(identity);
      if (!supported.includes(hz)) throw new RangeError("The M484 polling rate has not been verified for this firmware.");
      const current = await this.readPollingRate();
      if (current === hz) return current;
      if (!supported.includes(current)) throw new Error("The current polling rate cannot be restored by this driver.");
      await this.request([M484_COMMAND.magnetic, 0, 0, 0, 0, M484_MAGNETIC.pollingRate, 1, hz / 1000]);
      await new Promise(resolve => setTimeout(resolve, 100));
      const confirmed = await this.readPollingRate();
      if (confirmed !== hz) throw new Error("M484 polling rate did not confirm the requested value.");
      return confirmed;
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

  readConfiguration(): Promise<M484Configuration> {
    return this.serialized(async () => {
      const { model, identity } = await this.identifyDevice();
      const capabilities = await this.request([M484_COMMAND.status], decodeM484Capabilities);
      const fnMask = await this.request([M484_COMMAND.fnMask], decodeM484FnMask);
      const lightingModes = await this.request([M484_COMMAND.lightingModes], decodeM484LightingModes);
      const sideModes = await this.request([M484_COMMAND.sideLightingModes], frame => decodeM484LightingModes(frame, true));
      const lighting = await this.request([M484_COMMAND.lighting, 1], decodeM484Lighting);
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
    });
  }
}

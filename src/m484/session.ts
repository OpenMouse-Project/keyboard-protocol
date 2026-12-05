import {
  decodeM484Capabilities, decodeM484FnMask, decodeM484KeySettings, decodeM484Lighting,
  decodeM484LightingModes, decodeM484PollingRate, decodeM484TravelLimits, type M484KeySettings,
} from "./configuration.ts";
import { decodeM484IdentityPage, type M484Identity } from "./identity.ts";
import { m484MatrixAddress } from "./matrix.ts";
import { identifyM484Model, type M484Model } from "./models.ts";
import { encodeM484Request, M484_COMMAND, M484_MAGNETIC, M484_REPORT_ID } from "./packets.ts";

export interface M484ReportTransport {
  sendReport(reportId: number, payload: Uint8Array<ArrayBuffer>): Promise<void>;
  onInputReport(listener: (reportId: number, payload: Uint8Array) => void): () => void;
}

export interface M484Identification {
  identity: M484Identity;
  model: M484Model;
}

type Decoded<T extends (...args: never[]) => unknown> = NonNullable<ReturnType<T>>;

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

/** Serialized, read-only exchange on the M484 vendor interface. One session per open handle. */
export class M484Session {
  private queue: Promise<unknown> = Promise.resolve();
  private cancelTransaction?: (error: Error) => void;
  private identification?: M484Identification;
  private failed = false;

  constructor(private readonly transport: M484ReportTransport, private readonly timeoutMs = 1000) {}

  get faulted(): boolean { return this.failed; }

  close(): void {
    this.failed = true;
    this.cancelTransaction?.(new Error("M484 session closed."));
  }

  private serialized<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async request<T>(prefix: readonly number[], decode: (frame: Uint8Array) => T | undefined): Promise<T> {
    if (this.failed) throw new Error("Reconnect the keyboard before reading M484 reports.");
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = new Promise<T>(resolve => {
        stop = this.transport.onInputReport((reportId, frame) => {
          if (reportId !== M484_REPORT_ID) return;
          const result = decode(frame);
          if (result !== undefined) resolve(result);
        });
      });
      const deadline = new Promise<never>((_, reject) => {
        this.cancelTransaction = reject;
        timer = setTimeout(() => reject(new Error(
          `M484 timed out waiting for ${prefix.map(byte => byte.toString(16).padStart(2, "0")).join(" ")}.`
        )), this.timeoutMs);
      });
      const send = Promise.resolve().then(() => {
        if (this.failed) throw new Error("M484 session closed.");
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

  readConfiguration(): Promise<M484Configuration> {
    return this.serialized(async () => {
      const { model } = await this.identifyDevice();
      const capabilities = await this.request([M484_COMMAND.status], decodeM484Capabilities);
      const fnMask = await this.request([M484_COMMAND.fnMask], decodeM484FnMask);
      const lightingModes = await this.request([M484_COMMAND.lightingModes], decodeM484LightingModes);
      const sideModes = await this.request([M484_COMMAND.sideLightingModes], frame => decodeM484LightingModes(frame, true));
      const lighting = await this.request([M484_COMMAND.lighting, 1], decodeM484Lighting);
      const sideLighting = sideModes.effects.length ? {
        modes: sideModes,
        state: await this.request([M484_COMMAND.sideLighting, 1], frame => decodeM484Lighting(frame, true)),
      } : null;
      const travelLimits = await this.request(
        [M484_COMMAND.magnetic, 0, 0, 0, 0x18, M484_MAGNETIC.travelLimits],
        frame => decodeM484TravelLimits(frame, capabilities.highPrecision),
      );
      const keys = [];
      for (const { index, shape } of model.layout.keys) {
        const { row, column } = m484MatrixAddress(index);
        const settings = await this.request(
          [M484_COMMAND.magnetic, 0, 0, 0, 0x18, M484_MAGNETIC.keySettings, row, column], decodeM484KeySettings,
        );
        // The vendor requests the knob slot too. It returns a stub trigger
        // record, while the knob has no supported magnetic controls.
        if (shape === "key") keys.push({ index, ...settings });
      }
      const pollingRateHz = capabilities.pollingRate
        ? await this.request([M484_COMMAND.magnetic, 0, 0, 0, 1, M484_MAGNETIC.pollingRate], decodeM484PollingRate)
        : null;
      return { capabilities, fnMask, lightingModes, lighting, sideLighting, travelLimits, keys, pollingRateHz };
    });
  }
}

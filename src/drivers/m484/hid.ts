import {
  M484_PAYLOAD_SIZE, M484_REPORT_ID, M484_USB_PRODUCT_ID, M484_USAGE, M484_USAGE_PAGE, M484_VENDOR_ID,
  canWriteM484Configuration, M484Session, type M484Configuration, type M484Identification, type M484KeyPatch,
  type M484LightingPatch, type M484SettingsBackup, type M484TravelSample, type M484ManagedKeymap, type M484CalibrationReport,
} from "../../m484/index.ts";
import type { KeyboardStatus } from "../keyboard-types.ts";

function hasM484Report(reports: readonly HIDReportInfo[]): boolean {
  return reports.some(report => report.reportId === M484_REPORT_ID
    && report.items?.reduce((bits, item) => bits + item.reportSize * item.reportCount, 0) === M484_PAYLOAD_SIZE * 8);
}

function hasConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(collection => (
    collection.usagePage === M484_USAGE_PAGE && collection.usage === M484_USAGE
    && hasM484Report(collection.inputReports) && hasM484Report(collection.outputReports)
  ) || hasConfigCollection(collection.children ?? []));
}

export class M484HidClient {
  private readonly session: M484Session;
  private opening?: Promise<void>;
  private closing?: Promise<void>;
  private travel?: { abort: AbortController; finished: Promise<void> };

  constructor(readonly device: HIDDevice) {
    this.session = new M484Session({
      sendReport: (reportId, payload) => device.sendReport(reportId, payload),
      onInputReport: listener => {
        const handle = (event: HIDInputReportEvent) => {
          if (event.device !== device) return;
          const { buffer, byteOffset, byteLength } = event.data;
          listener(event.reportId, new Uint8Array(buffer, byteOffset, byteLength));
        };
        device.addEventListener("inputreport", handle);
        return () => device.removeEventListener("inputreport", handle);
      },
    });
  }

  /** Descriptor-level candidate. Only the identity exchange selects a model. */
  static isCandidate(device: HIDDevice): boolean {
    return device.vendorId === M484_VENDOR_ID && device.productId === M484_USB_PRODUCT_ID
      && hasConfigCollection(device.collections);
  }

  get faulted(): boolean { return this.session.faulted; }

  private async openHandle(): Promise<void> {
    if (!M484HidClient.isCandidate(this.device)) throw new Error("M484 configuration collection is unavailable.");
    if (!this.device.opened) await this.device.open();
  }

  private async identify(): Promise<M484Identification> {
    if (this.faulted || this.closing) throw new Error("Reconnect the keyboard before opening an M484 session.");
    const opening = this.opening ??= this.openHandle();
    try {
      await opening;
      return await this.session.identify();
    } catch (error) {
      await this.close().catch(() => undefined);
      throw error;
    }
  }

  async open(): Promise<void> { await this.identify(); }

  close(): Promise<void> {
    if (this.closing) return this.closing;
    const travel = this.travel;
    if (travel) travel.abort.abort();
    else this.session.close();
    return this.closing = (async () => {
      await travel?.finished.catch(() => undefined);
      this.session.close();
      await this.opening?.catch(() => undefined);
      if (this.device.opened && this.opening) await this.device.close();
    })();
  }

  async readIdentity(): Promise<M484Identification> { return this.identify(); }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    await this.identify();
    try {
      return await operation();
    } catch (error) {
      if (this.faulted) await this.close().catch(() => undefined);
      throw error;
    }
  }

  readConfiguration(): Promise<M484Configuration> {
    return this.run(() => this.session.readConfiguration());
  }

  applyManagedKeymap(image: M484ManagedKeymap, authorization: "replace-both-maps-and-banks" | "replace-with-experimental-rapid-switch") {
    return this.run(() => this.session.applyManagedKeymap(image, authorization));
  }

  restoreSettings(backup: M484SettingsBackup): Promise<M484Configuration> {
    return this.run(() => this.session.restoreSettings(backup));
  }

  updateKeysSettings(indices: readonly number[], patch: M484KeyPatch) {
    return this.run(() => this.session.updateKeysSettings(indices, patch));
  }

  probeDeadZones(authorization: "experimental-dead-zone-query") {
    return this.run(() => this.session.probeDeadZones(authorization));
  }

  readAntiShake(): Promise<number> {
    return this.run(() => this.session.readAntiShake());
  }

  setAntiShake(value: number, authorization: "experimental-anti-shake"): Promise<number> {
    return this.run(() => this.session.setAntiShake(value, authorization));
  }

  setPollingRate(hz: number) {
    return this.run(() => this.session.setPollingRate(hz));
  }

  updateKeySettings(index: number, patch: M484KeyPatch) {
    return this.run(() => this.session.updateKeySettings(index, patch));
  }

  updateLighting(patch: M484LightingPatch) {
    return this.run(() => this.session.updateLighting(patch));
  }

  setLightingBrightness(brightness: number) {
    return this.run(() => this.session.setLightingBrightness(brightness));
  }

  async calibrateAll(authorization: "experimental-all-key-calibration", signal: AbortSignal,
    listener: (report: M484CalibrationReport) => void) {
    if (this.travel) throw new Error("An M484 streaming operation is already running.");
    await this.identify();
    if (this.closing || signal.aborted) return "stopped" as const;
    if (this.travel) throw new Error("An M484 streaming operation is already running.");
    const abort = new AbortController();
    const result = this.session.calibrateAll(authorization, AbortSignal.any([signal, abort.signal]), listener);
    const finished = result.then(() => undefined);
    // close() waits for the stop handshake before releasing the handle.
    this.travel = { abort, finished };
    void finished.catch(() => undefined);
    try { return await result; }
    catch (error) {
      this.travel = undefined;
      if (this.faulted) await this.close().catch(() => undefined);
      throw error;
    } finally { this.travel = undefined; }
  }

  async monitorTravel(indices: number | readonly number[], signal: AbortSignal, listener: (sample: M484TravelSample) => void): Promise<void> {
    if (this.travel) throw new Error("An M484 travel monitor is already running.");
    await this.identify();
    if (this.closing || signal.aborted) return;
    if (this.travel) throw new Error("An M484 travel monitor is already running.");
    const abort = new AbortController();
    const finished = this.session.monitorTravel(indices, AbortSignal.any([signal, abort.signal]), listener);
    this.travel = { abort, finished };
    try {
      await finished;
    } catch (error) {
      this.travel = undefined;
      if (this.faulted) await this.close().catch(() => undefined);
      throw error;
    } finally {
      this.travel = undefined;
    }
  }

  async readStatus(): Promise<KeyboardStatus> {
    const { identity, model } = await this.readIdentity();
    const configuration = await this.readConfiguration();
    return {
      brand: "Redragon", name: model.name, connectionType: "Wired", connectionDetail: "USB",
      firmware: [identity.firmware, identity.build], firmwareVersion: identity.firmware, serial: null, layout: "ANSI",
      activeProfile: null, profileCount: null, profileNames: [], ui: { family: "m484" },
      m484: { identity, model, configuration, writable: canWriteM484Configuration(identity) },
    };
  }
}

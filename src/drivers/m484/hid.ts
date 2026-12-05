import {
  M484_PAYLOAD_SIZE, M484_REPORT_ID, M484_USB_PRODUCT_ID, M484_USAGE, M484_USAGE_PAGE, M484_VENDOR_ID,
  M484Session, type M484Configuration, type M484Identification,
} from "../../m484/index.ts";
import type { KeyboardStatus } from "../keyboard-types.ts";

function hasM484Report(reports: readonly HIDReportInfo[]): boolean {
  return reports.some(report => report.reportId === M484_REPORT_ID
    && report.items.reduce((bits, item) => bits + item.reportSize * item.reportCount, 0) === M484_PAYLOAD_SIZE * 8);
}

function hasConfigCollection(collections: readonly HIDCollectionInfo[]): boolean {
  return collections.some(collection => (
    collection.usagePage === M484_USAGE_PAGE && collection.usage === M484_USAGE
    && hasM484Report(collection.inputReports) && hasM484Report(collection.outputReports)
  ) || hasConfigCollection(collection.children));
}

export class M484HidClient {
  private readonly session: M484Session;
  private opening?: Promise<void>;
  private closing?: Promise<void>;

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
    if (this.faulted) throw new Error("Reconnect the keyboard before opening an M484 session.");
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
    this.session.close();
    return this.closing ??= (async () => {
      await this.opening?.catch(() => undefined);
      if (this.device.opened && this.opening) await this.device.close();
    })();
  }

  async readIdentity(): Promise<M484Identification> { return this.identify(); }

  async readConfiguration(): Promise<M484Configuration> {
    await this.identify();
    try {
      return await this.session.readConfiguration();
    } catch (error) {
      await this.close().catch(() => undefined);
      throw error;
    }
  }

  async readStatus(): Promise<KeyboardStatus> {
    const { identity, model } = await this.readIdentity();
    const configuration = await this.readConfiguration();
    return {
      brand: "Redragon", name: model.name, connectionType: "Wired", connectionDetail: "USB",
      firmware: [identity.firmware, identity.build], firmwareVersion: identity.firmware, serial: null, layout: "ANSI",
      activeProfile: null, profileCount: null, profileNames: [], ui: { family: "m484" },
      m484: { identity, model, configuration },
    };
  }
}

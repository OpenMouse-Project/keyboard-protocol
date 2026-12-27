import { m484LightingEffectControls } from "./configuration.ts";
import type { M484LightingPatch } from "./writes.ts";
import type { M484Identity } from "./identity.ts";
import { K721WRB_ROTARY_ACTIONS, REDRAGON_K721WRB_LAYOUT, type M484RotaryAction } from "./layout.ts";
import { WRAITH_W75_LAYOUT } from "./layout-wraith-w75.ts";

/** A feature verified on a model's catalogued build. A backup holds per-key
 * settings, polling and the lighting register, so `restore` may be listed only
 * together with `keySettings`, `lighting` and `pollingRate`. */
export type M484Capability = "keySettings" | "lighting" | "pollingRate" | "antiShake"
  | "travel" | "rawHall" | "calibration" | "restore" | "keymap";

export const M484_MODELS = Object.freeze([Object.freeze({
  name: "Redragon K721WRB",
  brand: "Redragon",
  databaseName: "M82",
  oem: "fengrun_redragon",
  board: "M484",
  hardwareCode: "22",
  deviceClass: "KB",
  makerCode: "FR",
  product: "7272USZAXNHJHERGB",
  writeFirmware: "V1_13_00",
  writeBuild: "Aug 19 2024 13:42:28",
  verifiedPollingRates: Object.freeze([1000, 2000, 4000, 8000] as const),
  // Every vendor control for these effects passed the V1_13_00 hardware batch.
  verifiedLightingEffects: Object.freeze([0, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 14, 15, 16] as const),
  capabilities: Object.freeze(["keySettings", "lighting", "pollingRate", "antiShake",
    "travel", "rawHall", "calibration", "restore", "keymap"] as const satisfies readonly M484Capability[]),
  layout: REDRAGON_K721WRB_LAYOUT,
  rotaryActions: K721WRB_ROTARY_ACTIONS,
  /** Deepest reading of a full press on test hardware, if measured. DKS points
   * deeper than this may never fire, although travel limits report more. */
  measuredFullPressMm: null,
  /** Shortcut that restores factory typing after a bad upload, if known:
   * held for holdSeconds (0: a press), and whether it resets settings too.
   * The K721WRB's comes from the upstream recovery text. */
  keymapReset: Object.freeze({ shortcut: "Fn+Esc", holdSeconds: 0, resetsSettings: false } as const) as M484KeymapReset | null,
} as const), Object.freeze({
  name: "Wraith W75 V1",
  brand: "Wraith",
  // Not in the Redragon web database; the vendor's own app names the product GM081XHERGB.
  databaseName: null,
  oem: null,
  board: "M484",
  hardwareCode: "22",
  deviceClass: "KB",
  makerCode: "ML",
  product: "GM081XHERGB",
  writeFirmware: "V1.13.12",
  writeBuild: "Apr  9 2025 14:22:32",
  // Each list holds only what passed a write trial on this build (docs/wraith-w75-support.md).
  verifiedPollingRates: Object.freeze([1000, 2000, 4000, 8000] as const),
  verifiedLightingEffects: Object.freeze([0, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 14, 15, 16] as const),
  capabilities: Object.freeze(["keySettings", "lighting", "pollingRate", "antiShake", "travel", "rawHall", "restore", "keymap"] as const satisfies readonly M484Capability[]),
  layout: WRAITH_W75_LAYOUT,
  // The knob is a fixed volume control: no keymap records.
  rotaryActions: Object.freeze([] as const satisfies readonly M484RotaryAction[]),
  // Home, 0 and F1 read 3.2-3.3 mm fully pressed, with keycaps and bare, of the 4.0 mm reported.
  measuredFullPressMm: 3.2,
  // From the user manual; tested: restores the keymap, Fn layer, macros,
  // lighting, polling and anti-shake, and keeps per-key travel settings.
  keymapReset: Object.freeze({ shortcut: "Fn+Space", holdSeconds: 3, resetsSettings: true } as const) as M484KeymapReset | null,
} as const)] as const);

/** A keyboard shortcut that restores factory typing. */
export interface M484KeymapReset {
  readonly shortcut: string;
  /** Seconds to hold the shortcut; 0 for a press. */
  readonly holdSeconds: number;
  /** Whether it also resets lighting, polling and anti-shake. */
  readonly resetsSettings: boolean;
}

export type M484Model = (typeof M484_MODELS)[number];

export function identifyM484Model(identity: M484Identity): M484Model | undefined {
  return M484_MODELS.find(model => model.board === identity.board
    && model.hardwareCode === identity.hardwareCode && model.product === identity.product
    && model.deviceClass === identity.deviceClass && model.makerCode === identity.makerCode);
}


function isWritableBuild(model: M484Model, identity: M484Identity): boolean {
  return model.writeFirmware === identity.firmware && model.writeBuild === identity.build;
}

/** The exact firmware build recorded for this model. Reads its writes depend on are known to work. */
export function isM484CataloguedBuild(identity: M484Identity): boolean {
  const model = identifyM484Model(identity);
  return !!model && isWritableBuild(model, identity);
}

/** Only an exact catalogued build, and only features verified on that model, may be used. */
export function canUseM484(identity: M484Identity, capability: M484Capability): boolean {
  const model = identifyM484Model(identity);
  return !!model && isWritableBuild(model, identity)
    && (model.capabilities as readonly M484Capability[]).includes(capability);
}

/** The verified features this exact build may use; empty for an uncatalogued build. */
export function m484UsableCapabilities(identity: M484Identity): readonly M484Capability[] {
  const model = identifyM484Model(identity);
  return model && isWritableBuild(model, identity) ? model.capabilities : [];
}

/** Per-key Hall settings may be written. Kept for existing callers. */
export function canWriteM484Configuration(identity: M484Identity): boolean {
  return canUseM484(identity, "keySettings");
}


export function m484WritablePollingRates(identity: M484Identity): readonly number[] {
  const model = identifyM484Model(identity);
  return model && canUseM484(identity, "pollingRate") ? model.verifiedPollingRates : [];
}


export function m484WritableLighting(identity: M484Identity, effect?: number): {
  fields: readonly (keyof M484LightingPatch)[];
  effects: readonly number[];
} {
  const model = identifyM484Model(identity);
  if (!model || !canUseM484(identity, "lighting")) return { fields: [], effects: [] };
  const effects: readonly number[] = model.verifiedLightingEffects;
  const fields: (keyof M484LightingPatch)[] = ["effect"];
  if (effect !== undefined && effects.includes(effect)) {
    const { speed, directions, multicolor, foreground, background } = m484LightingEffectControls(effect);
    fields.push("enabled", "brightness");
    if (speed) fields.push("speed");
    if (directions.length) fields.push("direction");
    if (multicolor) fields.push("multicolor");
    if (foreground) fields.push("foreground");
    if (background) fields.push("background");
  }
  return { fields, effects };
}

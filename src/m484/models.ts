import type { M484LightingPatch } from "./writes.ts";
import type { M484Identity } from "./identity.ts";
import { REDRAGON_K721WRB_LAYOUT } from "./layout.ts";

export const M484_MODELS = [{
  name: "Redragon K721WRB",
  databaseName: "M82",
  oem: "fengrun_redragon",
  board: "M484",
  hardwareCode: "22",
  deviceClass: "KB",
  makerCode: "FR",
  product: "7272USZAXNHJHERGB",
  writeFirmware: "V1_13_00",
  verifiedPollingRates: [1000, 2000, 4000, 8000],
  verifiedLightingFields: ["brightness"],
  verifiedLightingFieldsByEffect: { 2: ["enabled", "speed", "direction", "multicolor", "foreground", "background"] },
  verifiedLightingEffects: [1, 2, 3, 6, 8, 9, 11, 14, 16],
  layout: REDRAGON_K721WRB_LAYOUT,
}] as const;

export type M484Model = (typeof M484_MODELS)[number];

export function identifyM484Model(identity: M484Identity): M484Model | undefined {
  return M484_MODELS.find(model => model.board === identity.board
    && model.hardwareCode === identity.hardwareCode && model.product === identity.product
    && model.deviceClass === identity.deviceClass && model.makerCode === identity.makerCode);
}


/** Firmware range on which the catalog's configuration writes have been verified. */
export function canWriteM484Configuration(identity: M484Identity): boolean {
  return identifyM484Model(identity)?.writeFirmware === identity.firmware;
}


export function m484WritablePollingRates(identity: M484Identity): readonly number[] {
  const model = identifyM484Model(identity);
  return model?.writeFirmware === identity.firmware ? model.verifiedPollingRates : [];
}


export function m484WritableLighting(identity: M484Identity, effect?: number): {
  fields: readonly (keyof M484LightingPatch)[];
  effects: readonly number[];
} {
  const model = identifyM484Model(identity);
  if (model?.writeFirmware !== identity.firmware) return { fields: [], effects: [] };
  const byEffect: Partial<Record<number, readonly (keyof M484LightingPatch)[]>> = model.verifiedLightingFieldsByEffect;
  const effects: readonly number[] = model.verifiedLightingEffects;
  const effectFields = effect === undefined ? [] : byEffect[effect] ?? [];
  const fields: (keyof M484LightingPatch)[] = [...model.verifiedLightingFields, ...effectFields];
  if (effect !== undefined && effects.includes(effect)) fields.push("effect");
  return { fields, effects };
}

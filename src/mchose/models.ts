import { MCHOSE_ACE68_PRO_SWITCHES, MCHOSE_ACE68_SWITCHES } from "./codec.ts";
import { MCHOSE_ACE68_LAYOUT, MCHOSE_MIX87_LAYOUT, type MchoseLayoutKey } from "./layout.ts";
import { MCHOSE_ACE68_EFFECTS, MCHOSE_ACE68_SIDE_EFFECTS, type MchoseEffect } from "./lighting.ts";

/**
 * What differs between MCHOSE models that share the command set. Kept apart
 * from `MCHOSE_PRODUCTS`, which stays small enough to load for device
 * detection; adding a model is a product entry plus one of these.
 */
export interface MchoseModel {
  /**
   * The vendor drawing with matrix slots, used until the keyboard's own
   * factory keymap is read (that read places each key for the board itself).
   */
  layout: readonly MchoseLayoutKey[];
  /** Backlight effects, and the light-box (side) effects when the model has one. */
  effects: { main: readonly MchoseEffect[]; side: readonly MchoseEffect[] | null };
  /** Switch types the vendor app lets the user pick for calibration curves. */
  switches: readonly { value: number; name: string }[];
  /** Rapid-trigger precision modes the firmware supports (0 = 0.01 mm, 1 = 0.005 mm, 2 = 0.001 mm). */
  precisions: readonly number[];
  /** Travel a key reports at the bottom of a press, in 0.01 mm. */
  fullTravel: number;
}

/** The Ace 68 Air III: 68 keys, a backlight and a light box; full travel measured on an Air III. */
const ACE68_AIR_III: MchoseModel = {
  layout: MCHOSE_ACE68_LAYOUT,
  effects: { main: MCHOSE_ACE68_EFFECTS, side: MCHOSE_ACE68_SIDE_EFFECTS },
  switches: MCHOSE_ACE68_SWITCHES,
  precisions: [0, 1, 2],
  fullTravel: 341,
};

/** The Ace 68 Air II: same layout and light box as Air III, but only 0.01 mm and 0.005 mm RT precision. */
const ACE68_AIR_II: MchoseModel = {
  layout: MCHOSE_ACE68_LAYOUT,
  effects: { main: MCHOSE_ACE68_EFFECTS, side: MCHOSE_ACE68_SIDE_EFFECTS },
  switches: MCHOSE_ACE68_SWITCHES,
  precisions: [0, 1],
  fullTravel: 341,
};

const MIX87_III: MchoseModel = {
  layout: MCHOSE_MIX87_LAYOUT,
  // Same M HUB lighting bytes; the 87-key board has no side light box.
  effects: { main: MCHOSE_ACE68_EFFECTS, side: null },
  switches: MCHOSE_ACE68_SWITCHES,
  precisions: [0, 1, 2],
  fullTravel: 341,
};

/** The Ace 68 V2 III: the Air's 68-key drawing and lighting bytes, but no light box. */
const ACE68_V2_III: MchoseModel = {
  layout: MCHOSE_ACE68_LAYOUT,
  effects: { main: MCHOSE_ACE68_EFFECTS, side: null },
  switches: MCHOSE_ACE68_SWITCHES,
  precisions: [0, 1, 2],
  fullTravel: 341,
};

/** The Ace 68 II (Ace 68 Pro): 68-key layout and main lighting bytes, no light box, 13 switches, no 0.001 mm RT. */
const ACE68_II: MchoseModel = {
  layout: MCHOSE_ACE68_LAYOUT,
  effects: { main: MCHOSE_ACE68_EFFECTS, side: null },
  switches: MCHOSE_ACE68_PRO_SWITCHES,
  precisions: [0, 1],
  fullTravel: 341,
};

const MODELS: Readonly<Record<number, MchoseModel>> = {
  0x2132: ACE68_AIR_III,
  0x2120: ACE68_AIR_II,
  0x2116: ACE68_II,
  0x300d: MIX87_III,
  0x3024: ACE68_V2_III,
};

/** The model details for a product id from `MCHOSE_PRODUCTS`. */
export function mchoseModel(productId: number): MchoseModel | undefined {
  return MODELS[productId];
}

import type { M484Identity } from "../identity.ts";
import {
  encodeM484KeymapPage, encodeM484OrdinaryBinding, m484FactoryKeymap, m484KeymapBinding,
  M484_KEYMAP_PAGE_COUNT, M484_KEYMAP_PLANE_SIZE, withM484KeymapBinding,
} from "../keymap-pages.ts";
import { encodeM484MacroSlot } from "../macro.ts";
import { M484_ADVANCED_RECORD_SIZE, M484_ADVANCED_SLOT_COUNT } from "../advanced-record.ts";
import { encodeM484Request, M484_COMMAND } from "../packets.ts";

export type M484UploadExtent = "planes" | "planes-and-macros" | "full";

/**
 * Experimental, offline plans for the exact K721WRB reference build.
 * The explicit factory base template is known; zero Fn and bank data are a
 * proposed clean host-managed configuration, NOT a factory snapshot or readback.
 * Callers must establish physical recovery and explicitly authorize overwriting
 * the relevant domains before sending anything. No transport is invoked here.
 */
export function planM484CleanKeymapTrial(
  identity: M484Identity,
  extent: M484UploadExtent,
  authorization: "replace-with-clean-managed-baseline",
) {
  if (authorization !== "replace-with-clean-managed-baseline") {
    throw new Error("Explicit authorization for a clean managed M484 baseline is required.");
  }
  if (extent !== "planes" && extent !== "planes-and-macros" && extent !== "full") {
    throw new RangeError("Invalid M484 upload extent.");
  }
  const factory = m484FactoryKeymap(identity);
  if (!factory) throw new Error("The M484 keymap trial requires the exact reference build.");
  const fn = new Uint8Array(M484_KEYMAP_PLANE_SIZE);
  // Only F12 is changed for this controlled persistence experiment.
  const slot = 14;
  if (m484KeymapBinding(factory.base, slot)[1] !== 0x45) {
    throw new Error("Unexpected M484 F12 factory binding.");
  }
  const candidate = withM484KeymapBinding(factory.base, slot, encodeM484OrdinaryBinding({ kind: "keyboard", usage: 0x68 }));

  function frames(base: Uint8Array) {
    const reports = [];
    for (const layer of ["base", "fn"] as const) {
      for (let page = 0; page < M484_KEYMAP_PAGE_COUNT; page++) {
        reports.push(encodeM484KeymapPage(layer, page, layer === "base" ? base : fn));
      }
    }
    if (extent !== "planes") {
      for (let slot = 0; slot < 10; slot++) {
        reports.push(...encodeM484MacroSlot(slot, new Uint8Array(256)));
      }
    }
    if (extent === "full") {
      for (let slot = 0; slot < M484_ADVANCED_SLOT_COUNT; slot++) {
        reports.push(encodeM484Request([M484_COMMAND.advancedKeys, slot, 0, 0,
          M484_ADVANCED_RECORD_SIZE, ...new Uint8Array(M484_ADVANCED_RECORD_SIZE)]));
      }
    }
    return reports;
  }
  return {
    source: "clean-managed-trial" as const,
    extent,
    control: frames(factory.base),
    apply: frames(candidate),
    restore: frames(factory.base),
  };
}

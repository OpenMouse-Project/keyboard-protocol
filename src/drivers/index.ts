import "./webhid.js";

export * from "./keyboard-types.js";
export * from "./registry.js";
export * from "./vendors.js";
export type {
  AulaF75Color,
  AulaF75KeymapEntry,
  AulaF75Layer,
  AulaF75Led,
  AulaF75LedPatch,
  AulaF75PaletteColor,
  AulaF75Power,
  AulaF75RgbEntry,
  AulaF75State,
} from "@openmouse/keyboard-protocol/aula";
export { AulaF75WiredHidClient, AulaF99ProHidClient } from "./aula/hid.js";
export { AulaHfdKeyboardHidClient } from "./aula/hid.js";

import { m484LightingEffectControls, M484_TRIGGER_MODE, type M484KeySettings } from "./configuration.ts";
import type { M484Identity } from "./identity.ts";
import { M484_MATRIX_COLUMNS, m484MatrixAddress } from "./matrix.ts";
import { m484WritableLighting } from "./models.ts";
import { M484_COMMAND, matchesM484Reply } from "./packets.ts";

export function encodeM484KeyWrite(index: number, settings: M484KeySettings): number[] {
  const { row, column } = m484MatrixAddress(index);
  const fields = [settings.actuationSteps, settings.secondaryActuationSteps, settings.rapidPressSteps, settings.rapidReleaseSteps];
  if (!Object.values(M484_TRIGGER_MODE).some(mode => mode === settings.mode)
    || fields.some(value => !Number.isInteger(value) || value < 0 || value > 0xffff)) {
    throw new RangeError("Invalid M484 key mode or threshold.");
  }
  const mask = Array<number>(M484_MATRIX_COLUMNS).fill(0);
  mask[column] = 1 << row;
  return [M484_COMMAND.magnetic, 0, 0, 0, 0x18, settings.mode, ...mask,
    ...fields.map(value => value & 0xff), ...fields.map(value => value >> 8)];
}

export function decodeM484MagneticAck(frame: Uint8Array): true | undefined {
  if (matchesM484Reply(frame, M484_COMMAND.magnetic) && frame[4] === 1 && frame[5] === 0) return true;
}

export interface M484KeyPatch {
  actuationSteps?: number;
  rapidTrigger?: boolean;
  rapidLinked?: boolean;
  rapidPressSteps?: number;
  rapidReleaseSteps?: number;
}

export interface M484Rgb {
  r: number;
  g: number;
  b: number;
}

export interface M484LightingPatch {
  enabled?: boolean;
  effect?: number;
  brightness?: number;
  speed?: number;
  /** Direction as reported by the lighting register. */
  direction?: number;
  multicolor?: boolean;
  foreground?: M484Rgb;
  background?: M484Rgb;
}

type LightingModes = { effects: readonly number[]; maxSpeed: number; maxBrightness: number };
const ENTRY_DIRECTION: Readonly<Partial<Record<number, number>>> = { 4: 6, 7: 4, 12: 2, 15: 6 };

export function sameM484Register(actual: readonly number[], expected: readonly number[]): boolean {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

/** Reproduce the observed V1_13_00 transition and predict the entire reply. */
export function planM484LightingUpdate(
  identity: M484Identity, current: readonly number[], modes: LightingModes, patch: M484LightingPatch,
): { request: number[]; expected: number[] } {
  const effect = patch.effect ?? current[0]!;
  const verified = m484WritableLighting(identity, effect);
  const expected = patchM484LightingRegister(current, modes, patch, verified.fields, verified.effects);
  if (effect === current[0]) return { request: m484LightingWriteRegister(expected), expected };

  const defaultDirection = ENTRY_DIRECTION[effect];
  if (patch.direction === undefined) expected[9] = defaultDirection ?? (expected[9]! > 5 ? 0 : expected[9]!);
  if (effect === 0) expected[10] = 0;
  if (effect === 12) expected[2] = 2;

  // Preserve the hardware-tested entry requests for coupled fields.
  const request = m484LightingWriteRegister(expected);
  if (defaultDirection !== undefined && patch.direction === undefined) request[9] = 0;
  if (effect === 0) request[10] = current[10]!;
  if (effect === 12) request[2] = 3;
  return { request, expected };
}

/** Radar and Striation accept 0/1 on write and report 6/7 on read-back. */
export function m484LightingWriteRegister(raw: readonly number[]): number[] {
  const bytes = raw.slice();
  const direction = bytes[9];
  if ((bytes[0] === 4 || bytes[0] === 15) && (direction === 6 || direction === 7)) bytes[9] = direction - 6;
  return bytes;
}

export function planM484LightingRestore(
  identity: M484Identity, from: readonly number[], to: readonly number[], modes: LightingModes,
) {
  try {
    return [planM484LightingRestoreWrite(identity, from, to, modes)];
  } catch (error) {
    if (to[0] === 2) throw error;
    // Effects can carry settings that their control panel does not edit.
    // Stage those values through Wave, then select and verify the saved effect.
    const wave = to.slice();
    wave[0] = 2;
    if (wave[9]! > 5) wave[9] = 0;
    const entry = planM484LightingRestoreWrite(identity, from, wave, modes);
    const finish = planM484LightingRestoreWrite(identity, wave, to, modes);
    return sameM484Register(from, wave) ? [finish] : [entry, finish];
  }
}

function planM484LightingRestoreWrite(
  identity: M484Identity, from: readonly number[], to: readonly number[], modes: LightingModes,
) {
  const patch: M484LightingPatch = from[0] === to[0] ? {} : { effect: to[0]! };
  const defaults = planM484LightingUpdate(identity, from, modes, patch).expected;
  if (defaults[1] !== to[1]) patch.brightness = to[1]!;
  if (defaults[2] !== to[2]) patch.speed = to[2]!;
  if (defaults[9] !== to[9]) patch.direction = to[9]!;
  if (defaults[10] !== to[10]) patch.multicolor = to[10] === 1;
  if (defaults[11] !== to[11]) patch.enabled = to[11] === 0;
  for (const [field, offset] of [["foreground", 3], ["background", 6]] as const) {
    if (!sameM484Register(defaults.slice(offset, offset + 3), to.slice(offset, offset + 3))) {
      patch[field] = { r: to[offset]!, g: to[offset + 1]!, b: to[offset + 2]! };
    }
  }
  const plan = planM484LightingUpdate(identity, from, modes, patch);
  if (!sameM484Register(to, plan.expected)) throw new Error("The backup lighting register cannot be reproduced by verified edits.");
  return plan;
}

export function patchM484LightingRegister(
  register: readonly number[],
  modes: LightingModes,
  patch: M484LightingPatch,
  verified: readonly (keyof M484LightingPatch)[],
  verifiedEffects: readonly number[],
): number[] {
  if (Object.keys(patch).some(field => !verified.includes(field as keyof M484LightingPatch))) {
    throw new Error("The requested lighting field has not been verified for this firmware.");
  }
  const bytes = register.slice();
  const { enabled, effect, brightness, speed, direction, multicolor, foreground, background } = patch;
  const controls = m484LightingEffectControls(effect ?? bytes[0]!);
  if (effect !== undefined) {
    if (!modes.effects.includes(effect) || !verifiedEffects.includes(effect)) {
      throw new RangeError("The M484 lighting effect is not available for editing.");
    }
    bytes[0] = effect;
  }
  if (brightness !== undefined) {
    if (!Number.isInteger(brightness) || brightness < 0 || brightness > modes.maxBrightness) {
      throw new RangeError("M484 brightness is out of range.");
    }
    bytes[1] = brightness;
  }
  if (speed !== undefined) {
    if (!controls.speed || !Number.isInteger(speed) || speed < 0 || speed > modes.maxSpeed) {
      throw new RangeError("The M484 effect does not accept that speed.");
    }
    bytes[2] = speed;
  }
  if (foreground !== undefined) {
    if (!controls.foreground) throw new RangeError("The M484 effect has no foreground colour.");
    bytes.splice(3, 3, foreground.r, foreground.g, foreground.b);
  }
  if (background !== undefined) {
    if (!controls.background) throw new RangeError("The M484 effect has no background colour.");
    bytes.splice(6, 3, background.r, background.g, background.b);
  }
  if (direction !== undefined) {
    if (!controls.directions.some(value => value === direction)) throw new RangeError("The M484 effect does not accept that direction.");
    bytes[9] = direction;
  }
  if (multicolor !== undefined) {
    if (!controls.multicolor) throw new RangeError("The M484 effect has no multicolor option.");
    bytes[10] = multicolor ? 1 : 0;
  }
  if (enabled !== undefined) bytes[11] = enabled ? 0 : 1;
  return bytes;
}

export function encodeM484LightingWrite(register: readonly number[]): number[] {
  if (register.length !== 12 || register.some(value => !Number.isInteger(value) || value < 0 || value > 255)) {
    throw new RangeError("Expected a complete 12-byte M484 lighting register.");
  }
  return [M484_COMMAND.lighting, 0, 0, 0, 0x0e, ...register, 0, 0];
}

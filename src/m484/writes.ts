import { m484LightingEffectControls, M484_TRIGGER_MODE, type M484KeySettings } from "./configuration.ts";
import { M484_MATRIX_COLUMNS, m484MatrixAddress } from "./matrix.ts";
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
  direction?: number;
  multicolor?: boolean;
  foreground?: M484Rgb;
  background?: M484Rgb;
}

export function patchM484LightingRegister(
  register: readonly number[],
  modes: { effects: readonly number[]; maxSpeed: number; maxBrightness: number },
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

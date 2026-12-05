import { M484_TRIGGER_MODE, type M484KeySettings } from "./configuration.ts";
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
  rapidPressSteps?: number;
  rapidReleaseSteps?: number;
}

export function encodeM484LightingWrite(register: readonly number[]): number[] {
  if (register.length !== 12 || register.some(value => !Number.isInteger(value) || value < 0 || value > 255)) {
    throw new RangeError("Expected a complete 12-byte M484 lighting register.");
  }
  return [M484_COMMAND.lighting, 0, 0, 0, 0x0e, ...register, 0, 0];
}

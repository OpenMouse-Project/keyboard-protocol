import { M484_PAYLOAD_SIZE } from "./packets.ts";
import { M484_MATRIX_COLUMNS, M484_MATRIX_ROWS } from "./matrix.ts";

const SLOTS = M484_MATRIX_COLUMNS * M484_MATRIX_ROWS;
const PAGE_SLOTS = 29;
const PAGES = Math.ceil(SLOTS / PAGE_SLOTS);

/** Windows query observed in static analysis, not the ambiguous WebHID reset. */
export const M484_DEAD_ZONE_QUERY = [0x26, 0, 0, 0, 1, 0] as const;

export interface M484DeadZoneEntry { index: number; topSteps: number; bottomSteps: number }
export interface M484DeadZonePage { page: number; entries: readonly M484DeadZoneEntry[] }
export interface M484DeadZoneProbe {
  frames: readonly number[][];
  discarded: number;
  pages: readonly number[];
  entries: readonly M484DeadZoneEntry[] | null;
  advertised: boolean;
  readableSettingsUnchanged: boolean;
}

export function decodeM484DeadZonePage(frame: Uint8Array): M484DeadZonePage | undefined {
  if (frame.length !== M484_PAYLOAD_SIZE || frame[0] !== 0x26 || frame[1] !== 0) return;
  const page = (frame[2]! << 8) | frame[3]!;
  if (page >= PAGES) return;
  const start = page * PAGE_SLOTS;
  const count = Math.min(PAGE_SLOTS, SLOTS - start);
  if (frame[4] !== count * 2) return;
  return { page, entries: Array.from({ length: count }, (_, n) => ({
    index: start + n, topSteps: frame[5 + 2 * n]!, bottomSteps: frame[6 + 2 * n]!,
  })) };
}

/** A missing/conflicting page is not a zero-filled baseline. */
export function assembleM484DeadZones(frames: readonly (readonly number[])[]) {
  const pages = new Map<number, M484DeadZonePage>();
  let conflict = false;
  for (const raw of frames) {
    const decoded = decodeM484DeadZonePage(Uint8Array.from(raw));
    if (!decoded) continue;
    const previous = pages.get(decoded.page);
    if (previous && JSON.stringify(previous) !== JSON.stringify(decoded)) conflict = true;
    pages.set(decoded.page, decoded);
  }
  const numbers = [...pages.keys()].sort((a,b) => a-b);
  return { pages: numbers, entries: !conflict && numbers.length === PAGES
    ? numbers.flatMap(page => pages.get(page)!.entries) : null };
}

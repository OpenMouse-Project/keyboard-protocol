import { M484_COMMAND, M484_PAYLOAD_SIZE } from "./packets.ts";

const modes = ["lastInput", "firstKey", "secondKey", "neutral"] as const;
const entrySize = 4;
const pageSize = 40;

type PrcsSlot = {
  raw: readonly [number, number, number, number];
  state: "empty" | "unknown";
} | {
  raw: readonly [number, number, number, number];
  state: "pair";
  mode: (typeof modes)[number];
  usages: readonly [number, number];
};

export function decodeM484PrcsPower(frame: Uint8Array) {
  if (frame.length !== M484_PAYLOAD_SIZE || frame[0] !== M484_COMMAND.prcs || frame[1] !== 2
    || frame[2] !== 0 || frame[3] !== 0 || frame[4]! < 6 || frame[4]! > M484_PAYLOAD_SIZE - 5
    || frame[5]! > 1) return;
  return { enabled: frame[5] === 1, shortcutUsages: [frame[9]!, frame[10]!] as const };
}

export function decodeM484PrcsPage(frame: Uint8Array): { page: number; slots: PrcsSlot[] } | undefined {
  if (frame.length !== M484_PAYLOAD_SIZE || frame[0] !== M484_COMMAND.prcs || frame[1] !== 1
    || frame[2] !== 0 || frame[3]! > 1 || frame[4] !== pageSize) return;
  const slots: PrcsSlot[] = [];
  for (let offset = 5; offset < 5 + pageSize; offset += entrySize) {
    const raw = [frame[offset]!, frame[offset + 1]!, frame[offset + 2]!, frame[offset + 3]!] as const;
    const [state, mode, first, second] = raw;
    if (state === 0 || (state === 7 && mode === 255 && first === 255 && second === 255)) {
      slots.push({ raw, state: "empty" });
    } else if (state === 1 && modes[mode] && first && second && first !== second) {
      slots.push({ raw, state: "pair", mode: modes[mode], usages: [first, second] });
    } else {
      slots.push({ raw, state: "unknown" });
    }
  }
  return { page: frame[3]!, slots };
}

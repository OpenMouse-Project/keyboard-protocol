import { encodeM484Request, M484_COMMAND, M484_PAYLOAD_SIZE } from "../packets.ts";

const modes = ["lastInput", "firstKey", "secondKey", "neutral"] as const;
type PrcsMode = (typeof modes)[number];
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

/** Offline trial plan. Require the exact original table and power reply for recovery. */
export function planM484PrcsTrial(replies: readonly Uint8Array[], trial: {
  page: 0 | 1;
  slot: number;
  mode: PrcsMode;
  usages: readonly [number, number];
}) {
  const power = replies.map(decodeM484PrcsPower).filter(reply => reply !== undefined);
  const pages = replies.map(decodeM484PrcsPage).filter(reply => reply !== undefined).sort((a, b) => a.page - b.page);
  if (power.length !== 1 || pages.length !== 2 || pages[0]!.page !== 0 || pages[1]!.page !== 1) {
    throw new Error("Complete M484 PRCS baseline replies are required.");
  }
  const { page, slot, mode, usages } = trial;
  const [first, second] = usages;
  if (!Number.isInteger(slot) || (page !== 0 && page !== 1) || !modes.includes(mode)
    || usages.length !== 2 || !usages.every(usage => Number.isInteger(usage) && usage >= 4 && usage <= 0xa4) || first === second
    || pages[page]!.slots[slot]?.state !== "empty") {
    throw new RangeError("The M484 PRCS trial needs a verified empty slot and two distinct key usages.");
  }
  if (pages.some(table => table.slots.some(entry => entry.state === "unknown"
    || (entry.state === "pair" && entry.usages.some(usage => usages.includes(usage)))))) {
    throw new Error("The PRCS trial requires keys outside any current pair and a fully understood baseline.");
  }

  const original = pages[page]!.slots.flatMap(entry => entry.raw);
  const candidate = original.slice();
  candidate.splice(slot * entrySize, entrySize, 1, modes.indexOf(mode), first, second);
  const table = (body: number[]) => encodeM484Request([M484_COMMAND.prcs, 0, 0, page, pageSize, ...body]);
  const setPower = (enabled: boolean) => encodeM484Request([M484_COMMAND.prcs, 3, 0, 0, 1, enabled ? 1 : 0]);
  const disabled = power[0]!.enabled ? [] : [setPower(false)];
  return {
    apply: [table(candidate), ...(disabled.length ? [setPower(true)] : [])],
    restore: [...disabled, table(original)],
  };
}

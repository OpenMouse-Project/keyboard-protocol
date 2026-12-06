import { encodeM484KeymapPage, m484KeymapBinding, M484_KEYMAP_PAGE_COUNT, M484_KEYMAP_PAGE_SIZE, M484_KEYMAP_PLANE_SIZE, M484_KEYMAP_RECORD_SIZE, type M484KeymapLayer } from "../keymap-pages.ts";

export type M484KeymapPages = Readonly<Record<M484KeymapLayer, Uint8Array>>;

/** Plan changed pages only, with a matching recovery report for each page. */
export function planM484KeymapPages(before: M484KeymapPages, after: M484KeymapPages, fnProtected: readonly number[]) {
  if ([before.base, before.fn, after.base, after.fn].some(plane => plane.length !== M484_KEYMAP_PLANE_SIZE)) {
    throw new RangeError("Incomplete M484 keymap plane.");
  }
  const changes = [];
  for (const layer of ["base", "fn"] as const) {
    for (let page = 0; page < M484_KEYMAP_PAGE_COUNT; page++) {
      const start = page * M484_KEYMAP_PAGE_SIZE;
      if (before[layer].subarray(start, start + M484_KEYMAP_PAGE_SIZE).every((byte, i) => byte === after[layer][start + i])) continue;
      if (layer === "fn" && fnProtected.some(index => {
        const offset = index * M484_KEYMAP_RECORD_SIZE;
        return offset >= start && offset < start + M484_KEYMAP_PAGE_SIZE
          && m484KeymapBinding(before.fn, index).some((byte, i) => byte !== after.fn[offset + i]);
      })) throw new Error("The requested M484 Fn page changes a protected binding.");
      changes.push({ layer, page, apply: encodeM484KeymapPage(layer, page, after[layer]), restore: encodeM484KeymapPage(layer, page, before[layer]) });
    }
  }
  return changes;
}

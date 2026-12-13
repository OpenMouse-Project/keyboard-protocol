import assert from "node:assert/strict";
import test from "node:test";
import {
  AULA_F99_PRO_LIGHTING_PAGE_SIZE,
  applyAulaF99ProLightingPatch,
  decodeAulaF99ProLightingPage,
} from "./f99pro.ts";

function lightingPage(): Uint8Array {
  const page = new Uint8Array(AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  page[0x09] = 0;
  page[0x0a] = 1;
  page[0x3a] = 4;
  page[0x3b] = 0x20;
  page[126] = 0x5a;
  page[127] = 0xa5;
  return page;
}

test("F99 Pro lighting pages require the exact fixed page size and marker", () => {
  const page = lightingPage();
  assert.equal(decodeAulaF99ProLightingPage(page).brightness, 4);

  const oversized = new Uint8Array(page.length + 2);
  oversized.set(page);
  oversized[128] = 0x5a;
  oversized[129] = 0xa5;
  assert.throws(() => decodeAulaF99ProLightingPage(oversized), /exactly 128 bytes/);
  assert.throws(() => applyAulaF99ProLightingPatch(oversized, { brightness: 5 }), /exactly 128 bytes/);

  const invalidMarker = page.slice();
  invalidMarker[126] = 0;
  assert.throws(() => decodeAulaF99ProLightingPage(invalidMarker), /invalid marker/);
});

test("F99 Pro lighting patches preserve a valid fixed-page marker", () => {
  const page = lightingPage();
  page[80] = 0x31;
  const patched = applyAulaF99ProLightingPatch(page, { brightness: 7 });
  assert.equal(patched.length, AULA_F99_PRO_LIGHTING_PAGE_SIZE);
  assert.equal(patched[80], 0x31);
  assert.equal(patched[126], 0x5a);
  assert.equal(patched[127], 0xa5);
  assert.equal(decodeAulaF99ProLightingPage(patched).brightness, 7);
});

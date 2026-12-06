import assert from "node:assert/strict";
import test from "node:test";
import { assembleM484DeadZones, decodeM484DeadZonePage, M484_DEAD_ZONE_QUERY } from "./dead-zones.ts";
import { encodeM484Request } from "./packets.ts";

function page(p: number, value = 2) {
  const count = p === 4 ? 16 : 29;
  return encodeM484Request([0x26,0,0,p,count*2,...Array.from({length:count},()=>[1,value]).flat()]);
}
test("Windows query differs from zero-length WebHID reset",()=>{
  assert.deepEqual(M484_DEAD_ZONE_QUERY,[0x26,0,0,0,1,0]);
});
test("dead zone pages use sparse matrix indices and exact declared lengths",()=>{
  assert.deepEqual(decodeM484DeadZonePage(page(4))?.entries.at(-1),{index:131,topSteps:1,bottomSteps:2});
  assert.equal(decodeM484DeadZonePage(encodeM484Request([0x26,0,0,4,0])),undefined);
  assert.equal(decodeM484DeadZonePage(encodeM484Request([0x26,1,0,0,58])),undefined);
});
test("require all pages, reject conflicting duplicates",()=>{
  const frames = [4,2,0,3,1].map(p=>Array.from(page(p)));
  assert.equal(assembleM484DeadZones(frames).entries?.length,132);
  assert.equal(assembleM484DeadZones(frames.slice(1)).entries,null);
  assert.equal(assembleM484DeadZones([...frames,Array.from(page(1,3))]).entries,null);
});

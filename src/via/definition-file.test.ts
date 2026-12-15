import assert from "node:assert/strict";
import test from "node:test";

import { normalizeRawViaDefinition, parseViaDefinition, parseViaMenus } from "@openmouse/keyboard-protocol/via";

const RAW = {
  name: "Raw Board",
  vendorId: "0x1234",
  productId: "0x0001",
  matrix: { rows: 2, cols: 3 },
  keycodes: [],
  menus: [],
  layouts: {
    labels: ["Split key"],
    keymap: [
      ["0,0\nl0", "0,1\nl1"],
      ["1,0\nl2", "1,1\nl3\n\n0,0", "1,2\nl4\n\n0,1"],
    ],
  },
};

test("a raw VIA definition file becomes the key list the shared parser reads", () => {
  const definition = parseViaDefinition(normalizeRawViaDefinition(RAW));
  assert.equal(definition.name, "Raw Board");
  assert.equal(definition.vendorId, 0x1234);
  assert.equal(definition.productId, 0x0001);
  assert.deepEqual(definition.matrix, { rows: 2, cols: 3 });
  assert.deepEqual(definition.labels, ["Split key"]);
  assert.equal(definition.width, 2);
  assert.equal(definition.height, 2);
  assert.deepEqual(definition.keys.map((key) => [key.row, key.col, key.x, key.y, key.led]), [
    [0, 0, 0, 0, 0],
    [0, 1, 1, 0, 1],
    [1, 0, 0, 1, 2],
  ]);
  assert.equal(definition.optionKeys[0]?.[0]?.length, 1);
  assert.equal(definition.optionKeys[0]?.[1]?.length, 1);
  assert.deepEqual(definition.optionKeys[0]?.[0]?.map((key) => [key.row, key.col, key.x, key.y]), [[1, 1, 1, 1]]);
  // The alternative key is moved over the default key instead of sitting one unit to its right.
  assert.deepEqual(definition.optionKeys[0]?.[1]?.map((key) => [key.row, key.col, key.x, key.y]), [[1, 2, 1, 1]]);
});

test("a rotated layout alternative keeps its rotation origin anchored", () => {
  const definition = parseViaDefinition(normalizeRawViaDefinition({
    ...RAW,
    matrix: { rows: 2, cols: 2 },
    layouts: {
      labels: ["Rotated"],
      keymap: [
        ["0,0"],
        ["1,0\n\n\n0,0"],
        [{ x: 1, r: 30, rx: 1, ry: 1 }, "1,1\n\n\n0,1"],
      ],
    },
  }));
  const first = definition.optionKeys[0]?.[0]?.[0];
  const second = definition.optionKeys[0]?.[1]?.[0];
  assert.deepEqual([second?.x, second?.y], [first?.x, first?.y]);
  assert.deepEqual([second?.rx, second?.ry], [1, 1]);
});

test("a normalized VIA definition is left in its own shape", () => {
  const served = {
    name: "Served Board",
    vendorProductId: 0x12340001,
    matrix: { rows: 1, cols: 1 },
    layouts: { width: 1, height: 1, keys: [{ row: 0, col: 0, x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0 }] },
  };
  const normalized = normalizeRawViaDefinition(served) as typeof served;
  assert.equal(normalized.layouts, served.layouts);
  assert.equal(normalized.vendorProductId, served.vendorProductId);
  assert.equal(parseViaDefinition(normalized).keys.length, 1);
});

test("a raw key without a matrix position is refused", () => {
  assert.throws(() => normalizeRawViaDefinition({
    ...RAW,
    layouts: { labels: [], keymap: [["not a matrix position"]] },
  }), /missing its matrix row and column/);
});

test("a vendor v3 file with hex ids, shared matrix positions, menus and custom keycodes loads", () => {
  const menus = [{ label: "Lighting", content: [{ label: "Backlight", content: [{ label: "Brightness", type: "range", options: [0, 9], content: ["id_qmk_rgb_matrix_brightness", 3, 1] }] }] }];
  const customKeycodes = [{ name: "BT 1", title: "Bluetooth 1", shortName: "BT 1" }, { name: "2.4G MODE" }];
  const definition = parseViaDefinition(normalizeRawViaDefinition({
    name: "Hex Id Board",
    vendorId: "0x320F",
    productId: "0x5055",
    keycodes: ["qmk_lighting"],
    menus,
    matrix: { rows: 2, cols: 3 },
    customKeycodes,
    layouts: {
      keymap: [
        [{ c: "#aaaaaa" }, { w: 1, h: 1, x: 0 }, "0,0", { w: 2, h: 1, x: 0 }, "0,1", { w: 1, h: 1, x: 0.5 }, "0,2", "0,1"],
        [{ x: -1.5 }, { w: 1.25, h: 1, x: 0 }, "1,0", { w: 1, h: 1, x: 0.25 }, "1,1", { w: 1, h: 1, x: 1, w2: 1.25, h2: 2, x2: 0.25 }, "1,2"],
        [{ w: 2.25, h: 1, x: 0.25 }, "1,0"],
      ],
    },
  }));
  assert.deepEqual([definition.vendorId, definition.productId], [0x320f, 0x5055]);
  assert.deepEqual(definition.keys.map((key) => [key.row, key.col, key.x, key.y, key.w]), [
    [0, 0, 1.5, 0, 1],
    [0, 1, 2.5, 0, 2],
    [0, 2, 5, 0, 1],
    [0, 1, 6, 0, 1],
    [1, 0, 0, 1, 1.25],
    [1, 1, 1.5, 1, 1],
    [1, 2, 3.5, 1, 1],
    [1, 0, 1.75, 2, 2.25],
  ]);
  assert.deepEqual([definition.keys[6]!.x2, definition.keys[6]!.w2, definition.keys[6]!.h2], [0.25, 1.25, 2]);
  assert.deepEqual([definition.width, definition.height], [7, 3]);
  assert.deepEqual(definition.optionKeys, {});
  assert.deepEqual(definition.keycodeModules, ["qmk_lighting"]);
  assert.deepEqual(definition.customKeycodes, customKeycodes);
  assert.equal(parseViaMenus(definition.menus)[0]!.sections[0]!.items[0]!.label, "Brightness");
});

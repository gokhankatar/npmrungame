"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { drawDot } = require("../src/badge.js");

test("okunmamış noktası: ortası kırmızı, uzağı değişmez", () => {
  const px = drawDot(Buffer.alloc(32 * 32 * 4), 32, 23, 23, 7);
  const at = (x, y) => [...px.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
  assert.deepEqual(at(23, 23), [68, 68, 239, 255]);
  assert.deepEqual(at(2, 2), [0, 0, 0, 0]);
});

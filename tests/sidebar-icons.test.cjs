/* global __dirname */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const icon = (size, name) =>
  readFileSync(
    path.join(
      __dirname,
      "../addon/content/icons",
      size === 20 ? "20" : "",
      name + ".svg",
    ),
    "utf8",
  );

for (const size of [16, 20]) {
  test(`${size}px sidebar strokes match the Refs native icon weight`, () => {
    const width = size === 16 ? 1 : 1.25;
    for (const name of ["annots", "reading-stats", "matrix"]) {
      const svg = icon(size, name);
      assert.match(svg, new RegExp(`stroke-width="${width}"`));
      assert.match(svg, /stroke="context-fill"/);
      assert.match(svg, /stroke-opacity="context-fill-opacity"/);
      assert.match(svg, /stroke-linecap="butt"/);
      assert.match(svg, /stroke-linejoin="miter"/);
      assert.doesNotMatch(svg, /\brx=|\bry=/);
    }
    if (size === 16)
      assert.match(icon(size, "open-window"), /stroke-width="1"/);
  });
}

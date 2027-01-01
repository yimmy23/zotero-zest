const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

test("things made in the same millisecond have IDs of their own", () => {
  const { newId } = createHarness({
    globals: { Zotero: {}, Date: { now: () => 1_800_000_000_000 } },
  }).load("src/core/config.ts");
  const ids = Array.from({ length: 2000 }, () => newId("vg"));
  assert.equal(new Set(ids).size, ids.length);
});

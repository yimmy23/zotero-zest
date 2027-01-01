const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const { heatBuckets, barPaths, heatStrip } = createHarness().load(
  "src/reading/heat.ts",
);
const record = (pages, seconds) => ({
  pages,
  page: new Map(Object.entries(seconds).map(([i, s]) => [Number(i), s])),
});
const heats = (rec, buckets = 14) =>
  Array.from(heatBuckets(rec, buckets), ({ heat }) => heat);

test("the longest-read page is full and a quarter of its time stands half as high", () => {
  assert.deepEqual(heats(record(3, { 0: 400, 1: 100 })), [1, 0.5, 0]);
});

test("a paper that was only leafed through does not look read", () => {
  assert.ok(Math.max(...heats(record(4, { 0: 10, 1: 10, 2: 10 }))) < 0.35);
});

test("a long book keeps every page and second in whole stretches", () => {
  const seconds = Object.fromEntries(
    Array.from({ length: 601 }, (_, i) => [i, i % 7]),
  );
  const buckets = heatBuckets(record(601, seconds), 14);
  assert.equal(buckets.length, 14);
  assert.equal(buckets[0].from, 0);
  assert.equal(buckets.at(-1).to, 600);
  for (let b = 1; b < buckets.length; b++)
    assert.equal(buckets[b].from, buckets[b - 1].to + 1);
  assert.equal(
    buckets.reduce((sum, b) => sum + b.seconds, 0),
    Object.values(seconds).reduce((a, b) => a + b),
  );
});

test("a record that claims two billion pages is drawn as fast as any other", () => {
  const started = Date.now();
  const buckets = heatBuckets(record(2 ** 31 - 1, { 0: 90, 1: 5 }), 14);
  assert.ok(Date.now() - started < 200);
  assert.equal(buckets.length, 14);
  assert.equal(buckets[0].seconds, 95);
});

test("no reading draws nothing, and a page past the known count still shows", () => {
  assert.deepEqual(heats(record(10, {})), []);
  assert.equal(barPaths(record(10, {})), null);
  assert.equal(heatStrip(record(10, {})), "");
  assert.deepEqual(heats(record(0, { 1: 90 })), [0, 1]);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const harness = createHarness();
const { drawCells, heatBuckets, heatPaths } = harness.load(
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
  for (const shape of ["row", "grid", "curve"])
    assert.equal(heatPaths(record(10, {}), shape), null);
  assert.deepEqual(heats(record(0, { 1: 90 })), [0, 1]);
});

const squares = ({ paths }) =>
  Object.fromEntries(
    Array.from(paths, ([name, d]) => [name, d.match(/M/g).length]),
  );

test("a square is the darker the longer, and every stretch of pages has one", () => {
  assert.deepEqual(squares(drawCells([0, 0.1, 0.25, 0.4, 0.7, 1])), {
    "zest-level-0": 1,
    "zest-level-1": 2,
    "zest-level-2": 1,
    "zest-level-3": 1,
    "zest-level-4": 1,
  });
});

test("a book takes no more room than a paper, in any of the shapes", () => {
  const paper = record(20, { 0: 90, 7: 40 });
  const book = record(600, { 0: 90, 300: 40 });
  for (const shape of ["row", "grid", "curve"]) {
    const [a, b] = [paper, book].map((rec) => heatPaths(rec, shape));
    assert.deepEqual([a.width, a.height], [b.width, b.height], shape);
    assert.ok(a.width <= 74 && a.height <= 14, shape);
  }
  // one page of sixty is not a stretch that was read
  const { "zest-level-4": full, "zest-level-1": light } = squares(
    heatPaths(book, "row"),
  );
  assert.equal(full, undefined);
  assert.equal(light, 2);
});

test("a letter of one page is drawn too", () => {
  const letter = record(1, { 0: 90 });
  // its one square is as large as those of a book
  assert.equal(heatPaths(letter, "grid").width, 41);
  assert.doesNotMatch(JSON.stringify(heatPaths(letter, "curve")), /null/);
});

test("the pages are named in stretches, and only the first few of them", () => {
  const { pagesSeenText } = harness.load("src/reading/store.ts");
  const text = (seconds) => pagesSeenText(record(40, seconds));
  assert.equal(text({ "-1": 50, 0: 9, 1: 9, 2: 9, 9: 9, 12: 0.5 }), "1–3, 10");
  const odd = Array.from({ length: 9 }, (_, i) => [i * 2, 9]);
  assert.equal(text(Object.fromEntries(odd)), "1, 3, 5, 7, 9, 11…");
});

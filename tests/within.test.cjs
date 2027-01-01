const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { refsPlugin } = require("./refs-fixture.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const PAPERS = [{ title: "Alpha" }, { title: "Beta" }, { title: "Gamma" }];

/** The column over a small library, and the Refs that counts for it. */
function setup(citing = () => ({})) {
  const time = clock();
  const host = zoteroHost({ papers: PAPERS, time });
  const { Zotero, library, main } = host;
  const refs = refsPlugin({ citing: citing(library.map(({ id }) => id)) });
  Zotero.Refs = { api: refs.api };
  const { load } = createHarness(host.options);
  const within = load("src/links/within.ts");
  const spec = load("src/columns/within.ts").withinColumn();
  const there = [];
  const news = [];
  main.ZoteroPane.itemsView.getRow = (index) => ({ ref: library[index] });
  within.startWithin(
    (now) => there.push(now),
    (ids) => news.push([...ids]),
  );
  return {
    ...host,
    time,
    refs,
    there,
    news,
    load,
    ...within,
    keys: () => library.map((item) => spec.dataProvider(item)),
    draw: (at) =>
      spec.renderCell(
        at,
        spec.dataProvider(library[at]),
        {},
        false,
        main.document,
      ),
  };
}
const number = (cell) => cell.querySelector(".cell-text");

test("the rows ask together; none is an answer and unknown stays empty", async () => {
  const t = setup(([a, b]) => ({ [a]: 7, [b]: 0 }));
  assert.deepEqual(t.keys(), ["", "", ""]);
  await t.time.pass(50);
  assert.deepEqual(t.refs.counted, [t.library.map(({ id }) => id)]);
  assert.deepEqual(t.keys(), ["00000007", "00000000", ""]);
  // what stayed unknown needs no other look
  assert.deepEqual(t.news, [[t.library[0].id, t.library[1].id]]);
  assert.equal(number(t.draw(0)).textContent, "7");
  assert.equal(number(t.draw(1)).textContent, "0");
  assert.equal(number(t.draw(2)).textContent, "");
  await t.time.pass(5_000);
  assert.equal(t.refs.counted.length, 1, "nobody asks twice without a reason");
});

test("a list that was read counts for the papers it cites, not for itself", async () => {
  const counts = {};
  const t = setup(([a, b]) => Object.assign(counts, { [a]: 1, [b]: 2 }));
  t.keys();
  await t.time.pass(50);
  t.news.length = 0;
  counts[t.library[1].id] = 3;
  for (const listener of t.refs.listeners) listener([t.library[2].id]);
  await t.time.pass(50);
  assert.deepEqual(t.news, [[t.library[1].id]]);
  assert.equal(t.keys()[1], "00000003");
});

test("the column follows Refs as it goes, comes back or is an older one", async () => {
  const t = setup(([a]) => ({ [a]: 1 }));
  t.keys();
  await t.time.pass(50);
  assert.deepEqual(t.there, [true]);
  delete t.Zotero.Refs;
  await t.time.pass(2_000);
  assert.deepEqual(t.there, [true, false]);
  assert.equal(t.keys()[0], "");
  assert.equal(t.refs.listeners.size, 0);
  t.Zotero.Refs = { api: refsPlugin().api };
  await t.time.pass(2_000);
  assert.deepEqual(t.there, [true, false, false]);
  t.Zotero.Refs = { api: t.refs.api };
  await t.time.pass(2_000);
  assert.equal(t.there.at(-1), true);
  t.stopWithin();
  assert.equal(t.refs.listeners.size, 0);
  assert.equal(
    [...t.time.waiting.values()].filter(({ every }) => every).length,
    0,
  );
});

test("a click on the number turns Refs to who cites it; other clicks are Zotero's", async () => {
  const t = setup(([a, b]) => ({ [a]: 7, [b]: 0 }));
  t.keys();
  await t.time.pass(50);
  const press = (node, type, more) => {
    const event = { type, button: 0, stopped: false, ...more };
    event.stopPropagation = () => (event.stopped = true);
    for (const [listener] of node.listeners?.get(type) ?? []) listener(event);
    return event.stopped;
  };
  const seven = number(t.draw(0));
  assert.ok(seven.classList.contains("zest-cell-link"));
  assert.equal(press(seven, "mousedown", { shiftKey: true }), false);
  press(seven, "mouseup", { shiftKey: true });
  assert.deepEqual(t.refs.shown, []);
  assert.equal(press(seven, "mousedown"), true);
  press(seven, "mouseup");
  assert.deepEqual(JSON.parse(JSON.stringify(t.refs.shown)), [
    { itemID: t.library[0].id, list: "citations" },
  ]);
  assert.ok(!number(t.draw(1)).classList.contains("zest-cell-link"));
  // without the way there the number is only a number
  delete t.refs.api.show;
  assert.ok(!number(t.draw(0)).classList.contains("zest-cell-link"));
});

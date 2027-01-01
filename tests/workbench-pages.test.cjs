const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");
const { workbench } = require("./workbench-fixture.cjs");
const { clock } = require("./zotero-fixture.cjs");

/* What the four pages have in common. */

const read = (last) => ({
  seconds: [600],
  pages: 10,
  days: { "2026-09-08": 600 },
  last: new Date(last).getTime(),
});
const PAPERS = [
  {
    title: "Alpha",
    collections: [11],
    reading: read("2026-09-08T10:00:00"),
    marks: [{ text: "from alpha", color: "#ffd400", page: 1 }],
  },
  {
    title: "Beta",
    collections: [11],
    reading: read("2026-09-08T09:00:00"),
    marks: [{ text: "from beta", color: "#ffd400", page: 1 }],
  },
  {
    title: "Gamma",
    collections: [12],
    reading: read("2026-09-08T08:00:00"),
    marks: [{ text: "from gamma", color: "#ffd400", page: 1 }],
  },
];

function setup(options) {
  const app = workbench({
    at: "2026-09-09T12:00:00",
    papers: PAPERS,
    collections: [
      { id: 11, name: "Immunotherapy" },
      { id: 12, name: "Reviews" },
    ],
    ...options,
  });
  /** the library's papers come when `release` is called */
  const slow = () => {
    const { getAll } = app.Zotero.Items;
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    app.Zotero.Items.getAll = async (...args) => {
      await gate;
      return getAll(...args);
    };
    return async () => {
      release();
      await app.pass(300);
    };
  };
  return {
    ...app,
    slow,
    focused: () => app.page().activeElement,
    explained: () => {
      const node = app.find(".zest-page-empty");
      return node.hidden ? "" : node.textContent;
    },
    about: () => app.find(".zest-page-scope").textContent,
    scope: (name) =>
      app.bench().document.querySelector(`[data-scope="${name}"]`),
  };
}

const LISTS = [
  ["reading", ".zest-table-row"],
  ["synthesis", ".zest-evidence [tabindex]"],
];

for (const [id, line] of LISTS)
  test(`${id}: the arrow keys work as soon as the list is there, however late it comes`, async () => {
    const t = setup();
    const release = t.slow();
    await t.open(id, "library");
    assert.equal(t.focused(), t.page().body, "nothing to stand on yet");
    await release();
    assert.ok(t.focused().matches(line), t.focused().className);
    const first = t.focused();
    await t.press("ArrowDown");
    assert.ok(t.focused().matches(line));
    assert.notEqual(t.focused(), first);

    // later repaints leave the keyboard where the reader took it
    await t.press("/", t.focused());
    const field = t.find(".zest-page-search input");
    assert.equal(t.focused(), field);
    await t.notify("modify", "item", [t.library[0].id]);
    await t.pass(1500);
    assert.equal(t.focused(), field);
  });

for (const [id] of LISTS)
  test(`${id}: a late list doesn't take the keyboard from the reader`, async () => {
    const typing = setup();
    const typed = typing.slow();
    await typing.open(id, "library");
    await typing.press("/", typing.page().body);
    const field = typing.find(".zest-page-search input");
    assert.equal(typing.focused(), field);
    await typed();
    assert.equal(typing.focused(), field, "the search is being typed");

    const beside = setup();
    const chosen = beside.slow();
    await beside.open(id, "library");
    const entry = beside.scope("library-1");
    entry.focus();
    entry.dispatch("keydown", { key: "ArrowDown" });
    await chosen();
    assert.equal(
      beside.focused(),
      beside.page().body,
      "the keyboard is in the sidebar",
    );
  });

test("statistics and the way back both answer to the keyboard at once", async () => {
  const t = setup();
  await t.open("reading", "library");
  const row = t.focused();
  assert.ok(row.matches(".zest-table-row"));
  t.find(".zest-strip-days").focus();
  await t.click(".zest-strip-days");
  assert.ok(t.focused().matches(".zest-page-stats"), t.focused().className);
  await t.press("Escape");
  assert.ok(
    t.focused().matches(".zest-table-row"),
    "not the button that was pressed before",
  );
});

test("the last list never stands under the name of the next one", async () => {
  for (const [id, word, lists] of [
    ["reading", "workbench-loading", ".zest-table"],
    ["works", "workbench-loading", ".zest-table"],
    ["synthesis", "matrix-loading", ".zest-evidence"],
    ["stats", "workbench-loading", ".zest-stats"],
  ]) {
    const t = setup();
    await t.open(id, "library");
    t.scope("collection-11").click();
    await t.pass(500);
    assert.doesNotMatch(t.explained(), /loading/);
    const { get } = t.Zotero.Libraries;
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    t.Zotero.Libraries.get = (libraryID) => ({
      ...get(libraryID),
      waitForDataLoad: () => gate,
    });
    t.scope("collection-12").click();
    await t.pass(100);
    assert.doesNotMatch(t.explained(), /loading/, "not for a mere moment");
    await t.pass(300);
    assert.equal(t.explained(), word, id);
    assert.equal(t.about(), "Reviews", id);
    assert.ok(
      t.all(lists).every((node) => node.hidden),
      id,
    );
    release();
    await t.pass(300);
    assert.doesNotMatch(t.explained(), /loading/, id);
    assert.deepEqual(t.did.logged, []);
  }
});

test("the same list is read again without a word", async () => {
  const t = setup();
  await t.open("reading", "library");
  const release = t.slow();
  await t.click(t.scope("library-1"));
  await t.pass(1000);
  assert.equal(t.explained(), "");
  assert.equal(t.find(".zest-table").hidden, false);
  await release();
  assert.equal(t.all(".zest-table-row").length, 3);
});

test("a bar without room gives way step by step and gets everything back", async () => {
  const t = setup();
  await t.open("reading");
  const { observers } = t.page().defaultView;
  const bar = t.find(".zest-page-bar");
  const watcher = [...observers].find(({ nodes }) => nodes.has(bar));
  const steps = () => bar.className.match(/zest-tight-\d/g) ?? [];
  // what the bar needs with nothing given up, with the first step, and so on
  const needs = [900, 700, 600, 500, 300];
  Object.defineProperty(bar, "scrollWidth", {
    get: () => Math.max(bar.clientWidth, needs[steps().length]),
  });
  const at = async (width) => {
    bar.clientWidth = width;
    watcher.callback([]);
    watcher.callback([]);
    await t.pass(20);
    return steps()
      .map((name) => name.at(-1))
      .join("");
  };
  assert.equal(await at(900), "");
  assert.equal(await at(899), "1");
  assert.equal(await at(640), "12");
  assert.equal(await at(500), "123");
  assert.equal(await at(200), "1234");
  assert.equal(await at(1200), "", "nothing is given up for good");
  const name = t.find(".zest-page-scope");
  Object.assign(name, { scrollWidth: 120, clientWidth: 100 });
  assert.equal(await at(900), "", "a name may be cut");
  // three letters of it are no use, so the rest makes room
  Object.defineProperty(name, "clientWidth", {
    get: () => [40, 60, 90][steps().length],
  });
  assert.equal(await at(900), "12");
  // a button without its word still says what it does
  for (const button of bar.querySelectorAll(".zest-page-tools > .zest-btn"))
    if (button.querySelector(".zest-icon")) assert.ok(button.title);
  t.bench().close();
  assert.ok(!observers.has(watcher));
  assert.deepEqual(t.did.logged, []);
});

/* ------------------------------------------------------------------ */

function pressing() {
  const time = clock("2026-09-09T12:00:00");
  const { document } = windowFixture({ time });
  const { afterPress } = createHarness({ globals: { Date: time.Date } }).load(
    "src/ui/press.ts",
  );
  const node = document.createElement("div");
  document.body.append(node);
  let painted = 0;
  const paint = afterPress(node, () => painted++);
  return { time, document, node, paint, painted: () => painted };
}

test("a repaint waits while the button is down, so the click finds its row", async () => {
  const t = pressing();
  t.paint();
  assert.equal(t.painted(), 1, "at once when nothing is pressed");
  t.node.dispatch("mousedown", { button: 0 });
  t.paint();
  t.paint();
  await t.time.pass(300);
  assert.equal(t.painted(), 1);
  t.document.dispatch("mouseup", { button: 0 });
  assert.equal(t.painted(), 1, "the click comes after the release");
  await t.time.pass(10);
  assert.equal(t.painted(), 2, "once, however often it was asked for");
  await t.time.pass(5000);
  assert.equal(t.painted(), 2);
});

test("a right click, or a release nobody heard of, never holds a repaint back for good", async () => {
  const t = pressing();
  // a native menu keeps the release of the button that opened it
  t.node.dispatch("mousedown", { button: 2 });
  t.paint();
  assert.equal(t.painted(), 1);
  t.node.dispatch("mousedown", { button: 0, ctrlKey: true });
  t.paint();
  assert.equal(t.painted(), 1);
  await t.time.pass(1100);
  assert.equal(t.painted(), 2);
});

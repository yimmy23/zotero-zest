const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../package.json");
const { createHarness } = require("./helpers.cjs");
const { clock, DEFAULTS, zoteroHost } = require("./zotero-fixture.cjs");

/* What holds for one column of Zest holds for all of them, new ones too. */

const SWITCH = new RegExp(`^${config.prefsPrefix}\\.(column\\.\\w+\\.enable)$`);
const SWITCHES = Object.keys(DEFAULTS).flatMap(
  (name) => name.match(SWITCH)?.[1] ?? [],
);

const PAPER = {
  author: ["Smith, Ann", "Lee, Bo"],
  venue: "Nature",
  issn: "0028-0836",
  tags: ["#Method", "plain"],
  extra: "rate: 3\nremark: hm\n10 citations (Crossref/DOI) [2026-09-01]",
  marks: [{ text: "one" }],
  reading: { pages: 10, seconds: [60] },
};

/** what was looked up about its journal */
const JOURNAL = {
  key: "issn:0028-0836",
  lookupVersion: 99,
  name: "Nature",
  issn: "0028-0836",
  issns: ["0028-0836"],
  values: [
    { field: "sci", value: "Q1", source: "easyscholar" },
    { field: "sciif", value: "50.5", source: "easyscholar" },
  ],
};

/** Zotero's list, as far as its order and its rows go. */
class Rows {
  _initSortState() {
    this._sortDirection = this.itemTree._sortedColumn.sortDirection;
  }
  _getSortField(field, row) {
    return row[field];
  }
  _compareField(a, b, field) {
    return String(a[field]).localeCompare(String(b[field]));
  }
}

/** The plugin with all of its columns in the list of the main window. */
async function allColumns() {
  const time = clock("2026-10-01T09:00:00");
  let journalIsKnown;
  const host = zoteroHost({
    time,
    papers: [PAPER, { author: "", year: "" }],
    prefs: {
      "rating.display": "column",
      ...Object.fromEntries(SWITCHES.map((name) => [name, true])),
    },
    tagColors: { plain: "#ff6666" },
    mocks: {
      "src/rank/index.ts": (real) => ({
        ...real,
        startRankService(refresh) {
          journalIsKnown = refresh;
          real.startRankService(refresh);
        },
      }),
    },
  });
  const { Zotero, main, library, Item } = host;
  // the other plugin, which alone can count within the library
  Zotero.Refs = {
    api: {
      version: 1,
      savedReferences: async () => [],
      citedWithin: async (ids) => ids.map(() => 4),
      onChange: () => () => {},
    },
  };
  const columns = new Map();
  Zotero.ItemTreeManager = {
    registerColumn(column) {
      const key = `zest-${column.dataKey}`;
      columns.set(key, column);
      return key;
    },
    unregisterColumn: (key) => columns.delete(key),
  };
  const view = main.ZoteroPane.itemsView;
  const rows = [];
  const sorts = [];
  Object.assign(view, {
    _columnPrefs: {},
    _getColumnPrefs: () => view._columnPrefs,
    _sortedColumn: undefined,
    rowProvider: Object.assign(new (class extends Rows {})(), {
      itemTree: view,
    }),
    getRow: (index) => ({ ref: rows[index] }),
    getRowIndexByID: (id) => rows.findIndex((item) => item.id === id),
    invalidateRowCache() {},
    getSortFields: () => [view._sortedColumn?.dataKey],
    sort: async (ids) => void sorts.push(ids),
  });
  view.tree.invalidate = view.tree.invalidateRow = () => {};
  const harness = createHarness(host.options);
  const { readingStore } = harness.load("src/reading/store.ts");
  await readingStore.load();
  harness
    .load("src/core/storage.ts")
    .cache.set("rank", JOURNAL.key, { ...JOURNAL, updated: time.Date.now() });
  const { features } = harness.load("src/features.ts");
  const feature = (name) => features.find(({ id }) => id === name);
  const registered = feature("columns").registered();
  await time.pass(1000);
  await registered;
  feature("sorting")?.window?.(main);
  const [pdf] = library[0].getAttachments().map((id) => Zotero.Items.get(id));
  const draw = (key, item) => {
    rows[0] = item;
    const column = columns.get(key);
    const data = column.dataProvider(item, key);
    const cell = column.renderCell?.(0, data, {}, false, main.document);
    return { data, cell };
  };
  return {
    ...host,
    time,
    readingStore,
    pdf,
    journalIsKnown: () => journalIsKnown([library[0].id]),
    columns,
    view,
    sorts,
    draw,
    others: [new Item("note"), pdf],
  };
}

test("every column puts papers without a value last, both ways, and keeps its direction", async () => {
  const { columns, view } = await allColumns();
  assert.ok(columns.size >= SWITCHES.length, [...columns.keys()].join());
  for (const key of columns.keys()) {
    const papers = ["", "00000002", "", "00000010"].map((value) => ({
      [key]: value,
    }));
    for (const sortDirection of [1, -1]) {
      view._columnPrefs = {};
      view._sortedColumn = { dataKey: key, sortDirection };
      const { rowProvider } = view;
      rowProvider._initSortState();
      const order = [...papers]
        .sort(
          (a, b) =>
            rowProvider._compareField(a, b, key) * rowProvider._sortDirection,
        )
        .map((paper) => paper[key]);
      assert.deepEqual(
        order,
        sortDirection > 0
          ? ["00000002", "00000010", "", ""]
          : ["00000010", "00000002", "", ""],
        `${key}, ${sortDirection}`,
      );
      assert.equal(
        view._columnPrefs[key]?.sortDirection,
        sortDirection,
        `${key} sorts the other way on the next click`,
      );
    }
  }
});

test("every column leaves a note and a file empty", async () => {
  const { columns, draw, others, library, time } = await allColumns();
  // some are asked for when a row is drawn, and come later
  for (const key of columns.keys()) draw(key, library[0]);
  await time.pass(5000);
  for (const key of columns.keys()) {
    const { data, cell } = draw(key, library[0]);
    assert.ok(data, `${key} has nothing to show; give PAPER something for it`);
    if (cell) assert.ok(cell.childElementCount, key);
    for (const item of others) {
      const { data: none, cell: blank } = draw(key, item);
      assert.equal(none, "", `${key}, ${item.kind}`);
      assert.equal(blank?.textContent ?? "", "", `${key}, ${item.kind}`);
      assert.equal(
        blank?.querySelector("svg, button, .zest-star, .zest-status-dot") ??
          null,
        null,
        `${key}, ${item.kind}`,
      );
    }
  }
});

test("every setting that a column reads changes the list, and its order with it", async () => {
  const f = await allColumns();
  const { Zotero, columns, draw, library, view, sorts, time } = f;
  /** read on the way, but nothing in the list is another for them */
  const QUIET = [
    // what a branch of tags got is written down for the next time
    "tags.hues",
    // only tells an older colour from the one that is the accent
    "ui.accent",
  ].map((name) => `${config.prefsPrefix}.${name}`);
  /** how a label is drawn, never where its paper stands */
  const LOOKS = ["nestedTags.linkSymbol", "textTags.color"].map(
    (name) => `${config.prefsPrefix}.${name}`,
  );
  const watched = new Set(
    [...f.prefObservers.values()].map(({ name }) => name),
  );
  const { get } = Zotero.Prefs;
  let asked;
  Zotero.Prefs.get = (name, global) => {
    if (global) asked?.add(name);
    return get(name, global);
  };
  const reads = (run) => {
    asked = new Set();
    run();
    const all = [...asked].filter((name) => !QUIET.includes(name));
    asked = undefined;
    return all;
  };
  for (const key of columns.keys()) draw(key, library[0]);
  await time.pass(5000);
  let sorted = 0;
  for (const [key, column] of columns) {
    const drawn = reads(() => draw(key, library[0]));
    assert.deepEqual(
      drawn.filter((name) => !watched.has(name)),
      [],
      `${key} reads what nobody watches: add it to columns/index.ts`,
    );
    view._sortedColumn = { dataKey: key, sortDirection: 1 };
    for (const name of reads(() => column.dataProvider(library[0], key))) {
      if (LOOKS.includes(name)) continue;
      const was = get(name, true);
      sorts.length = 0;
      await time.pass(1000);
      sorts.length = 0;
      Zotero.Prefs.set(name, typeof was === "boolean" ? !was : `${was}1`, true);
      await time.pass(1000);
      if (columns.has(key))
        assert.ok(sorts.length, `${name} leaves ${key} in its old order`);
      sorted++;
      Zotero.Prefs.set(name, was, true);
      await time.pass(1000);
    }
  }
  assert.ok(sorted >= 10, `${sorted} settings were tried`);
});

test("what is known later puts a list in its order again", async () => {
  const f = await allColumns();
  const { columns, draw, library, view, sorts, time, readingStore, pdf } = f;
  const [paper] = library;
  const read = () =>
    readingStore.addSample(paper.libraryID, paper.key, pdf.key, 1, 600, 10);
  for (const [key, happens] of [
    // these are asked for by the row itself
    ["zest-annots", () => {}],
    ["zest-within", () => {}],
    ["zest-reading", read],
    ["zest-status", read],
    ["zest-pubtags", f.journalIsKnown],
    ["zest-if", f.journalIsKnown],
  ]) {
    assert.ok(columns.has(key), key);
    await time.pass(5000);
    view._sortedColumn = { dataKey: key, sortDirection: 1 };
    sorts.length = 0;
    draw(key, paper);
    happens();
    await time.pass(5000);
    assert.ok(sorts.length, `${key} stays in the order it had without it`);
  }
});

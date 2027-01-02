const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../package.json");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

/* What holds for one column of Zest holds for all of them, new ones too. */

const SWITCHES = [
  "reading",
  "status",
  "rating",
  "tags",
  "textTags",
  "annots",
  "pubtags",
  "if",
  "venue",
  "authors",
  "firstAuthor",
  "lastAuthor",
  "citations",
  "within",
  "remark",
];

const PAPER = {
  author: ["Smith, Ann", "Lee, Bo"],
  venue: "Nature",
  issn: "0028-0836",
  tags: ["#Method", "plain"],
  extra: "rate: 3\nremark: hm\n10 citations (Crossref/DOI) [2026-09-01]",
  marks: [{ text: "one" }],
  reading: { pages: 10, seconds: [60] },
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
  const host = zoteroHost({
    time,
    papers: [PAPER, { author: "", year: "" }],
    prefs: {
      "rating.display": "column",
      ...Object.fromEntries(
        SWITCHES.map((name) => [`column.${name}.enable`, true]),
      ),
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
    getRowIndexByID: () => false,
    invalidateRowCache() {},
    getSortFields: () => [view._sortedColumn?.dataKey],
    sort: async (ids) => void sorts.push(ids),
  });
  view.tree.invalidate = () => {};
  const harness = createHarness(host.options);
  await harness.load("src/reading/store.ts").readingStore.load();
  const { features } = harness.load("src/features.ts");
  const feature = (name) => features.find(({ id }) => id === name);
  const registered = feature("columns").registered();
  await time.pass(1000);
  await registered;
  feature("sorting")?.window(main);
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
  const { columns, draw, others, library } = await allColumns();
  const filled = new Set();
  for (const key of columns.keys()) {
    const { data, cell } = draw(key, library[0]);
    if (data) filled.add(key);
    if (data && cell) assert.ok(cell.childElementCount, key);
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
  assert.ok(filled.size >= 9, `only ${[...filled]} had something to show`);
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

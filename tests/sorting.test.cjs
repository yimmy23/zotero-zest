const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

/** Zotero's own comparison, as far as it matters here (itemTree.js). */
const collator = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
function rowClasses() {
  class Rows {
    _initSortState() {
      this._sortDirection = this.itemTree._sortedColumn.sortDirection;
    }
    _getSortField(field, row) {
      return row[field];
    }
    _compareField(a, b, field) {
      const [x, y] = [a[field], b[field]];
      if (!x !== !y) return x ? -1 : 1;
      return collator.compare(x, y);
    }
  }
  return { Rows, LibraryRows: class extends Rows {} };
}

/** A list of `{ key: value }` rows whose header can be clicked. */
function listOf(rows, LibraryRows) {
  const view = {
    _sortedColumn: undefined,
    _columnPrefs: {},
    _getColumnPrefs: () => view._columnPrefs,
    rows,
    sorts: [],
    tree: { invalidateRow() {}, invalidate() {} },
    invalidateRowCache() {},
    getRowIndexByID: (id) => {
      const at = rows.findIndex((row) => row.id === id);
      return at < 0 ? false : at;
    },
    getSortFields: () => [view._sortedColumn?.dataKey, view.second],
    async sort(ids) {
      view.sorts.push(ids);
    },
    order(dataKey, sortDirection) {
      view._sortedColumn = { dataKey, sortDirection };
      const { rowProvider } = view;
      rowProvider._initSortState();
      return [...rows]
        .sort(
          (a, b) =>
            rowProvider._compareField(a, b, dataKey) *
            rowProvider._sortDirection,
        )
        .map(({ name }) => name)
        .join(" ");
    },
  };
  view.rowProvider = Object.assign(new LibraryRows(), { itemTree: view });
  return view;
}

function harness(views, { columns = {}, globals = {}, mocks = {} } = {}) {
  const windows = views.map((itemsView) => ({
    ZoteroPane: { itemsView },
    Zotero_Tabs: { selectedType: "library" },
  }));
  const timers = new Set();
  const Zotero = {
    ItemTreeManager: {
      registerColumn: ({ dataKey }) => `zest-${dataKey}`,
      unregisterColumn() {},
    },
    getMainWindows: () => windows,
    ...globals,
  };
  const load = () =>
    createHarness({
      globals: { Zotero },
      mocks: {
        "src/utils/timers.ts": {
          setTimeout: (fn) => (timers.add(fn), fn),
          clearTimeout: (fn) => timers.delete(fn),
        },
        ...mocks,
      },
    }).load;
  const first = load();
  const registry = first("src/columns/registry.ts");
  for (const [key, lacking] of Object.entries(columns))
    registry.registerColumn({
      key,
      label: key,
      dataProvider: () => "",
      lacking,
    });
  const flush = () => {
    const due = [...timers];
    timers.clear();
    for (const fn of due) fn();
  };
  return {
    windows,
    load,
    first,
    registry,
    flush,
    sorting: first("src/columns/sorting.ts"),
  };
}

const PAPERS = [
  { name: "none", "zest-count": "", venue: "" },
  { name: "ten", "zest-count": "00000010", venue: "B" },
  { name: "two", "zest-count": "00000002", venue: "A" },
  { name: "part", "zest-count": "999999999.5", venue: "C" },
];
const lacking = (key) => key.startsWith("999999999");

test("papers without a value come last in both directions, for Zest's columns only", () => {
  const { Rows, LibraryRows } = rowClasses();
  const view = listOf(PAPERS, LibraryRows);
  const h = harness([view], { columns: { count: lacking } });
  const [win] = h.windows;
  const own = Rows.prototype._compareField;

  assert.equal(
    view.order("zest-count", -1),
    "none part ten two",
    "Zotero alone turns the whole order round",
  );
  h.sorting.installSorting(win);
  h.sorting.installSorting(win);
  assert.equal(view.order("zest-count", 1), "two ten part none");
  assert.equal(view.order("zest-count", -1), "ten two part none");
  assert.equal(view.order("venue", -1), "none part ten two", "Zotero's own");

  h.sorting.uninstallSorting(win);
  assert.deepEqual(
    Object.getOwnPropertyNames(LibraryRows.prototype),
    ["constructor"],
    "nothing is left on the class",
  );
  assert.equal(LibraryRows.prototype._compareField, own);
});

test("a direction is remembered for a column that Zotero has no entry for", () => {
  const { LibraryRows } = rowClasses();
  const view = listOf(PAPERS, LibraryRows);
  const h = harness([view], { columns: { count: undefined } });
  h.sorting.installSorting(h.windows[0]);

  view.order("venue", 1);
  assert.deepEqual(view._columnPrefs, {}, "Zotero's own are not touched");
  view.order("zest-count", 1);
  assert.equal(view._columnPrefs["zest-count"].sortDirection, 1);
  assert.equal(view._columnPrefs["zest-count"].hidden, false);
  // from here on Zotero changes the entry, and no one else
  const entry = { width: 80 };
  view._columnPrefs["zest-count"] = entry;
  view.order("zest-count", -1);
  assert.deepEqual(entry, { width: 80 });
});

test("two copies of Zest sort side by side, and a wrapper on top of ours stays", () => {
  const { LibraryRows } = rowClasses();
  const view = listOf(PAPERS, LibraryRows);
  const h = harness([view], { columns: { count: lacking } });
  const [win] = h.windows;
  h.sorting.installSorting(win);
  const load = h.load();
  load("src/columns/registry.ts").registerColumn({
    key: "count",
    label: "count",
    dataProvider: () => "",
    lacking,
  });
  const second = load("src/columns/sorting.ts");
  second.installSorting(win);
  const newer = LibraryRows.prototype._compareField;
  h.registry.unregisterAllColumns();
  h.sorting.uninstallAllSorting();
  assert.equal(LibraryRows.prototype._compareField, newer);
  assert.equal(view.order("zest-count", -1), "ten two part none");
});

test("only lists ordered by what has changed are sorted again, hidden ones once they are seen", async () => {
  const { LibraryRows } = rowClasses();
  const rows = [{ id: 1 }, { id: 2 }];
  const [byReading, second, other] = [1, 2, 3].map(() =>
    listOf(rows, LibraryRows),
  );
  const h = harness([byReading, second, other], {
    columns: { reading: undefined, count: undefined },
  });
  const sorts = () =>
    JSON.parse(
      // the ids come from another realm; "all" is a sort of the whole list
      JSON.stringify(
        [byReading, second, other].map((view) =>
          view.sorts.splice(0).map((ids) => ids ?? "all"),
        ),
      ),
    );
  byReading._sortedColumn = { dataKey: "zest-reading" };
  second._sortedColumn = { dataKey: "venue" };
  second.second = "zest-reading";
  other._sortedColumn = { dataKey: "zest-count" };
  h.flush();
  assert.deepEqual(
    sorts().map((all) => all.length),
    [1, 1, 1],
    "a column that appears gives its values to the order Zotero has kept",
  );

  h.registry.refreshItems([2], { resort: ["reading"] });
  h.flush();
  assert.deepEqual(sorts(), [[[2]], [[2]], []], "one paper moves alone");
  h.registry.refreshItems([9], { resort: ["reading"] });
  h.registry.refreshItems([9]);
  h.flush();
  assert.deepEqual(sorts(), [[], [], []], "a paper that isn't in the list");

  h.windows[0].Zotero_Tabs.selectedType = "reader";
  h.registry.refreshItems([1], { resort: ["reading"] });
  h.flush();
  assert.deepEqual(sorts(), [[], [[1]], []]);
  h.registry.sortLate();
  assert.deepEqual(sorts(), [[], [], []], "still behind the reader");
  h.windows[0].Zotero_Tabs.selectedType = "library";
  h.registry.sortLate();
  h.registry.sortLate();
  assert.deepEqual(sorts(), [["all"], [], []], "all of it, and once");
});

/* ---------- journal ranks ---------- */

function rankOrder(journals, prefs = {}) {
  class Item {
    isRegularItem() {
      return true;
    }
  }
  const { LibraryRows } = rowClasses();
  const all = {
    "rank.fields": "xr, sci, sciif",
    "rank.sortBy": "",
    "rank.map": "",
    ...prefs,
  };
  const record = (item) =>
    item.values && {
      values: Object.entries(item.values).map(([field, value]) => ({
        field,
        value,
        source: "dataset",
      })),
    };
  const h = harness([], {
    globals: { Item, locale: "zh-CN", Prefs: { get: () => true } },
    mocks: {
      "src/utils/prefs.ts": { getPref: (key) => all[key] },
      "src/utils/locale.ts": { getString: (id) => id, listed: String },
      "src/rank/index.ts": (real) => ({
        ...real,
        requestJournalRecord: record,
        getJournalRecord: record,
      }),
    },
  });
  const spec = h.first("src/columns/pubTags.ts").publicationTagsColumn();
  h.registry.registerColumn(spec);
  const rows = Object.entries(journals).map(([name, values]) => ({
    name,
    "zest-pubtags": spec.dataProvider(Object.assign(new Item(), { values })),
  }));
  const view = listOf(rows, LibraryRows);
  const win = { ZoteroPane: { itemsView: view } };
  h.sorting.installSorting(win);
  return [1, -1].map((direction) => view.order("zest-pubtags", direction));
}

const JOURNALS = {
  unknown: undefined,
  core: { cscd: "核心库" },
  onlyIF: { sciif: "100.3" },
  onlyQ1: { sci: "Q1", sciif: "30.0" },
  zone4: { xr: "医学4区", sci: "Q4", sciif: "<0.1" },
  zone2: { xr: "医学2区", sci: "Q1", sciif: "60" },
  zone1: { xr: "医学1区" },
  zone1Q1low: { xr: "医学1区", sci: "Q1", sciif: "9.9" },
  zone1Q1high: { xr: "医学1区", sci: "Q1", sciif: "10.2" },
};

test("ranks are compared field by field, also where a journal lacks one", () => {
  const [best, worst] = rankOrder(JOURNALS);
  assert.equal(
    best,
    "zone1Q1high zone1Q1low zone1 zone2 zone4 onlyQ1 onlyIF core unknown",
  );
  assert.match(worst, /^zone4 zone2 zone1 .*unknown$/);
  assert.match(worst, /zone1Q1high (core|only)/, "no zone stays behind");
});

test("the reader's own order: a minus is from high to low, and no value is last", () => {
  const only = (fields) =>
    Object.fromEntries(
      Object.entries(JOURNALS).filter(([name]) => fields.includes(name)),
    );
  const some = only(["core", "onlyIF", "zone4", "zone2", "zone1Q1low"]);
  const first = (sortBy) => rankOrder(some, { "rank.sortBy": sortBy })[0];
  assert.equal(first("sciif"), "zone4 zone1Q1low zone2 onlyIF core");
  assert.equal(first("-sciif"), "onlyIF zone2 zone1Q1low zone4 core");
  assert.equal(first("sci, -sciif"), "zone2 zone1Q1low zone4 onlyIF core");
  assert.equal(first("-sci, sciif"), "zone4 zone1Q1low zone2 onlyIF core");
});

test("a rewritten label keeps its place", () => {
  const some = {
    q2: { sci: "Q2" },
    q1: { sci: "Q1" },
  };
  assert.equal(
    rankOrder(some, {
      "rank.fields": "sci",
      "rank.map": "Q1=top, Q2=good",
    })[0],
    "q1 q2",
  );
});

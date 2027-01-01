const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

const resolved = (percentiles, extra = {}) => ({
  value: 12.3,
  field: "sciif",
  raw: "12.30",
  source: "easyscholar",
  ...(percentiles && {
    jcr: {
      year: 2024,
      categories: percentiles.map((percentile, i) => ({
        name: `Category ${i + 1}`,
        percentile,
        ...(i === 0 && { rank: "12/100" }),
      })),
    },
  }),
  ...extra,
});

function columnHarness({
  metric = resolved(),
  prefs = {},
  record = { key: "journal:example", values: [] },
  realResolver = false,
} = {}) {
  const win = windowFixture();
  const calls = [];
  class Item {
    isRegularItem() {
      return true;
    }
  }
  const item = new Item();
  win.ZoteroPane = { itemsView: { getRow: () => ({ ref: item }) } };
  const h = createHarness({
    globals: { Zotero: { Item } },
    mocks: {
      "src/utils/prefs.ts": { getPref: (key) => prefs[key] },
      "src/utils/timers.ts": {},
      "src/utils/locale.ts": {
        getString: (id, { args } = {}) =>
          args
            ? `${id} ${JSON.stringify(args)}`
            : { "if-marker-five-year": "5Y", "if-marker-oa": "OA 2y" }[id] ||
              id,
      },
      "src/rank/index.ts": {
        requestJournalRecord: () => record,
        getJournalRecord: () => record,
        journalKeyOf: () => ({ key: record.key }),
      },
      ...(realResolver
        ? {}
        : {
            "../rank/impactFactor": {
              resolveImpactFactor(rec, field) {
                if (!rec) return undefined;
                assert.equal(rec, record);
                calls.push(field);
                return metric;
              },
            },
          }),
    },
  });
  const column = h.load("src/columns/pubTags.ts").impactFactorColumn();
  return {
    column,
    item,
    win,
    calls,
    render() {
      return column.renderCell(
        0,
        column.dataProvider(item),
        {},
        false,
        win.document,
      );
    },
  };
}

test("alternative IF values have a visible metric label from the resolved field", () => {
  for (const [field, marker] of [
    ["sciif5", "5Y"],
    ["OA2yr", "OA 2y"],
    ["JournalScore", "Jou…"],
  ]) {
    const h = columnHarness({
      record: {
        key: "journal:example",
        values: [{ field, value: "0.00", source: "dataset" }],
      },
      realResolver: true,
      prefs: { "if.field": field === "JournalScore" ? field : "sciif" },
    });
    const cell = h.render();
    assert.equal(cell.querySelector(".zest-if-kind")?.textContent, marker);
    assert.equal(cell.querySelector(".cell-text").textContent, "0.0");
    assert.ok(cell.getAttribute("aria-label").includes(field));
    assert.equal(h.column.dataProvider(h.item), "00000000");
  }
  assert.equal(columnHarness().render().querySelector(".zest-if-kind"), null);
});

test("standard-only IF leaves alternatives unsorted and empty, preserves zero JIF and restores the preferred metric", () => {
  const prefs = { "if.field": "oa2yr", "if.standardOnly": true };
  const record = {
    key: "journal:example",
    values: [
      { field: "sciif5", value: "8.6", source: "dataset" },
      { field: "oa2yr", value: "6.1", source: "openalex" },
    ],
  };
  const h = columnHarness({ record, realResolver: true, prefs });
  assert.equal(h.column.dataProvider(h.item), "");
  const missing = h.render();
  assert.equal(missing.textContent, "");
  assert.match(missing.getAttribute("aria-label"), /if-standard-missing/);
  record.values.push({ field: "SCIIF", value: "0", source: "dataset" });
  assert.equal(h.column.dataProvider(h.item), "00000000");
  assert.equal(h.render().textContent, "0.0");
  prefs["if.standardOnly"] = false;
  assert.equal(h.column.dataProvider(h.item), "00006100");
  assert.equal(h.render().querySelector(".zest-if-kind").textContent, "OA 2y");
});

test("IF preferences invalidate rows and re-sort only windows sorted on the IF column", async () => {
  const observers = new Map();
  const timers = new Set();
  const makeView = (field) => ({
    getSortField: () => field,
    invalidateRowCache(all) {
      if (all) this.invalidated = true;
    },
    tree: {
      invalidate() {
        this.painted = true;
      },
    },
    async sort() {
      this.sorts = (this.sorts || 0) + 1;
      if (this.sorts === 1) throw new Error("sort unavailable");
    },
  });
  const sorted = makeView("plugin-if");
  const other = makeView("title");
  const h = createHarness({
    globals: {
      Zotero: {
        Prefs: {
          get: () => true,
          registerObserver: (key, fn) => observers.set(key, fn),
        },
        Notifier: { registerObserver() {} },
        ItemTreeManager: {
          registerColumn: ({ dataKey }) => "plugin-" + dataKey,
        },
        getMainWindows: () =>
          [sorted, other].map((itemsView) => ({ ZoteroPane: { itemsView } })),
      },
    },
    mocks: {
      "src/utils/locale.ts": { getString: (id) => id },
      "src/utils/timers.ts": {
        setTimeout: (fn) => {
          timers.add(fn);
          return fn;
        },
        clearTimeout: (fn) => timers.delete(fn),
      },
      "src/reading/store.ts": { readingStore: { onChange: () => () => {} } },
      "src/rank/index.ts": { startRankService() {} },
      "src/rank/sources/localDataset.ts": { loadDatasets: async () => {} },
      "src/annots/density.ts": { startAnnotationWatch() {} },
      "src/panes/paneState.ts": { refreshInfoSections() {} },
      "src/links/within.ts": { startWithin() {} },
      "src/columns/titleDecor.ts": {},
    },
  });
  h.load("src/columns/index.ts").registerAllColumns();
  const flush = async () => {
    for (const fn of timers) fn();
    timers.clear();
    await Promise.resolve();
  };
  await Promise.resolve();
  timers.clear();
  const changed = (key) => observers.get("extensions.zotero.zest." + key)();
  changed("if.standardOnly");
  changed("rank.ttlDays");
  await flush();
  assert.equal(sorted.invalidated, true);
  assert.equal(other.invalidated, true);
  assert.equal(sorted.sorts, 1);
  assert.equal(
    sorted.tree.painted,
    true,
    "a failed sort leaves the new values visible",
  );
  changed("if.field");
  await flush();
  assert.equal(sorted.sorts, 2);
  changed("titleDecor.unreadBold");
  await flush();
  assert.equal(sorted.sorts, 2, "what only changes the drawing sorts nothing");
  assert.equal(other.sorts, undefined);
});

test("IF number, sort key and tooltip share the resolved field rather than the preferred missing field", () => {
  const h = columnHarness({
    metric: resolved(undefined, {
      field: "sciif5",
      value: 8.6,
      raw: "8.60",
      source: "dataset",
    }),
    prefs: { "if.field": "missing" },
  });
  const cell = h.render();
  assert.equal(h.column.dataProvider(h.item), "00008600");
  assert.equal(cell.querySelector(".cell-text").textContent, "8.6");
  assert.match(cell.getAttribute("aria-label"), /"field":"sciif5"/);
  assert.match(cell.getAttribute("aria-label"), /"source":"rank-source-own"/);
  assert.match(cell.getAttribute("aria-label"), /"value":"8.60"/);
  assert.match(cell.getAttribute("aria-label"), /if-percentile-not-applicable/);
  assert.deepEqual(h.calls, ["missing", "missing", "missing"]);
  assert.match(cell.title, /"field":"sciif5"/);
});

test("unknown metrics are empty but genuine zero remains visible and sortable", () => {
  const unknown = columnHarness({ metric: null });
  assert.equal(unknown.column.dataProvider(unknown.item), "");
  assert.equal(unknown.render().querySelector(".cell-text").textContent, "");
  const zero = columnHarness({
    metric: resolved(undefined, {
      value: 0,
      raw: "0.00",
      field: "oa2yr",
      source: "openalex",
    }),
  });
  assert.equal(zero.column.dataProvider(zero.item), "00000000");
  assert.equal(zero.render().querySelector(".cell-text").textContent, "0.0");
});

test("a JIF without a percentile says so instead of making one up", () => {
  const cell = columnHarness().render();
  assert.equal(cell.textContent, "12.3");
  assert.match(cell.getAttribute("aria-label"), /if-percentile-missing/);
  assert.doesNotMatch(cell.title, /if-jcr-detail/);
});

test("the cell is a number; its percentile is in the tooltip, in words", () => {
  for (const percentile of [0, 82.56, 100]) {
    const cell = columnHarness({ metric: resolved([percentile]) }).render();
    assert.deepEqual(
      cell.childNodes.map((node) => node.className),
      ["cell-text"],
      "nothing is drawn around the number",
    );
    assert.equal(cell.textContent, "12.3");
    const shown = `"percentile":${Number(percentile.toFixed(1))}`;
    for (const text of [cell.title, cell.getAttribute("aria-label")]) {
      assert.ok(text.includes(shown), text);
      assert.match(text, /"year":"2024"/);
      assert.match(text, /"rank":"12\/100"/);
    }
  }
});

test("of several categories the tooltip has the first, the description all", () => {
  const cell = columnHarness({ metric: resolved([97.3, 61.2, 84]) }).render();
  assert.equal(cell.title.match(/if-jcr-detail/g).length, 1);
  assert.match(cell.title, /Category 1/);
  for (const name of ["Category 1", "Category 2", "Category 3"])
    assert.ok(cell.getAttribute("aria-label").includes(name));
  assert.match(cell.getAttribute("aria-label"), /"rank":"—"/);
});

test("real metric resolution keeps fallback values, provenance and percentile together", () => {
  const record = {
    key: "journal:example",
    values: [
      { field: "sciif", value: "6.40", source: "dataset" },
      { field: "oa2yr", value: "1.2", source: "openalex" },
    ],
    jcr: {
      year: 2024,
      impactFactor: 6.4,
      source: "dataset",
      categories: [{ name: "Oncology", percentile: 83.2 }],
    },
  };
  const h = columnHarness({
    record,
    realResolver: true,
    prefs: { "if.field": "unavailable" },
  });
  const cell = h.render();
  assert.equal(h.column.dataProvider(h.item), "00006400");
  assert.equal(cell.querySelector(".cell-text").textContent, "6.4");
  assert.match(cell.getAttribute("aria-label"), /"field":"sciif"/);
  assert.match(cell.getAttribute("aria-label"), /"source":"rank-source-own"/);
  assert.doesNotMatch(cell.getAttribute("aria-label"), /openalex/);
  assert.match(cell.title, /"percentile":83.2/);
  // A different preferred metric can never borrow the JIF percentile.
  const alternative = columnHarness({
    record,
    realResolver: true,
    prefs: { "if.field": "oa2yr" },
  }).render();
  assert.equal(alternative.querySelector(".cell-text").textContent, "1.2");
  assert.doesNotMatch(alternative.title, /percentile/);
  assert.match(alternative.getAttribute("aria-label"), /"source":"OpenAlex"/);
});

test("ShowJCR tooltip attributes rank-derived percentiles and each category quartile", () => {
  const metric = resolved([78.4]);
  metric.jcr.provider = "showjcr";
  metric.jcr.percentileMethod = "rank";
  metric.jcr.categories[0].quartile = "Q1";
  const cell = columnHarness({ metric }).render();
  assert.match(cell.getAttribute("aria-label"), /if-jcr-showjcr-derived/);
  assert.match(cell.getAttribute("aria-label"), /Category 1 · Q1/);
});

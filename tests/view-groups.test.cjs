const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { shippedWords, words } = require("./zotero-fixture.cjs");

function view(id, overrides = {}) {
  return {
    id,
    name: id,
    columns: [
      { dataKey: "title", width: 240, ordinal: 0, hidden: false },
      { dataKey: "year", width: 80, ordinal: 1, hidden: false },
      { dataKey: "dateAdded", width: 100, ordinal: 2, hidden: true },
    ],
    sortField: "title",
    sortDirection: 1,
    ...overrides,
  };
}

function fixture(
  saved,
  registeredDataKey,
  prefs = { get: () => true },
  locale = words,
) {
  let nextID = 0;
  const api = createHarness({
    globals: { Zotero: { Prefs: prefs } },
    mocks: {
      "src/utils/locale.ts": locale,
      "src/columns/registry.ts": { registeredDataKey },
      "src/utils/guard.ts": { guard: (_name, fn) => fn },
      "src/core/config.ts": {
        newId: () => `capture-${++nextID}`,
        zestConfig: { get: () => ({ viewGroups: saved }) },
      },
    },
  }).load("src/views/viewGroups.ts");
  function window(initial) {
    let columns, sortField, sortDirection, prefs;
    const win = {
      sorts: [],
      reset(layout) {
        columns = layout.columns.map((col) => ({ ...col }));
        sortField = layout.sortField;
        sortDirection = layout.sortDirection;
        prefs = {};
      },
      mutate(fn) {
        fn(columns);
      },
      ZoteroPane: {
        itemsView: {
          tree: { _columns: { getAsArray: () => columns }, invalidate() {} },
          _getColumnPrefs: () => prefs,
          _storeColumnPrefs: (next) => {
            prefs = next;
          },
          _resetColumns: async () => {
            columns = columns.map((col) => {
              const next = { ...col };
              delete next.sortDirection;
              return { ...next, ...prefs[col.dataKey] };
            });
            const sorted = columns.find((col) => col.sortDirection);
            sortField = sorted?.dataKey;
            sortDirection = sorted?.sortDirection;
          },
          getSortField: () => sortField,
          getSortDirection: () => sortDirection,
          sort: async () => {
            win.sorts.push([sortField, sortDirection]);
          },
        },
      },
    };
    win.reset(initial);
    return win;
  }
  return { api, window };
}

test("cycle advances among saved views with identical visible columns and different sorts", async () => {
  const a = view("A"),
    b = view("B", { sortField: "year", sortDirection: -1 }),
    c = view("C", { sortField: "dateAdded", sortDirection: -1 }),
    f = fixture([a, b, c]),
    win = f.window(a);
  await f.api.applyView(win, b);
  await f.api.cycleView(win, 1);
  assert.deepEqual(win.sorts.at(-1), ["dateAdded", -1]);
  await f.api.cycleView(win, 1);
  assert.deepEqual(win.sorts.at(-1), ["title", 1]);
  await f.api.cycleView(win, -1);
  assert.deepEqual(win.sorts.at(-1), ["dateAdded", -1]);
});

test("complete saved signatures distinguish widths and column order after module reload", async () => {
  const a = view("A"),
    b = view("B"),
    c = view("C");
  b.columns[0].width = 400;
  c.columns[0].ordinal = 1;
  c.columns[1].ordinal = 0;
  const f = fixture([a, b, c]),
    win = f.window(b);
  await f.api.cycleView(win, 1);
  assert.equal(f.api.captureView(win, "current").columns[0].ordinal, 1);
  const fresh = fixture([a, b, c]);
  await fresh.api.cycleView(win, -1);
  assert.equal(fresh.api.captureView(win, "current").columns[0].width, 400);
  assert.equal(fresh.api.captureView(win, "current").columns[0].ordinal, 0);
});

test("remembered identity disambiguates fully identical layouts independently per window", async () => {
  const a = view("A"),
    b = view("B"),
    c = view("C", { sortField: "year", sortDirection: -1 }),
    f = fixture([a, b, c]),
    one = f.window(a),
    two = f.window(a);
  await f.api.applyView(one, b);
  await f.api.applyView(two, a);
  await f.api.cycleView(one, 1);
  assert.deepEqual(one.sorts.at(-1), ["year", -1]);
  await f.api.cycleView(two, 1);
  assert.deepEqual(two.sorts.at(-1), ["title", 1]);
  await f.api.cycleView(two, 1);
  assert.deepEqual(two.sorts.at(-1), ["year", -1]);
});

for (const change of ["sort", "width", "order", "hidden"]) {
  test(`manual ${change} invalidates remembered view identity`, async () => {
    const a = view("A"),
      b = view("B", { sortField: "year", sortDirection: -1 }),
      c = view("C", { sortField: "dateAdded", sortDirection: -1 }),
      f = fixture([a, b, c]),
      win = f.window(a);
    await f.api.applyView(win, b);
    if (change === "sort") win.reset(view("manual", { sortDirection: -1 }));
    else
      win.mutate((columns) => {
        if (change === "width") columns[0].width = 333;
        if (change === "order") columns[0].ordinal = 5;
        if (change === "hidden") columns[0].hidden = true;
      });
    await f.api.cycleView(win, 1);
    assert.deepEqual(
      win.sorts.at(-1),
      ["title", 1],
      "start at first saved view",
    );
  });
}

test("manual changes matching another full view use it, while backward unknown starts at last", async () => {
  const a = view("A"),
    b = view("B", { sortField: "year", sortDirection: -1 }),
    c = view("C", { sortField: "dateAdded", sortDirection: -1 }),
    f = fixture([a, b, c]),
    win = f.window(a);
  await f.api.applyView(win, b);
  win.reset(a);
  await f.api.cycleView(win, 1);
  assert.deepEqual(win.sorts.at(-1), ["year", -1]);
  win.reset(view("manual", { sortDirection: -1 }));
  await f.api.cycleView(win, -1);
  assert.deepEqual(win.sorts.at(-1), ["dateAdded", -1]);
});

test("post-apply identity survives host-normalized widths and unavailable saved columns", async () => {
  const a = view("A"),
    b = view("B"),
    c = view("C", { sortField: "year", sortDirection: -1 });
  b.columns.push({ dataKey: "missing-plugin", ordinal: 3, width: 150 });
  b.columns[0].width = 400;
  const f = fixture([a, b, c]),
    win = f.window(a),
    iv = win.ZoteroPane.itemsView,
    reset = iv._resetColumns;
  iv._resetColumns = async () => {
    await reset();
    win.mutate((columns) => {
      columns[0].width = 399.6;
    });
  };
  await f.api.applyView(win, b);
  await f.api.cycleView(win, 1);
  assert.deepEqual(win.sorts.at(-1), ["year", -1]);
});

// text room measured in Zotero 11 plus 16px of cell padding
for (const [locale, status] of [
  ["zh-CN", 58],
  ["en-US", 104],
])
  test(`widths never cut a short value and keep the title readable in every layout, ${locale}`, () => {
    const { recommendedWidths, LAYOUTS } = fixture(
      [],
      undefined,
      undefined,
      shippedWords(locale),
    ).api;
    const sum = (w) => Object.values(w).reduce((a, b) => a + b, 0);
    const needed = { year: 48, citations: 48, if: 44, status };
    for (const [id, { columns }] of Object.entries(LAYOUTS)) {
      for (let available = 443; available <= 2600; available += 7) {
        const widths = recommendedWidths(columns, available);
        const least = available < 740 ? 180 : 240;
        assert.ok(widths.title >= least, `${id} title at ${available}`);
        assert.ok(sum(widths) <= available, `${id} fits in ${available}`);
        assert.equal(widths.hasAttachment, undefined, "icon column is fixed");
        for (const key of ["year", "authors", "status"])
          assert.ok(widths[key], `${id}: ${key} is always there`);
        for (const [key, width] of Object.entries(needed))
          if (key in widths)
            assert.ok(widths[key] >= width, `${id}: ${key} at ${available}`);
      }
      assert.equal(
        Object.keys(recommendedWidths(columns, 944)).length,
        columns.length - 1,
        `${id} is complete in a 1500px window`,
      );
      // spare room goes to the title once the rest is comfortable
      assert.ok(
        recommendedWidths(columns, 2600).title >
          recommendedWidths(columns, 1700).title + 800,
      );
    }
  });

test("a layout sorts by its own column, or by date added while that is off", async () => {
  for (const [key, expected] of [
    [(name) => `zest-${name}`, ["zest-reading", -1]],
    [() => undefined, ["dateAdded", -1]],
  ]) {
    const f = fixture([], key);
    const win = f.window(
      view("before", {
        columns: ["title", "zest-reading", "dateAdded", "year"].map(
          (dataKey, ordinal) => ({ dataKey, ordinal }),
        ),
      }),
    );
    // columns that never go live only delay the apply
    f.api.LAYOUTS.reading.columns.length = 2;
    assert.equal(await f.api.applyLayout(win, "reading"), true);
    assert.deepEqual(win.sorts.at(-1), expected);
  }
});

test("the first recommended layout can be undone to before its columns existed", async () => {
  const enabled = new Set();
  const set = (key) => {
    const name = /\.column\.(.+)\.enable$/.exec(key)?.[1];
    if (!name) return;
    enabled.add(name);
    // Zotero shows the new column and squeezes the unsized native ones
    win.mutate((columns) => {
      columns[0].width = 30;
      columns.push({
        dataKey: `zest-${name}`,
        width: 90,
        ordinal: columns.length,
        hidden: false,
      });
    });
  };
  const f = fixture(
    [],
    (key) => (enabled.has(key) ? `zest-${key}` : undefined),
    { get: () => false, set },
  );
  const before = view("before");
  for (const dataKey of ["publicationTitle", "hasAttachment"])
    before.columns.push({
      dataKey,
      ordinal: before.columns.length,
      hidden: true,
    });
  const win = f.window(before);
  win.document = { getElementById: () => ({ clientWidth: 1000 }) };
  assert.equal(await f.api.applyLayout(win, "review"), true);
  assert.ok(enabled.has("remark"));
  await f.api.restorePreviousLayout(win);
  const after = f.api.captureView(win, "").columns;
  assert.deepEqual(
    after.filter((col) => !col.hidden).map((col) => col.dataKey),
    ["title", "year"],
  );
  assert.equal(after.find((col) => col.dataKey === "title").width, 240);
});

test("applying a sized layout over unsized native columns is undone completely", async () => {
  const f = fixture([]);
  const original = view("before", {
    columns: [
      { dataKey: "title", ordinal: 0, hidden: false },
      { dataKey: "year", width: 80, ordinal: 1, hidden: false },
    ],
  });
  const win = f.window(original);
  await f.api.applyView(win, view("sized"));
  const prefs = win.ZoteroPane.itemsView._getColumnPrefs();
  assert.equal(prefs.title.width, 240);
  await f.api.restorePreviousLayout(win);
  assert.equal("width" in prefs.title, false, "title shares free space again");
  assert.equal(prefs.year.width, 80);
});

test("the recommended layout writes a width for every resizable column", async () => {
  const f = fixture([], (key) => `zest-${key}`);
  const { LAYOUTS } = f.api;
  const native = ["title", "year", "publicationTitle", "dateAdded"];
  const win = f.window(
    view("before", {
      columns: LAYOUTS.triage.columns.map((key, ordinal) => ({
        dataKey:
          native.includes(key) || key === "hasAttachment" ? key : `zest-${key}`,
        ordinal,
        ...(key === "hasAttachment" ? { fixedWidth: true, width: 16 } : {}),
      })),
    }),
  );
  win.document = {
    getElementById: (id) =>
      id === "zotero-items-tree" ? { clientWidth: 918 } : null,
  };
  assert.equal(await f.api.applyLayout(win, "triage"), true);
  const prefs = win.ZoteroPane.itemsView._getColumnPrefs();
  assert.ok(prefs.title.width >= 180);
  assert.ok(prefs["zest-authors"].width > 0);
  assert.equal(prefs.hasAttachment.width, undefined);
});

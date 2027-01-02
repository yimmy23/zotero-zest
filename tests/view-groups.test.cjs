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
  const harness = createHarness({
    globals: { Zotero: { Prefs: prefs } },
    mocks: {
      "src/utils/locale.ts": locale,
      "src/columns/registry.ts": { registeredDataKey },
      "src/utils/guard.ts": { guard: (_name, fn) => fn },
      "src/core/config.ts": (real) => ({
        ...real,
        newId: () => `capture-${++nextID}`,
        zestConfig: {
          get: () => ({ viewGroups: saved, collectionLayouts: [] }),
        },
      }),
    },
  });
  const api = {
    ...harness.load("src/views/columnPrefs.ts"),
    ...harness.load("src/views/layouts.ts"),
    ...harness.load("src/views/viewGroups.ts"),
    ...harness.load("src/views/viewShortcuts.ts"),
  };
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
      /** What the reader changes, Zotero stores. */
      byHand(fn) {
        fn(columns);
        for (const { dataKey, hidden, ordinal, width } of columns)
          prefs[dataKey] = { ...prefs[dataKey], hidden, ordinal, width };
      },
      ZoteroPane: {
        itemsView: {
          get domEl() {
            return win.document?.getElementById("zotero-items-tree");
          },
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
      win.byHand((columns) => {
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

// measured in Zotero 11 on a Mac: a sign of a header, and the longest status
const LISTS = {
  "zh-CN": {
    sign: 12.8,
    status: 58,
    headers: { year: "年", publicationTitle: "出版物", dateAdded: "添加日期" },
    // what a window of 1280 px has room for
    ordinary: {
      triage: [
        "year",
        "authors",
        "pubtags",
        "citations",
        "status",
        "dateAdded",
      ],
      reading: ["reading", "status", "rating", "authors", "year"],
      review: ["remark", "rating", "status", "authors", "year"],
    },
  },
  "en-US": {
    sign: 6.5,
    status: 104,
    headers: {
      year: "Year",
      publicationTitle: "Publication",
      dateAdded: "Date Added",
    },
    ordinary: {
      triage: ["year", "authors", "pubtags", "status", "dateAdded"],
      reading: ["reading", "status", "rating", "authors", "year"],
      review: ["remark", "rating", "status", "authors", "year"],
    },
  },
};
const ownStrings = {
  authors: "column-authors",
  reading: "column-reading",
  status: "column-status",
  rating: "column-rating",
  remark: "column-remark",
  pubtags: "column-pubtags",
  if: "column-if",
  citations: "column-citations",
  within: "column-within",
};
for (const [locale, { sign, status, headers, ordinary }] of Object.entries(
  LISTS,
))
  test(`a column of a layout can be read, header included, or isn't there, ${locale}`, () => {
    const language = shippedWords(locale);
    const { recommendedWidths, LAYOUTS } = fixture(
      [],
      undefined,
      undefined,
      language,
    ).api;
    const sum = (w) => Object.values(w).reduce((a, b) => a + b, 0);
    const values = { year: 45, citations: 48, if: 44, rating: 76, status };
    const header = (key) =>
      headers[key] ??
      (ownStrings[key] ? language.getString(ownStrings[key]) : "");
    for (const [id, { columns, sortField }] of Object.entries(LAYOUTS)) {
      const at = (available, more) =>
        recommendedWidths(columns, available, {
          sorted: sortField,
          header: (key) => header(key),
          ...more,
        });
      for (let available = 443; available <= 2600; available += 7) {
        const widths = at(available);
        const where = `${id} at ${available}`;
        assert.ok(widths.title >= (available < 723 ? 180 : 246), where);
        assert.ok(sum(widths) <= available, `${where} fits`);
        assert.equal(widths.hasAttachment, undefined, "icon column is fixed");
        for (const key of ["year", "authors", "status"])
          assert.ok(widths[key], `${where}: ${key} is always there`);
        for (const [key, width] of Object.entries(widths)) {
          if (key === "title") continue;
          // the authors alone may be cut, in a list too narrow even for them
          if (key === "authors" && available < 500) continue;
          const arrow = key === sortField ? 18 : 0;
          const least = header(key).length * sign + 16 + arrow;
          assert.ok(width >= least, `${where}: header of ${key}, ${width}`);
          assert.ok(width >= (values[key] ?? 0), `${where}: ${key}, ${width}`);
        }
      }
      assert.deepEqual(
        Object.keys(at(723)).filter((key) => key !== "title"),
        ordinary[id],
        `${id} in an ordinary window`,
      );
      // the English headers of the longest one need a little more
      assert.equal(
        Object.keys(at(id === "triage" ? 1036 : 944)).length,
        columns.length - 1,
        `${id} is complete in a wide window`,
      );
      // spare room goes to the title once the rest is comfortable
      assert.ok(at(2600).title > at(1700).title + 800);
      // larger text asks for wider columns, and so for fewer of them
      const large = at(944, { scale: 1.5 });
      assert.ok(large.status >= status * 1.5);
      assert.ok(large.title >= 246);
      if (id !== "reading")
        assert.ok(Object.keys(large).length < columns.length - 1, id);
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
  const stored = () => win.ZoteroPane.itemsView._getColumnPrefs();
  assert.equal(stored().title.width, 240);
  await f.api.restorePreviousLayout(win);
  const prefs = stored();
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

/**
 * How Zotero 10 and 11 size the columns that have no stored width, and what
 * the browser makes of it: all of them grow alike, and shrink by their size.
 */
function shares(columns, available, measured = available) {
  const stretchy = columns.filter((one) => one.flex && !one.fixedWidth);
  const stiff = columns.filter((one) => !stretchy.includes(one));
  const total = (list) =>
    list.reduce((sum, { width }) => sum + Number(width || 0), 0);
  const part = (measured - total(stiff)) / stretchy.length;
  const sized = columns.map((one) => ({
    ...one,
    width: Number(one.width) || part * one.flex,
  }));
  const loose = sized.filter((one) => !one.fixedWidth);
  const fixed = total(sized) - total(loose);
  const free =
    available - fixed - loose.reduce((n, c) => n + Math.max(0, c.width), 0);
  return Object.fromEntries(
    loose.map(({ dataKey, width }) => {
      const base = Math.max(0, width);
      const own =
        free > 0
          ? base + free / loose.length
          : (base * (available - fixed)) / (available - fixed - free);
      return [dataKey, Math.max(30, Math.round(own))];
    }),
  );
}

/** every column of Zest as it is registered with Zotero */
function registrations() {
  const seen = [];
  const { load } = createHarness({
    globals: {
      Zotero: {
        Prefs: { get: () => true },
        getMainWindows: () => [],
        ItemTreeManager: {
          registerColumn: (options) => (seen.push(options), options.dataKey),
        },
      },
    },
    mocks: { "src/utils/locale.ts": words },
  });
  const { registerColumn } = load("src/columns/registry.ts");
  const specs = {
    reading: "readingColumn",
    status: "statusColumn",
    textTags: "textTagsColumn",
    rating: "ratingColumn",
    within: "withinColumn",
    citations: "citationsColumn",
    remark: "remarkColumn",
    tags: "tagsColumn",
    annotations: "annotationsColumn",
  };
  for (const [file, make] of Object.entries(specs))
    registerColumn(load(`src/columns/${file}.ts`)[make]());
  const ranks = load("src/columns/pubTags.ts");
  const people = load("src/columns/authors.ts");
  for (const make of [
    ranks.publicationTagsColumn,
    ranks.impactFactorColumn,
    ranks.venueColumn,
    people.authorsColumn,
    people.firstAuthorColumn,
    people.lastAuthorColumn,
  ])
    registerColumn(make());
  return seen;
}

const ZOTERO_COLUMNS = [
  { dataKey: "title", flex: 4 },
  { dataKey: "firstCreator", flex: 1 },
  { dataKey: "hasAttachment", fixedWidth: true, width: 32 },
];
const FIRST_COLUMNS = [
  "reading",
  "status",
  "texttags",
  "pubtags",
  "citations",
  "rating",
  "within",
];

test("in a new profile the title keeps its share beside the columns of Zest", () => {
  const all = registrations();
  const first = all.filter(({ dataKey }) => FIRST_COLUMNS.includes(dataKey));
  assert.equal(first.length, FIRST_COLUMNS.length);
  const title = (ours, ...room) =>
    shares([...ZOTERO_COLUMNS, ...ours], ...room).title;
  assert.ok(title(first, 943) >= 300, "an ordinary window");
  assert.ok(title(first, 443) >= 80, "the narrowest window");
  assert.ok(title(first, 943, 443) >= 175, "one made wider after the start");
  assert.ok(title(all, 1140) >= 110, "every column there is");
});

test("the columns of Zest take no more room from stored widths than before", () => {
  const first = registrations().filter(({ dataKey }) =>
    FIRST_COLUMNS.includes(dataKey),
  );
  const stored = [
    { dataKey: "title", flex: 4, width: 300 },
    { dataKey: "firstCreator", flex: 1, width: 120 },
    ZOTERO_COLUMNS[2],
  ];
  const before = first.map((one) => ({ ...one, flex: undefined }));
  for (const available of [443, 643, 943, 1400])
    assert.deepEqual(
      shares([...stored, ...first], available),
      shares([...stored, ...before], available),
    );
});

test("a width below zero is neither kept nor stays in the preferences", async () => {
  const f = fixture([]);
  const narrow = view("narrow");
  narrow.columns[0].width = -18;
  const win = f.window(narrow);
  const { itemsView } = win.ZoteroPane;
  const captured = f.api.captureView(win, "mine");
  assert.equal(captured.columns[0].width, undefined);
  assert.equal(captured.columns[1].width, 80);
  assert.equal(f.api.copyColumns(itemsView).title.width, undefined);
  // what 2.1.0 and older could leave behind
  itemsView._storeColumnPrefs({ title: { width: -18 }, year: { width: 64 } });
  assert.equal(f.api.dropImpossibleWidths(itemsView), true);
  assert.deepEqual(itemsView._getColumnPrefs(), {
    title: {},
    year: { width: 64 },
  });
  assert.equal(f.api.dropImpossibleWidths(itemsView), false);
});

test("what a list takes beyond the window is not there for a layout", () => {
  const { api } = fixture([]);
  const list = (clientWidth, right, left = 0) => ({
    domEl: {
      clientWidth,
      ownerDocument: { defaultView: { innerWidth: 1000 } },
      closest: () => ({ getBoundingClientRect: () => ({ left, right }) }),
    },
  });
  assert.equal(api.listWidth(list(443, 1000)), 443);
  assert.equal(api.listWidth(list(756, 1313)), 443, "pushed wider");
  assert.equal(api.listWidth(list(756, 1000, -313)), 443, "right to left");
  assert.equal(api.listWidth(list(0, 1313)), 0, "collapsed");
  assert.equal(api.listWidth({ domEl: { clientWidth: 500 } }), 500);
});

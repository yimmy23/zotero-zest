const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const NATIVE = [
  "title",
  "firstCreator",
  "year",
  "publicationTitle",
  "dateAdded",
  "hasAttachment",
];

const LABELS = {
  "zotero.items.publicationTitle": "Publication",
  "zotero.items.dateAdded": "Date Added",
};

const copy = (value) => JSON.parse(JSON.stringify(value));

/** A main window whose item list keeps its columns the way Zotero does. */
function setup({ saved = [], without = [] } = {}) {
  const time = clock();
  const host = zoteroHost({
    time,
    papers: [{}],
    // what a first layout would turn on is on already
    prefs: { "layout.seeded": true },
  });
  const harness = createHarness({
    ...host.options,
    mocks: {
      ...host.options.mocks,
      "src/columns/registry.ts": (real) => ({
        ...real,
        registeredDataKey: (key) =>
          without.includes(key) ? undefined : `zest-${key}`,
      }),
    },
  });
  const views = {
    ...harness.load("src/views/layouts.ts"),
    ...harness.load("src/views/viewGroups.ts"),
    ...harness.load("src/views/viewMenu.ts"),
    ...harness.load("src/views/viewShortcuts.ts"),
  };
  const { zestConfig } = harness.load("src/core/config.ts");
  const keys = [
    ...NATIVE,
    ...new Set(
      Object.values(views.LAYOUTS).flatMap(({ columns }) => [...columns]),
    ),
  ].filter((key, at, all) => all.indexOf(key) === at && !without.includes(key));
  // Zotero names its own headers and looks the names up when it draws them
  host.Zotero.getString = (name) => LABELS[name] ?? name;
  let columns = keys.map((key, ordinal) => ({
    dataKey: NATIVE.includes(key) ? key : `zest-${key}`,
    label: NATIVE.includes(key) ? `zotero.items.${key}` : `<${key}>`,
    ordinal,
    width: 80,
    hidden: ordinal > 2,
  }));
  let prefs = {};
  const { itemsView } = host.main.ZoteroPane;
  Object.defineProperty(itemsView, "domEl", {
    get: () => host.main.document.getElementById("zotero-items-tree"),
  });
  Object.assign(itemsView, {
    tree: { _columns: { getAsArray: () => columns }, invalidate() {} },
    _getColumnPrefs: () => copy(prefs),
    _storeColumnPrefs: (next) => (prefs = copy(next)),
    _resetColumns: async () => {
      columns = columns.map((column) => ({
        ...column,
        sortDirection: undefined,
        ...prefs[column.dataKey],
      }));
    },
    getSortField: () => columns.find((one) => one.sortDirection)?.dataKey,
    getSortDirection: () =>
      columns.find((one) => one.sortDirection)?.sortDirection,
    sort: async () => {},
  });
  for (const view of saved)
    zestConfig.update((draft) => draft.viewGroups.push(view));
  const { document } = host.main;
  return {
    ...host,
    ...views,
    document,
    time,
    pass: time.pass,
    /** the columns that are shown, in their order */
    shown: () =>
      columns
        .filter((one) => !one.hidden)
        .sort((a, b) => a.ordinal - b.ordinal)
        .map((one) => one.dataKey),
    /** What the reader changes, Zotero stores. */
    change(key, more) {
      Object.assign(
        columns.find((one) => one.dataKey === key),
        more,
      );
      prefs[key] = { ...prefs[key], ...more };
    },
    own: () => [...zestConfig.get().viewGroups].map(({ name }) => name),
    /** Zotero fills this menu anew each time the header is right-clicked. */
    header() {
      document.getElementById("zotero-column-picker")?.remove();
      const picker = document.createXULElement("menupopup");
      picker.id = "zotero-column-picker";
      document.body.append(picker);
      picker.dispatch("popupshowing");
      picker.dispatch("popupshowing");
      return picker;
    },
  };
}

const own = (id, name, keys, more = {}) => ({
  id,
  name,
  columns: keys.map((dataKey, ordinal) => ({ dataKey, ordinal, width: 100 })),
  sortField: keys[0],
  sortDirection: 1,
  ...more,
});

test("a layout says that it is on and offers the way back", async () => {
  const t = setup();
  const before = t.shown();
  assert.equal(t.currentView(t.main), undefined);
  void t.switchLayout(t.main, "reading");
  await t.pass(10);
  assert.deepEqual(t.shown().slice(0, 3), [
    "title",
    "zest-reading",
    "zest-status",
  ]);
  assert.equal(t.currentView(t.main), "zest-reading");
  assert.deepEqual(t.notices(), ["views-switched[views-layout-reading]"]);
  t.press("views-restore");
  await t.pass(10);
  assert.deepEqual(t.shown(), before);
  // the reader's own columns are none of the layouts
  assert.doesNotMatch(String(t.currentView(t.main)), /^zest-/);

  void t.switchLayout(t.main, "triage");
  await t.pass(10);
  await t.pass(8000);
  assert.deepEqual(t.notices(), [], "the line doesn't stay for good");
  assert.equal(t.currentView(t.main), "zest-triage");
});

test("in a narrow list the line names the columns that found no room", async () => {
  const t = setup();
  const list = t.document.createElement("div");
  list.id = "zotero-items-tree";
  list.clientWidth = 430;
  t.document.body.append(list);
  void t.switchLayout(t.main, "triage");
  await t.pass(10);
  assert.ok(!t.shown().includes("publicationTitle"));
  assert.ok(!t.shown().includes("zest-if"));
  assert.ok(t.shown().includes("zest-status"));
  assert.deepEqual(t.notices(), [
    "views-switched-narrow[views-layout-triage, Publication & <pubtags> & <if> & <citations> & <within> & Date Added]",
  ]);
  // the same layout again, now that there is room
  list.clientWidth = 1200;
  void t.switchLayout(t.main, "triage");
  await t.pass(10);
  assert.ok(t.shown().includes("publicationTitle"));
  assert.deepEqual(t.notices(), ["views-switched[views-layout-triage]"]);
});

test("the column that Refs counts for is in the layout only while Refs is there", async () => {
  for (const there of [true, false]) {
    const t = setup({ without: there ? [] : ["within"] });
    const list = t.document.createElement("div");
    list.id = "zotero-items-tree";
    list.clientWidth = 1400;
    t.document.body.append(list);
    void t.switchLayout(t.main, "triage");
    await t.pass(10);
    assert.equal(t.shown().includes("zest-within"), there);
    assert.ok(t.shown().includes("zest-citations"));
    assert.equal(t.currentView(t.main), "zest-triage");
    assert.deepEqual(t.notices(), ["views-switched[views-layout-triage]"]);
  }
});

test("columns that were changed by hand are no layout any more", async () => {
  for (const change of [
    (t) => t.change("zest-if", { hidden: true }),
    (t) => t.change("title", { width: 900 }),
    (t) => t.change("year", { ordinal: 40 }),
    (t) => {
      t.change("dateAdded", { sortDirection: undefined });
      t.change("year", { sortDirection: 1 });
    },
  ]) {
    const t = setup();
    await t.applyLayout(t.main, "triage");
    assert.equal(t.currentView(t.main), "zest-triage");
    change(t);
    assert.equal(t.currentView(t.main), undefined, String(change));
  }
});

test("a Zotero whose columns can't be set is left as it is", async () => {
  const t = setup();
  const before = t.shown();
  delete t.main.ZoteroPane.itemsView._storeColumnPrefs;
  void t.switchLayout(t.main, "review");
  await t.pass(10);
  assert.deepEqual(t.shown(), before);
  assert.deepEqual(t.notices(), [], "nothing happened, so nothing is said");
});

test("the menu of the header lists the three, then one's own", async () => {
  const t = setup({
    saved: [own("a", "Grant", ["title", "year"]), own("b", "Talk", ["year"])],
  });
  t.installViewMenu(t.main);
  t.installViewMenu(t.main);
  const menus = () => t.header().querySelectorAll("#zest-views-menu");
  assert.equal(menus().length, 1);
  const lines = () =>
    menus()[0]
      .querySelector("menupopup")
      .children.map((node) =>
        node.localName === "menuseparator"
          ? "-"
          : `${node.hasAttribute("checked") ? "✓ " : ""}${node.getAttribute("label")}`,
      );
  assert.deepEqual(lines(), [
    "views-layout-triage",
    "views-layout-reading",
    "views-layout-review",
    "Grant",
    "Talk",
    "-",
    "views-add",
    "-",
    "views-manage",
  ]);
  const choose = async (label) => {
    menus()[0].querySelector("menupopup").choose(label);
    await t.pass(10);
  };
  await choose("Grant");
  assert.deepEqual(t.shown(), ["title", "year"]);
  assert.deepEqual(t.notices(), ["views-switched[Grant]"]);
  assert.ok(lines().includes("✓ Grant"));
  assert.ok(lines().includes("views-restore"), "now there is a way back");
  await choose("views-layout-triage");
  assert.ok(lines().includes("✓ views-layout-triage"));
  assert.ok(lines().includes("Grant"));

  t.uninstallViewMenu(t.main);
  assert.equal(menus().length, 0);
});

test("the columns on screen can be saved under a name, and gone ones come back", async () => {
  const t = setup({ saved: [own("a", "Grant", ["title", "year"])] });
  t.installViewMenu(t.main);
  const popup = () => t.header().querySelector("#zest-views-menu > menupopup");
  t.answers.prompt = "  Talk ";
  popup().choose("views-add");
  assert.deepEqual(t.own(), ["Grant", "Talk"]);
  assert.equal(t.captureView(t.main, "").columns.length > 3, true);
  t.answers.prompt = null;
  popup().choose("views-add");
  assert.deepEqual(t.own(), ["Grant", "Talk"], "Cancel saves nothing");

  const [grant] = t.views();
  t.dropView(grant.id);
  assert.deepEqual(t.own(), ["Talk"]);
  assert.deepEqual(t.notices(), ["views-deleted[Grant]"]);
  t.press("notice-undo");
  await t.pass(0);
  assert.deepEqual(t.own(), ["Grant", "Talk"], "in its place");
});

test("Alt with , and . goes through one's own layouts, but not while typing", async () => {
  const t = setup({
    saved: [own("a", "Grant", ["title", "year"]), own("b", "Talk", ["year"])],
  });
  t.installViewShortcuts(t.main);
  t.installViewShortcuts(t.main);
  const search = t.document.createElement("input");
  t.document.body.append(search);
  const key = async (more, node = t.document.body) => {
    const event = node.dispatch("keydown", { altKey: true, ...more });
    await t.pass(10);
    return event.defaultPrevented;
  };
  assert.equal(await key({ key: "." }), true);
  assert.deepEqual(t.shown(), ["title", "year"]);
  // on a Mac Alt and the full stop make "≥"
  await key({ key: "≥", code: "Period" });
  assert.deepEqual(t.shown(), ["year"]);
  await key({ key: "." });
  assert.deepEqual(t.shown(), ["title", "year"], "and round again");
  await key({ key: "," });
  assert.deepEqual(t.shown(), ["year"]);
  for (const [more, node] of [
    [{ key: "." }, search],
    [{ key: ".", metaKey: true }],
    [{ key: ".", ctrlKey: true }],
    [{ key: ".", altKey: false }],
  ]) {
    assert.equal(await key(more, node), false);
    assert.deepEqual(t.shown(), ["year"]);
  }
  t.uninstallViewShortcuts(t.main);
  assert.equal(await key({ key: "." }), false);
});

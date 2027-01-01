const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const COMMON = "item-tree-main-default";
const copy = (value) => JSON.parse(JSON.stringify(value));

/**
 * An item tree that keeps its columns in sets the way Zotero 10 and 11 do:
 * `setId` names the set, and is asked before the list of a selection is
 * loaded.
 */
function setup() {
  const time = clock();
  const host = zoteroHost({
    time,
    papers: [{}],
    prefs: { "layout.seeded": true },
  });
  const { Zotero, main } = host;
  const folders = new Map();
  const collection = (id, parentID = false) => {
    const one = {
      id,
      key: `KEY0000${id}`,
      name: `C${id}`,
      parentID,
      libraryID: 1,
    };
    folders.set(id, one);
    return one;
  };
  Object.assign(Zotero.Collections, {
    get: (id) => folders.get(id) ?? false,
    getByLibraryAndKey: (libraryID, key) =>
      [...folders.values()].find(
        (one) => one.libraryID === libraryID && one.key === key,
      ) ?? false,
  });
  Zotero.Libraries.get = (id) =>
    ({
      1: { libraryType: "user", name: "My Library" },
      2: { libraryType: "group", name: "Lab" },
      3: { libraryType: "feed", name: "News" },
    })[id];
  const row = (ref, type = "collection", visibilityGroup = "default") => ({
    ref,
    visibilityGroup,
    isCollection: () => type === "collection",
    isLibrary: () => type === "library",
    getName: () => ref.name,
  });
  const keys = [
    "title",
    "year",
    "publicationTitle",
    "dateAdded",
    "hasAttachment",
  ];
  const harness = createHarness({
    ...host.options,
    mocks: {
      ...host.options.mocks,
      "src/columns/registry.ts": (real) => ({
        ...real,
        registeredDataKey: (key) => `zest-${key}`,
      }),
    },
  });
  const load = (from) => ({
    ...from.load("src/views/viewGroups.ts"),
    ...from.load("src/views/viewMenu.ts"),
    ...from.load("src/views/columnSets.ts"),
    ...from.load("src/core/config.ts"),
  });
  const t = load(harness);
  const { LAYOUTS } = harness.load("src/views/layouts.ts");
  for (const { columns } of Object.values(LAYOUTS))
    for (const key of columns)
      if (!keys.includes(key) && !keys.includes(`zest-${key}`))
        keys.push(`zest-${key}`);

  const sets = { [COMMON]: {} };
  const draws = [];
  class ItemTree {
    async setId(id) {
      await undefined;
      if (this.id === id) return false;
      if (this.id) sets[this.id] = this.prefs;
      this.id = id;
      await undefined;
      this.prefs = copy(sets[id] ?? {});
      this._columns = this._sortedColumn = null;
      this._getColumns();
      return true;
    }
  }
  class CollectionTree extends ItemTree {
    id = null;
    prefs = {};
    collectionTreeRows = [];
    domEl = { clientWidth: 1400 };
    onRefresh = {
      waiting: [],
      addListener: (fn) => this.onRefresh.waiting.push(fn),
    };
    /** The table: none before the first list, and it is drawn a little later. */
    draw() {
      const columns = this._getColumns().map((one) => ({ ...one }));
      this.tree = {
        _columns: { getAsArray: () => columns },
        invalidate() {},
      };
    }
    _getColumns() {
      if (!this.collectionTreeRows.length) return [];
      if (this._columns) return this._columns;
      this._columns = keys.map((dataKey, ordinal) => ({
        dataKey,
        label: dataKey,
        ordinal,
        hidden: ordinal > 2,
        ...this.prefs[dataKey],
      }));
      this._sortedColumn =
        this._columns.find((one) => one.sortDirection) ?? this._sortedColumn;
      // until a header is clicked, the prefs don't say what it is sorted by
      this._sortedColumn ??= this._columns.find((one) => !one.hidden);
      return this._columns;
    }
    _getColumnPrefs() {
      return this.prefs;
    }
    _storeColumnPrefs(prefs) {
      sets[this.id] = this.prefs = prefs;
      this._columns = null;
    }
    async _resetColumns() {
      draws.push(this.id);
      this._columns = null;
      await new Promise((done) => setImmediate(done));
      this.draw();
    }
    getSortField() {
      this._getColumns();
      return this._sortedColumn?.dataKey;
    }
    getSortDirection() {
      const field = this.getSortField();
      const column = this._getColumns().find((one) => one.dataKey === field);
      return column?.sortDirection || 1;
    }
    async sort() {}
  }
  const tree = new CollectionTree();
  main.ZoteroPane.itemsView = tree;
  const shown = () =>
    tree
      ._getColumns()
      .filter((one) => !one.hidden)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((one) => one.dataKey);
  /** what Zotero does when something is selected */
  const go = async (...rows) => {
    tree.collectionTreeRows = rows;
    const { visibilityGroup } = rows[0];
    const changed = await tree.setId(`item-tree-main-${visibilityGroup}`);
    tree.draw();
    for (const fn of tree.onRefresh.waiting.splice(0)) fn();
    await time.pass(10);
    return changed;
  };
  return {
    ...host,
    ...t,
    folders,
    harness,
    load,
    tree,
    sets,
    draws,
    shown,
    go,
    row,
    collection,
    CollectionTree,
    ItemTree,
    pass: time.pass,
    give: (...pairs) =>
      t.zestConfig.update((draft) => {
        draft.collectionLayouts = pairs.map(([place, layout]) => ({
          place,
          layout,
        }));
      }),
    byHand(key, more) {
      tree._storeColumnPrefs({
        ...tree.prefs,
        [key]: { ...tree.prefs[key], ...more },
      });
      tree.draw();
    },
  };
}

const READING = "zest-reading";

test("a collection with a layout has columns of its own, and all others keep theirs", async () => {
  const t = setup();
  const thesis = t.collection(1);
  const methods = t.collection(2, 1);
  const other = t.collection(3);
  const stop = t.startColumnSets();
  await t.go(t.row(other));
  t.byHand("year", { width: 77, hidden: false, ordinal: 1 });
  const common = copy(t.tree.prefs);
  const before = t.shown();
  t.give(["user/KEY00001", READING]);
  await t.pass(10);

  assert.equal(await t.go(t.row(thesis)), true, "Zotero sorts the list anew");
  assert.deepEqual(t.shown().slice(0, 2), ["title", "zest-reading"]);
  assert.equal(t.tree.getSortField(), "zest-reading");
  assert.equal(t.currentView(t.main), READING);
  const set = t.tree.id;
  assert.match(set, /^item-tree-main-zest-.+-default$/);
  await t.go(t.row(methods));
  assert.equal(t.tree.id, set, "what is below it has the same ones");

  await t.go(t.row(other));
  assert.equal(t.tree.id, COMMON);
  assert.deepEqual(copy(t.tree.prefs), common);
  assert.deepEqual(t.shown(), before);

  // Zest goes while one is open: the columns of all are back
  await t.go(t.row(thesis));
  await stop();
  assert.equal(t.tree.id, COMMON);
  assert.deepEqual(copy(t.tree.prefs), common);
  assert.ok(!Object.hasOwn(t.CollectionTree.prototype, "setId"));
  await t.go(t.row(thesis));
  assert.equal(t.tree.id, COMMON);
});

test("the nearest one counts: collection, parent, library", async () => {
  const t = setup();
  const parent = t.collection(1);
  const child = t.collection(2, 1);
  const other = t.collection(3);
  const library = t.row({ libraryID: 1, name: "My Library" }, "library");
  const trash = t.row({ libraryID: 1 }, "trash");
  const group = t.row({ libraryID: 2, name: "Lab" }, "library");
  const stop = t.startColumnSets();
  t.give(
    ["user", "zest-triage"],
    ["user/KEY00001", READING],
    ["user/KEY00002", "zest-review"],
    ["group-99", READING],
  );
  const name = async (...rows) => {
    await t.go(...rows);
    return t.tree.id === COMMON
      ? COMMON
      : t.tree.id.replace(/^item-tree-main-|-default$/g, "");
  };
  assert.equal(await name(t.row(child)), "zest-user-KEY00002");
  assert.equal(await name(t.row(parent)), "zest-user-KEY00001");
  assert.equal(await name(t.row(other)), "zest-user");
  assert.equal(await name(library), "zest-user");
  assert.equal(await name(trash), "zest-user");
  assert.equal(await name(group), "zest-group-99");
  // several rows: only when they agree
  assert.equal(await name(t.row(other), library), "zest-user");
  assert.equal(await name(t.row(other), t.row(parent)), COMMON);
  // Zotero keeps those of feeds itself
  const feed = t.row({ libraryID: 3 }, "feed", "feed");
  await t.go(feed);
  assert.equal(t.tree.id, "item-tree-main-feed");
  t.give();
  await t.pass(10);
  assert.equal(
    t.tree.id,
    "item-tree-main-feed",
    "a change leaves a feed alone",
  );
  await stop();
});

test("a set follows its layout until it is changed by hand", async () => {
  const t = setup();
  const [a, b] = [t.row(t.collection(1)), t.row(t.collection(2))];
  const stop = t.startColumnSets();
  t.zestConfig.update((draft) => {
    draft.viewGroups.push({
      id: "mine",
      name: "Mine",
      columns: [{ dataKey: "title", ordinal: 0, width: 300 }],
      sortField: "title",
      sortDirection: 1,
    });
  });
  t.give(["user/KEY00001", "mine"], ["user/KEY00002", "mine"]);
  await t.go(a);
  assert.deepEqual(t.shown(), ["title"]);
  assert.equal(t.changedLayout(t.main), undefined);
  t.byHand("year", { hidden: false });
  assert.equal(t.changedLayout(t.main).name, "Mine");
  await t.go(b);
  assert.deepEqual(t.shown(), ["title"]);
  await t.go(a);
  assert.deepEqual(t.shown(), ["title", "year"], "it stays as it was left");

  // the change goes into the layout: the other one has it from now on
  t.saveInto(t.main, "mine");
  assert.equal(t.currentView(t.main), "mine");
  await t.go(b);
  assert.deepEqual(t.shown(), ["title", "year"]);
  // one that was changed meanwhile stays
  t.byHand("dateAdded", { hidden: false });
  await t.go(a);
  t.byHand("year", { hidden: true });
  t.saveInto(t.main, "mine");
  await t.go(b);
  assert.deepEqual(t.shown(), ["title", "year", "dateAdded"]);
  // another layout for it: that one, whatever was changed
  t.give(["user/KEY00001", "mine"], ["user/KEY00002", READING]);
  await t.pass(10);
  assert.equal(t.currentView(t.main), READING);
  assert.equal(t.draws.at(-1), t.tree.id, "the list in front is drawn anew");
  await stop();
});

test("a choice in such a collection is for that collection", async () => {
  const t = setup();
  const [a, b] = [t.row(t.collection(1)), t.row(t.collection(2))];
  const stop = t.startColumnSets();
  await t.go(b);
  const common = t.shown();
  await t.go(a);
  await t.assignLayout(t.main, "user/KEY00001", "C1", READING);
  await t.pass(10);
  assert.equal(t.currentView(t.main), READING);
  const given = () =>
    [...t.zestConfig.get().collectionLayouts].map((one) => one.layout);
  assert.deepEqual(given(), [READING]);
  assert.deepEqual(t.notices(), ["views-given[C1, views-layout-reading]"]);

  void t.switchLayout(t.main, "review");
  await t.pass(10);
  assert.deepEqual(given(), ["zest-review"]);
  t.press("views-restore");
  await t.pass(10);
  assert.deepEqual(given(), [READING]);
  assert.equal(t.currentView(t.main), READING);
  // the way back is for the columns it was made in
  await t.go(b);
  assert.deepEqual(t.shown(), common);
  assert.equal(t.hasPreviousLayout(t.main), false);

  await t.go(a);
  await t.assignLayout(t.main, "user/KEY00001", "C1", undefined);
  await t.pass(10);
  assert.equal(t.tree.id, COMMON);
  t.press("notice-undo");
  await t.pass(10);
  assert.equal(t.currentView(t.main), READING);
  await stop();
});

test("a changed layout of Zest's own can be kept, taken back and reset", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  const a = t.row(t.collection(1));
  await t.go(a);
  await t.applyLayout(t.main, "reading");
  const original = t.shown();
  t.byHand("dateAdded", { hidden: false });
  t.saveInto(t.main, READING);
  assert.equal(t.currentView(t.main), READING);
  assert.equal(t.views().length, 0, "it is none of one's own");
  t.press("notice-undo");
  await t.pass(10);
  assert.equal(t.zestConfig.get().viewGroups.length, 0);
  assert.ok(t.shown().includes("dateAdded"), "the columns stay");
  assert.equal(t.changedLayout(t.main).id, READING);

  t.saveInto(t.main, READING);
  await t.applyLayout(t.main, "triage");
  await t.applyLayout(t.main, "reading");
  assert.ok(t.shown().includes("dateAdded"));
  t.dropView(READING);
  await t.pass(10);
  await t.applyLayout(t.main, "reading");
  assert.deepEqual(t.shown(), original);
  await stop();
});

test("a name that is taken means that layout; the 51st is refused aloud", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  t.addView(t.main, "Talk");
  t.byHand("year", { hidden: true });
  t.addView(t.main, "Talk");
  assert.equal(t.views().length, 1);
  assert.equal(
    t.views()[0].columns.find((c) => c.dataKey === "year").hidden,
    true,
  );
  for (let i = 1; i < 50; i++) t.addView(t.main, `L${i}`);
  assert.equal(t.views().length, 50);
  assert.equal(t.addView(t.main, "One more"), null);
  assert.equal(t.views().length, 50);
  assert.deepEqual(t.notices(), ["views-full[50]"]);
  await stop();
});

test("overlapping selections end at the last one; an error leaves Zotero's columns", async () => {
  const t = setup();
  const [a, b] = [t.row(t.collection(1)), t.row(t.collection(2))];
  const stop = t.startColumnSets();
  t.give(["user/KEY00001", READING]);
  await Promise.all([t.go(a), t.go(b), t.go(a), t.go(b)]);
  assert.equal(t.tree.id, COMMON);
  t.Zotero.Libraries.get = () => {
    throw new Error("broken");
  };
  await t.go(a);
  assert.equal(t.tree.id, COMMON);
  await stop();
});

test("a wrapper that came later stays, and ours lets everything through", async () => {
  const t = setup();
  const a = t.row(t.collection(1));
  const stop = t.startColumnSets();
  t.give(["user/KEY00001", READING]);
  await t.go(a);
  const proto = t.CollectionTree.prototype;
  const ours = proto.setId;
  const calls = [];
  const theirs = (proto.setId = function (id) {
    calls.push(id);
    return ours.call(this, id);
  });
  await stop();
  assert.ok(proto.setId === theirs);
  assert.equal(t.tree.id, COMMON);
  await t.go(a);
  assert.equal(t.tree.id, COMMON);
  assert.ok(calls.length);
});

test("the menu offers the collection its own layout, and says whose it has", async () => {
  const t = setup();
  t.collection(1);
  const child = t.row(t.collection(2, 1));
  const stop = t.startColumnSets();
  await t.go(child);
  await t.pass(10);
  const line = () =>
    t
      .layoutLines(t.main)
      .find(({ label } = {}) => label?.startsWith("views-place["));
  const ticked = () => line().menu.find((one) => one.checked).label;
  assert.equal(line().label, "views-place[C2]");
  assert.equal(ticked(), "views-place-none");
  t.give(["user/KEY00001", READING]);
  assert.equal(ticked(), "views-place-above[C1]");
  line()
    .menu.find((one) => one.label === "views-layout-review")
    .run();
  await t.pass(10);
  assert.equal(ticked(), "views-layout-review");
  await t.go(t.row({ libraryID: 3 }, "feed", "feed"));
  assert.equal(line(), undefined);
  await stop();
});

test("what is saved is checked, and an import finds the layouts it means", () => {
  const t = setup();
  const view = (id, name) => ({
    id,
    name,
    columns: [{ dataKey: "title", ordinal: 0 }],
  });
  const clean = t.sanitizeConfig({
    viewGroups: [
      ...Array.from({ length: 51 }, (_, i) => view(`v${i}`, `V${i}`)),
      view("zest-review", "Looking back"),
    ],
    collectionLayouts: [
      { place: "user", layout: "v1" },
      { place: "user", layout: "v2" },
      { place: "user/short", layout: "v1" },
      { place: "user/ABCD2345", layout: "gone" },
      { place: "group-7/ABCD2345", layout: "zest-triage" },
      null,
    ],
  });
  assert.equal(
    clean.viewGroups.length,
    51,
    "50 of one's own, and a changed one",
  );
  assert.equal(clean.viewGroups.at(-1).id, "zest-review");
  assert.deepEqual(copy(clean.collectionLayouts), [
    { place: "user", layout: "v1" },
    { place: "group-7/ABCD2345", layout: "zest-triage" },
  ]);

  t.zestConfig.update((draft) => {
    draft.viewGroups = [view("here", "Talk"), view("mine", "Looking back")];
    draft.collectionLayouts = [{ place: "user", layout: "here" }];
  });
  t.importBundle(
    {
      kind: "zest-config",
      config: {
        viewGroups: [
          view("there", "Talk"),
          view("zest-review", "Looking back"),
        ],
        collectionLayouts: [
          { place: "user", layout: "zest-triage" },
          { place: "user/ABCD2345", layout: "there" },
        ],
      },
    },
    false,
  );
  const now = t.zestConfig.get();
  assert.deepEqual(
    now.viewGroups.map(({ id }) => id).join(),
    "here,mine,zest-review",
  );
  assert.deepEqual(copy(now.collectionLayouts), [
    { place: "user", layout: "here" },
    { place: "user/ABCD2345", layout: "here" },
  ]);
});

/* ---------- the first list ---------- */

test("the first list after a start has the layout of its collection", async () => {
  const t = setup();
  t.collection(1);
  t.give(["user/KEY00001", READING]);
  const stop = t.startColumnSets(); // Zotero has the list, and nothing in it
  await t.pass(10);
  await t.go(t.row(t.folders.get(1)));
  assert.match(t.tree.id, /^item-tree-main-zest-/);
  assert.equal(t.currentView(t.main), READING);
  await stop();
});

test("Zest that comes while the first list is on its way asks again", async () => {
  const t = setup();
  t.collection(1);
  t.give(["user/KEY00001", READING]);
  const going = t.go(t.row(t.folders.get(1)));
  const stop = t.startColumnSets();
  await going;
  await t.pass(10);
  assert.match(t.tree.id, /^item-tree-main-zest-/);
  await stop();
});

/* ---------- what is said and brought back ---------- */

test("nobody is told that there is no room for a column that is shown", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  await t.assignLayout(t.main, "user/KEY00001", "C1", READING);
  assert.deepEqual(t.notices(), ["views-given[C1, views-layout-reading]"]);
  await stop();
});

test("a layout that is given again is the one that was saved", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  const give = async (layout) => {
    await t.assignLayout(t.main, "user/KEY00001", "C1", layout);
    await t.pass(10);
  };
  await give(READING);
  const original = t.shown();
  t.byHand("year", { hidden: true });
  await give(undefined);
  await give(READING);
  assert.deepEqual(t.shown(), original);
  assert.equal(t.currentView(t.main), READING);
  await stop();
});

test("the earlier columns come back with their sort", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  assert.equal(t.tree.getSortField(), "title");
  await t.applyLayout(t.main, "reading");
  assert.equal(t.tree.getSortField(), "zest-reading");
  await t.restorePreviousLayout(t.main);
  assert.equal(t.tree.getSortField(), "title");
  await stop();
});

test("a save that is taken back elsewhere leaves the columns as they were", async () => {
  const t = setup();
  const [a, b] = [t.row(t.collection(1)), t.row(t.collection(2))];
  t.give(["user/KEY00001", READING]);
  const stop = t.startColumnSets();
  await t.go(b);
  await t.go(a);
  t.byHand("dateAdded", { hidden: false });
  const mine = t.shown();
  t.saveInto(t.main, READING);
  await t.go(b);
  t.press("notice-undo");
  await t.go(a);
  assert.deepEqual(t.shown(), mine);
  assert.equal(t.changedLayout(t.main)?.id, READING);
  await stop();
});

test("the name that is suggested is not taken", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  t.Services.prompt.prompt = () => true; // the reader accepts it
  t.askForName(t.main, t.main);
  t.askForName(t.main, t.main);
  assert.equal(t.views().length, 2);
  await stop();
});

test("an empty name doesn't change the layout that is called so", async () => {
  const t = setup();
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  t.addView(t.main, "");
  t.addView(t.main, "  ");
  assert.equal(new Set(t.views().map(({ name }) => name)).size, 2);
  await stop();
});

test("a layout taken away in the settings can be given back", async () => {
  const t = setup();
  t.give(["user/KEY00001", READING]);
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  const mine = t.shown();
  t.unassign("user/KEY00001", "C1");
  await t.pass(10);
  assert.equal(t.assignments().length, 0);
  assert.deepEqual(t.notices().slice(-1), ["views-ungiven[C1]"]);
  t.press("notice-undo");
  await t.pass(10);
  assert.deepEqual(t.shown(), mine);
  await stop();
});

test("the way back says so when another collection is in front", async () => {
  const t = setup();
  t.give(["user/KEY00001", READING]);
  const stop = t.startColumnSets();
  await t.go(t.row(t.collection(1)));
  await t.switchTo(t.main, "zest-triage");
  await t.go(t.row(t.collection(2)));
  const common = t.shown();
  t.press("views-restore");
  await t.pass(10);
  assert.deepEqual(t.notices().slice(-1), ["views-restore-elsewhere"]);
  assert.deepEqual(t.shown(), common);
  await stop();
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

/**
 * A Zotero 11 main window: any number of <library-view> elements. The first
 * keeps the plain IDs, later ones carry a tab suffix and the base ID as class.
 */
function zotero11Window(count = 2) {
  const win = windowFixture();
  const doc = win.document;
  const views = [];
  const addView = () => {
    const view = doc.createElement("library-view");
    const suffix = views.length ? `-tab-${views.length}x` : "";
    const part = (base, parent) => {
      const node = doc.createElement("div");
      node.id = base + suffix;
      node.className = base;
      parent.append(node);
      return node;
    };
    const center = part("zotero-items-pane-container", view);
    part("zotero-items-toolbar", center);
    part("zotero-items-pane", center);
    view.getElement = (id) => view.querySelector(`.${id}`);
    view.loaded = true;
    view.collectionsView = { _ownerDocument: doc };
    view.itemsView = {
      refreshed: 0,
      rows: [],
      getRow(index) {
        return this.rows[index];
      },
      async refreshAndMaintainSelection() {
        this.refreshed++;
      },
    };
    doc.body.append(view);
    views.push(view);
    return view;
  };
  win.ZoteroPane = {
    libraryView: null,
    get libraryViews() {
      return views;
    },
    getSelectedItems: () => [],
  };
  for (let i = 0; i < count; i++) addView();
  win.ZoteroPane.libraryView = views[0] ?? null;
  return { win, doc, views, addView };
}

function harness(windows, extra = {}) {
  class CollectionTreeRow {
    constructor(view, items) {
      this.view = view;
      this.items = items;
    }
    async getItems() {
      return this.items;
    }
  }
  class Item {
    constructor(id) {
      this.id = id;
    }
  }
  const Zotero = {
    Item,
    CollectionTreeRow,
    getMainWindows: () => windows,
    getMainWindow: () => windows[0],
    ...extra.Zotero,
  };
  const h = createHarness({ globals: { Zotero }, mocks: extra.mocks });
  return { ...h, Zotero, Item, CollectionTreeRow };
}

test("Zotero 10 has one host per window: the window itself", () => {
  const win = { ZoteroPane: { itemsView: { a: 1 } }, closed: false };
  const h = harness([win]).load("src/host/library.ts");
  assert.equal(h.hasLibraryViews(win), false);
  assert.deepEqual([...h.hostsOf(win)], [win]);
  assert.equal(h.activeHost(win), win);
  assert.equal(h.windowOf(win), win);
  assert.equal(h.itemsViewOf(win), win.ZoteroPane.itemsView);
});

test("Zotero 11 lists loaded views only, and a window may have none", () => {
  const { win, views } = zotero11Window(2);
  const h = harness([win]).load("src/host/library.ts");
  assert.deepEqual([...h.hostsOf(win)], views);
  views[1].loaded = false;
  assert.deepEqual([...h.hostsOf(win)], [views[0]]);
  assert.equal(h.hostClosed(views[1]), true);
  assert.equal(h.hostClosed(views[0]), false);
  views[0].remove();
  assert.equal(h.hostClosed(views[0]), true);

  const empty = zotero11Window(0);
  assert.deepEqual([...h.hostsOf(empty.win)], []);
  assert.equal(h.activeHost(empty.win), undefined);
  assert.equal(h.itemsViewOf(h.activeHost(empty.win)), undefined);
});

test("the selected collection is read per view, and only when it stands alone", () => {
  const { win, views } = zotero11Window(2);
  const h = harness([win]).load("src/host/library.ts");
  const row = (id) => ({ ref: { id }, isCollection: () => true });
  // Removed in Zotero 11: touching it must not be needed.
  win.ZoteroPane.getSelectedLibraryID = () => assert.fail("removed API");
  views[0].itemsView.collectionTreeRows = [row(1)];
  views[1].itemsView.collectionTreeRows = [row(2), row(3)];
  assert.equal(h.selectedCollectionOf(views[0]).id, 1);
  assert.equal(h.selectedCollectionOf(views[1]), undefined);
  assert.equal(h.selectedRowsOf(views[1]).length, 2);
  assert.equal(h.selectedRowsOf(undefined).length, 0);
});

test("a background view never answers with the active view's parts", () => {
  const { win, views } = zotero11Window(2);
  const h = harness([win]).load("src/host/library.ts");
  win.ZoteroPane.tagSelector = { active: true };
  assert.equal(h.tagSelectorOf(views[0]), win.ZoteroPane.tagSelector);
  assert.equal(h.tagSelectorOf(views[1]), undefined);
});

test("a filter in one library view leaves the other view of the window alone", async () => {
  const { win, views } = zotero11Window(2);
  const h = harness([win]);
  const filter = h.load("src/views/itemFilter.ts");
  const native = h.CollectionTreeRow.prototype.getItems;
  const items = [new h.Item(1), new h.Item(2)];
  const rows = views.map(
    (view) => new h.CollectionTreeRow(view.collectionsView, items),
  );
  filter.setItemFilter(views[1], "tags", (list) =>
    list.filter((item) => item.id === 2),
  );
  assert.deepEqual(await rows[0].getItems(), items);
  assert.deepEqual(await rows[1].getItems(), [items[1]]);
  // a tree that belongs to no known view is not filtered
  const stray = new h.CollectionTreeRow(
    { _ownerDocument: win.document },
    items,
  );
  assert.deepEqual(await stray.getItems(), items);

  await filter.refreshItemView(views[1]);
  assert.deepEqual(
    views.map((view) => view.itemsView.refreshed),
    [0, 1],
  );
  filter.clearWindowFilters(views[1]);
  assert.equal(h.CollectionTreeRow.prototype.getItems, native);
});

test("each view has its own lines above its list, and one going leaves the other", () => {
  const { win, views, doc } = zotero11Window(2);
  const { showNotice, hideNotice, removeNotices } = harness([win]).load(
    "src/ui/notices.ts",
  );
  const all = () => doc.querySelectorAll(".zest-notice");
  let cleared = 0;
  for (const view of views)
    assert.equal(
      showNotice(view, "filter", {
        kind: "filter",
        text: "only 12 papers",
        action: { label: "clear", run: () => cleared++ },
      }),
      true,
    );
  assert.equal(all().length, 2);
  const stacks = doc.querySelectorAll(".zest-notices");
  assert.equal(new Set(stacks.map((node) => node.id)).size, 2);
  for (const [i, view] of views.entries()) {
    assert.equal(view.contains(stacks[i]), true);
    assert.equal(
      stacks[i].nextElementSibling,
      view.getElement("zotero-items-pane"),
    );
  }
  all()[1].querySelector("button").click();
  assert.equal(cleared, 1);

  hideNotice(views[0], "filter");
  assert.equal(all().length, 1);
  assert.equal(stacks[0].hidden, true, "no gap is left behind");
  assert.equal(views[1].contains(all()[0]), true);
  removeNotices(views[1]);
  assert.equal(doc.querySelectorAll(".zest-notices").length, 1);

  views[1].getElement("zotero-items-pane").remove();
  assert.equal(
    showNotice(views[1], "filter", { kind: "info", text: "no list here" }),
    false,
  );
});

test("a custom column reads the row of the tree that is drawing", () => {
  const { win, views, doc } = zotero11Window(2);
  const h = harness([win]);
  const lib = h.load("src/host/library.ts");
  assert.equal(lib.drawingItemsView(win), views[0].itemsView);
  const seen = lib.whileDrawing(views[1].itemsView, () =>
    lib.drawingItemsView(doc.defaultView ?? win),
  );
  assert.equal(seen, views[1].itemsView);
  assert.throws(() =>
    lib.whileDrawing(views[1].itemsView, () => {
      throw new Error("render failed");
    }),
  );
  assert.equal(lib.drawingItemsView(win), views[0].itemsView);
});

test("a library view that loads late gets everything the first one got, its order too", async () => {
  const { win, views, addView } = zotero11Window(1);
  const got = [];
  const note = (name) => (place) => void got.push([name, place]);
  const { bindLibraryViews } = harness([win], {
    Zotero: { Promise: { delay: async () => {} } },
    mocks: {
      "src/columns/index.ts": { installTitleDecor: note("titles") },
      "src/columns/sorting.ts": { installSorting: note("order") },
      "src/tags/nestedTree.ts": { installTagTree: note("tags") },
      "src/ui/toolbarMenu.ts": { installToolbarMenu: note("button") },
      "src/views/reveal.ts": { installRevealGuard: note("reveal") },
      "src/views/columnSets.ts": { useColumnSets: note("layout") },
      "src/authors/authorMenu.ts": {},
      "src/tags/labelFilter.ts": {},
      "src/ui/notices.ts": {},
      "src/views/itemFilter.ts": {},
    },
  }).load("src/views/libraryViews.ts");
  await bindLibraryViews(win);
  const first = got.splice(0).map(([name]) => name);
  assert.ok(first.includes("order"));
  const second = addView();
  await bindLibraryViews(win);
  assert.deepEqual(
    got.splice(0).flatMap(([name, place]) => (name === "button" ? place : [])),
    [views[0], second],
  );
  second.remove();
  views.pop();
  const late = addView();
  win.ZoteroPane.libraryView = late;
  const { itemsView } = late;
  late.itemsView = undefined;
  let waits = 0;
  win.ZoteroPane.collectionsView = {};
  views.splice(0, 1);
  const bound = bindLibraryViews(win);
  while (!got.length && waits++ < 3) await Promise.resolve();
  assert.deepEqual(got, [], "there is no list yet");
  late.itemsView = itemsView;
  await bound;
  assert.deepEqual(
    got.map(([name]) => name),
    first,
  );
  for (const [name, place] of got) assert.ok([win, late].includes(place), name);
});

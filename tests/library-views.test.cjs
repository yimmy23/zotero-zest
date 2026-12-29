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
  doc.createXULElement = doc.createElement;
  const all = (node) => [node, ...node.children.flatMap(all)];
  doc.getElementById = (id) =>
    all(doc.documentElement).find((node) => node.id === id) || null;
  const views = [];
  const addView = () => {
    const view = doc.createElement("library-view");
    const suffix = views.length ? `-tab-${views.length}x` : "";
    const part = (base, parent) => {
      const node = doc.createElement("div");
      node.id = base + suffix;
      node.className = base;
      node.insertBefore = (child, next) => {
        child.remove();
        child.parentElement = node;
        const at = node.childNodes.indexOf(next);
        node.childNodes.splice(at < 0 ? node.childNodes.length : at, 0, child);
        return child;
      };
      parent.append(node);
      return node;
    };
    const center = part("zotero-items-pane-container", view);
    part("zotero-items-toolbar", center);
    part("zotero-items-pane", center);
    view.contains = (node) => {
      for (let n = node; n; n = n.parentElement) if (n === view) return true;
      return false;
    };
    view.getElement = (id) =>
      all(view).find((node) => node.classList.contains(id)) || null;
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

test("each view gets its own notice, and clearing one keeps the other", () => {
  const { win, views, doc } = zotero11Window(2);
  const h = harness([win], {
    mocks: {
      "src/ui/icons.ts": { iconButton: (d) => d.createElement("button") },
    },
  });
  const notice = h.load("src/views/filterNotice.ts");
  const options = { text: "on", clearLabel: "clear", onClear() {} };
  for (const view of views) notice.showFilterNotice(view, options);
  const bars = doc.querySelectorAll(".zest-filter-notice");
  assert.equal(bars.length, 2);
  assert.equal(new Set(bars.map((bar) => bar.id)).size, 2);
  notice.hideFilterNotice(views[0]);
  const left = doc.querySelectorAll(".zest-filter-notice");
  assert.equal(left.length, 1);
  assert.equal(views[1].contains(left[0]), true);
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

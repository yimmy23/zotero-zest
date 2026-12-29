const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

function fixture() {
  const prefs = {
    "nestedTags.show": true,
    "nestedTags.tab": "tree",
    "nestedTags.linkSymbol": "/",
    "nestedTags.sort": "az",
    "textTags.match": "#",
    "nestedTags.matchChildTags": true,
  };
  const timers = new Map(),
    filters = new Map(),
    refreshes = new Map(),
    windows = [];
  let timerID = 0,
    collectCalls = 0,
    handler,
    collect;
  const scopes = new Map();
  const rows = new Map();
  const rules = new Map();
  const invalidations = [];
  class Item {
    constructor(tags = [], children = []) {
      this.tags = tags;
      this.children = children;
    }
  }
  const clock = {
    setTimeout(fn, ms) {
      timers.set(++timerID, { fn, ms });
      return timerID;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    run(ms) {
      for (const [id, t] of [...timers])
        if (t.ms === ms) {
          timers.delete(id);
          t.fn();
        }
    },
  };
  const harness = createHarness({
    globals: {
      Zotero: {
        Item,
        Prefs: { get: (key) => prefs[key] },
        Notifier: {
          registerObserver(observer) {
            handler = observer;
            return "tags";
          },
          unregisterObserver() {},
        },
        Promise: { delay: async () => {} },
      },
    },
    mocks: {
      "src/utils/prefs.ts": {
        getPref: (key) => prefs[key],
        setPref: (key, value) => {
          prefs[key] = value;
        },
      },
      "src/utils/locale.ts": {
        getString: (key, options) =>
          key + (options?.args ? JSON.stringify(options.args) : ""),
      },
      "src/utils/guard.ts": { guard: (_name, fn) => fn },
      "src/utils/timers.ts": clock,
      "src/tags/scope.ts": {
        collectTagScope: async (library, items, cancelled) => {
          collectCalls++;
          return collect
            ? collect(library, items, cancelled)
            : scopes.get(library);
        },
        selectedLibraryID: (win) => win.libraryID,
        cachedTags: (item, children, auto) =>
          [...item.tags, ...(children ? item.children : [])]
            .filter((t) => auto || t.type !== 1)
            .map((t) => t.tag),
        matchChildTags: () => prefs["nestedTags.matchChildTags"] !== false,
        clearTagCache() {},
        invalidateTagCache: (ids) => invalidations.push(ids),
      },
      "src/tags/rules.ts": {
        ruleFor: (name) => rules.get(name),
        resolveTagStyle: (name, colors) => ({
          color: colors.get(name)?.color || rules.get(name)?.color || "#ccc",
        }),
      },
      "src/tags/menu.ts": { showTagContextMenu() {} },
      "src/views/itemFilter.ts": {
        canFilter: () => true,
        setItemFilter: (win, _key, predicate) => {
          filters.set(win, predicate);
          return true;
        },
        refreshItemView: async (win) => {
          refreshes.set(win, (refreshes.get(win) || 0) + 1);
        },
      },
    },
  });
  const api = harness.load("src/tags/nestedTree.ts");
  const tree = harness.load("src/tags/tree.ts");
  function scope(tags, library = 1) {
    scopes.set(library, {
      libraryID: library,
      inputs: tags.map((tag, i) => ({
        tag,
        count: 1,
        itemIDs: new Set([i + 1]),
      })),
      inView: new Set(tags),
      inLibrary: new Set(tags),
    });
  }
  scope(["#Method/A", "#Method/B", "#Topic/Lung"]);
  function window() {
    const win = windowFixture(),
      doc = win.document;
    doc.rowTabIndexWrites = 0;
    const create = doc.createElement;
    const enhance = (node) => {
      node.classList.remove = (name) => {
        node.className = node.className
          .split(/\s+/)
          .filter((n) => n !== name)
          .join(" ");
      };
      node.classList.toggle = (name, on) => {
        if (on ?? !node.classList.contains(name)) node.classList.add(name);
        else node.classList.remove(name);
      };
      node.contains = (child) => {
        for (let n = child; n; n = n.parentElement) if (n === node) return true;
        return false;
      };
      node.insertBefore = (child, next) => {
        child.remove();
        child.parentElement = node;
        node.childNodes.splice(node.childNodes.indexOf(next), 0, child);
        return child;
      };
      Object.defineProperty(node, "tabIndex", {
        get: () => Number(node.getAttribute("tabindex") ?? -1),
        set: (value) => {
          if (node.classList.contains("zest-tagtree-row"))
            doc.rowTabIndexWrites++;
          node.setAttribute("tabindex", String(value));
        },
      });
      const focus = node.focus.bind(node);
      node.focus = () => {
        focus();
        node.dispatch("focus");
      };
      node.scrollTop = 0;
      return node;
    };
    doc.createElement = (tag) => enhance(create(tag));
    doc.createElementNS = (_namespace, tag) => doc.createElement(tag);
    doc.getElementById = (id) => {
      const walk = (node) =>
        node.id === id ? node : node.children.map(walk).find(Boolean);
      return walk(doc.documentElement) || null;
    };
    const container = doc.createElement("div"),
      native = doc.createElement("div");
    container.id = "zotero-tag-selector-container";
    native.id = "zotero-tag-selector";
    native.hidden = false;
    native.clientWidth = 320;
    native.clientHeight = 180;
    container.append(native);
    doc.body.append(container);
    win.libraryID = 1;
    rows.set(win, [new Item()]);
    win.ZoteroPane = { itemsView: { getSortedItems: () => rows.get(win) } };
    windows.push(win);
    api.installTagTree(win);
    return win;
  }
  const row = (win, name) =>
    [...win.document.querySelectorAll(".zest-tagtree-row")].find(
      (r) => r.getAttribute("data-tag") === name,
    );
  return {
    api,
    tree,
    prefs,
    scopes,
    scope,
    window,
    row,
    rows,
    Item,
    rules,
    filters,
    refreshes,
    clock,
    invalidations,
    get collects() {
      return collectCalls;
    },
    set collect(fn) {
      collect = fn;
    },
    notify: (type, ids) => handler.notify("modify", type, ids),
    notifyEvent: (event, type, ids) => handler.notify(event, type, ids),
  };
}
const settle = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};

// Model the native PureComponent: its width cache is outside React state,
// and setting unchanged dimensions/UI properties skips rendering.
function nativeSelector(win) {
  const native = win.document.getElementById("zotero-tag-selector");
  const cache = new Map();
  const selector = {
    state: { width: native.clientWidth, height: native.clientHeight },
    calls: [],
    renderCount: 0,
    renderedWidths: [],
    render() {
      this.renderCount++;
      this.renderedWidths = ["⭐must-read", "🧠免疫治疗", "Methods"].map(
        (tag) => {
          if (!cache.has(tag))
            cache.set(tag, native.hidden ? 0 : tag.length * 7 + 16);
          return cache.get(tag);
        },
      );
    },
    setState(update) {
      const changed = Object.keys(update).some(
        (key) => this.state[key] !== update[key],
      );
      Object.assign(this.state, update);
      if (changed) this.render();
    },
    handleUIPropertiesChange(update) {
      this.calls.push("invalidate");
      cache.clear();
      this.setState(update);
    },
    handleResize() {
      this.calls.push("resize");
      this.setState({ width: native.clientWidth, height: native.clientHeight });
    },
    forceUpdate() {
      this.calls.push("render");
      this.render();
    },
  };
  selector.render();
  win.ZoteroPane.tagSelector = selector;
  return selector;
}

test("All tags render fresh widths when native PureComponent state is unchanged", () => {
  const f = fixture(),
    w = f.window(),
    selector = nativeSelector(w);
  assert.deepEqual(selector.renderedWidths, [0, 0, 0]);
  const state = { ...selector.state };
  f.api.setTagPaneMode(w, "native");
  assert.equal(selector.renderCount, 1, "measurement waits for visible layout");
  w.flushTimers();
  assert.deepEqual(selector.state, state, "native dimensions did not change");
  assert.deepEqual(selector.calls, ["invalidate", "resize", "render"]);
  assert.ok(selector.renderedWidths.every((width) => width > 0));
  assert.equal(selector.renderCount, 2);
  f.api.syncTagPanes();
  w.flushTimers();
  assert.equal(
    selector.renderCount,
    2,
    "already visible tags need no extra work",
  );
});

test("deferred native remeasurement uses the current selector after a remount", () => {
  const f = fixture(),
    w = f.window(),
    oldSelector = nativeSelector(w);
  f.api.setTagPaneMode(w, "native");
  const replacement = nativeSelector(w);
  w.flushTimers();
  assert.deepEqual(oldSelector.calls, []);
  assert.equal(oldSelector.renderCount, 1);
  assert.deepEqual(replacement.calls, ["invalidate", "resize", "render"]);
});

test("deferred native remeasurement skips hidden, removed, zero-sized and closed surfaces", () => {
  for (const unavailable of [
    "hidden",
    "removed",
    "width",
    "height",
    "closed",
  ]) {
    const f = fixture(),
      w = f.window(),
      selector = nativeSelector(w),
      native = w.document.getElementById("zotero-tag-selector");
    f.api.setTagPaneMode(w, "native");
    if (unavailable === "hidden") f.api.setTagPaneMode(w, "tree");
    if (unavailable === "removed") native.remove();
    if (unavailable === "width") native.clientWidth = 0;
    if (unavailable === "height") native.clientHeight = 0;
    if (unavailable === "closed") w.closed = true;
    w.flushTimers();
    assert.deepEqual(selector.calls, [], unavailable);
    assert.deepEqual(selector.renderedWidths, [0, 0, 0], unavailable);
    assert.equal(w.timers.size, 0, "no polling for unavailable surfaces");
  }
});

test("native selector hand-back remeasures on master disable and teardown", () => {
  for (const handBack of ["disable", "uninstall"]) {
    const f = fixture(),
      w = f.window(),
      selector = nativeSelector(w);
    if (handBack === "disable") f.api.setTreeShown(w, false);
    else f.api.uninstallTagTree(w);
    w.flushTimers();
    assert.equal(
      w.document.getElementById("zotero-tag-selector").hidden,
      false,
    );
    assert.deepEqual(
      selector.calls,
      ["invalidate", "resize", "render"],
      handBack,
    );
    assert.ok(
      selector.renderedWidths.every((width) => width > 0),
      handBack,
    );
  }
});

test("native remeasurement tolerates missing selector methods", () => {
  const f = fixture(),
    w = f.window();
  w.ZoteroPane.tagSelector = {};
  f.api.setTagPaneMode(w, "native");
  assert.doesNotThrow(() => w.flushTimers());
});

test("all separator choices are supported, including plus, tilde and angle brackets", () => {
  const f = fixture();
  const source = fs.readFileSync(
    path.join(
      path.dirname(module.filename),
      "../addon/content/preferences.xhtml",
    ),
    "utf8",
  );
  const separatorMenu = source.match(
    /<menulist\b[^>]*\bpreference="nestedTags.linkSymbol"[^>]*>[\s\S]*?<\/menulist>/,
  );
  assert.ok(separatorMenu, "the separator preference menu remains available");
  const block = separatorMenu[0];
  const choices = [...block.matchAll(/value="([^"]+)"/g)].map((m) =>
    m[1].replace("&lt;", "<"),
  );
  assert.deepEqual(new Set(choices), new Set(f.tree.LINK_SYMBOLS));
  for (const separator of choices) {
    f.prefs["nestedTags.linkSymbol"] = separator;
    assert.equal(f.api.linkSymbol(), separator);
    assert.equal(
      f.tree.buildTagTree([{ tag: `A${separator}B`, count: 1 }], {
        linkSymbol: separator,
      })[0].children[0].name,
      `A${separator}B`,
    );
  }
});

test("tabs have text, search has a label, tree is multiselect and selections are removable", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  const d = w.document;
  assert.equal(d.querySelectorAll(".zest-tagtree-tab span").length, 2);
  assert.equal(
    d.querySelector(".zest-tagtree-search").getAttribute("aria-label"),
    "tags-search-placeholder",
  );
  assert.equal(
    d.querySelector(".zest-tagtree-body").getAttribute("aria-multiselectable"),
    "true",
  );
  f.row(w, "Method").click();
  assert.equal(d.querySelectorAll(".zest-tagtree-chip").length, 1);
  assert.equal(d.querySelector(".zest-tagtree-selection").hidden, false);
  d.querySelector(".zest-tagtree-chip").click();
  assert.equal(f.filters.get(w), null);
  assert.equal(d.querySelector(".zest-tagtree-selection").hidden, true);
});

test("new descendants update a selected branch; unchanged refreshes do not reinstall filters", async () => {
  const f = fixture();
  f.scope(["#Method/A"]);
  const w = f.window();
  await f.api.refreshTagTree(w);
  f.row(w, "Method").click();
  const count = f.refreshes.get(w);
  await f.api.refreshTagTree(w);
  assert.equal(f.refreshes.get(w), count);
  f.scope(["#Method/A", "#Method/B"]);
  await f.api.refreshTagTree(w);
  assert.deepEqual(Array.from(f.api.selectedTagNames(w)).sort(), [
    "#Method/A",
    "#Method/B",
  ]);
  assert.equal(
    f.filters.get(w)([
      new f.Item([{ tag: "#Method/A" }]),
      new f.Item([{ tag: "#Method/B" }]),
    ]).length,
    2,
  );
  assert.equal(f.refreshes.get(w), count + 1);
});

test("child and automatic preferences update an existing filter without another click", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  f.row(w, "Method").click();
  const child = new f.Item([], [{ tag: "#Method/A" }]);
  assert.equal(f.filters.get(w)([child]).length, 1);
  f.prefs["nestedTags.matchChildTags"] = false;
  await f.api.refreshTagTree(w);
  assert.equal(f.filters.get(w)([child]).length, 0);
  const automatic = new f.Item([{ tag: "#Method/A", type: 1 }]);
  assert.equal(f.filters.get(w)([automatic]).length, 1);
  f.prefs["extensions.zotero.tagSelector.showAutomatic"] = false;
  await f.api.refreshTagTree(w);
  assert.equal(f.filters.get(w)([automatic]).length, 0);
});

test("tree selections keep branches structured and use display paths for regex descendants", async () => {
  const f = fixture();
  f.prefs["textTags.match"] = "/^\\[([^\\]]+)\\]/";
  f.prefs["nestedTags.linkSymbol"] = ":";
  f.scope(["[Method:A] first", "[Method:B] second", "[Topic:Lung] third"]);
  const w = f.window(),
    other = f.window();
  await f.api.refreshTagTree(w);
  await f.api.refreshTagTree(other);
  f.row(w, "Method").click();
  const selected = f.api.selectedTagBranches(w);
  assert.equal(selected.branches.length, 1);
  assert.equal(selected.branches[0].path, "Method");
  assert.deepEqual(Array.from(selected.branches[0].names), [
    "[Method:A] first",
    "[Method:B] second",
  ]);
  assert.equal(selected.linkSymbol, ":");
  assert.equal(f.api.selectedTagBranches(other).branches.length, 0);
  assert.equal(f.api.selectedTagBranches().branches.length, 0);
  const items = [
    new f.Item([{ tag: "[Method:A] first" }]),
    new f.Item([{ tag: "[Method:B] second" }]),
    new f.Item([{ tag: "[Method:C] unseen" }]),
    new f.Item([{ tag: "[Methodology:A] neighbor" }]),
    new f.Item([{ tag: "[Method:A] first" }, { tag: "[Topic:Lung] third" }]),
  ];
  assert.deepEqual(f.filters.get(w)(items), [
    items[0],
    items[1],
    items[2],
    items[4],
  ]);
  // Snapshot mutation cannot change the live selected branch.
  selected.branches[0].names.length = 0;
  assert.equal(f.api.selectedTagBranches(w).branches[0].names.length, 2);
  f.row(w, "Topic").click();
  assert.deepEqual(f.filters.get(w)(items), [items[4]]);
});

test("native/master preference paths clear selections and filters in every window", async () => {
  const f = fixture(),
    a = f.window(),
    b = f.window();
  await f.api.refreshTagTree(a);
  await f.api.refreshTagTree(b);
  f.row(a, "Method").click();
  f.row(b, "Topic").click();
  f.prefs["nestedTags.tab"] = "native";
  f.api.syncTagPanes();
  for (const w of [a, b]) {
    assert.equal(f.api.selectedTagNames(w).length, 0);
    assert.equal(f.filters.get(w), null);
    assert.equal(
      w.document.getElementById("zotero-tag-selector").hidden,
      false,
    );
  }
  f.prefs["nestedTags.tab"] = "tree";
  f.api.syncTagPanes();
  await f.api.refreshTagTree(a);
  f.row(a, "Method").click();
  f.prefs["nestedTags.show"] = false;
  f.api.syncTagPanes();
  assert.equal(f.filters.get(a), null);
});

test("deleted branches and library changes cannot leave an invisible filter", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  f.row(w, "Method").click();
  f.scope(["#Other/Tag"]);
  await f.api.refreshTagTree(w);
  assert.equal(f.api.selectedTagNames(w).length, 0);
  assert.equal(f.filters.get(w), null);
  f.row(w, "Other").click();
  f.scope(["#Method/C"], 2);
  w.libraryID = 2;
  await f.api.refreshTagTree(w);
  assert.equal(f.api.selectedTagNames(w).length, 0);
  assert.equal(f.filters.get(w), null);
  assert.ok(f.row(w, "Method"));
});

test("tree refresh preserves focus and scroll without stealing search focus", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  f.row(w, "Method").focus();
  const scroller = w.document.querySelector(".zest-tagtree-scroll");
  scroller.scrollTop = 54;
  await f.api.refreshTagTree(w);
  assert.equal(w.document.activeElement, f.row(w, "Method"));
  assert.equal(scroller.scrollTop, 54);
  // Background chrome windows may defer focus events while activeElement is
  // already updated. The renderer must use that actual node, not the event.
  w.document.activeElement = f.row(w, "Topic");
  await f.api.refreshTagTree(w);
  assert.equal(w.document.activeElement, f.row(w, "Topic"));
  const search = w.document.querySelector(".zest-tagtree-search");
  search.focus();
  await f.api.refreshTagTree(w);
  assert.equal(w.document.activeElement, search);
});

test("arrows traverse children and parents, and search Escape clears without losing focus", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  const body = w.document.querySelector(".zest-tagtree-body");
  f.row(w, "Method").focus();
  body.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(f.row(w, "Method").getAttribute("aria-expanded"), "true");
  body.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(w.document.activeElement, f.row(w, "Method/A"));
  body.dispatch("keydown", { key: "ArrowLeft" });
  assert.equal(w.document.activeElement, f.row(w, "Method"));
  const search = w.document.querySelector(".zest-tagtree-search");
  search.focus();
  search.value = "missing";
  search.dispatch("input");
  f.clock.run(150);
  assert.equal(w.document.querySelectorAll(".zest-tagtree-row").length, 0);
  assert.match(
    w.document.querySelector(".zest-tagtree-empty").textContent,
    /tags-no-results/,
  );
  search.dispatch("keydown", { key: "Escape" });
  assert.equal(search.value, "");
  assert.equal(w.document.activeElement, search);
  assert.ok(f.row(w, "Method"));
});

test("50 ArrowDown moves through 1000 visible tags write at most two tab indices per move", async () => {
  const f = fixture();
  f.scope(Array.from({ length: 1000 }, (_, i) => `#Tag${i}`));
  const w = f.window();
  await f.api.refreshTagTree(w);
  const doc = w.document;
  const body = doc.querySelector(".zest-tagtree-body");
  const rows = body.querySelectorAll(".zest-tagtree-row");
  assert.equal(rows.length, 1000);
  rows[0].focus();
  doc.rowTabIndexWrites = 0;
  let maxWrites = 0;
  for (let i = 1; i <= 50; i++) {
    const before = doc.rowTabIndexWrites;
    body.dispatch("keydown", { key: "ArrowDown" });
    maxWrites = Math.max(maxWrites, doc.rowTabIndexWrites - before);
    assert.equal(doc.activeElement, rows[i]);
    assert.equal(rows[i].tabIndex, 0);
    assert.equal(rows[i - 1].tabIndex, -1);
  }
  assert.ok(doc.rowTabIndexWrites <= 100, `${doc.rowTabIndexWrites} writes`);
  assert.ok(maxWrites <= 2);
  assert.equal(rows.filter((row) => row.tabIndex === 0).length, 1);
});

test("the only tab stop follows direct focus and navigation after collapse, sort and search", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  const doc = w.document;
  const body = doc.querySelector(".zest-tagtree-body");
  const checkFocus = (path) => {
    const row = f.row(w, path);
    assert.ok(row);
    assert.equal(doc.activeElement, row);
    const stops = body.querySelectorAll('.zest-tagtree-row[tabindex="0"]');
    assert.equal(stops.length, 1);
    assert.equal(stops[0].getAttribute("data-tag"), path);
  };
  f.row(w, "Topic").focus();
  checkFocus("Topic");
  body.dispatch("keydown", { key: "Home" });
  checkFocus("Method");
  body.dispatch("keydown", { key: "ArrowRight" });
  body.dispatch("keydown", { key: "End" });
  body.dispatch("keydown", { key: "ArrowUp" });
  checkFocus("Method/B");
  body.dispatch("keydown", { key: "ArrowLeft" });
  checkFocus("Method");
  body.dispatch("keydown", { key: "ArrowLeft" });
  body.dispatch("keydown", { key: "ArrowDown" });
  checkFocus("Topic");
  f.prefs["nestedTags.sort"] = "za";
  await f.api.refreshTagTree(w);
  body.dispatch("keydown", { key: "ArrowDown" });
  checkFocus("Method");

  const search = doc.querySelector(".zest-tagtree-search");
  search.focus();
  search.value = "Method/B";
  search.dispatch("input");
  search.dispatch("keydown", { key: "ArrowDown" });
  checkFocus("Method");
  body.dispatch("keydown", { key: "End" });
  checkFocus("Method/B");
  body.dispatch("keydown", { key: " " });
  checkFocus("Method/B");
  assert.equal(f.row(w, "Method/B").getAttribute("aria-selected"), "true");
});

test("keyboard events retained by a removed tree cannot move focus in a replacement tree", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  const oldBody = w.document.querySelector(".zest-tagtree-body");
  const oldSearch = w.document.querySelector(".zest-tagtree-search");
  f.api.uninstallTagTree(w);
  f.api.installTagTree(w);
  await f.api.refreshTagTree(w);
  const search = w.document.querySelector(".zest-tagtree-search");
  search.focus();
  const writes = w.document.writes;
  oldBody.dispatch("keydown", { key: "End" });
  oldSearch.dispatch("keydown", { key: "ArrowDown" });
  assert.equal(w.document.writes, writes);
  assert.equal(w.document.activeElement, search);
});

test("Zest colour-only rules paint dots and sort/collapse tooltips reflect current state", async () => {
  const f = fixture();
  f.rules.set("Method", { color: "#ff0000" });
  const w = f.window();
  await f.api.refreshTagTree(w);
  assert.equal(
    f.row(w, "Method").querySelector(".zest-tagtree-dot").style.backgroundColor,
    "#ff0000",
  );
  assert.equal(w.document.querySelector(".zest-sort").title, "tags-sort-az");
  w.document.querySelector(".zest-sort").click();
  assert.equal(w.document.querySelector(".zest-sort").title, "tags-sort-za");
  const collapse = w.document.querySelector(".zest-collapse");
  assert.equal(collapse.title, "tags-expand-all");
  collapse.click();
  assert.equal(collapse.title, "tags-collapse-all");
});

test("in-flight old scopes are cancelled and do not render after switching tabs", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  let release, cancelled;
  f.collect = (_library, _items, isCancelled) => {
    cancelled = isCancelled;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const pending = f.api.refreshTagTree(w);
  f.prefs["nestedTags.tab"] = "native";
  f.api.syncTagPanes();
  assert.equal(cancelled(), true);
  const writes = w.document.writes;
  release(f.scopes.get(1));
  await pending;
  assert.equal(w.document.writes, writes);
});

test("stale refresh generations are discarded and failures expose a retry", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  let release, cancelled;
  f.collect = (_library, _items, c) => {
    cancelled = c;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const first = f.api.refreshTagTree(w);
  void f.api.refreshTagTree(w);
  assert.equal(cancelled(), true);
  f.collect = null;
  f.scope(["#Fresh/Tag"]);
  release({
    inputs: [{ tag: "#Old/Tag", count: 1 }],
    inView: new Set(["#Old/Tag"]),
  });
  await first;
  await settle();
  assert.ok(f.row(w, "Fresh"));
  assert.equal(f.row(w, "Old"), undefined);
  f.collect = async () => {
    throw Error("fixture failure");
  };
  await f.api.refreshTagTree(w);
  assert.equal(w.document.querySelectorAll(".zest-tagtree-row").length, 0);
  assert.ok(w.document.querySelector(".zest-tagtree-retry"));
  f.collect = null;
  w.document.querySelector(".zest-tagtree-retry").click();
  await settle();
  assert.ok(f.row(w, "Fresh"));
});

test("hidden trees skip collection and item deletion invalidates dependencies", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  const calls = f.collects;
  f.prefs["nestedTags.tab"] = "native";
  f.api.syncTagPanes();
  await f.api.refreshTagTree(w);
  assert.equal(f.collects, calls);
  f.notify("item", [42]);
  assert.deepEqual(f.invalidations.at(-1), [42]);
  f.api.uninstallTagTree(w);
  await f.api.refreshTagTree(w);
  assert.equal(f.collects, calls);
});

test("scheduled refresh invalidates an in-flight snapshot immediately and debounces one rerun", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  let release, cancelled;
  f.collect = (_lib, _items, c) => {
    cancelled = c;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const pending = f.api.refreshTagTree(w);
  const before = f.collects;
  f.api.refreshAllTagTrees();
  f.api.refreshAllTagTrees();
  assert.equal(cancelled(), true);
  f.collect = null;
  f.scope(["#Fresh/Tag"]);
  release({
    inputs: [{ tag: "#Old/Tag", count: 1 }],
    inView: new Set(["#Old/Tag"]),
  });
  await pending;
  assert.equal(f.row(w, "Old"), undefined);
  assert.equal(f.collects, before);
  f.clock.run(300);
  await settle();
  assert.equal(f.collects, before + 1);
  assert.ok(f.row(w, "Fresh"));
});

test("quick native-tree round trips never revive the previously started request", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  let release, cancelled;
  f.collect = (_lib, _items, c) => {
    cancelled = c;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const pending = f.api.refreshTagTree(w);
  f.api.setTagPaneMode(w, "native");
  f.api.setTagPaneMode(w, "tree");
  assert.equal(cancelled(), true);
  f.collect = null;
  f.scope(["#Fresh/Tag"]);
  release({
    inputs: [{ tag: "#Old/Tag", count: 1 }],
    inView: new Set(["#Old/Tag"]),
  });
  await pending;
  assert.equal(f.row(w, "Old"), undefined);
  f.clock.run(0);
  await settle();
  assert.ok(f.row(w, "Fresh"));
});

test("cancelled refresh failures never render errors from a stale request", async () => {
  const f = fixture(),
    w = f.window();
  await f.api.refreshTagTree(w);
  let reject, cancelled;
  f.collect = (_lib, _items, c) => {
    cancelled = c;
    return new Promise((_resolve, fail) => {
      reject = fail;
    });
  };
  const pending = f.api.refreshTagTree(w);
  f.api.refreshAllTagTrees();
  assert.equal(cancelled(), true);
  const writes = w.document.writes;
  reject(Error("stale failure"));
  await pending;
  assert.equal(w.document.writes, writes);
  assert.equal(w.document.querySelector(".zest-tagtree-retry"), null);
  f.collect = null;
  f.scope(["#Fresh/Tag"]);
  f.clock.run(300);
  await settle();
  assert.ok(f.row(w, "Fresh"));
});

test("Tab crosses the pane whose native selector the tree has hidden", async () => {
  const f = fixture();
  const w = f.window();
  await settle();
  f.clock.run(0);
  await settle();
  const within = (selector) => ({
    closest: (query) =>
      query === `:is(${selector}, .${selector.slice(1)})` ? {} : null,
  });
  // the DOM fixture has no closest(); the pane itself is not collapsed
  const root = w.document.getElementById("zest-tag-tree");
  let collapsed = false;
  root.closest = () => (collapsed ? {} : null);
  Object.defineProperty(root, "isConnected", { value: true });
  const press = (target, extra = {}) =>
    w.dispatch("keydown", { key: "Tab", target, ...extra });
  const active = () => w.document.activeElement;
  const collections = within("#zotero-collections-tree");
  const toolbar = within("#zotero-tb-add");

  assert.equal(press(collections).defaultPrevented, true);
  assert.ok(active().classList.contains("zest-tagtree-tab"));
  assert.equal(press(toolbar, { shiftKey: true }).defaultPrevented, true);
  assert.ok(active().classList.contains("zest-tagtree-row"));

  // everything that is not one of those two moves stays Zotero's
  assert.equal(press(collections, { shiftKey: true }).defaultPrevented, false);
  assert.equal(press(toolbar).defaultPrevented, false);
  assert.equal(press(collections, { ctrlKey: true }).defaultPrevented, false);
  assert.equal(
    press({ closest: () => ({}) }).defaultPrevented,
    false,
    "renaming a collection in place",
  );
  collapsed = true;
  assert.equal(press(collections).defaultPrevented, false);
  collapsed = false;
  f.api.setTagPaneMode(w, "native");
  assert.equal(press(collections).defaultPrevented, false);
  f.api.setTagPaneMode(w, "tree");
  f.api.uninstallTagTree(w);
  assert.equal(press(collections).defaultPrevented, false);
  assert.equal(w.listeners.get("keydown").size, 0);
});

test("a library view in the background recomputes nothing until it is selected", async () => {
  const f = fixture();
  const w = f.window();
  await settle();
  f.clock.run(0);
  await settle();
  f.api.uninstallTagTree(w);

  // turn the window into a Zotero 11 one with this pane inside a view
  const doc = w.document;
  const view = (id) => {
    const node = doc.createElement("library-view");
    node.loaded = true;
    node.libraryID = 1;
    node.getElement = (base) => (id === "a" ? doc.getElementById(base) : null);
    node.itemsView = { getSortedItems: () => f.rows.get(w) };
    doc.body.append(node);
    return node;
  };
  const a = view("a");
  const b = view("b");
  a.append(doc.getElementById("zotero-tag-selector-container"));
  w.ZoteroPane = { libraryViews: [a, b], libraryView: a };
  f.api.installTagTree(a);
  f.clock.run(0);
  await settle();
  assert.ok(f.row(w, "Method"));

  w.ZoteroPane.libraryView = b;
  const before = f.collects;
  f.scope(["#Fresh/Tag"]);
  f.api.refreshAllTagTrees();
  f.clock.run(0);
  f.clock.run(300);
  await settle();
  assert.equal(f.collects, before, "nothing is counted behind another tab");

  w.ZoteroPane.libraryView = a;
  f.notifyEvent("select", "tab", ["zotero-pane"]);
  f.clock.run(0);
  f.clock.run(0);
  await settle();
  assert.ok(f.row(w, "Fresh"), "it catches up when it comes back");
});

test("Zotero 11 reads a boolean attribute by presence, so off means absent", async () => {
  const f = fixture();
  const w = f.window();
  const doc = w.document;
  doc.createXULElement = doc.createElement;
  let handler;
  doc.addEventListener = (_type, fn) => (handler = fn);
  const popup = doc.createElement("menupopup");
  popup.id = "tag-selector-view-settings-menu";
  popup.querySelector = (selector) =>
    popup.children.find((node) => `#${node.id}` === selector) || null;
  doc.documentElement.append(popup);
  f.api.installTagOptionsMenu(w);
  const open = () => {
    handler({ target: popup });
    return popup.children.find((node) => node.id === "zest-tagtree-toggle");
  };
  assert.equal(open().getAttribute("checked"), "true");
  f.prefs["nestedTags.show"] = false;
  assert.equal(open().getAttribute("checked"), null);
});

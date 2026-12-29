const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

function unrelatedImports(file, keep = []) {
  const source = fs.readFileSync(
    path.join(path.dirname(module.filename), "..", file),
    "utf8",
  );
  return Object.fromEntries(
    [...source.matchAll(/from\s+["']([^"']+)["']/g)]
      .map((match) => match[1])
      .filter((name) => !keep.includes(name) && !name.endsWith("package.json"))
      .map((name) => [name, {}]),
  );
}

function fixture() {
  const prefs = { "rank.autoFetch": false };
  // Use the service's real pure identity helper; no cache or transport runs.
  const identity = createHarness({
    mocks: unrelatedImports("src/rank/index.ts", ["./normalize"]),
  }).load("src/rank/index.ts");
  const registered = [],
    batches = [],
    refreshed = [];
  class Item {
    constructor(publicationTitle = "", ISSN = "") {
      this.fields = { publicationTitle, ISSN };
    }
    isRegularItem() {
      return true;
    }
    getField(name) {
      return this.fields[name] || "";
    }
  }
  const h = createHarness({
    mocks: {
      ...unrelatedImports("src/modules/menus.ts", ["../utils/guard"]),
      "../graph/pane": {
        onGraphVisibilityChange() {},
        isGraphVisible: () => false,
      },
      "../tags/nestedTree": { isTreeShown: () => false },
      "../views/viewGroups": {},
      "../utils/prefs": {
        getPref: (key) => prefs[key],
        setPref: (key, value) => {
          prefs[key] = value;
        },
      },
      "../utils/locale": {
        getLocaleID: (id) => id,
        getString: (id, options) =>
          id + (options?.args ? JSON.stringify(options.args) : ""),
      },
      "../reading/status": { READ_STATUSES: [] },
      "../rank": {
        journalRequestKeyOf: identity.journalRequestKeyOf,
        rankSourceThrottled: () => false,
        refreshJournal: async (item) => refreshed.push(item),
      },
      "../ui/batch": {
        runBatch(label, targets, task, options) {
          const finished = (async () => {
            for (const [index, item] of targets.entries())
              await task(item, index, () => true);
          })();
          batches.push({ label, targets: [...targets], finished, options });
          return finished;
        },
      },
    },
    globals: {
      Zotero: {
        Item,
        MenuManager: { registerMenu: (entry) => registered.push(entry) },
      },
    },
  });
  h.load("src/modules/menus.ts").registerMenus();
  const find = (value) => {
    if (!value || typeof value !== "object") return;
    if (value.l10nID === "rank-menu-refresh") return value;
    for (const child of Object.values(value)) {
      const found = find(child);
      if (found) return found;
    }
  };
  const command = find(registered);
  assert.equal(typeof command?.onCommand, "function");
  return {
    Item,
    batches,
    refreshed,
    prefs,
    toolbar(items) {
      const win = windowFixture();
      win.ZoteroPane = { getSelectedItems: () => items };
      const doc = win.document;
      doc.createXULElement = doc.createElement;
      const toolbar = doc.createElement("toolbar");
      toolbar.insertBefore = toolbar.appendChild;
      doc.body.append(toolbar);
      doc.getElementById = (id) =>
        id === "zotero-items-toolbar" ? toolbar : null;
      h.load("src/ui/toolbarMenu.ts").installToolbarMenu(win);
      const popup = toolbar.querySelector("menupopup");
      return () => {
        popup.dispatch("popupshowing");
        return {
          refresh: popup.querySelector('[label="rank-menu-refresh"]'),
          automatic: popup.querySelector('[label="menu-rank-fetch"]'),
        };
      };
    },
    async invoke(items) {
      command.onCommand({}, { items });
      await Promise.all(batches.map((batch) => batch.finished));
    },
  };
}

test("Z toolbar keeps per-window journal refresh independent from automatic online lookups", async () => {
  const f = fixture();
  const a = new f.Item("Journal Alpha");
  const b = new f.Item("Journal Beta");
  const selection = [];
  const openA = f.toolbar(selection);
  const openB = f.toolbar([b]);
  assert.equal(openA().refresh?.getAttribute("disabled"), "true");
  selection.push(a, new f.Item("Journal Alpha"));
  const { refresh, automatic } = openA();
  const other = openB();
  assert.equal(refresh.getAttribute("type"), null);
  assert.equal(refresh.getAttribute("disabled"), null);
  assert.equal(automatic.getAttribute("type"), "checkbox");
  assert.equal(automatic.getAttribute("checked"), null);
  assert.equal(f.batches.length, 0);
  assert.equal(f.refreshed.length, 0);
  refresh.dispatch("command");
  await f.batches[0].finished;
  assert.deepEqual(f.refreshed, [a]);
  assert.equal(f.prefs["rank.autoFetch"], false);
  automatic.dispatch("command");
  assert.equal(f.prefs["rank.autoFetch"], true);
  other.refresh.dispatch("command");
  await f.batches[1].finished;
  assert.deepEqual(f.refreshed, [a, b]);
  assert.equal(openB().automatic.getAttribute("checked"), "true");
  selection.length = 0;
  refresh.dispatch("command");
  assert.equal(f.batches.length, 2, "recheck the selection at command time");
});

test("rank refresh menu deduplicates normalized titles and the full ISSN set, skipping empty identities", async () => {
  const f = fixture();
  const first = new f.Item(
    "Cancer Immunology, Immunotherapy",
    "0340-7004; 1432-0851",
  );
  const duplicate = new f.Item(
    "Ｃａｎｃｅｒ Immunology， Immunotherapy： CII",
    "1432-0851; 0340-7004; 1432-0851",
  );
  const empty = new f.Item();
  await f.invoke([first, duplicate, empty]);
  assert.equal(f.batches.length, 1);
  assert.equal(f.batches[0].label, "rank-menu-refresh");
  assert.deepEqual(f.batches[0].targets, [first]);
  assert.deepEqual(f.refreshed, [first]);
  await f.invoke([empty]);
  assert.equal(f.batches.length, 1, "empty selection identity opens no batch");
  assert.deepEqual(f.refreshed, [first]);
});

test("rank refresh menu executes both different journal names sharing the first ISSN", async () => {
  const f = fixture();
  const first = new f.Item("Journal Alpha", "1234-5678; 8765-4321");
  const second = new f.Item("Journal Beta", "1234-5678; 8765-4321");
  await f.invoke([first, second]);
  assert.equal(f.batches.length, 1);
  assert.deepEqual(f.batches[0].targets, [first, second]);
  assert.deepEqual(f.refreshed, [first, second]);
});

test("the refresh confirmation names the selected items as well as their journals", async () => {
  const f = fixture();
  await f.invoke([
    new f.Item("Journal Alpha"),
    new f.Item("Journal Alpha"),
    new f.Item("Journal Beta"),
  ]);
  assert.equal(
    f.batches[0].options.confirmMessage,
    'rank-refresh-confirm{"items":3,"journals":2}',
  );
});

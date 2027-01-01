const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const PAPERS = [
  { title: "A", tags: ["#Method/Cohort", "#Topic/Lung"] },
  { title: "B", tags: ["#Method/Trial"] },
  { title: "C", tags: ["#Topic/Breast"], collections: [11] },
  { title: "D", marks: [{ text: "marked", tags: ["#Method/Trial"] }] },
  { title: "E" },
];

/**
 * The tag pane below the collections of a main window, with Zest's tree in it,
 * over an item list that is really filtered.
 */
async function setup({ papers = PAPERS, prefs, install = true, ...rest } = {}) {
  const time = clock();
  const host = zoteroHost({
    time,
    papers,
    prefs: { "nestedTags.show": true, ...prefs },
    collections: [{ id: 11, name: "Immunotherapy" }],
    ...rest,
  });
  /** the parts of Zotero's own window the tree lives among */
  function pane(win) {
    const { document } = win;
    const part = (tag, id, parent) => {
      const node = document.createElement(tag);
      node.id = id;
      parent.append(node);
      return node;
    };
    part("div", "zotero-collections-tree", document.body).tabIndex = 0;
    part("button", "zotero-tb-add", document.body);
    const container = part(
      "div",
      "zotero-tag-selector-container",
      document.body,
    );
    const native = part("div", "zotero-tag-selector", container);
    native.hidden = false;
    native.clientWidth = 320;
    native.clientHeight = 180;
    return native;
  }
  const harness = createHarness(host.options);
  const tree = {
    ...harness.load("src/tags/nestedTree.ts"),
    ...harness.load("src/tags/optionsMenu.ts"),
  };
  /** how often the tags were read, and what holds the answer back */
  const read = { count: 0, gate: undefined };
  const { getAll } = host.Zotero.Tags;
  host.Zotero.Tags.getAll = async (...args) => {
    read.count++;
    const { gate } = read;
    const tags = await getAll(...args);
    await gate;
    return tags;
  };
  const inWindow = (win) => {
    const find = (selector) => win.document.querySelector(selector);
    const all = (selector) => win.document.querySelectorAll(selector);
    const row = (path) =>
      all(".zest-tagtree-row").find((node) => node.dataset.tag === path);
    return {
      win,
      native: find("#zotero-tag-selector"),
      find,
      all,
      row,
      body: find(".zest-tagtree-body"),
      search: find(".zest-tagtree-search"),
      paths: () => all(".zest-tagtree-row").map((node) => node.dataset.tag),
      /** the papers left in the item list */
      listed: () =>
        win.ZoteroPane.itemsView
          .getSortedItems()
          .map((item) => item.getField("title"))
          .join(""),
      notices: () => all(".zest-notice-text").map((node) => node.textContent),
      focused: () => win.document.activeElement?.dataset?.tag,
      unfold: (path) => row(path).querySelector(".zest-tagtree-twisty").click(),
      async pick(path) {
        row(path).click();
        await time.pass(10);
      },
      key(key, more) {
        const at = win.document.activeElement;
        return at.dispatch("keydown", { key, ...more });
      },
    };
  };
  pane(host.main);
  if (install) tree.installTagTree(host.main);
  const first = inWindow(host.main);
  await time.pass(10);
  return {
    ...host,
    ...first,
    // the tree is mounted by now
    ...(install && inWindow(host.main)),
    harness,
    tree,
    read,
    time,
    /** read the tags again, as any change in the library makes it do */
    async again() {
      tree.refreshAllTagTrees();
      await time.pass(400);
    },
    /** the next answers wait until the returned function is called */
    hold() {
      let release;
      read.gate = new Promise((resolve) => (release = resolve));
      return async () => {
        read.gate = undefined;
        release();
        await time.pass(0);
      };
    },
    async another() {
      const more = host.openMain();
      pane(more.win);
      tree.installTagTree(more.win);
      await time.pass(10);
      return { ...more, ...inWindow(more.win) };
    },
    tag(title, ...tags) {
      const item = host.library.find((one) => one.getField("title") === title);
      item.tags = tags.map((tag) => ({ tag }));
      return item;
    },
  };
}

/* ------------------------------------------------------------------ */
/* the tree                                                            */

test("branches with their papers counted once; a click leaves only those in the list", async () => {
  const t = await setup();
  assert.deepEqual(t.paths(), ["Method", "Topic"]);
  t.unfold("Method");
  assert.deepEqual(
    t.paths(),
    ["Method", "Method/Cohort", "Method/Trial", "Topic"],
    "folded until it is opened",
  );
  assert.equal(
    t.row("Method").querySelector(".zest-tagtree-num").textContent,
    "3",
    "A, B, and D through its annotation",
  );
  assert.equal(t.listed(), "ABCDE");
  await t.pick("Method");
  assert.equal(t.listed(), "ABD");
  assert.equal(t.row("Method").getAttribute("aria-selected"), "true");
  assert.deepEqual(t.notices(), ["label-filter-active[Method, 3]"]);
  await t.pick("Topic");
  assert.equal(t.listed(), "A", "a second branch narrows it further");
  assert.deepEqual(t.notices(), ["label-filter-active[Method + Topic, 1]"]);
  await t.pick("Method");
  assert.equal(t.listed(), "AC");
  t.press("notice-clear");
  await t.time.pass(10);
  assert.equal(t.listed(), "ABCDE");
  assert.deepEqual(t.notices(), []);
  assert.equal(t.row("Topic").getAttribute("aria-selected"), "false");
  assert.deepEqual(t.did.logged, []);
});

test("a second tag picked while the first one is still being read counts too", async () => {
  const t = await setup();
  const release = t.hold();
  // the list has changed, and with it the tags are read again
  t.row("Method").click();
  await t.time.pass(400);
  assert.equal(t.body.getAttribute("aria-busy"), "true");
  assert.equal(t.row("Topic").getAttribute("aria-disabled"), "false");
  t.row("Topic").click();
  await t.time.pass(10);
  assert.equal(t.listed(), "A");
  await release();
  await t.time.pass(1000);
  assert.equal(t.listed(), "A");
  assert.deepEqual(t.notices(), ["label-filter-active[Method + Topic, 1]"]);
});

test("the line above the list counts what is really there, also while searching", async () => {
  const t = await setup();
  await t.pick("Method");
  t.library[0].deleted = true;
  t.win.ZoteroPane.itemsView.onRefresh.fire();
  assert.deepEqual(t.notices(), ["label-filter-active[Method, 2]"]);
  t.library[0].deleted = false;
  t.browse(11);
  await t.time.pass(400);
  assert.deepEqual(
    t.notices(),
    ["label-filter-active[Method, 0]"],
    "another collection keeps the choice, and says so",
  );
});

test("a branch with nothing in this list is dim and can't be picked, unless Zotero shows all tags", async () => {
  const t = await setup();
  t.browse(11);
  await t.time.pass(400);
  assert.deepEqual(t.paths(), ["Method", "Topic"]);
  const row = t.row("Method");
  assert.ok(row.classList.contains("dim"));
  assert.equal(row.getAttribute("aria-disabled"), "true");
  await t.pick("Method");
  assert.equal(t.listed(), "C");
  assert.deepEqual(t.notices(), []);
  t.Zotero.Prefs.set("tagSelector.displayAllTags", true);
  await t.again();
  assert.equal(t.row("Method").getAttribute("aria-disabled"), "false");
  await t.pick("Method");
  assert.equal(t.listed(), "");
});

test("a branch says its colour once; a dot below it means another colour, and those line up", async () => {
  const t = await setup({
    papers: [
      { tags: ["#Method/Cohort", "#Method/Trial", "#Use/Background"] },
      { tags: ["#Topic/Lung", "#Topic/Breast"] },
    ],
    prefs: { "tags.hues": '{"Method":"indigo","Topic":"green"}' },
    tagColors: { "#Topic/Lung": "#ff6666" },
  });
  const { zestConfig } = t.harness.load("src/core/config.ts");
  zestConfig.update((draft) =>
    draft.tagRules.push({ prefix: "Method", emoji: "🧪" }),
  );
  await t.again();
  for (const path of ["Method", "Topic", "Use"]) t.unfold(path);
  const mark = (path) => {
    const node = t.row(path).querySelector(".zest-dot, .zest-tagtree-emoji");
    return node?.textContent || /hue-(\w+)/.exec(node?.className)?.[1];
  };
  assert.equal(mark("Method"), "🧪");
  assert.equal(mark("Method/Trial"), "🧪", "an emoji belongs to the branch");
  assert.equal(mark("Topic"), "green");
  assert.equal(mark("Topic/Lung"), "red", "its colour in Zotero");
  assert.equal(mark("Topic/Breast"), "green", "beside one that has a dot");
  assert.equal(mark("Use"), "gray");
  assert.equal(mark("Use/Background"), "teal");
});

test("a folded branch shows that something in it is picked", async () => {
  const t = await setup();
  t.unfold("Method");
  await t.pick("Method/Trial");
  assert.equal(t.listed(), "BD");
  assert.equal(
    t.row("Method").classList.contains("zest-tagtree-holds"),
    false,
    "it can be seen",
  );
  t.unfold("Method");
  assert.ok(t.row("Method").classList.contains("zest-tagtree-holds"));
  assert.equal(t.row("Topic").classList.contains("zest-tagtree-holds"), false);
});

test("sorting and folding say what the next click does", async () => {
  const t = await setup();
  const sort = t.find(".zest-sort");
  const fold = t.find(".zest-collapse");
  assert.equal(sort.title, "tags-sort-az");
  sort.click();
  assert.equal(sort.title, "tags-sort-za");
  assert.equal(t.pref("nestedTags.sort"), "za");
  await t.again();
  assert.deepEqual(t.paths(), ["Topic", "Method"]);
  assert.equal(fold.title, "tags-expand-all");
  fold.click();
  assert.equal(fold.title, "tags-collapse-all");
  assert.equal(t.paths().length, 6);
  fold.click();
  assert.equal(t.paths().length, 2);
});

test("every separator nests, and a rule with an expression shows its own names", async () => {
  const { LINK_SYMBOLS } = createHarness().load("src/tags/tree.ts");
  for (const link of LINK_SYMBOLS) {
    const t = await setup({
      papers: [{ title: "A", tags: [`#Method${link}Trial`] }, { title: "B" }],
      prefs: { "nestedTags.linkSymbol": link },
    });
    t.unfold("Method");
    assert.deepEqual(t.paths(), ["Method", `Method${link}Trial`], link);
    await t.pick(`Method${link}Trial`);
    assert.equal(t.listed(), "A", link);
    assert.deepEqual(t.notices(), ["label-filter-active[Method / Trial, 1]"]);
  }
  const t = await setup({
    papers: [
      { title: "A", tags: ["[Method:A] first"] },
      { title: "B", tags: ["[Method:B] second"] },
      { title: "C", tags: ["[Methodology:A] neighbour"] },
      { title: "D", tags: ["[Method:A] first", "[Topic:Lung] third"] },
    ],
    prefs: {
      "textTags.match": "/^\\[([^\\]]+)\\]/",
      "nestedTags.linkSymbol": ":",
    },
  });
  await t.pick("Method");
  assert.equal(t.listed(), "ABD");
  const [branch] = t.tree.selectedTagBranches(t.win).branches;
  assert.equal(branch.path, "Method");
  assert.deepEqual(
    [...branch.names],
    ["[Method:A] first", "[Method:B] second"],
  );
  branch.names.length = 0;
  await t.pick("Topic");
  assert.equal(
    t.listed(),
    "D",
    "what others do with the answer changes nothing",
  );
});

/* ------------------------------------------------------------------ */
/* the choice goes along with the library                              */

test("a new tag joins the branch that is picked; reading the same tags again changes nothing", async () => {
  const t = await setup();
  await t.pick("Method");
  let drawn = 0;
  t.win.ZoteroPane.itemsView.onRefresh.addListener(() => drawn++);
  await t.again();
  assert.equal(drawn, 0);
  const item = t.tag("E", "#Method/Review");
  await t.notify("add", "item-tag", [`${item.id}-7`]);
  await t.time.pass(400);
  assert.equal(t.listed(), "ABDE");
  assert.ok(
    [...t.tree.selectedTagNames(t.win)].includes("#Method/Review"),
    "the annotation cards follow the same names",
  );
});

test("settings about child items and automatic tags change a list that is filtered already", async () => {
  const t = await setup();
  t.library[1].tags = [{ tag: "#Method/Trial", type: 1 }];
  await t.again();
  await t.pick("Method");
  assert.equal(t.listed(), "ABD");
  t.setPref("nestedTags.matchChildTags", false);
  await t.again();
  assert.equal(t.listed(), "AB");
  t.Zotero.Prefs.set("tagSelector.showAutomatic", false);
  await t.again();
  assert.equal(t.listed(), "A");
});

test("a branch that is gone, or another library, leaves no filter behind", async () => {
  const t = await setup({
    papers: [...PAPERS, { title: "G", libraryID: 2, tags: ["#Method/Group"] }],
  });
  await t.pick("Method");
  assert.equal(t.listed(), "ABD");
  for (const title of ["A", "B", "D"]) t.tag(title, "#Topic/Lung");
  for (const item of t.items.values()) if (item.isAnnotation()) item.tags = [];
  await t.notify(
    "modify",
    "item",
    t.library.map(({ id }) => id),
  );
  await t.time.pass(400);
  assert.deepEqual(t.paths(), ["Topic"]);
  assert.equal(t.listed(), "ABCDE");
  assert.deepEqual(t.notices(), []);

  await t.pick("Topic");
  assert.deepEqual(t.notices(), ["label-filter-active[Topic, 4]"]);
  t.browse(undefined, 2);
  await t.time.pass(400);
  assert.deepEqual(t.paths(), ["Method"]);
  assert.equal(t.listed(), "G");
  assert.deepEqual(t.notices(), []);
});

test("two windows choose for themselves; turning the tree off ends it in both", async () => {
  const t = await setup();
  const other = await t.another();
  await t.pick("Method");
  await other.pick("Topic");
  assert.equal(t.listed(), "ABD");
  assert.equal(other.listed(), "AC");
  assert.deepEqual(other.notices(), ["label-filter-active[Topic, 2]"]);
  t.setPref("nestedTags.tab", "native");
  t.tree.syncTagPanes();
  await t.time.pass(10);
  for (const one of [t, other]) {
    assert.equal(one.listed(), "ABCDE");
    assert.deepEqual(one.notices(), []);
    assert.equal(one.native.hidden, false);
  }
  t.setPref("nestedTags.tab", "tree");
  t.tree.syncTagPanes();
  await t.time.pass(10);
  assert.equal(t.native.hidden, true);
  await t.pick("Method");
  t.tree.setTreeShown(t.win, false);
  await t.time.pass(10);
  assert.equal(t.listed(), "ABCDE");
  assert.equal(t.native.hidden, false);
  assert.equal(t.find(".zest-tagtree").hidden, true);
});

test("a label in the list picks its branch in the tree, opened so that it can be seen", async () => {
  const t = await setup();
  const { toggleLabelFilter } = t.harness.load("src/tags/labelFilter.ts");
  const label = { tag: "#Method/Trial", text: "Method/Trial" };
  toggleLabelFilter(t.win, label);
  await t.time.pass(10);
  assert.equal(t.row("Method/Trial").getAttribute("aria-selected"), "true");
  assert.equal(t.listed(), "BD");
  toggleLabelFilter(t.win, label);
  await t.time.pass(10);
  assert.equal(t.listed(), "ABCDE");

  // with the tree out of sight the list says it by itself
  for (const hide of [
    () =>
      t.find("#zotero-tag-selector-container").setAttribute("collapsed", ""),
    () => t.tree.setTagPaneMode(t.win, "native"),
  ]) {
    hide();
    await t.time.pass(10);
    toggleLabelFilter(t.win, label);
    await t.time.pass(10);
    assert.equal(t.listed(), "B", "the label itself, not those of annotations");
    assert.deepEqual(t.notices(), ["label-filter-active[Method / Trial, 1]"]);
    toggleLabelFilter(t.win, label);
    await t.time.pass(10);
    assert.equal(t.listed(), "ABCDE");
    assert.deepEqual(t.notices(), []);
  }
});

/* ------------------------------------------------------------------ */
/* by keyboard                                                         */

test("arrows walk the tree, and Escape in it brings every paper back", async () => {
  const t = await setup();
  t.row("Method").focus();
  t.key("ArrowRight");
  assert.equal(t.row("Method").getAttribute("aria-expanded"), "true");
  t.key("ArrowRight");
  assert.equal(t.focused(), "Method/Cohort");
  t.key("ArrowLeft");
  assert.equal(t.focused(), "Method");
  t.key("End");
  assert.equal(t.focused(), "Topic");
  t.key("Home");
  t.key("Enter");
  t.key("ArrowDown");
  t.key(" ");
  await t.time.pass(10);
  assert.equal(t.focused(), "Method/Cohort", "drawn again, still there");
  assert.equal(t.listed(), "A");
  assert.equal(t.key("Escape").defaultPrevented, true);
  await t.time.pass(10);
  assert.equal(t.listed(), "ABCDE");
  assert.equal(t.focused(), "Method/Cohort");
  assert.equal(
    t.key("Escape").defaultPrevented,
    false,
    "nothing picked: Escape is Zotero's",
  );
  assert.equal(t.key("ArrowDown", { ctrlKey: true }).defaultPrevented, false);
});

test("the search opens what it finds; Escape clears it without losing the keyboard", async () => {
  const t = await setup();
  t.search.focus();
  t.search.value = "trial";
  t.search.dispatch("input");
  await t.time.pass(200);
  assert.deepEqual(t.paths(), ["Method", "Method/Trial"]);
  assert.equal(t.find(".zest-search-clear").hidden, false);
  t.search.value = "missing";
  t.search.dispatch("input");
  await t.time.pass(200);
  assert.equal(t.find(".zest-tagtree-empty").textContent, "tags-no-results");
  t.key("Escape");
  assert.equal(t.search.value, "");
  assert.equal(t.win.document.activeElement, t.search);
  assert.deepEqual(t.paths(), ["Method", "Topic"]);
  t.key("ArrowDown");
  assert.equal(t.focused(), "Method", "and down into the tree");
});

test("there is one way in with Tab, wherever the keyboard was last", async () => {
  const t = await setup();
  const stop = () => {
    const stops = t.all('.zest-tagtree-row[tabindex="0"]');
    assert.equal(stops.length, 1);
    return stops[0].dataset.tag;
  };
  t.row("Topic").focus();
  assert.equal(stop(), "Topic");
  t.key("Home");
  t.key("ArrowRight");
  t.key("End");
  t.key("ArrowUp");
  assert.equal(stop(), "Method/Trial");
  t.key("ArrowLeft");
  t.key("ArrowLeft");
  assert.equal(stop(), "Method", "folded: the branch itself");
  t.setPref("nestedTags.sort", "za");
  await t.again();
  assert.equal(stop(), "Method");
  assert.equal(t.focused(), "Method");
  t.search.focus();
  t.search.value = "Trial";
  t.search.dispatch("input");
  t.key("ArrowDown");
  assert.equal(stop(), "Method", "searched at once, without the short wait");
  t.key("End");
  assert.equal(t.focused(), "Method/Trial");
});

test("walking a thousand tags touches two rows a step", async () => {
  const t = await setup({
    papers: [{ tags: Array.from({ length: 1000 }, (_, i) => `#Tag${i}`) }],
  });
  const rows = t.all(".zest-tagtree-row");
  assert.equal(rows.length, 1000);
  let writes = 0;
  for (const row of rows) {
    const set = row.setAttribute.bind(row);
    row.setAttribute = (name, value) => {
      if (name === "tabindex") writes++;
      set(name, value);
    };
  }
  rows[0].focus();
  writes = 0;
  for (let i = 1; i <= 50; i++) {
    t.key("ArrowDown");
    assert.equal(t.win.document.activeElement, rows[i]);
    assert.ok(writes <= 2 * i, `${writes} writes after ${i} steps`);
  }
});

test("reading the tags again keeps the row, the place and the search field", async () => {
  const t = await setup();
  t.row("Topic").focus();
  const scroller = t.find(".zest-tagtree-scroll");
  scroller.scrollTop = 54;
  await t.again();
  assert.equal(t.focused(), "Topic");
  assert.equal(scroller.scrollTop, 54);
  t.search.focus();
  await t.again();
  assert.equal(t.win.document.activeElement, t.search);
});

test("Tab finds the tree where Zotero looks for its own hidden list", async () => {
  const t = await setup();
  const collections = t.find("#zotero-collections-tree");
  const toolbar = t.find("#zotero-tb-add");
  const tab = (from, more) => {
    from.focus();
    return from.dispatch("keydown", { key: "Tab", ...more }).defaultPrevented;
  };
  assert.equal(tab(collections), true);
  assert.ok(t.win.document.activeElement.matches(".zest-tagtree-tab"));
  assert.equal(tab(toolbar, { shiftKey: true }), true);
  assert.equal(t.focused(), "Method");

  // everything that is not one of those two moves stays Zotero's
  assert.equal(tab(collections, { shiftKey: true }), false);
  assert.equal(tab(toolbar), false);
  assert.equal(tab(collections, { ctrlKey: true }), false);
  const renaming = t.win.document.createElement("input");
  collections.append(renaming);
  assert.equal(tab(renaming), false, "renaming a collection in place");
  const container = t.find("#zotero-tag-selector-container");
  container.setAttribute("collapsed", "true");
  assert.equal(tab(collections), false, "folded away");
  container.removeAttribute("collapsed");
  t.tree.setTagPaneMode(t.win, "native");
  assert.equal(tab(collections), false);
  t.tree.setTagPaneMode(t.win, "tree");
  t.tree.uninstallTagTree(t.win);
  assert.equal(tab(collections), false);
});

test("the two tabs are one stop, and the arrows go across", async () => {
  const t = await setup();
  const [tree, all] = t.all(".zest-tagtree-tab");
  assert.deepEqual(
    [tree.textContent, all.textContent],
    ["tags-tab-tree", "tags-tab-all"],
  );
  assert.deepEqual([tree.tabIndex, all.tabIndex], [0, -1]);
  tree.focus();
  t.key("ArrowRight");
  assert.equal(t.win.document.activeElement, all);
  assert.deepEqual([tree.tabIndex, all.tabIndex], [-1, 0]);
  assert.equal(all.getAttribute("aria-selected"), "true");
  assert.equal(t.native.hidden, false);
  assert.equal(t.body.hidden, true);
  t.key("Home");
  assert.equal(t.native.hidden, true);
  assert.equal(t.search.getAttribute("aria-label"), "tags-search-placeholder");
  assert.equal(t.body.getAttribute("aria-multiselectable"), "true");
});

test("keys that reach a tree after it was replaced do nothing", async () => {
  const t = await setup();
  const { body, search } = t;
  t.tree.uninstallTagTree(t.win);
  t.tree.installTagTree(t.win);
  await t.time.pass(10);
  const now = t.find(".zest-tagtree-search");
  now.focus();
  body.dispatch("keydown", { key: "End" });
  search.dispatch("keydown", { key: "ArrowDown" });
  assert.equal(t.win.document.activeElement, now);
});

/* ------------------------------------------------------------------ */
/* reading the tags                                                    */

test("an answer for a tree that has gone is thrown away", async () => {
  const t = await setup();
  const release = t.hold();
  t.tree.refreshAllTagTrees();
  await t.time.pass(400);
  t.tree.setTagPaneMode(t.win, "native");
  const before = t.body.childNodes.slice();
  await release();
  await t.time.pass(400);
  assert.deepEqual([...t.body.childNodes], before);
});

test("a change while the tags are read makes that answer old, and one more reading follows", async () => {
  const t = await setup();
  const release = t.hold();
  t.tree.refreshAllTagTrees();
  await t.time.pass(400);
  const reads = t.read.count;
  t.tag("E", "#Old/Tag");
  for (let i = 0; i < 5; i++) t.tree.refreshAllTagTrees();
  t.tag("E", "#Fresh/Tag");
  await release();
  assert.equal(t.row("Old"), undefined);
  assert.equal(t.row("Fresh"), undefined, "not before the short wait is over");
  await t.time.pass(400);
  assert.ok(t.row("Fresh"));
  assert.equal(t.read.count, reads + 1);

  // over to Zotero's tags and back again, faster than the answer
  const second = t.hold();
  t.tree.refreshAllTagTrees();
  await t.time.pass(400);
  t.tag("E", "#Newest/Tag");
  t.tree.setTagPaneMode(t.win, "native");
  t.tree.setTagPaneMode(t.win, "tree");
  await second();
  await t.time.pass(400);
  assert.ok(t.row("Newest"));
  assert.equal(t.row("Fresh"), undefined);
});

test("a failure says so and offers another try; one that came too late says nothing", async () => {
  const t = await setup();
  const { getSortedItems } = t.win.ZoteroPane.itemsView;
  t.win.ZoteroPane.itemsView.getSortedItems = () => {
    throw new Error("list is not ready");
  };
  await t.again();
  assert.equal(t.all(".zest-tagtree-row").length, 0);
  assert.match(t.find(".zest-tagtree-empty").textContent, /^tags-load-failed/);
  assert.equal(t.did.logged.length, 1);
  t.win.ZoteroPane.itemsView.getSortedItems = getSortedItems;
  t.find(".zest-tagtree-retry").click();
  await t.time.pass(10);
  assert.deepEqual(t.paths(), ["Method", "Topic"]);

  let fail;
  const { getColors } = t.Zotero.Tags;
  t.read.gate = new Promise((_resolve, reject) => (fail = reject));
  t.tree.refreshAllTagTrees();
  await t.time.pass(400);
  t.tree.refreshAllTagTrees();
  fail(new Error("too late"));
  t.read.gate = undefined;
  await t.time.pass(10);
  assert.equal(t.find(".zest-tagtree-retry"), null);
  await t.time.pass(400);
  assert.deepEqual(t.paths(), ["Method", "Topic"]);
  assert.equal(t.Zotero.Tags.getColors, getColors);
});

test("a tree out of sight reads nothing", async () => {
  const t = await setup();
  t.tree.setTagPaneMode(t.win, "native");
  const { count } = t.read;
  await t.again();
  await t.notify("modify", "item", [t.library[0].id]);
  await t.time.pass(400);
  assert.equal(t.read.count, count);
  t.tree.setTagPaneMode(t.win, "tree");
  await t.time.pass(10);
  assert.equal(t.read.count, count + 1, "it catches up when it comes back");
  t.tree.uninstallTagTree(t.win);
  await t.notify("modify", "item", [t.library[0].id]);
  await t.time.pass(400);
  assert.equal(t.read.count, count + 1);
  assert.equal(t.observers.size, 0);
});

test("a library view in the background reads nothing until it is selected", async () => {
  const t = await setup({ install: false });
  // a Zotero 11 window: this pane belongs to the first of two views
  const { document, ZoteroPane } = t.win;
  const view = (inside) => {
    const node = document.createElement("library-view");
    node.loaded = true;
    node.libraryID = 1;
    node.getElement = (id) => (inside ? document.getElementById(id) : null);
    node.itemsView = ZoteroPane.itemsView;
    document.body.append(node);
    return node;
  };
  const front = view(true);
  const back = view(false);
  front.append(t.find("#zotero-tag-selector-container"));
  Object.assign(ZoteroPane, {
    libraryViews: [front, back],
    libraryView: front,
  });
  t.tree.installTagTree(front);
  await t.time.pass(10);
  assert.deepEqual(t.paths(), ["Method", "Topic"]);

  ZoteroPane.libraryView = back;
  const { count } = t.read;
  t.tag("E", "#Fresh/Tag");
  await t.again();
  assert.equal(t.read.count, count, "nothing is counted behind another tab");
  ZoteroPane.libraryView = front;
  await t.notify("select", "tab", ["zotero-pane"]);
  await t.time.pass(10);
  assert.ok(t.row("Fresh"), "it catches up when it comes back");
});

/* ------------------------------------------------------------------ */
/* Zotero's own tag selector gets its place back                       */

/**
 * Zotero's selector keeps the widths it measured outside its state, and skips
 * drawing when its state is the same: hidden, everything is 0 wide.
 */
function nativeSelector(t) {
  const { native } = t;
  const widths = new Map();
  const selector = {
    state: { width: native.clientWidth, height: native.clientHeight },
    calls: [],
    drawn: 0,
    shown: [],
    render() {
      this.drawn++;
      this.shown = ["⭐must-read", "🧠免疫治疗", "Methods"].map((tag) => {
        if (!widths.has(tag))
          widths.set(tag, native.hidden ? 0 : tag.length * 7 + 16);
        return widths.get(tag);
      });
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
      widths.clear();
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
  t.win.ZoteroPane.tagSelector = selector;
  return selector;
}
const REDRAWN = ["invalidate", "resize", "render"];

test("Zotero's tags are measured again when they come back, however they do", async () => {
  for (const back of [
    (t) => t.tree.setTagPaneMode(t.win, "native"),
    (t) => t.tree.setTreeShown(t.win, false),
    (t) => t.tree.uninstallTagTree(t.win),
  ]) {
    const t = await setup();
    const selector = nativeSelector(t);
    assert.deepEqual(selector.shown, [0, 0, 0]);
    back(t);
    assert.equal(selector.drawn, 1, "not before the pane has its room back");
    await t.time.pass(10);
    assert.equal(t.native.hidden, false);
    assert.deepEqual(selector.calls, REDRAWN);
    assert.ok(selector.shown.every((width) => width > 0));
    t.tree.syncTagPanes();
    await t.time.pass(10);
    assert.equal(selector.drawn, 2, "once");
  }
});

test("the selector that is there by then is the one that is measured", async () => {
  const t = await setup();
  const old = nativeSelector(t);
  t.tree.setTagPaneMode(t.win, "native");
  const now = nativeSelector(t);
  await t.time.pass(10);
  assert.deepEqual(old.calls, []);
  assert.deepEqual(now.calls, REDRAWN);
  t.win.ZoteroPane.tagSelector = {};
  t.tree.setTagPaneMode(t.win, "tree");
  t.tree.setTagPaneMode(t.win, "native");
  await t.time.pass(10);
  assert.deepEqual(t.did.logged, [], "one without these methods is left alone");
});

test("nothing is measured that can't be seen", async () => {
  for (const [why, change] of Object.entries({
    hidden: (t) => t.tree.setTagPaneMode(t.win, "tree"),
    removed: (t) => t.native.remove(),
    narrow: (t) => (t.native.clientWidth = 0),
    flat: (t) => (t.native.clientHeight = 0),
    closed: (t) => (t.win.closed = true),
  })) {
    const t = await setup();
    const selector = nativeSelector(t);
    t.tree.setTagPaneMode(t.win, "native");
    change(t);
    await t.time.pass(1000);
    assert.deepEqual(selector.calls, [], why);
  }
});

test("Zotero's menu has a way back; Zotero 11 reads a tick by its presence", async () => {
  const t = await setup();
  const { document } = t.win;
  const popup = document.createXULElement("menupopup");
  popup.id = "tag-selector-view-settings-menu";
  const automatic = document.createXULElement("menuitem");
  automatic.id = "show-automatic";
  popup.append(automatic);
  document.documentElement.append(popup);
  t.tree.installTagOptionsMenu(t.win);
  const line = () => {
    popup.dispatch("popupshowing");
    const [first, second, ...more] = popup.children;
    assert.equal(second, automatic, "with the others about what is shown");
    assert.deepEqual(more, []);
    return first;
  };
  assert.equal(line().getAttribute("checked"), "true");
  line().dispatch("command");
  assert.equal(t.pref("nestedTags.show"), false);
  assert.equal(line().hasAttribute("checked"), false);
  t.tree.uninstallTagOptionsMenu(t.win);
  assert.deepEqual([...popup.children], [automatic]);
});

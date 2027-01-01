const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

/* ------------------------------------------------------------------ */
/* menus that Zest opens itself                                        */

function popups() {
  const host = zoteroHost();
  const harness = createHarness(host.options);
  return {
    ...host,
    ...harness.load("src/ui/popup.ts"),
    document: host.main.document,
    open: () => host.main.document.querySelectorAll("#zest-popupset > *"),
  };
}

test("a line between two groups needs a group on both sides", () => {
  const { document, fillPopup } = popups();
  const drawn = (...lines) => {
    const popup = document.createXULElement("menupopup");
    fillPopup(
      popup,
      lines.map((one) => (one === "-" ? "separator" : { label: one })),
    );
    return popup.children
      .map((node) =>
        node.localName === "menuseparator" ? "-" : node.getAttribute("label"),
      )
      .join("");
  };
  assert.equal(drawn("a", "-", "b"), "a-b");
  assert.equal(drawn("-", "a", "-", "-", "b", "-"), "a-b");
  assert.equal(drawn("-", "-"), "");
});

test("a line is ticked or grey only when it says so, and opens to the side", () => {
  const { document, fillPopup } = popups();
  const popup = document.createXULElement("menupopup");
  let run = 0;
  const lines = (on) => [
    {
      label: "one",
      type: "radio",
      checked: on,
      disabled: on,
      run: () => run++,
    },
    { label: "two", image: "a.svg", menu: [{ label: "inside", image: "b" }] },
  ];
  // Gecko goes by the presence of these, whatever they hold
  fillPopup(popup, lines(false));
  assert.equal(popup.firstChild.hasAttribute("checked"), false);
  assert.equal(popup.firstChild.hasAttribute("disabled"), false);
  popup.firstChild.dispatch("command");
  assert.equal(run, 1);
  fillPopup(popup, lines(true));
  assert.equal(popup.children.length, 2, "what was there before is gone");
  assert.equal(popup.firstChild.getAttribute("checked"), "true");
  assert.equal(popup.firstChild.getAttribute("disabled"), "true");
  const [, side] = popup.children;
  assert.equal(side.localName, "menu");
  assert.equal(side.className, "menu-iconic");
  assert.equal(side.querySelector("menuitem").className, "menuitem-iconic");
});

test("a menu is gone as soon as it closes, not when one beside it does", () => {
  const { document, main, open, openPopup } = popups();
  const anchor = document.createElement("button");
  document.body.append(anchor);
  assert.equal(
    openPopup(main, [{ label: "a", menu: [{ label: "b" }] }], { anchor }),
    true,
  );
  const [popup] = open();
  assert.ok(popup.openedAt.anchor === anchor);
  popup.querySelector("menupopup").dispatch("popuphidden");
  assert.equal(open().length, 1);
  popup.hidePopup();
  assert.equal(open().length, 0);

  // at the pointer, and not right under it: that would press the first line
  openPopup(main, [{ label: "a" }], { screenX: 40, screenY: 60 });
  assert.deepEqual(open()[0].openedAt, { x: 41, y: 61, contextMenu: true });
});

test("a menu that can't open leaves nothing, and says so to who asked", () => {
  const { document, main, open, openPopup, removePopups } = popups();
  const create = document.createXULElement.bind(document);
  document.createXULElement = (tag) =>
    Object.assign(create(tag), {
      openPopupAtScreen() {
        throw new Error("no window");
      },
    });
  assert.equal(
    openPopup(main, [{ label: "a" }], { screenX: 0, screenY: 0 }),
    false,
  );
  assert.equal(open().length, 0);
  document.createXULElement = create;
  openPopup(main, [{ label: "a" }], { screenX: 0, screenY: 0 });
  removePopups(main);
  assert.equal(document.getElementById("zest-popupset"), null);
});

test("a question before something final names the deed on its button", () => {
  const host = zoteroHost();
  const { confirmAction } = createHarness(host.options).load(
    "src/ui/confirm.ts",
  );
  const { prompt } = host.Services;
  const asked = [];
  let answer = 0;
  prompt.confirmEx = (...args) => (asked.push(args), answer);
  assert.equal(confirmAction(host.main, "Clear?", "For good.", "Clear"), true);
  // Cancel, and Escape or closing the window, which Gecko calls the same
  answer = 1;
  assert.equal(confirmAction(host.main, "Clear?", "For good.", "Clear"), false);
  const [, title, text, flags, first, second] = asked[0];
  assert.deepEqual(
    [title, text, first, second],
    ["Clear?", "For good.", "Clear", null],
  );
  const { BUTTON_POS_0: a, BUTTON_POS_1: b } = prompt;
  assert.equal(
    flags,
    a * prompt.BUTTON_TITLE_IS_STRING + b * prompt.BUTTON_TITLE_CANCEL,
  );
  confirmAction(host.main, "Import?", "…", "Import", "Not now");
  assert.equal(asked[2][5], "Not now");
  assert.equal(
    asked[2][3],
    a * prompt.BUTTON_TITLE_IS_STRING + b * prompt.BUTTON_TITLE_IS_STRING,
  );
});

/* ------------------------------------------------------------------ */
/* Zest in Zotero's own menus                                          */

const PAPERS = [
  { title: "A", extra: "Read_Status: To Read", reading: { seconds: [60, 60] } },
  { title: "B", extra: "Read_Status: To Read\nrating: 4" },
  { title: "C", file: false },
];

/** The menus as Zotero shows them: every line asked about itself first. */
async function native({ papers = PAPERS, prefs } = {}) {
  const time = clock();
  const host = zoteroHost({ time, papers, prefs });
  const opened = [];
  const tree = { shown: false };
  const harness = createHarness({
    ...host.options,
    mocks: {
      ...host.options.mocks,
      "src/workbench/window.ts": {
        openWorkbench: (...args) => opened.push(args),
      },
      "src/tags/nestedTree.ts": {
        isTreeShown: () => tree.shown,
        toggleTagTree: () => (tree.shown = !tree.shown),
      },
    },
  });
  await harness.load("src/reading/store.ts").readingStore.load();
  harness.load("src/panes/readingSection.ts").registerReadingSection();
  const { document } = host.main;
  const nodes = new Map();
  const id = (l10nID) => l10nID.replace(/^zest-/, "");

  /** what Zotero makes of a menu for these items; undefined: left out */
  function show(data, items) {
    if (data.menuType === "separator") return "-";
    // made once and shown again and again
    if (!nodes.has(data))
      nodes.set(
        data,
        document.createXULElement(data.menus ? "menu" : "menuitem"),
      );
    const node = nodes.get(data);
    let visible = true;
    let enabled = true;
    const context = {
      items,
      menuElem: node,
      setVisible: (on) => (visible = on),
      setEnabled: (on) => (enabled = on),
    };
    data.onShowing?.({}, context);
    if (!visible) return undefined;
    return {
      label: id(data.l10nID),
      icon: data.icon,
      enabled,
      node,
      ticked: node.getAttribute("checked") === "true",
      menu:
        data.menus &&
        Array.from(data.menus, (one) => show(one, items)).filter(Boolean),
      async run() {
        document.body.append(node);
        assert.ok(enabled, `${data.l10nID} is grey`);
        await data.onCommand({}, context);
        await time.pass(10);
        node.remove();
      },
    };
  }
  const { registerMenus, unregisterMenus } = harness.load(
    "src/modules/menus.ts",
  );
  registerMenus();
  const of = (target, items = []) =>
    show(host.menus.find((one) => one.target === target).menus[0], items);
  return {
    ...host,
    harness,
    opened,
    tree,
    unregisterMenus,
    /** 右键 ▸ Zest for these papers */
    item: (items) => of("main/library/item", items),
    tools: () => of("main/menubar/tools"),
  };
}
const names = (menu) => menu.map((one) => one.label ?? one);
const line = (menu, ...path) =>
  path.reduce((at, label) => at.menu.find((one) => one.label === label), menu);

test("one paper: go on reading, keep, judge, bring up to date", async () => {
  const t = await native();
  const menu = t.item([t.library[0]]);
  assert.deepEqual(names(menu.menu), [
    "menu-resume",
    "menu-notes",
    "-",
    "menu-status",
    "menu-rating",
    "-",
    "menu-refresh",
    "menu-clear-reading",
  ]);
  for (const one of menu.menu)
    if (one !== "-") {
      assert.ok(one.enabled, one.label);
      assert.match(one.icon, /^data:image\/svg\+xml,|\.svg$/, one.label);
      // Zotero puts it into url(…) without quotes
      assert.doesNotMatch(one.icon, /[\s"'()]/, one.label);
    }
  await line(menu, "menu-resume").run();
  assert.equal(t.did.opened.length, 1);
});

test("several papers are compared or looked behind, never resumed", async () => {
  const t = await native();
  const menu = t.item(t.library);
  assert.deepEqual(names(menu.menu).slice(0, 3), [
    "menu-compare",
    "menu-works",
    "-",
  ]);
  await line(menu, "menu-compare").run();
  await line(menu, "menu-works").run();
  assert.deepEqual(
    t.opened.map(([, page, , kind]) => [page, kind]),
    [
      ["synthesis", "selected"],
      ["works", "selected"],
    ],
  );
});

test("notes and files alone have no menu of Zest's", async () => {
  const t = await native();
  const file = t.items.get(t.library[0].kids[0]);
  assert.equal(t.item([file]), undefined);
  assert.equal(t.item([]), undefined);
  // among papers they are passed over
  assert.equal(names(t.item([file, t.library[0]]).menu)[0], "menu-resume");
});

test("what a paper has is ticked; a choice is for all of them", async () => {
  const t = await native();
  const ticked = (items, name) =>
    line(t.item(items), name)
      .menu.filter((one) => one.ticked)
      .map((one) => one.label);
  const [a, b, c] = t.library;
  const clear = (item) =>
    line(t.item([item]), "menu-status", "status-menu-clear");
  assert.deepEqual(ticked([a, b], "menu-status"), ["status-menu-to-read"]);
  assert.deepEqual(ticked([a, b, c], "menu-status"), []);
  assert.ok(!clear(c).enabled, "nothing was set by hand");
  assert.deepEqual(ticked([b], "menu-rating"), ["rating-menu-4"]);
  assert.equal(
    line(t.item([a]), "menu-status", "status-menu-read").node.getAttribute(
      "type",
    ),
    "radio",
  );
  await line(t.item([a, b, c]), "menu-status", "status-menu-read").run();
  assert.deepEqual(ticked([a, b, c], "menu-status"), ["status-menu-read"]);
  assert.ok(clear(c).enabled);
  assert.ok(!line(t.item([a]), "menu-rating", "rating-menu-clear").enabled);
  assert.ok(line(t.item([b]), "menu-rating", "rating-menu-clear").enabled);
});

test("what can't be done is grey, and the rest stays", async () => {
  const t = await native({
    papers: [
      { title: "A", readOnly: true, reading: { seconds: [60] } },
      { title: "B", file: false },
    ],
  });
  const [locked, bare] = t.library;
  const menu = t.item([locked]);
  assert.ok(line(menu, "menu-resume").enabled, "reading is always possible");
  assert.ok(!line(menu, "menu-notes").enabled);
  for (const name of ["menu-status", "menu-rating"])
    for (const one of line(menu, name).menu)
      if (one !== "-") assert.ok(!one.enabled, one.label);
  assert.ok(line(menu, "menu-clear-reading").enabled, "the record is ours");
  assert.ok(!line(t.item([bare]), "menu-resume").enabled, "it has no file");
  assert.ok(!line(t.item([bare]), "menu-clear-reading").enabled);
});

test("notes have nowhere to be written while their section is switched off", async () => {
  const on = await native();
  assert.ok(line(on.item([on.library[0]]), "menu-notes").enabled);
  const off = await native({ prefs: { "reading.section": false } });
  assert.ok(!line(off.item([off.library[0]]), "menu-notes").enabled);
});

test("Tools ▸ Zest: the workbench, the tag tree, the settings", async () => {
  const t = await native();
  assert.deepEqual(names(t.tools().menu), [
    "menu-workbench",
    "menu-tagtree",
    "-",
    "menu-settings",
  ]);
  await line(t.tools(), "menu-workbench").run();
  assert.deepEqual(t.opened, [[t.main]]);
  const tree = () => line(t.tools(), "menu-tagtree");
  assert.equal(tree().node.getAttribute("type"), "checkbox");
  assert.equal(tree().ticked, false);
  await tree().run();
  assert.equal(tree().ticked, true);
  await tree().run();
  assert.equal(tree().ticked, false);
  await line(t.tools(), "menu-settings").run();
  assert.deepEqual(t.did.opened.at(-1)[0], "settings");
});

test("the pages of the workbench show the same menu", async () => {
  const t = await native();
  const { commandLines, paperCommands } = t.harness.load(
    "src/modules/paperMenu.ts",
  );
  const labels = (lines) =>
    Array.from(lines, (one) => (one === "separator" ? "-" : one.label));
  const commands = paperCommands({ notes() {}, reveal() {} });
  assert.deepEqual(labels(commandLines(commands, [t.library[0]], t.main)), [
    "menu-resume.label",
    "menu-notes.label",
    "menu-reveal.label",
    "-",
    "menu-status.label",
    "menu-rating.label",
    "-",
    "menu-refresh.label",
    "menu-clear-reading.label",
  ]);
  const status = commandLines(commands, [t.library[0]], t.main).find(
    (one) => one.label === "menu-status.label",
  );
  assert.deepEqual(labels(status.menu.filter((one) => one.checked)), [
    "status-menu-to-read.label",
  ]);
});

test("every line has a name in both languages", async () => {
  const { shippedWords } = require("./zotero-fixture.cjs");
  const t = await native();
  for (const locale of ["zh-CN", "en-US"]) {
    const { getString } = shippedWords(locale);
    const check = (menu) => {
      for (const one of menu.menu ?? [])
        if (one !== "-") {
          assert.ok(getString(one.label, "label").trim(), one.label);
          check(one);
        }
    };
    check(t.item(t.library));
    check(t.item([t.library[0]]));
    check(t.tools());
  }
});

test("Zotero gets its menus back", async () => {
  const t = await native();
  const gone = [];
  t.Zotero.MenuManager.unregisterMenu = (id) => gone.push(id);
  t.unregisterMenus();
  t.unregisterMenus();
  assert.deepEqual(gone, ["zest-item-menu", "zest-tools-menu"]);
});

/* ------------------------------------------------------------------ */
/* the button above the item list                                      */

test("the button's menu is made when it opens, so its ticks are always right", async () => {
  const time = clock();
  const host = zoteroHost({ time, papers: PAPERS });
  const opened = [];
  const state = { layout: "zest-triage", tree: false, can: true };
  const harness = createHarness({
    ...host.options,
    mocks: {
      ...host.options.mocks,
      "src/workbench/window.ts": {
        openWorkbench: (_win, page) => opened.push(page),
      },
      "src/tags/nestedTree.ts": {
        isTreeShown: () => state.tree,
        toggleTagTree: () => (state.tree = !state.tree),
      },
      "src/views/viewGroups.ts": (real) => ({
        ...real,
        canApplyViews: () => state.can,
        currentView: () => state.layout,
        switchTo: (_host, id) => (state.layout = id),
      }),
    },
  });
  const { document } = host.main;
  const toolbar = document.createElement("div");
  toolbar.id = "zotero-items-toolbar";
  toolbar.append(document.createElement("spacer"));
  document.body.append(toolbar);
  const bar = harness.load("src/ui/toolbarMenu.ts");
  bar.installToolbarMenu(host.main);
  const [button] = toolbar.children;
  bar.installToolbarMenu(host.main);
  assert.equal(toolbar.children.length, 2, "one button, before the spacer");
  assert.ok(toolbar.firstChild === button, "and it stays the same one");
  assert.equal(button.getAttribute("tooltiptext"), "Zest");
  const popup = button.querySelector("menupopup");
  const show = () => {
    popup.openPopup();
    return popup.children.map((node) => ({
      node,
      label: node.getAttribute("label"),
      ticked: node.hasAttribute("checked"),
      grey: node.hasAttribute("disabled"),
    }));
  };
  const layouts = () =>
    popup.children
      .find((node) => node.getAttribute("label") === "menu-layout")
      .querySelector("menupopup");
  /** the lines of the menu and of the one to its side */
  const both = () => [
    ...layoutsShown(),
    ...popup.children.map((node) => ({
      label: node.getAttribute("label"),
      ticked: node.hasAttribute("checked"),
    })),
  ];
  const layoutsShown = () => {
    show();
    const inner = layouts();
    inner.openPopup();
    assert.ok(layouts() === inner, "opening it leaves the menu as it is");
    return inner.children.map((node) => ({
      label: node.getAttribute("label"),
      ticked: node.hasAttribute("checked"),
      grey: node.hasAttribute("disabled"),
    }));
  };
  const ticked = () =>
    both()
      .filter((one) => one.ticked)
      .map((one) => one.label);

  assert.deepEqual(
    show()
      .slice(0, 3)
      .map((one) => one.label),
    ["workbench-reading", "works-title", "matrix-title"],
  );
  popup.choose("works-title");
  assert.deepEqual(opened, ["works"]);

  assert.deepEqual(ticked(), ["views-layout-triage"]);
  layouts().choose("views-layout-review");
  assert.deepEqual(ticked(), ["views-layout-review"]);
  popup.choose("menu-tagtree.label");
  assert.deepEqual(ticked(), ["views-layout-review", "menu-tagtree.label"]);
  state.layout = undefined;
  assert.deepEqual(ticked(), ["menu-tagtree.label"], "columns of one's own");

  // nothing selected: nothing to bring up to date
  const refresh = () =>
    show().find((one) => one.label === "menu-refresh-selected");
  assert.equal(refresh().grey, true);
  host.select(host.library[0]);
  assert.equal(refresh().grey, false);
  state.can = false;
  assert.equal(
    layoutsShown().find((one) => one.label === "views-layout-triage").grey,
    true,
    "a Zotero whose columns can't be set keeps the rest of the menu",
  );
  bar.uninstallAllToolbarMenus();
  assert.equal(toolbar.children.length, 1);
});

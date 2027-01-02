const test = require("node:test");
const assert = require("node:assert/strict");
const { config, version } = require("../package.json");
const { createHarness } = require("./helpers.cjs");
const { clock, words, zoteroHost } = require("./zotero-fixture.cjs");

/* All of Zest at once: it starts, and when it goes Zotero is as it was. */

const PAPERS = [
  { title: "Alpha", tags: ["#Method/Cohort"], marks: [{ text: "one" }] },
  { title: "Beta" },
];

/** where a window has the messages of a file from */
const linkIn = (win, file = "zest-addon.ftl") =>
  win.document.querySelector(`link[href="${file}"]`);

/** Zotero with the parts of its window that Zest puts something beside. */
function zotero(options = {}) {
  // a day on which nothing comes by itself, whenever this runs
  const { at = "2026-10-01T09:00:00", ...rest } = options;
  const time = clock(at);
  const host = zoteroHost({ papers: PAPERS, time, ...rest });
  const { Zotero } = host;
  const columns = new Map();
  const panes = new Set();
  const plugins = new Set();
  const sections = new Set();
  const menus = new Set();
  /** everything that was handed to Zotero, as it was given */
  const given = [];
  /** what the copies did, in order */
  const did = [];
  Object.assign(Zotero, {
    ItemTreeManager: {
      registerColumn(column) {
        const key = `${column.pluginID}-${column.dataKey}`;
        if (columns.has(key)) return false;
        columns.set(key, column);
        return key;
      },
      unregisterColumn: (key) => columns.delete(key),
    },
    PreferencePanes: {
      async register(pane) {
        given.push(pane);
        panes.add(pane);
        return `pane-${panes.size}`;
      },
    },
    Plugins: {
      addObserver: (observer) => plugins.add(observer),
      removeObserver: (observer) => plugins.delete(observer),
    },
  });
  Object.assign(Zotero.ItemPaneManager, {
    registerSection(section) {
      if (sections.has(section.paneID)) return false;
      given.push(section);
      sections.add(section.paneID);
      return section.paneID;
    },
    unregisterSection: (id) => sections.delete(id),
  });
  Object.assign(Zotero.MenuManager, {
    registerMenu(menu) {
      if (menus.has(menu.menuID)) return false;
      given.push(menu);
      menus.add(menu.menuID);
      return menu.menuID;
    },
    unregisterMenu: (id) => menus.delete(id),
  });
  Zotero.Utilities.Internal.itemToExportFormat = (item) => ({
    extra: item.getField("extra"),
  });

  function furnish(win) {
    const { document } = win;
    const part = (id, parent, tag = "div") => {
      const node = document.createElement(tag);
      node.id = id;
      parent.append(node);
      return node;
    };
    const toolbar = part("zotero-items-toolbar", document.body);
    toolbar.append(document.createElement("spacer"));
    part("zotero-collections-tree", document.body);
    const box = part("zotero-tag-selector-container", document.body);
    const native = part("zotero-tag-selector", box);
    native.hidden = false;
    native.clientWidth = 320;
    native.clientHeight = 180;
    // Gecko's own: a file that is linked already is not read again
    win.MozXULElement = {
      read: 0,
      insertFTLIfNeeded(file) {
        if (linkIn(win, file)) return;
        this.read++;
        const link = document.createElement("link");
        link.setAttribute("rel", "localization");
        link.setAttribute("href", file);
        document.body.append(link);
      },
    };
    // every window loads its own class for the item list, which draws the cells
    class ItemTree {
      _renderCell(index, data, column) {
        return [index, data, column];
      }
    }
    Object.setPrototypeOf(win.ZoteroPane.itemsView, ItemTree.prototype);
    Object.assign(win.ZoteroPane.itemsView, {
      invalidateRowCache() {},
      getRow: () => undefined,
    });
    win.ZoteroPane.itemsView.tree.invalidate = () => {};
  }
  furnish(host.main);
  const openMain = () => {
    const more = host.openMain();
    furnish(more.win);
    return more.win;
  };

  /** functions have a number each, so that another one shows */
  const known = [];
  const which = (fn) => {
    if (!known.includes(fn)) known.push(fn);
    return known.indexOf(fn);
  };
  /** everything in Zotero that Zest could have changed */
  function look() {
    const counted = (target) =>
      [...(target.listeners ?? [])]
        .map(([type, all]) => `${type}*${all.size}`)
        .filter((text) => !text.endsWith("*0"))
        .sort();
    const outline = (node) => {
      if (node.nodeType !== 1) return node.textContent;
      const attributes = [...node.attributes]
        .map(([name, value]) => `${name}=${value}`)
        .filter((text) => !/=$/.test(text))
        .sort();
      return [
        node.localName,
        node.hidden ? "hidden" : "",
        attributes.join(" "),
        node.style.cssText ?? "",
        ...counted(node),
        node.childNodes.map(outline),
      ];
    };
    return {
      windows: Zotero.getMainWindows().map((win) => ({
        page: outline(win.document.documentElement),
        document: counted(win.document),
        window: counted(win),
        reveal: which(win.ZoteroPane.selectItems),
        cell: which(win.ZoteroPane.itemsView._renderCell),
        listens: [
          win.ZoteroPane.itemsView.onSelect,
          win.ZoteroPane.itemsView.onRefresh,
          win.ZoteroPane.collectionsView.onSelect,
        ].map(({ listeners }) => listeners.size),
      })),
      list: which(Zotero.CollectionTreeRow.prototype.getItems),
      exported: which(Zotero.Utilities.Internal.itemToExportFormat),
      notifier: [...host.observers.keys()],
      prefs: host.prefObservers.size,
      columns: [...columns.keys()],
      sections: [...sections],
      menus: [...menus],
      plugins: plugins.size,
      leaving: host.leaving.size,
      timers: time.waiting.size,
      // the marks by which copies of Zest know each other may stay
      names: Object.keys(Zotero).filter((name) => !name.startsWith("__zest")),
    };
  }

  /** one loaded copy of the plugin, as bootstrap.js loads it */
  function load(name) {
    const { globals, mocks } = host.options;
    const { zestDB } = mocks["src/core/db.ts"];
    const harness = createHarness({
      globals: {
        ...globals,
        rootURI: "jar:x!/",
        Components: {
          ...globals.Components,
          interfaces: {},
          classes: {
            "@mozilla.org/widget/useridleservice;1": {
              getService: () => ({ idleTime: 0 }),
            },
          },
        },
      },
      mocks: {
        ...mocks,
        "src/core/db.ts": {
          zestDB: {
            ...zestDB,
            async init() {
              did.push([name, "database opened"]);
              host.files.set("/data/zest.sqlite", "");
            },
            close: async () => did.push([name, "database closed"]),
          },
        },
        "src/utils/locale.ts": (real) => ({
          ...real,
          ...words,
          initLocale() {},
        }),
        "src/utils/ztoolkit.ts": {
          createZToolkit: () => ({
            name,
            log: (...args) => host.did.logged.push([name, ...args]),
          }),
        },
      },
    });
    const { context } = harness;
    context.zestScope = context;
    context.__env__ = "production";
    delete context.addon;
    delete context.ztoolkit;
    harness.load("src/index.ts");
    const { hooks } = context.addon;
    return {
      harness,
      addon: context.addon,
      hooks,
      async start() {
        const started = hooks.onStartup();
        await time.pass(2000);
        await started;
        await time.pass(2000);
      },
      /** Zotero takes away what the plugin registered once it has gone */
      async stop() {
        const stopped = hooks.onShutdown();
        await time.pass(5000);
        await stopped;
        columns.clear();
        sections.clear();
        menus.clear();
        for (const observer of [...plugins])
          observer.shutdown?.({ id: config.addonID });
        await time.pass(5000);
      },
    };
  }
  return {
    ...host,
    order: did,
    given,
    time,
    columns,
    panes,
    sections,
    menus,
    plugins,
    look,
    load,
    openMain,
  };
}

test("it starts in every window, and when it is switched off nothing is left", async () => {
  const z = zotero();
  const second = z.openMain();
  const before = z.look();
  const zest = z.load("zest");
  assert.equal(z.Zotero[config.addonInstance], zest.addon);
  await zest.start();
  assert.deepEqual(z.did.logged, []);
  for (const win of [z.main, second]) {
    const { document } = win;
    assert.ok(linkIn(win));
    assert.ok(document.getElementById(`${config.addonRef}-styles`));
    assert.ok(document.getElementById("zest-tb-menu"));
  }
  assert.deepEqual(
    [...z.columns.values()].map(({ dataKey }) => dataKey),
    ["reading", "status", "texttags", "pubtags", "citations", "rating"],
    "the rest is off until it is chosen",
  );
  assert.equal(z.sections.size, 3);
  assert.ok(z.menus.size > 0);
  assert.equal(z.panes.size, 1);
  assert.equal(typeof z.Zotero[config.addonInstance].api, "object");
  const during = z.look();
  assert.notEqual(during.windows[1].cell, before.windows[1].cell);
  assert.notEqual(during.exported, before.exported);
  assert.equal(during.list, before.list, "nothing is filtered yet");

  await zest.stop();
  assert.deepEqual(z.did.logged, []);
  assert.deepEqual(z.look(), before);
  assert.deepEqual(z.order, [
    ["zest", "database opened"],
    ["zest", "database closed"],
  ]);
});

test("switched off in the middle of everything, it still leaves nothing", async () => {
  const z = zotero({
    prefs: {
      "nestedTags.show": true,
      "tags.hideInTitle": true,
      "titleDecor.unreadBold": true,
    },
  });
  const windows = [z.main, z.openMain()];
  const before = z.look();
  const zest = z.load("zest");
  await zest.start();
  const { document } = z.main;

  // a tag narrows the list, and a line above says so
  const native = document.getElementById("zotero-tag-selector");
  assert.ok(native.hidden || native.style.getPropertyValue("display"));
  document.querySelector(".zest-tagtree-row").click();
  await z.time.pass(500);
  assert.notEqual(z.look().list, before.list);
  assert.equal(z.notices().length, 2, "beside the offer of the tables");
  // a menu is open, and so are the workbench and a message
  const { openWorkbench } = zest.harness.load("src/workbench/window.ts");
  const opened = [];
  z.main.openDialog = (...args) => {
    const win = z.openMain();
    opened.push(win, args);
    return win;
  };
  openWorkbench(z.main, "reading");
  assert.equal(opened.length, 2);
  const button = document.getElementById("zest-tb-menu");
  button.querySelector("menupopup").dispatch("popupshowing");
  assert.ok(button.querySelectorAll("menuitem").length > 5);
  const { say } = zest.harness.load("src/ui/say.ts");
  say(z.main, { kind: "info", text: "in between", timeout: 60_000 });
  await z.time.pass(100);

  await zest.stop();
  assert.equal(opened[0].closed, true);
  const after = z.look();
  after.windows.splice(windows.length);
  assert.deepEqual(after, before);
  assert.deepEqual(z.did.logged, []);
});

test("lists narrowed by a label or an author are whole again once it has gone", async () => {
  const z = zotero({
    papers: [
      { title: "Alpha", author: "Ames, Ada", tags: ["#Cohort"] },
      { title: "Beta", author: "Boone, Bo", tags: ["#Trial"] },
      { title: "Gamma", author: "Boone, Bo", tags: ["#Cohort"] },
    ],
  });
  const second = z.openMain();
  const before = z.look();
  const zest = z.load("zest");
  await zest.start();
  const listed = (win) =>
    win.ZoteroPane.itemsView
      .getSortedItems()
      .map((item) => item.getField("title"))
      .join(" ");
  zest.harness
    .load("src/tags/labelFilter.ts")
    .toggleLabelFilter(z.main, { tag: "#Cohort", text: "Cohort" });
  const { applyAuthorFilter } = zest.harness.load("src/authors/authorMenu.ts");
  void applyAuthorFilter(second, {
    label: "Bo Boone",
    family: "Boone",
    given: "Bo",
  });
  const { openStatusMenu } = zest.harness.load("src/reading/statusMenu.ts");
  openStatusMenu(z.main, [z.library[0]], { screenX: 1, screenY: 1 });
  await z.time.pass(2000);
  assert.equal(listed(z.main), "Alpha Gamma");
  assert.equal(listed(second), "Beta Gamma");
  assert.ok(z.main.document.getElementById("zest-popupset").firstChild);

  await zest.stop();
  assert.deepEqual(z.look(), before);
  for (const win of [z.main, second])
    await win.ZoteroPane.itemsView.refreshAndMaintainSelection();
  assert.equal(listed(z.main), "Alpha Beta Gamma");
  assert.equal(listed(second), "Alpha Beta Gamma");
  assert.deepEqual(z.did.logged, []);
});

test("a new copy takes over from the old one, and the old one takes nothing of it away", async () => {
  const z = zotero({ prefs: { "nestedTags.show": true } });
  const before = z.look();
  const old = z.load("old");
  await old.start();
  const running = z.look();
  const read = linkIn(z.main);

  // the new copy starts while the old one is still shutting down
  const leaving = old.stop();
  const next = z.load("new");
  assert.equal(z.Zotero[config.addonInstance], next.addon);
  await Promise.all([leaving, next.start()]);
  await z.time.pass(2000);
  assert.deepEqual(
    z.order,
    [
      ["old", "database opened"],
      ["old", "database closed"],
      ["new", "database opened"],
    ],
    "never two copies in one file",
  );
  assert.equal(z.Zotero[config.addonInstance], next.addon);
  assert.equal(z.columns.size, 6, "registered again after Zotero's sweep");
  assert.equal(z.sections.size, 3);
  const now = z.look();
  for (const [name, value] of Object.entries(running)) {
    if (["windows", "exported", "notifier", "columns"].includes(name)) continue;
    assert.deepEqual(now[name], value, name);
  }
  assert.notEqual(
    now.windows[0].cell,
    before.windows[0].cell,
    "titles are still decorated after the sweep",
  );
  assert.equal(now.notifier.length, running.notifier.length);
  assert.deepEqual(now.windows[0].page, running.windows[0].page);
  assert.ok(linkIn(z.main) !== read, "the window reads the new copy's words");
  assert.equal(z.main.MozXULElement.read, 2, "each copy once");

  await next.stop();
  assert.deepEqual(z.look(), before);
  assert.equal(z.Zotero[config.addonInstance], undefined);
});

test("what comes in winter goes with the plugin too", async () => {
  const z = zotero({ at: "2026-12-24T09:00:00" });
  const before = z.look();
  const zest = z.load("zest");
  await zest.start();
  await z.time.pass(3000);
  assert.ok(z.main.document.getElementById("kit-winter"));
  await zest.stop();
  assert.equal(z.main.document.getElementById("kit-winter"), null);
  assert.deepEqual(z.look(), before);
  assert.deepEqual(z.did.logged, []);

  // it has come by itself; from now on it has to be asked for
  const again = z.load("again");
  await again.start();
  await z.time.pass(3000);
  assert.equal(z.main.document.getElementById("kit-winter"), null);
  z.Zotero.Prefs.set("extensions.zotero.zest.snow", true, true);
  await z.time.pass(100);
  assert.ok(z.main.document.getElementById("kit-winter"));
  await again.stop();
  assert.deepEqual(z.look(), before);
});

test("when Zotero quits, what it sweeps away is not registered again", async () => {
  const z = zotero();
  const zest = z.load("zest");
  await zest.start();
  const quit = zest.hooks.onAppShutdown();
  z.columns.clear();
  z.sections.clear();
  for (const observer of [...z.plugins])
    observer.shutdown?.({ id: config.addonID });
  await z.time.pass(20_000);
  await quit;
  assert.equal(z.columns.size + z.sections.size, 0);
  assert.deepEqual(z.did.logged, []);
});

test("switched off before it has finished starting, it installs nothing more", async () => {
  const z = zotero();
  const before = z.look();
  const zest = z.load("zest");
  let ready;
  z.Zotero.uiReadyPromise = new Promise((resolve) => (ready = resolve));
  const started = zest.hooks.onStartup();
  await z.time.pass(100);
  const stopped = zest.stop();
  await z.time.pass(100);
  ready();
  await z.time.pass(10_000);
  await Promise.all([started, stopped]);
  const after = z.look();
  after.names = after.names.filter((name) => name !== "uiReadyPromise");
  assert.deepEqual(after, before);
});

test("Zotero ends before it has told its plugins: the database is closed, once", async () => {
  for (const [passed, both] of [[0], [100], [5000], [5000, true]]) {
    const z = zotero();
    const zest = z.load("zest");
    const started = zest.hooks.onStartup();
    await z.time.pass(passed);
    const opened = z.order.length;
    assert.equal(z.leaving.size, 1);
    const ended = [...z.leaving].map((run) => run());
    if (both) ended.push(zest.hooks.onAppShutdown());
    await z.time.pass(20_000);
    await Promise.all([started, ...ended]);
    const count = (what) => z.order.filter(([, one]) => one === what).length;
    assert.ok(passed < 5000 || opened === 1);
    assert.equal(
      count("database closed"),
      count("database opened"),
      `after ${passed} ms`,
    );
  }
});

test("closing waits a moment for Zotero's own files, after Zest has saved", async () => {
  // [Zotero's update is over after, when Zest lets it close]
  for (const [update, expected] of [
    [0, 0],
    [200, 200],
    [Infinity, 1000],
    ["fails", 0],
  ]) {
    const z = zotero();
    const zest = z.load("zest");
    await zest.start();
    const { setTimeout } = z.time;
    z.Zotero.Schema = {
      schemaUpdatePromise:
        update === "fails"
          ? Promise.reject(new Error("no translators"))
          : new Promise((resolve) => {
              if (update < Infinity) setTimeout(resolve, update);
            }),
    };
    const began = z.time.Date.now();
    let closed, saved;
    void zest.hooks.onAppShutdown().then(() => (closed = z.time.Date.now()));
    for (let i = 0; i < 40 && closed === undefined; i++) {
      await z.time.pass(50);
      saved ??= z.order.some(([, what]) => what === "database closed");
      if (i === 0) assert.ok(saved, "Zest saves first");
    }
    assert.ok(Math.abs(closed - began - expected) <= 50, `${update}`);
  }
});

test("what was changed last in 证据综合 is on the disk, however Zest ends", async () => {
  const FILE = "/data/zest-synthesis.json";
  for (const way of ["switched off", "Zotero closes", "a new copy"]) {
    const z = zotero();
    const zest = z.load("zest");
    await zest.start();
    await z.time.pass(5000);
    assert.equal(z.files.has(FILE), false, "nothing to keep, no file");
    const { syntheses } = zest.harness.load("src/synthesis/store.ts");
    const write = (text) =>
      syntheses.change(syntheses.of(z.main).id, (one) => ({
        ...one,
        name: text,
      }));
    write("first");
    await z.time.pass(1000);
    write("last");
    // writing takes a while, and nobody has to wait for the next copy
    const { putContentsAsync } = z.Zotero.File;
    z.Zotero.File.putContentsAsync = async (...args) => {
      await z.Zotero.Promise.delay(900);
      return putContentsAsync(...args);
    };
    const saved = () => JSON.parse(z.files.get(FILE)).list[0].name;
    if (way === "Zotero closes") {
      const closed = zest.hooks.onAppShutdown();
      await z.time.pass(3000);
      await closed;
    } else if (way === "switched off") await zest.stop();
    else {
      const leaving = zest.stop();
      const next = z.load("new");
      await Promise.all([leaving, next.start()]);
      const { syntheses } = next.harness.load("src/synthesis/store.ts");
      assert.equal(syntheses.of(z.main).name, "last", "the new one read it");
    }
    assert.equal(saved(), "last", way);
    write("too late");
    await z.time.pass(2000);
    assert.equal(saved(), "last", way);
    assert.deepEqual(
      z.did.logged.filter(([, text]) => !text.startsWith("[startup]")),
      [],
    );
  }
});

test("a Zotero that is already closing starts nothing", async () => {
  const z = zotero();
  const zest = z.load("zest");
  const before = z.look();
  z.Zotero.closing = true;
  await zest.start();
  delete z.Zotero.closing;
  assert.deepEqual(z.order, []);
  assert.deepEqual(z.look(), before);
});

test("a window that is opened later gets everything too, and loses it when it closes", async () => {
  const z = zotero();
  const zest = z.load("zest");
  await zest.start();
  const quiet = z.look();
  const later = z.openMain();
  const bare = z.look().windows[1];
  const loaded = zest.hooks.onMainWindowLoad(later);
  await z.time.pass(1000);
  await loaded;
  assert.deepEqual(z.look().windows[1].page, quiet.windows[0].page);
  await zest.hooks.onMainWindowUnload(later);
  await z.time.pass(1000);
  assert.deepEqual(z.look().windows[1], bare);
  assert.deepEqual(z.look().windows[0], quiet.windows[0]);
  assert.deepEqual(z.did.logged, []);
});

test("after an older version, the words and pictures are those of this one", async () => {
  const z = zotero();
  // 1.7.4 never took its link away
  z.main.MozXULElement.insertFTLIfNeeded("zest-addon.ftl");
  const stale = linkIn(z.main);
  const zest = z.load("zest");
  await zest.start();
  assert.ok(linkIn(z.main) !== stale);
  assert.equal(z.main.document.querySelectorAll("link").length, 1);

  // Zotero keeps a picture by its address until the next start
  const button = z.main.document.getElementById("zest-tb-menu");
  const pictures = JSON.stringify([...z.given, button.getAttribute("image")])
    .match(/chrome:\/\/zest\/[^"]+/g)
    .map((address) => address.replace("chrome://zest/content/icons/", ""));
  for (const name of ["favicon.png", "menu.svg", "20/zest.svg", "book.svg"])
    assert.ok(pictures.includes(`${name}?${version}`), name);
  for (const address of pictures) assert.ok(address.endsWith(`?${version}`));

  await zest.stop();
  assert.equal(linkIn(z.main), null);
});

test("a key that 1.7.4 left in the clear is moved at start", async () => {
  const KEY = "sk-left-behind-0123456789";
  const z = zotero({
    prefs: { "secret.easyscholar": KEY, "secret.easyscholarPrefWins": true },
  });
  const zest = z.load("zest");
  await zest.start();
  assert.equal(z.pref("secret.easyscholar"), undefined);
  assert.equal(z.pref("secret.easyscholarPrefWins"), undefined);
  assert.deepEqual(
    z.Services.logins.all.map(({ password }) => password),
    [KEY],
  );
  assert.deepEqual(z.did.logged, []);
});

test("settings that have gone are cleared; the one that was split is carried over once", async () => {
  const start = async (z) => {
    const zest = z.load("zest");
    await zest.start();
    return zest;
  };
  const z = zotero({
    prefs: {
      "heat.opacity": 40,
      "rank.textColor": "#ffffff",
      "info.enable": false,
      "reading.section": true,
      migrated: 0,
    },
  });
  const first = await start(z);
  assert.equal(z.pref("heat.opacity"), undefined);
  assert.equal(z.pref("rank.textColor"), undefined);
  assert.equal(z.pref("reading.section"), false, "it was switched off as well");
  assert.equal(z.pref("info.enable"), false);
  assert.equal(z.pref("migrated"), 2);
  // from then on the two are the reader's to set
  z.setPref("reading.section", true);
  await first.stop();
  await start(z);
  assert.equal(z.pref("reading.section"), true);

  const fresh = zotero();
  await start(fresh);
  assert.equal(fresh.pref("reading.section"), true);
  assert.equal(fresh.pref("info.enable"), true);
});

test("an older version's list with CAS goes once; the same list written later is the reader's", async () => {
  for (const fields of ["sciUp, sci, sciif", "sciUp,sciif,sci"]) {
    const z = zotero({
      prefs: {
        migrated: 1,
        "rank.fields": fields,
        "info.enable": false,
        "reading.section": true,
      },
    });
    const first = z.load("zest");
    await first.start();
    assert.equal(z.pref("rank.fields"), "xr, sci, sciif", fields);
    // what was carried over by 2.0.0 isn't carried over again
    assert.equal(z.pref("reading.section"), true);
    // "CAS first" in the settings, and the impact factor added by hand
    z.setPref("rank.fields", fields);
    await first.stop();
    await z.load("zest").start();
    assert.equal(z.pref("rank.fields"), fields);
  }
  const own = zotero({ prefs: { migrated: 1, "rank.fields": "sciUp, sci" } });
  await own.load("zest").start();
  assert.equal(own.pref("rank.fields"), "sciUp, sci");
});

/* ---- the first start, and journal data that is missing ---- */

const OFFER = "tables-offer";
const lines = (win) =>
  win.document
    .querySelectorAll(".zest-notice-text")
    .map((line) => line.textContent);
const pressIn = (win, label) =>
  win.document
    .querySelectorAll(".zest-notice-action")
    .find((button) => button.textContent === label)
    .click();
const SHEETS = {
  xr: "Journal,年份,ISSN,EISSN,大类中文名,大类新锐分区,Top\nA,2026,0340-7004,1432-0851,医学,2 区,Top",
  cas: "Journal,年份,ISSN/EISSN,大类,大类分区,Top\nA,2025,0340-7004/1432-0851,医学,3 [9/20],否",
  jcr: "Journal,ISSN,eISSN,IF(2025),Category_1,IF Quartile(2025)_1,IF Rank(2025)_1\nA,0340-7004,1432-0851,5.8,IMMUNOLOGY,Q1,40/183",
};

/** A copy whose requests are answered here; `lost` can't be fetched. */
function offline(z, name = "zest") {
  const zest = z.load(name);
  const asked = [];
  const lost = new Set();
  const { SHOWJCR_SOURCES, showJCRURL } = zest.harness.load(
    "src/rank/sources/showjcrDownload.ts",
  );
  for (const source of Object.values(SHOWJCR_SOURCES)) source.rows = 1;
  zest.harness.load("src/core/http.ts").http.requestResult = async (
    _method,
    url,
  ) => {
    const table = Object.keys(SHEETS).find((one) => showJCRURL(one) === url);
    asked.push(table ?? url);
    return lost.has(table)
      ? { kind: "unreachable", status: 0, value: null }
      : { kind: "ok", status: 200, value: SHEETS[table] };
  };
  return Object.assign(zest, { asked, lost });
}

test("a new profile has the columns with journal ranks and citations; nobody else gets them", async () => {
  const shown = (z) =>
    ["pubtags", "citations"].filter((key) =>
      [...z.columns.values()].some(({ dataKey }) => dataKey === key),
    );
  const fresh = zotero();
  const first = offline(fresh, "first");
  await first.start();
  assert.deepEqual(shown(fresh), ["pubtags", "citations"]);
  // one of them switched off stays off
  fresh.setPref("column.citations.enable", false);
  await first.stop();
  await offline(fresh, "second").start();
  assert.deepEqual(shown(fresh), ["pubtags"]);

  for (const { prefs, file } of [
    { file: true },
    { prefs: { migrated: 1 } },
    { prefs: { migrated: 2 } },
  ]) {
    const z = zotero({ prefs });
    if (file) z.files.set("/data/zest.sqlite", "");
    await offline(z).start();
    assert.deepEqual(shown(z), []);
    assert.deepEqual(lines(z.main), [], "and nothing is missing");
  }
});

test("missing journal tables are offered above every list, until somebody says no", async () => {
  const z = zotero();
  const second = z.openMain();
  const zest = offline(z);
  await zest.start();
  const third = z.openMain();
  await zest.hooks.onMainWindowLoad(third);
  await z.time.pass(1000);
  for (const win of [z.main, second, third])
    assert.deepEqual(lines(win), [OFFER]);
  assert.deepEqual(zest.asked, [], "nothing is asked for by itself");

  pressIn(second, "tables-offer-no");
  for (const win of [z.main, second, third]) assert.deepEqual(lines(win), []);
  z.setPref("column.if.enable", true);
  await z.time.pass(500);
  assert.deepEqual(lines(z.main), []);
  await zest.stop();
  await offline(z, "next").start();
  assert.deepEqual(lines(z.main), []);
  assert.deepEqual(zest.asked, []);
  assert.deepEqual(z.did.logged, []);
});

test("only a table that a column in use reads is missed, also in a profile that isn't new", async () => {
  const z = zotero({ prefs: { migrated: 2 } });
  const zest = offline(z);
  await zest.start();
  assert.deepEqual(lines(z.main), []);
  z.setPref("column.if.enable", true);
  assert.deepEqual(lines(z.main), [OFFER]);
  z.setPref("column.if.enable", false);
  assert.deepEqual(lines(z.main), []);
  z.setPref("column.pubtags.enable", true);
  assert.deepEqual(lines(z.main), [OFFER]);
  // only CAS can't be fetched, and that one isn't shown
  zest.lost.add("cas");
  pressIn(z.main, "set-tables-get");
  await z.time.pass(2000);
  await zest.stop();
  const again = offline(z, "again");
  await again.start();
  assert.deepEqual(lines(z.main), []);
  z.setPref("rank.fields", "xr, sciUp");
  assert.deepEqual(lines(z.main), ["tables-offer-partly"]);
  pressIn(z.main, "set-tables-complete");
  await z.time.pass(2000);
  assert.deepEqual(again.asked, ["cas"]);
  assert.ok(!lines(z.main).includes("tables-offer-partly"));
});

test("what the reader's own table answers isn't missed, and the impact factor always leans on JCR", async () => {
  const z = zotero({ prefs: { migrated: 2, "if.field": "sciif5" } });
  const zest = offline(z);
  await zest.start();
  z.setPref("column.if.enable", true);
  assert.deepEqual(lines(z.main), [OFFER]);
  const own = zest.harness.load("src/rank/sources/localDataset.ts");
  await own.saveDataset(
    "Our list",
    own.parseDataset("name,sciif\nA,5.8", "csv"),
  );
  await z.time.pass(1000);
  assert.deepEqual(lines(z.main), []);
  z.setPref("column.pubtags.enable", true);
  assert.deepEqual(lines(z.main), [OFFER]);
});

test("one press brings the tables and says how the citations come; a failure is offered again at the next start", async () => {
  const z = zotero();
  const second = z.openMain();
  const zest = offline(z);
  await zest.start();
  for (const table of Object.keys(SHEETS)) zest.lost.add(table);
  pressIn(z.main, "set-tables-get");
  assert.ok(!lines(z.main).includes(OFFER), "gone at once");
  assert.deepEqual(lines(second), []);
  await z.time.pass(2000);
  assert.deepEqual(zest.asked, ["xr"], "the rest of an unreachable host");
  assert.equal(lines(z.main).length, 1);
  assert.match(lines(z.main)[0], /^set-tables-unreachable/);
  await zest.stop();

  const next = offline(z, "next");
  await next.start();
  assert.deepEqual(lines(z.main), [OFFER]);
  pressIn(z.main, "set-tables-get");
  await z.time.pass(2000);
  assert.deepEqual(next.asked, ["xr", "jcr", "cas"]);
  assert.deepEqual(lines(z.main), ["tables-offer-done"]);
  await z.time.pass(20_000);
  assert.deepEqual(lines(z.main), []);
  await next.stop();

  const last = offline(z, "last");
  await last.start();
  assert.deepEqual(lines(z.main), []);
  assert.deepEqual(last.asked, []);
});

test("with a PDF in front the offer waits above the list", async () => {
  const z = zotero();
  z.main.Zotero_Tabs = { selectedType: "reader", selectedID: "tab-1" };
  const zest = offline(z);
  await zest.start();
  // a small window of its own would have been logged: this host has none
  assert.deepEqual(z.did.logged, []);
  assert.deepEqual(lines(z.main), [OFFER]);
});

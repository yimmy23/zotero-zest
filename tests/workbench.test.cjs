const test = require("node:test");
const assert = require("node:assert/strict");
const { windowFixture } = require("./dialog-fixture.cjs");
const { refsPlugin } = require("./refs-fixture.cjs");
const { workbench } = require("./workbench-fixture.cjs");

const PAGES = {
  works: ["worksPage", "mountWorksPage"],
  reading: ["readingPage", "mountReadingPage"],
  synthesis: ["synthesisPage", "mountSynthesis"],
  stats: ["statsPage", "mountStats"],
};

/** The window itself, with pages that only write down what is asked of them. */
function setup({ broken = new Set(), ...options } = {}) {
  const mounted = [];
  const mocks = {};
  for (const [id, [file, mount]] of Object.entries(PAGES))
    mocks[`src/workbench/${file}.ts`] = {
      [mount](win, context) {
        if (broken.has(id)) throw new Error(`${id} is broken`);
        const calls = [];
        mounted.push({ id, win, context, calls });
        const said = (what) => () => void calls.push(what);
        return {
          refresh: said("refresh"),
          setActive: (value) => void calls.push(value),
          dispose: said("dispose"),
          key: ({ key }) => void calls.push(key),
          focus: said("focus"),
          returned: said("returned"),
          chosen: said("chosen"),
        };
      },
    };
  const app = workbench({
    papers: [{ title: "One" }, { title: "Two" }],
    collections: [
      { id: 11, name: "Immunotherapy" },
      { id: 12, name: "First line", parent: 11, level: 1 },
    ],
    mocks,
    ...options,
  });
  const tab = (id, win = app.bench()) =>
    win.document.querySelector(`#zest-wb-tab-${id}`);
  const front = (win = app.bench()) =>
    win.document
      .querySelectorAll(".zest-wb-page")
      .filter((node) => node.getAttribute("aria-hidden") === "false")
      .map((node) => node.id.replace("zest-wb-page-", ""));
  const scope = (name) =>
    app.bench().document.querySelector(`[data-scope="${name}"]`);
  return { ...app, mounted, tab, front, scope };
}

test("a page loads when it is first shown and rests while another is", async () => {
  const t = setup();
  t.openWorkbench(t.main);
  const [{ args }] = t.opened;
  assert.equal(args[0], t.PANEL_URL);
  assert.equal(args[1], "", "a name would let two main windows share it");
  assert.match(args[2], /width=1280,height=800/);
  await t.pass(100);
  assert.deepEqual(
    t.mounted.map(({ id }) => id),
    ["reading"],
  );
  assert.ok(t.mounted[0].calls.includes("focus"), "it takes the keyboard");
  t.tab("synthesis").click();
  await t.pass(100);
  assert.deepEqual(
    t.mounted.map(({ id }) => id),
    ["reading", "synthesis"],
  );
  assert.equal(t.mounted[0].calls.at(-1), false);
  assert.ok(t.mounted[1].calls.includes(true));
  assert.deepEqual(t.front(), ["synthesis"]);
  t.tab("reading").click();
  await t.pass(100);
  assert.equal(t.mounted.length, 2, "a loaded page is kept");
  assert.equal(t.mounted[0].calls.at(-1), true);
  t.bench().document.hidden = true;
  t.bench().document.dispatch("visibilitychange");
  assert.equal(t.mounted[0].calls.at(-1), false, "a hidden window rests");
  assert.deepEqual(t.did.logged, []);
});

test("a small screen gets a window that fits on it", () => {
  const t = setup();
  Object.assign(t.main.screen, { availWidth: 1100, availHeight: 700 });
  t.openWorkbench(t.main);
  assert.match(t.opened[0].args[2], /width=1060,height=640/);
});

test("arrow keys, Home and End move through the tabs with one tab stop", async () => {
  const t = setup();
  await t.open();
  const press = (id, key) => t.tab(id).dispatch("keydown", { key });
  const { document } = t.bench();
  const chosen = () =>
    document.querySelectorAll('[aria-selected="true"]').map((node) => node.id);
  press("reading", "ArrowDown");
  assert.deepEqual(chosen(), ["zest-wb-tab-synthesis"]);
  assert.equal(document.activeElement, t.tab("synthesis"));
  press("synthesis", "Home");
  assert.deepEqual(t.front(), ["works"]);
  press("works", "End");
  assert.deepEqual(t.front(), ["synthesis"]);
  press("synthesis", "ArrowDown");
  assert.deepEqual(t.front(), ["synthesis"], "the last one is the last one");
  assert.equal(press("synthesis", "a").defaultPrevented, false);
  const stops = document
    .querySelectorAll(".zest-wb-tab")
    .filter((node) => node.tabIndex === 0);
  assert.deepEqual(
    stops.map((node) => node.id),
    ["zest-wb-tab-synthesis"],
  );
});

test("statistics belong to reading: no tab of their own, and one way back", async () => {
  const t = setup();
  await t.open("reading");
  t.mounted[0].context.show("stats");
  await t.pass(100);
  assert.deepEqual(t.front(), ["stats"]);
  assert.equal(t.tab("stats"), null);
  assert.equal(t.tab("reading").getAttribute("aria-selected"), "true");
  const stats = t.mounted.at(-1);
  assert.equal(stats.id, "stats");
  assert.ok(stats.calls.includes("focus"));
  t.tab("reading").click();
  assert.deepEqual(t.front(), ["reading"]);
});

test("one workbench per main window; asking again brings its page forward", async () => {
  const t = setup();
  const other = windowFixture({ time: t.time });
  other.ZoteroPane = { itemsView: {} };
  other.openDialog = t.openDialog;
  t.openWorkbench(t.main, "stats");
  t.openWorkbench(other);
  assert.equal(t.opened.length, 2);
  const [first, second] = t.opened.map(({ win }) => win);
  t.openWorkbench(t.main, "synthesis");
  assert.equal(t.opened.length, 2);
  assert.equal(first.focusCount, 1);
  assert.deepEqual(t.front(first), ["synthesis"]);
  assert.deepEqual(t.front(second), ["reading"]);
  t.main.dispatch("unload");
  assert.equal(first.closed, true);
  assert.equal(second.closed, false);
});

test("the first about:blank document is never taken for the workbench", () => {
  const t = setup();
  const blank = t.panel({ url: "about:blank" });
  t.main.openDialog = () => (t.opened.push({ win: blank }), blank);
  t.openWorkbench(t.main, "stats");
  blank.dispatch("load");
  blank.dispatch("unload");
  assert.equal(blank.document.querySelector(".zest-workbench"), null);
  t.openWorkbench(t.main, "synthesis");
  assert.equal(t.opened.length, 1, "a loading window is reused");
  blank.finishLoad();
  assert.deepEqual(t.front(blank), ["synthesis"]);

  const late = setup();
  const next = late.panel({ url: "about:blank" });
  late.main.openDialog = () => next;
  late.openWorkbench(late.main);
  const load = [...next.listeners.get("load").keys()][0];
  late.closeWorkbenches();
  next.finishLoad();
  load();
  assert.equal(next.document.querySelector(".zest-workbench"), null);
});

test("a page that fails or never loads says so and can be retried", async () => {
  const broken = new Set(["reading"]);
  const t = setup({ broken });
  await t.open();
  const { document } = t.bench();
  const message = document.querySelector(
    "#zest-wb-page-reading .zest-wb-message",
  );
  assert.match(message.textContent, /workbench-load-failed/);
  assert.equal(document.querySelector("iframe"), null);
  t.tab("works").click();
  t.tab("reading").click();
  await t.pass(100);
  assert.equal(t.did.logged.length, 1, "it is not tried again by itself");
  broken.clear();
  message.querySelector("button").click();
  await t.pass(100);
  assert.equal(t.mounted.at(-1).id, "reading");
  assert.equal(message.hidden, true);

  const stuck = setup({ frames: "loading" });
  stuck.openWorkbench(stuck.main);
  await stuck.pass(0);
  const real = Date.now;
  try {
    Date.now = () => real() + 11_000;
    stuck.harness.context.Date = Date;
    await stuck.pass(100);
  } finally {
    Date.now = real;
  }
  assert.match(
    stuck
      .bench()
      .document.querySelector("#zest-wb-page-reading .zest-wb-message")
      .textContent,
    /workbench-load-failed/,
  );
  assert.equal(stuck.time.waiting.size, 0, "a failed load leaves no timer");
});

test("closing disposes the pages, and shutdown also takes an older copy's window", async () => {
  const t = setup();
  const before = t.observers.size;
  const prefs = t.prefObservers.size;
  await t.open();
  const first = t.bench();
  first.close();
  assert.equal(t.mounted[0].calls.at(-1), "dispose");
  assert.equal(t.time.waiting.size, 1, "only the store's own timer is left");
  assert.equal(t.observers.size, before);
  assert.equal(t.prefObservers.size, prefs);
  t.openWorkbench(t.main);
  assert.equal(t.opened.length, 2, "a closed workbench is opened afresh");

  const old = windowFixture();
  const marker = old.document.createElement("main");
  marker.className = "zest-matrix";
  old.document.body.append(marker);
  const unrelated = windowFixture();
  t.windows.push(old, unrelated);
  t.closeWorkbenches();
  assert.equal(t.opened[1].win.closed, true);
  assert.equal(old.closed, true);
  assert.equal(unrelated.closed, false);
});

test("opening it from another library view looks at that view", async () => {
  const t = setup();
  const view = (name) => ({
    name,
    isConnected: true,
    loaded: true,
    getElement() {},
    itemsView: t.main.ZoteroPane.itemsView,
    ownerDocument: { defaultView: t.main },
  });
  const [first, second] = [view("first"), view("second")];
  t.main.ZoteroPane = { libraryViews: [first, second], libraryView: first };
  t.openWorkbench(t.main, "synthesis", first);
  await t.pass(100);
  const { context, calls } = t.mounted[0];
  assert.equal(context.library(), first);
  calls.length = 0;
  t.openWorkbench(t.main, undefined, second);
  assert.equal(context.library(), second);
  assert.ok(calls.includes("refresh"));
  second.loaded = false;
  t.main.ZoteroPane.libraryView = first;
  assert.equal(context.library(), first, "a closed view gives way");
});

test("the papers to look at are chosen once, for every page", async () => {
  const t = setup();
  const [one, two] = t.library;
  one.collections = [12];
  await t.open("reading");
  t.tab("synthesis").click();
  await t.pass(100);
  const { context } = t.mounted[0];
  const items = async () =>
    Array.from(await context.scope.items(), (item) => item.fields.title);
  assert.equal(context.scope.current().kind, "library", "what is in progress");
  assert.deepEqual(await items(), ["One", "Two"]);

  for (const { calls } of t.mounted) calls.length = 0;
  t.scope("collection-11").click();
  assert.deepEqual(await items(), ["One"], "and what is in those below it");
  assert.equal(context.scope.includes()(two), false);
  assert.equal(context.scope.collection().name, "Immunotherapy");
  for (const { calls } of t.mounted) assert.deepEqual(calls, ["refresh"]);
  assert.equal(t.scope("collection-11").getAttribute("aria-pressed"), "true");

  t.scope("use-background").click();
  assert.deepEqual(await items(), []);
  assert.equal(t.scope("collection-11").getAttribute("aria-pressed"), "true");
  t.scope("use-background").click();
  assert.deepEqual(await items(), ["One"], "the same button takes it off");
  context.wholeLibrary();
  assert.deepEqual(await items(), ["One", "Two"]);
});

test("the library goes on beside it: its list and the paper chosen there are followed", async () => {
  const t = setup();
  const [one, two] = t.library;
  one.collections = [11];
  t.select(one);
  await t.open("reading");
  const page = t.mounted[0];
  assert.equal(page.context.paper.current(), one, "chosen before it opened");

  page.calls.length = 0;
  t.select(two);
  t.select(one);
  t.select(two);
  await t.pass(200);
  assert.deepEqual(page.calls, ["chosen"], "moving through the list is one");
  assert.equal(page.context.paper.current(), two);

  t.browse(11);
  await t.pass(200);
  assert.deepEqual(page.calls, ["chosen"], "the scope is the whole library");
  t.scope("view").click();
  page.calls.length = 0;
  t.browse();
  await t.pass(200);
  assert.deepEqual(page.calls, ["refresh"], "now it is that list");

  two.deleted = true;
  assert.equal(page.context.paper.current(), undefined);
  t.bench().close();
  assert.equal(t.main.ZoteroPane.itemsView.onSelect.listeners.size, 0);
  assert.equal(t.main.ZoteroPane.itemsView.onRefresh.listeners.size, 0);
});

test("keys in the sidebar belong to the page in front, and so does coming back", async () => {
  const t = setup();
  await t.open("reading");
  t.tab("synthesis").click();
  await t.pass(100);
  const [reading, synthesis] = t.mounted;
  reading.calls.length = synthesis.calls.length = 0;
  t.tab("synthesis").dispatch("keydown", { key: "/" });
  t.bench().dispatch("activate");
  assert.deepEqual(reading.calls, []);
  assert.deepEqual(synthesis.calls, ["/", "returned"]);
});

test("its text is as large and as tight as Zotero's, also after a change", async () => {
  const t = setup();
  let size = "15px";
  t.main.getComputedStyle = () => ({ fontSize: size });
  const root = t.main.document.documentElement;
  root.setAttribute("zoteroUIDensity", "compact");
  await t.open();
  const roots = [t.bench().document, t.page()].map((d) => d.documentElement);
  const now = () =>
    roots.map((node) => [
      node.style.getPropertyValue("--zotero-font-size"),
      node.getAttribute("zoteroUIDensity"),
    ]);
  assert.deepEqual(now(), Array(2).fill(["15px", "compact"]));
  size = "13px";
  root.setAttribute("zoteroUIDensity", "comfortable");
  t.Zotero.Prefs.set("fontSize", "1.1");
  await t.pass(10);
  assert.deepEqual(now(), Array(2).fill(["13px", "comfortable"]));
});

const TRAIL = {
  id: "trail",
  title: "引文脉络",
  icon: "chrome://refs/content/icons/trail.svg",
  url: "chrome://refs/content/trail.xhtml",
};
/** the workbench with a page of Refs in it, and what is said to that page */
async function withGuest(page = "trail", paper = 0) {
  const app = setup({
    papers: [{ title: "One" }, { title: "Two" }],
  });
  app.Zotero.Refs = refsPlugin({ citing: {}, pages: [TRAIL] });
  assert.equal(
    app.openWorkbench(
      app.main,
      page,
      undefined,
      undefined,
      paper === null ? undefined : app.library[paper],
    ),
    true,
  );
  const told = [];
  const frame = () =>
    app.bench().document.querySelector("#zest-wb-page-trail iframe")
      ?.contentWindow;
  // A plugin has no window of its own, so Refs can't tell who posted to it.
  if (frame())
    Object.assign(frame(), {
      postMessage() {},
      MessageEvent: class {
        constructor(type, init) {
          Object.assign(this, { type }, init);
        }
      },
      dispatchEvent({ type, data, source }) {
        assert.equal(type, "message");
        assert.equal(source, app.bench());
        told.push(JSON.parse(data));
      },
    });
  await app.pass(500);
  const say = (message, source = frame()) =>
    app.bench().dispatch("message", { source, data: JSON.stringify(message) });
  return { ...app, told, frame, say };
}

test("a page of Refs is shown in the workbench and is told which paper", async () => {
  const app = await withGuest();
  const [one, two] = app.library;
  const scopes = () => app.bench().document.querySelector(".zest-wb-scopes");
  assert.deepEqual(app.front(), ["trail"]);
  assert.equal(app.frame().location.href, TRAIL.url);
  assert.equal(app.tab("trail").textContent, "引文脉络");
  assert.equal(scopes().hidden, true);
  // It isn't listening yet, and an older Refs never says when it does.
  assert.ok(app.told.length > 1, "told again");
  for (const message of app.told)
    assert.deepEqual(message, { type: "paper", itemID: one.id });
  app.told.length = 0;
  app.say({ type: "ready" });
  await app.pass(1000);
  assert.deepEqual(app.told, [{ type: "paper", itemID: one.id }]);
  // What was chosen in it is the paper of every page, and isn't told back.
  app.say({ type: "paper", itemID: two.id });
  app.tabTo("works");
  await app.pass(500);
  assert.equal(scopes().hidden, false);
  assert.equal(app.mounted[0].context.paper.current().id, two.id);
  app.tabTo("trail");
  assert.equal(app.told.length, 1);
  app.tabTo("works");
  app.mounted[0].context.paper.choose(one);
  assert.equal(app.told.length, 1, "a page that is hidden is left alone");
  app.tabTo("trail");
  assert.deepEqual(app.told.at(-1), { type: "paper", itemID: one.id });
  // Others can't speak for it.
  app.say({ type: "bye" }, {});
  assert.deepEqual(app.front(), ["trail"]);
});

test("a page that never answers is not told for ever", async () => {
  const app = await withGuest();
  await app.pass(20_000);
  const { length } = app.told;
  assert.ok(length > 10 && length < 50, String(length));
  await app.pass(5000);
  assert.equal(app.told.length, length);
  app.bench().close();
});

test("a paper chosen without a word from the library is taken over on return", async () => {
  const app = await withGuest("trail", null);
  const [one, two] = app.library;
  const { itemsView } = app.main.ZoteroPane;
  const last = () => app.told.at(-1)?.itemID;
  app.say({ type: "ready" });
  assert.deepEqual(app.told, [], "nothing is selected yet");
  // The list was loaded after the workbench, or the event never came.
  let chosen = [one];
  itemsView.getSelectedItems = () => chosen;
  app.bench().dispatch("activate");
  assert.equal(last(), one.id);
  app.tabTo("works");
  await app.pass(500);
  chosen = [two];
  app.tabTo("trail");
  assert.equal(last(), two.id, "and from another page");
  // What is chosen in the workbench stays until the library has another one.
  app.say({ type: "paper", itemID: one.id });
  app.bench().dispatch("activate");
  app.tabTo("works");
  app.tabTo("trail");
  assert.equal(app.mounted[0].context.paper.current().id, one.id);
  assert.equal(last(), two.id, "nothing was told back");
  chosen = [one, two];
  app.bench().dispatch("activate");
  assert.equal(app.mounted[0].context.paper.current().id, one.id);
});

test("the page goes with Refs and comes back with it", async () => {
  const app = await withGuest();
  app.say({ type: "bye" });
  assert.deepEqual(app.front(), ["reading"]);
  assert.equal(app.tab("trail"), null);
  app.bench().dispatch("activate");
  assert.ok(app.tab("trail"), "another Refs is there");
  delete app.Zotero.Refs;
  app.bench().dispatch("activate");
  assert.equal(app.tab("trail"), null);
  assert.equal(app.openWorkbench(app.main, "trail"), false);
  // Refs asks for its page over the interface for other plugins.
  const { api } = app.harness.load("src/api.ts");
  const { id } = app.library[1];
  assert.equal(api.openWorkbench({ page: "trail", itemID: id }), false);
  assert.equal(api.openWorkbench({ page: "works", itemID: id }), true);
  await app.pass(500);
  assert.equal(app.mounted.at(-1).context.paper.current().id, id);
  assert.equal(await api.show({ itemID: 404, section: "reading" }), false);
  assert.equal(await api.show({ itemID: id, section: "nowhere" }), false);
});

test("only documents of Refs itself are let in", async () => {
  const app = setup();
  app.Zotero.Refs = refsPlugin({
    citing: {},
    pages: [
      { ...TRAIL, url: "https://example.org/" },
      { ...TRAIL, id: "works" },
      { ...TRAIL, id: "a b" },
      null,
    ],
  });
  app.openWorkbench(app.main, "reading");
  await app.pass(500);
  assert.equal(app.bench().document.querySelectorAll(".zest-wb-tab").length, 3);
});

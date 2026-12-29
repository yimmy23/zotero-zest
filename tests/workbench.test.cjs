const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture, PANEL_URL } = require("./dialog-fixture.cjs");

/** Workbench windows whose iframes are panel documents that load on demand. */
function setup({ frames = {}, broken } = {}) {
  const logs = [];
  const mounted = [];
  const opened = [];
  let clock = 0;
  const page = (id) => (win, context) => {
    if (broken?.has(id)) throw new Error(`${id} is broken`);
    const calls = [];
    mounted.push({ id, win, context, calls });
    return {
      refresh: () => calls.push("refresh"),
      setActive: (value) => calls.push(value),
      dispose: () => calls.push("dispose"),
    };
  };
  const newHost = (nextWindow = () => windowFixture()) => {
    const host = windowFixture({
      url: "chrome://zotero/content/zoteroPane.xhtml",
    });
    host.ZoteroPane = { itemsView: {} };
    host.openDialog = (...args) => {
      const win = nextWindow();
      win.document.addEventListener = () => {};
      win.document.removeEventListener = () => {};
      const create = win.document.createElement;
      win.document.createElement = (tag) => {
        const node = create(tag);
        if (tag === "iframe")
          node.contentWindow = windowFixture({
            readyState: frames.stuck ? "loading" : "complete",
          });
        return node;
      };
      opened.push({ win, args });
      return win;
    };
    return host;
  };
  const host = newHost();
  const extra = [];
  const matrix = page("synthesis");
  const h = createHarness({
    globals: {
      Zotero: { getMainWindow: () => host },
      Services: {
        wm: {
          getEnumerator: () => [...opened.map(({ win }) => win), ...extra],
        },
      },
      ztoolkit: { log: (...args) => logs.push(args) },
      Date: class extends Date {
        static now() {
          return clock;
        }
      },
    },
    mocks: {
      "src/utils/locale.ts": { getString: (key) => key },
      "src/panes/annotMatrix.ts": {
        mountMatrix: (win, owner, source, library) =>
          matrix(win, { host: owner, source, library }),
      },
      "src/panes/statsDialog.ts": { mountStats: page("stats") },
      "src/workbench/worksPage.ts": { mountWorksPage: page("works") },
      "src/workbench/readingPage.ts": { mountReadingPage: page("reading") },
    },
  });
  const api = h.load("src/workbench/window.ts");
  return {
    ...api,
    host,
    newHost,
    opened,
    mounted,
    logs,
    extra,
    tick(win, ms = 50) {
      clock += ms;
      win.flushTimers();
    },
  };
}
const tab = (win, id) =>
  win.document.querySelector(`[aria-controls="zest-wb-page-${id}"]`);
const selected = (win) =>
  win.document
    .querySelectorAll('[aria-selected="true"]')
    .map((node) => node.id);

test("a page loads when its tab is first shown and rests while another is", () => {
  const app = setup();
  app.openWorkbench(app.host);
  const { win, args } = app.opened[0];
  assert.equal(args[0], PANEL_URL);
  assert.equal(args[1], "", "a name would let two main windows share it");
  app.tick(win);
  assert.deepEqual(
    app.mounted.map(({ id }) => id),
    ["reading"],
  );
  tab(win, "synthesis").click();
  app.tick(win);
  assert.deepEqual(
    app.mounted.map(({ id }) => id),
    ["reading", "synthesis"],
  );
  assert.equal(app.mounted[0].calls.at(-1), false);
  assert.equal(app.mounted[1].calls.at(-1), true);
  assert.deepEqual(selected(win), ["zest-wb-tab-synthesis"]);
  tab(win, "reading").click();
  app.tick(win);
  assert.equal(app.mounted.length, 2, "a loaded page is kept");
  assert.equal(app.mounted[0].calls.at(-1), true);
  assert.deepEqual(app.logs, []);
});

test("arrow, Home and End keys move through the tabs with one tab stop", () => {
  const app = setup();
  app.openWorkbench(app.host);
  const { win } = app.opened[0];
  const press = (id, key) => tab(win, id).dispatch("keydown", { key });
  press("reading", "ArrowRight");
  assert.deepEqual(selected(win), ["zest-wb-tab-synthesis"]);
  assert.equal(win.document.activeElement, tab(win, "synthesis"));
  press("synthesis", "End");
  assert.deepEqual(selected(win), ["zest-wb-tab-stats"]);
  press("stats", "ArrowRight");
  assert.deepEqual(selected(win), ["zest-wb-tab-works"]);
  press("works", "ArrowRight");
  assert.deepEqual(selected(win), ["zest-wb-tab-reading"]);
  assert.equal(press("reading", "a").defaultPrevented, false);
  const stops = win.document
    .querySelectorAll(".zest-wb-tab")
    .filter((node) => node.tabIndex === 0);
  assert.equal(stops.length, 1);
});

test("one workbench per main window; asking again brings its page forward", () => {
  const app = setup();
  const other = app.newHost();
  app.openWorkbench(app.host, "stats");
  app.openWorkbench(other);
  assert.equal(app.opened.length, 2);
  app.openWorkbench(app.host, "synthesis");
  assert.equal(app.opened.length, 2);
  assert.equal(app.opened[0].win.focusCount, 1);
  assert.deepEqual(selected(app.opened[0].win), ["zest-wb-tab-synthesis"]);
  assert.deepEqual(selected(app.opened[1].win), ["zest-wb-tab-reading"]);
  app.host.dispatch("unload");
  assert.equal(app.opened[0].win.closed, true);
  assert.equal(app.opened[1].win.closed, false);
});

test("the first about:blank document is never taken for the workbench", () => {
  const app = setup();
  const blank = windowFixture({ url: "about:blank" });
  const host = app.newHost(() => blank);
  app.openWorkbench(host, "stats");
  blank.dispatch("load");
  blank.dispatch("unload");
  assert.equal(blank.document.querySelector(".zest-workbench"), null);
  app.openWorkbench(host, "synthesis");
  assert.equal(app.opened.length, 1, "a loading window is reused");
  blank.finishLoad();
  assert.deepEqual(selected(blank), ["zest-wb-tab-synthesis"]);
  const next = windowFixture({ url: "about:blank" });
  const second = app.newHost(() => next);
  app.openWorkbench(second);
  const late = [...next.listeners.get("load").keys()][0];
  app.closeWorkbenches();
  next.finishLoad();
  late();
  assert.equal(next.document.querySelector(".zest-workbench"), null);
});

test("a page that fails or never loads says so and can be retried", () => {
  const broken = new Set(["reading"]);
  const app = setup({ broken });
  app.openWorkbench(app.host);
  const { win } = app.opened[0];
  app.tick(win);
  const message = win.document.querySelectorAll(".zest-wb-message")[1];
  assert.match(message.textContent, /workbench-load-failed/);
  assert.equal(win.document.querySelector("iframe"), null);
  tab(win, "stats").click();
  tab(win, "reading").click();
  app.tick(win);
  assert.equal(app.logs.length, 1, "a failed page is not retried by itself");
  broken.clear();
  message.querySelector("button").click();
  app.tick(win);
  assert.equal(app.mounted.at(-1).id, "reading");
  assert.equal(message.hidden, true);

  const stuck = setup({ frames: { stuck: true } });
  stuck.openWorkbench(stuck.host);
  const slow = stuck.opened[0].win;
  stuck.tick(slow, 9_000);
  assert.equal(stuck.logs.length, 0);
  stuck.tick(slow, 2_000);
  assert.match(
    slow.document.querySelectorAll(".zest-wb-message")[1].textContent,
    /workbench-load-failed/,
  );
  assert.equal(slow.timers.size, 0, "a failed load leaves no timer");
});

test("closing disposes the pages and shutdown also takes an older copy's window", () => {
  const app = setup();
  app.openWorkbench(app.host);
  const { win } = app.opened[0];
  app.tick(win);
  win.close();
  assert.equal(app.mounted[0].calls.at(-1), "dispose");
  assert.equal(win.timers.size, 0);
  app.openWorkbench(app.host);
  assert.equal(app.opened.length, 2, "a closed workbench is opened afresh");

  const old = windowFixture();
  const marker = old.document.createElement("main");
  marker.className = "zest-matrix";
  old.document.body.append(marker);
  const unrelated = windowFixture();
  app.extra.push(old, unrelated);
  app.closeWorkbenches();
  assert.equal(app.opened[1].win.closed, true);
  assert.equal(old.closed, true);
  assert.equal(unrelated.closed, false);
});

test("reopening from another library view re-reads the pages from that view", () => {
  const app = setup();
  const view = (name) => ({
    name,
    isConnected: true,
    loaded: true,
    getElement() {},
    ownerDocument: { defaultView: app.host },
  });
  const first = view("first");
  const second = view("second");
  app.host.ZoteroPane = { libraryViews: [first, second], libraryView: first };
  app.openWorkbench(app.host, "synthesis", first);
  app.tick(app.opened[0].win);
  const { context, calls } = app.mounted[0];
  assert.equal(context.library(), first);
  app.openWorkbench(app.host, undefined, second);
  assert.equal(context.library(), second);
  assert.ok(calls.includes("refresh"));
  second.loaded = false;
  app.host.ZoteroPane.libraryView = first;
  assert.equal(context.library(), first, "a closed view gives way");
});

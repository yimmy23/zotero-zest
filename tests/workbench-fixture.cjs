const { createHarness } = require("./helpers.cjs");
const { PANEL_URL, windowFixture } = require("./dialog-fixture.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

/**
 * The real workbench over a pretend library: its window, its pages in their
 * frames, keys and clicks. Time stands still unless `pass` is called.
 */
function workbench({
  /** how the frames of the pages start: "loading" never gets further */
  frames = "complete",
  /** the three sections beside the lists */
  panes = true,
  /** the moment it is opened; now unless named */
  at,
  ...options
} = {}) {
  const time = clock(at);
  const host = zoteroHost({ ...options, time });

  /** A window for `openDialog`, with room for pages. */
  function panel(state) {
    const win = windowFixture({ time, ...state });
    const { document } = win;
    const create = document.createElement.bind(document);
    document.createElement = (tag) => {
      const node = create(tag);
      if (tag === "iframe") {
        const inner = windowFixture({ time, readyState: frames });
        inner.frameElement = node;
        inner.parent = inner.top = win;
        Object.defineProperty(node, "src", {
          get: () => inner.location.href,
          set(url) {
            inner.location.href = url;
          },
        });
        node.contentWindow = inner;
        node.contentDocument = inner.document;
      }
      return node;
    };
    return win;
  }
  const opened = [];
  function openDialog(...args) {
    const win = panel();
    opened.push({ win, args });
    host.windows.push(win);
    host.Services.focus.activeWindow = win;
    return win;
  }
  host.main.openDialog = openDialog;

  const harness = createHarness(host.options);
  if (panes) {
    harness.load("src/panes/readingSection.ts").registerReadingSection();
    harness.load("src/panes/annotSection.ts").registerAnnotSection();
    harness.load("src/panes/infoSection.ts").registerInfoSection();
  }
  const api = harness.load("src/workbench/window.ts");

  const bench = () => opened.at(-1)?.win;
  /** the document of a page; the one in front unless named */
  function page(id) {
    const front = bench()
      .document.querySelectorAll(".zest-wb-page")
      .find((node) => node.getAttribute("aria-hidden") === "false");
    const slot = id
      ? bench().document.querySelector(`#zest-wb-page-${id}`)
      : front;
    return slot.querySelector("iframe")?.contentDocument;
  }
  const find = (selector, id) => page(id).querySelector(selector);
  return {
    ...host,
    ...api,
    harness,
    time,
    opened,
    openDialog,
    panel,
    PANEL_URL,
    /** the window opened last */
    bench,
    page,
    find,
    all: (selector, id) => page(id).querySelectorAll(selector),
    texts: (selector, id) =>
      page(id)
        .querySelectorAll(selector)
        .map((node) => node.textContent),
    pass: time.pass,
    /** bring another page to the front with its tab */
    tabTo: (id) => bench().document.querySelector(`#zest-wb-tab-${id}`).click(),
    /** open it and wait until its page is there */
    async open(id, kind) {
      await harness.load("src/reading/store.ts").readingStore.load();
      api.openWorkbench(host.main, id, undefined, kind);
      await time.pass(500);
    },
    /** a key on what has the focus in the page, or on a node */
    async press(key, node = page().activeElement ?? page().body, more = {}) {
      const event = node.dispatch("keydown", { key, ...more });
      await time.pass(400);
      return event;
    },
    async click(target, more) {
      const node = typeof target === "string" ? find(target) : target;
      node.dispatch("mousedown", more);
      node.dispatch("mouseup", more);
      node.click(more);
      await time.pass(400);
    },
  };
}

module.exports = { workbench };

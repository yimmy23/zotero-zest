const { config } = require("../package.json");
const { Document, Element, Event, events } = require("./dom.cjs");
const { AbortController } = globalThis;
const PANEL_URL = `chrome://${config.addonRef}/content/panel.xhtml`;

/** A window with a document, timers a test runs by hand, and its life. */
function windowFixture({
  readyState = "complete",
  body = true,
  url = PANEL_URL,
  /** a clock() that several windows share; else flushTimers() runs them */
  time,
} = {}) {
  const doc = new Document();
  Object.assign(doc, {
    readyState,
    documentURI: url,
    URL: url,
    location: { href: url },
  });
  const attachBody = () => {
    doc.body = doc.createElement("body");
    doc.documentElement.append(doc.body);
    doc.activeElement = doc.body;
  };
  if (body) attachBody();
  const timers = new Map();
  let nextTimer = 0;
  const observers = new Set();
  class Observer {
    constructor(callback) {
      this.callback = callback;
      this.nodes = new Set();
    }
    observe(node) {
      this.nodes.add(node);
      observers.add(this);
    }
    unobserve(node) {
      this.nodes.delete(node);
    }
    disconnect() {
      this.nodes.clear();
      observers.delete(this);
    }
    takeRecords() {
      return [];
    }
  }
  const win = {
    document: doc,
    location: doc.location,
    closed: false,
    closeCount: 0,
    focusCount: 0,
    scrollY: 0,
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 2,
    screen: { availLeft: 0, availTop: 0, availWidth: 1440, availHeight: 900 },
    timers,
    observers,
    Event,
    CustomEvent: Event,
    KeyboardEvent: Event,
    MouseEvent: Event,
    AbortController,
    MutationObserver: Observer,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    getComputedStyle: (node) => node.style,
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    setTimeout(fn, delay) {
      if (time) return time.setTimeout(fn, delay);
      timers.set(++nextTimer, { fn, delay });
      return nextTimer;
    },
    clearTimeout(id) {
      if (time) time.clearTimeout(id);
      timers.delete(id);
    },
    requestAnimationFrame(fn) {
      return win.setTimeout(fn, 16);
    },
    cancelAnimationFrame(id) {
      win.clearTimeout(id);
    },
    flushTimers() {
      for (const [id, { fn }] of [...timers]) {
        timers.delete(id);
        fn();
      }
    },
    focus() {
      this.focusCount++;
    },
    scrollTo(_x, y) {
      this.scrollY = y;
    },
    close() {
      this.closeCount++;
      this.closed = true;
      this.dispatch("unload");
    },
    finishLoad() {
      if (doc.documentURI !== PANEL_URL) {
        doc.body?.remove();
        attachBody();
      }
      if (!doc.body) attachBody();
      doc.documentURI = PANEL_URL;
      doc.URL = PANEL_URL;
      doc.location.href = PANEL_URL;
      doc.readyState = "complete";
      this.dispatch("load");
    },
  };
  events(win);
  doc.defaultView = win;
  return win;
}

module.exports = { events, Element, windowFixture, PANEL_URL };

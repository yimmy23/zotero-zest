const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { config } = require("../package.json");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");
const { shippedWords } = require("./strings.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const { AbortController, Response, TextDecoder } = globalThis;

const HOST_FILE = fs.readFileSync(
  path.resolve(
    path.dirname(module.filename),
    "../addon/content/preferences.xhtml",
  ),
  "utf8",
);

/** Zotero reads the file as XML and puts what is in it into its window. */
function hostFile({ document }) {
  const stack = [document.body];
  const markup = HOST_FILE.replace(/<!--[^]*?-->/g, "");
  for (const [whole, end, tag, given] of markup.matchAll(
    /<(\/?)([\w:-]+)([^>]*)>/g,
  )) {
    if (end) {
      assert.equal(stack.pop().localName, tag);
      continue;
    }
    const node = document.createXULElement(tag);
    for (const [, name, value] of given.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g))
      node.setAttribute(name, value);
    stack.at(-1).append(node);
    if (!whole.endsWith("/>")) stack.push(node);
  }
  assert.deepEqual(stack, [document.body]);
  return document.getElementById("zest-prefs");
}

/**
 * Zotero's settings window with Zest's pane in it. Strings are their ids,
 * unless a language is named. `reply` answers what is sent past Zotero's own
 * network layer, as everything with a key is.
 */
function settings({
  at,
  language,
  mocks,
  reply = () => ({ status: 0 }),
  ...options
} = {}) {
  const time = clock(at);
  const sent = [];
  async function answer(method, url, headers = {}) {
    sent.push({ method, url, headers: { ...headers } });
    const { status = 200, body = null } = await reply(url, headers);
    return {
      status,
      text: typeof body === "string" ? body : JSON.stringify(body),
    };
  }
  const host = zoteroHost({
    ...options,
    time,
    globals: {
      AbortController,
      TextDecoder,
      async fetch(url, { method = "GET", headers } = {}) {
        const { status, text } = await answer(method, url, headers);
        if (!status) throw new TypeError("NetworkError");
        return new Response(text, { status });
      },
      ...options.globals,
    },
    mocks: {
      ...(language && { "src/utils/locale.ts": shippedWords(language) }),
      ...mocks,
    },
  });
  host.lasting.XMLHttpRequest = class {
    headers = {};
    open(method, url) {
      Object.assign(this, { method, url });
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    getResponseHeader = () => null;
    async send() {
      const { status, text } = await answer(
        this.method,
        this.url,
        this.headers,
      );
      Object.assign(this, { status, responseText: text });
      if (status) this.onload();
      else this.onerror();
    }
  };
  const harness = createHarness(host.options);
  const pane = harness.load("src/settings/pane.ts");
  const { openZestPreferences } = harness.load("src/settings/open.ts");

  /** another one, as Zotero opens it; `looking` is what is searched for */
  function open(looking = "") {
    const win = windowFixture({
      url: "chrome://zotero/content/preferences/preferences.xhtml",
      time,
    });
    host.Services.focus.activeWindow = win;
    const field = win.document.createXULElement("search-textbox");
    field.id = "prefs-search";
    field.value = looking;
    win.document.body.append(field);
    const root = hostFile(win);
    pane.openSettings(win);
    const all = (selector) => root.querySelectorAll(selector);
    const texts = (selector) => all(selector).map((node) => node.textContent);
    const row = (name) =>
      all(".zest-set-row").find(
        (node) => node.querySelector(".zest-set-name").textContent === name,
      );
    return {
      win,
      root,
      all,
      find: (selector) => root.querySelector(selector),
      texts,
      /** the names of the groups, and of the one in front */
      tabs: () => texts("[role=tab]"),
      front: () => texts("[role=tab][aria-selected=true]")[0],
      turnTo(name) {
        all("[role=tab]")
          .find((tab) => tab.textContent === name)
          .click();
      },
      /** the line about this, with what is behind its arrow */
      row,
      /** a control by what it is called: its label, or its own name */
      control: (name, within = root) =>
        within
          .querySelectorAll("input, select, button")
          .find(
            (node) =>
              node.getAttribute("aria-label") === name ||
              node.textContent === name ||
              nameOf(node) === name,
          ),
      said: () => texts(".zest-notice-text"),
      /** what Zotero's search field says from now on */
      search(text) {
        field.value = text;
        field.dispatch("command");
      },
      /** the menu that is open */
      menu: () => win.document.querySelector("menupopup"),
      close: () => win.close(),
    };
  }

  /** the preferences that are written while this runs */
  async function written(run) {
    const names = new Set();
    const { set } = host.Zotero.Prefs;
    host.Zotero.Prefs.set = (name, ...rest) => {
      names.add(name.replace(`${config.prefsPrefix}.`, ""));
      return set(name, ...rest);
    };
    await run();
    host.Zotero.Prefs.set = set;
    return names;
  }

  return {
    ...host,
    ...pane,
    openZestPreferences,
    sent,
    harness,
    time,
    pass: time.pass,
    open,
    written,
    ...open(),
  };
}

/** What a screen reader calls a control. */
function nameOf(node) {
  const own = node.getAttribute("aria-label") || node.title;
  if (own) return own;
  if (node.localName === "button") return node.textContent;
  const label =
    node.closest("label") ??
    node.ownerDocument
      .querySelectorAll("label")
      .find((one) => one.htmlFor && one.htmlFor === node.id);
  const name = label?.querySelector(".zest-set-name");
  return (name ?? label)?.textContent ?? "";
}

module.exports = { nameOf, settings };

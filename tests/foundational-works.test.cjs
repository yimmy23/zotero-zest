const { setImmediate } = require("node:timers");
const { URL } = require("node:url");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

const settle = () => new Promise((resolve) => setImmediate(resolve));
const paper = (id, doi = `10.1/P${id}`) => ({
  id,
  libraryID: 1,
  deleted: false,
  isRegularItem: () => true,
  getField: (name) => (name === "DOI" ? doi : ""),
});
const W = (id) => `https://openalex.org/W${id}`;

/** OpenAlex as a table: paper DOI → references, work ID → details. */
function openAlex({ references, works, fail }) {
  const urls = [];
  return {
    urls,
    http: {
      async requestResult(_method, url) {
        urls.push(url);
        const failed = fail?.(url, urls.length);
        if (failed) return { kind: failed };
        const query = new URL(url).searchParams;
        const [name, values] = query.get("filter").split(/:(.*)/);
        const results = [];
        for (const value of values.split("|")) {
          if (name === "doi" && references[value])
            results.push({
              id: W(900 + results.length + urls.length * 100),
              referenced_works: references[value].map(W),
            });
          if (name === "openalex" && works[value])
            results.push({ id: W(value.slice(1)), ...works[value] });
        }
        return { kind: "ok", value: { results } };
      },
    },
  };
}
const detail = (title, over = {}) => ({
  title,
  doi: `https://doi.org/10.9/${title}`,
  publication_year: 2010,
  type: "article",
  authorships: [
    { author: { display_name: "A. Li" } },
    { author: { display_name: "B. Wu" } },
  ],
  cited_by_count: 500,
  ...over,
});
function data(service, Zotero = {}) {
  const store = new Map();
  const harness = createHarness({
    globals: { Zotero },
    mocks: {
      "src/core/http.ts": { http: service.http, politeParam: () => "" },
      "src/core/storage.ts": {
        cache: {
          configure() {},
          get(_ns, key, sanitize) {
            const value = sanitize(store.get(key));
            return value ? { data: value } : undefined;
          },
          set: (_ns, key, value) =>
            store.set(key, JSON.parse(JSON.stringify(value))),
        },
      },
      "src/cite/sources.ts": {
        cleanDOI: (item) => String(item.getField("DOI")),
      },
    },
  });
  return { ...harness.load("src/works/foundational.ts"), store };
}

test("works are ranked by how many of the papers cite them, with plain facts", async () => {
  const service = openAlex({
    references: {
      "10.1/p1": [1, 1, 2, 3],
      "10.1/p2": [1, 2],
      "10.1/p3": [1],
      "10.1/p4": [],
    },
    works: {
      W1: detail("Landmark <i>trial</i>", {
        citation_normalized_percentile: { is_in_top_1_percent: true },
        counts_by_year: [
          { year: 2026, cited_by_count: 10 },
          { year: 2025, cited_by_count: 20 },
          { year: 2024, cited_by_count: 99 },
        ],
      }),
      W2: detail("Review", { type: "review" }),
      W3: detail("Cited once"),
    },
  });
  const { findFoundationalWorks } = data(service);
  const { kind, value } = await findFoundationalWorks(
    [1, 2, 3, 4, 5].map((id) => paper(id)),
    { now: new Date("2026-12-01T00:00:00") },
  );
  assert.equal(kind, "ok");
  assert.equal(value.papers, 5);
  assert.equal(value.covered, 3, "an empty reference list is not coverage");
  assert.deepEqual(
    Array.from(value.works, (w) => [w.title, w.count, w.recent, w.top]),
    [
      ["Landmark trial", 3, 30, 1],
      ["Review", 2, 0, undefined],
    ],
  );
  assert.equal(value.works[0].authors, "A. Li et al.");
});

test("lookups go out in batches and stop at the first refusal", async () => {
  const references = Object.fromEntries(
    Array.from({ length: 120 }, (_, i) => [`10.1/p${i}`, [1]]),
  );
  const items = Array.from({ length: 120 }, (_, i) => paper(i));
  const service = openAlex({ references, works: { W1: detail("Base") } });
  const progress = [];
  await data(service).findFoundationalWorks(items, {
    onProgress: (done, total) => progress.push([done, total]),
  });
  assert.equal(service.urls.length, 4);
  assert.deepEqual(progress.at(-1), [120, 120]);
  const refusing = openAlex({
    references,
    works: {},
    fail: (_url, n) => n === 2 && "throttled",
  });
  assert.equal(
    (await data(refusing).findFoundationalWorks(items)).kind,
    "throttled",
  );
  assert.equal(refusing.urls.length, 2);
});

test("papers without a usable DOI never reach the service", async () => {
  const service = openAlex({ references: {}, works: {} });
  const { findFoundationalWorks } = data(service);
  const outcome = await findFoundationalWorks([
    paper(1, ""),
    paper(2, "10.1/a|b"),
  ]);
  assert.equal(outcome.kind, "no-identifier");
  assert.equal(service.urls.length, 0);
});

test("a stored answer is checked again when it is read back", () => {
  const api = data(openAlex({ references: {}, works: {} }));
  api.store.set("1/A", {
    papers: 3,
    covered: "many",
    at: 5,
    works: [
      { id: "W1", title: "Ok", doi: "javascript:x", count: 2 },
      { id: 7 },
    ],
  });
  const saved = api.savedFoundationalWorks("1/A");
  assert.equal(saved.covered, 0);
  assert.equal(saved.works.length, 1);
  assert.equal(saved.works[0].doi, "");
  assert.equal(api.savedFoundationalWorks("1/B"), undefined);
});

function page({ outcome, saved, dois = [] }) {
  const win = windowFixture();
  const calls = { find: 0, add: [], open: [], kept: [] };
  const papers = [paper(1), paper(2)];
  const collection = {
    id: 5,
    key: "COLL",
    libraryID: 1,
    name: "Field",
    level: 0,
    getDescendents: () => papers.map(({ id }) => ({ id })),
  };
  const held = { ...paper(77), title: "held" };
  const index = new Map(dois.map((doi) => [doi, 77]));
  const host = {
    closed: false,
    focus() {},
    ZoteroPane: {
      itemsView: {
        collectionTreeRows: [{ ref: collection, isCollection: () => true }],
        getSortedItems: () => papers,
      },
    },
  };
  const { mountWorksPage } = createHarness({
    globals: {
      Zotero: {
        Collections: {
          getByLibrary: () => [collection],
          get: () => collection,
        },
        Items: {
          get: (ids) =>
            Array.isArray(ids)
              ? papers.filter(({ id }) => ids.includes(id))
              : held,
        },
        launchURL: (url) => calls.open.push(url),
      },
      ztoolkit: { log: (...args) => assert.fail(String(args[1])) },
    },
    mocks: {
      "src/utils/locale.ts": {
        getString: (key, options) =>
          [key, ...Object.values(options?.args ?? {})].join(" "),
      },
      "src/api.ts": { api: { journalRank: () => "Q1" } },
      "src/reading/status.ts": {
        effectiveStatus: () => ({ source: "none", status: "" }),
        statusLabel: String,
      },
      "src/utils/items.ts": {
        bestAttachment: () => ({ id: 78 }),
        openAttachment: async (item) => calls.open.push(item.id),
      },
      "src/works/foundational.ts": {
        MAX_PAPERS: 1000,
        doiIndex: async () => index,
        findFoundationalWorks: (items, options) => {
          calls.find++;
          calls.options = options;
          return outcome;
        },
        savedFoundationalWorks: (key) => (key === "1/COLL" ? saved : undefined),
        keepFoundationalWorks: (key) => calls.kept.push(key),
        addByDOI: async (...args) => {
          calls.add.push(args);
          return { id: 77 };
        },
      },
    },
  }).load("src/workbench/worksPage.ts");
  const mount = mountWorksPage(win, { host, library: () => host });
  return {
    win,
    calls,
    mount,
    text: () => win.document.body.textContent,
    button: (text) =>
      win.document
        .querySelectorAll("button")
        .find((node) => node.textContent.startsWith(text)),
  };
}
const work = (id, over) => ({
  id: `W${id}`,
  doi: `10.9/${id}`,
  title: `Work ${id}`,
  authors: "A",
  type: "review",
  count: 2,
  citedBy: 9,
  recent: 1,
  ...over,
});
const answer = (...works) => ({ papers: 2, covered: 2, at: 1e12, works });

test("opening the page shows the last answer and asks nothing", async () => {
  const app = page({ saved: answer(work(1), work(2)), dois: ["10.9/1"] });
  await settle();
  assert.equal(app.calls.find, 0);
  assert.match(app.text(), /works-held.*Work 1.*works-missing.*Work 2/s);
  assert.match(app.text(), /works-type-review/);
  app.button("works-read").click();
  await settle();
  assert.deepEqual(app.calls.open, [78]);
});

test("a work added to the library moves to the works you have", async () => {
  const app = page({ saved: answer(work(2)) });
  await settle();
  app.button("works-add").click();
  await settle();
  assert.deepEqual(app.calls.add, [["10.9/2", 1, 5]]);
  assert.match(app.text(), /works-held/);
  assert.doesNotMatch(app.text(), /works-missing/);
});

test("a lookup can be cancelled, and its late answer is ignored", async () => {
  let finish;
  const app = page({ outcome: new Promise((resolve) => (finish = resolve)) });
  await settle();
  app.button("works-find").click();
  await settle();
  assert.equal(app.calls.options.shouldContinue(), true);
  app.button("works-cancel").click();
  await settle();
  assert.equal(app.calls.options.shouldContinue(), false);
  finish({ kind: "ok", value: answer(work(1)) });
  await settle();
  assert.doesNotMatch(app.text(), /Work 1/);
  assert.deepEqual(app.calls.kept, []);
});

test("a finished lookup is kept for the collection; a refusal is explained", async () => {
  const good = page({
    outcome: Promise.resolve({ kind: "ok", value: answer(work(1)) }),
  });
  await settle();
  good.button("works-find").click();
  await settle();
  await settle();
  assert.match(good.text(), /Work 1/);
  assert.deepEqual(good.calls.kept, ["1/COLL"]);
  const bad = page({ outcome: Promise.resolve({ kind: "throttled" }) });
  await settle();
  bad.button("works-find").click();
  await settle();
  assert.match(bad.text(), /works-throttled/);
  bad.mount.dispose();
  assert.equal(bad.text(), "");
});

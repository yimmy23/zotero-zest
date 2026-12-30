const { URL } = require("node:url");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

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
  const asked = [];
  return {
    urls,
    /** the options of each request */
    asked,
    http: {
      async requestResult(_method, url, options) {
        urls.push(url);
        asked.push(options);
        const failed = fail?.(url, urls.length);
        if (failed) return { kind: failed };
        const query = new URL(url).searchParams;
        const [name, values] = query.get("filter").split(/:(.*)/);
        const results = [];
        for (const value of values.split("|")) {
          if (name === "doi" && references[value])
            results.push({
              id: W(900 + results.length + urls.length * 100),
              doi: `https://doi.org/${value.toUpperCase()}`,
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
  const { findFoundationalWorks, keepFoundationalWorks, ...api } =
    data(service);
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
  const [landmark, review] = value.works;
  assert.deepEqual([landmark.author, landmark.others], ["A. Li", true]);
  const citing = ({ by }) => Array.from(by, (at) => value.citing[at]);
  assert.deepEqual(citing(landmark), ["10.1/p1", "10.1/p2", "10.1/p3"]);
  assert.deepEqual(citing(review), ["10.1/p1", "10.1/p2"]);

  // what is kept says the same when it is read back
  keepFoundationalWorks("1/COLL", value);
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.savedFoundationalWorks("1/COLL"))),
    JSON.parse(JSON.stringify(value)),
  );
});

test("a work with one author, and without a journal or a DOI, is still a work", async () => {
  const service = openAlex({
    references: { "10.1/p1": [1], "10.1/p2": [1] },
    works: {
      W1: detail("Old book", {
        doi: null,
        authorships: [{ author: { display_name: "Lynn Conway" } }, {}],
        publication_year: null,
      }),
    },
  });
  const { value } = await data(service).findFoundationalWorks([
    paper(1),
    paper(2),
  ]);
  const [{ author, others, doi, year, venue, issn, title }] = value.works;
  assert.deepEqual(
    [title, author, others, doi, year, venue, issn],
    ["Old book", "Lynn Conway", false, "", undefined, "", ""],
  );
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

test("a long lookup shows what it knows after 1, 2, 4… requests and can be stopped", async () => {
  const references = Object.fromEntries(
    Array.from({ length: 260 }, (_, i) => [`10.1/p${i}`, i < 50 ? [1] : [2]]),
  );
  const items = Array.from({ length: 260 }, (_, i) => paper(i));
  const service = openAlex({
    references,
    works: { W1: detail("First"), W2: detail("Second") },
  });
  const partial = [];
  const outcome = await data(service).findFoundationalWorks(items, {
    onPartial: ({ covered, works }) =>
      partial.push([covered, Array.from(works, ({ title }) => title)]),
  });
  assert.deepEqual(partial, [
    [50, ["First"]],
    [100, ["First", "Second"]],
    [200, ["Second", "First"]],
  ]);
  assert.equal(outcome.value.covered, 260);
  const details = service.urls.filter((url) => url.includes("filter=openalex"));
  assert.equal(details.length, 2, "nothing is asked twice");

  let going = true;
  const stopping = openAlex({
    references,
    works: { W1: detail("First") },
    fail: () => !going && "cancelled",
  });
  const stopped = await data(stopping).findFoundationalWorks(items, {
    shouldContinue: () => going,
    onPartial: () => (going = false),
  });
  assert.equal(stopped.kind, "cancelled");
  assert.equal(stopping.urls.length, 3, "two answers, and the one refused");
  assert.ok(stopping.asked.every((options) => !options.shouldContinue()));
});

test("asking again asks OpenAlex, not the last answer in memory", async () => {
  const service = openAlex({
    references: { "10.1/p1": [1], "10.1/p2": [1] },
    works: { W1: detail("Base") },
  });
  const { findFoundationalWorks } = data(service);
  await findFoundationalWorks([paper(1), paper(2)]);
  await findFoundationalWorks([paper(1), paper(2)], { fresh: true });
  assert.deepEqual(
    service.asked.map(({ noCache }) => !!noCache),
    [false, false, true, true],
  );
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

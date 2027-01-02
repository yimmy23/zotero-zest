const { URL } = require("node:url");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { refsPlugin, list } = require("./refs-fixture.cjs");

const paper = (id, doi = `10.1/P${id}`) => ({
  id,
  key: `KEY${id}`,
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
          if (name === "doi" && works[value])
            results.push({ doi: `https://doi.org/${value}`, ...works[value] });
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
      "src/core/http.ts": { http: service.http },
      "src/core/secrets.ts": { getSecret: async () => "" },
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
  assert.deepEqual(citing(landmark), ["1/KEY1", "1/KEY2", "1/KEY3"]);
  assert.deepEqual(citing(review), ["1/KEY1", "1/KEY2"]);
  assert.deepEqual({ ...value.from }, { openAlex: 3, refs: 0 });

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
  const details = ({ urls }) =>
    urls.filter((url) => url.includes("filter=openalex")).length;
  assert.equal(details(service), 2, "nothing is asked twice");
  const without = openAlex({ references, works: { W1: detail("First") } });
  await data(without).findFoundationalWorks(items, { onPartial() {} });
  assert.equal(details(without), 2, "nor what OpenAlex doesn't have");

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

test("references go to the paper with that DOI, however it is written, and to no other", async () => {
  const service = openAlex({
    references: { "10.1/a<b>": [1], "10.1/p2": [1] },
    works: { W1: detail("Base") },
  });
  const { requestResult } = service.http;
  service.http.requestResult = async (...args) => {
    const answer = await requestResult(...args);
    // a record that says nothing about the paper it is for
    answer.value.results.push({
      id: W(5),
      doi: null,
      referenced_works: [W(1)],
    });
    return answer;
  };
  const { value } = await data(service).findFoundationalWorks([
    paper(1, "https://doi.org/10.1/A%3Cb%3E"),
    paper(2),
    paper(3, ""),
  ]);
  assert.deepEqual([...value.citing], ["1/KEY1", "1/KEY2"]);
  assert.equal(value.works[0].count, 2);
});

test("a stored answer is checked again when it is read back", () => {
  const api = data(openAlex({ references: {}, works: {} }));
  api.store.set("1/A", {
    papers: 3,
    covered: "many",
    at: 5,
    citing: ["1/KEY1"],
    works: [
      { id: "W1", title: "Ok", doi: "javascript:x", count: 2, held: "../x" },
      { id: 7 },
    ],
  });
  const saved = api.savedFoundationalWorks("1/A");
  assert.equal(saved.covered, 0);
  assert.equal(saved.works.length, 1);
  const [{ doi, held, citedBy, from }] = saved.works;
  assert.deepEqual([doi, held, citedBy], ["", undefined, undefined]);
  assert.deepEqual({ ...from }, { openAlex: 0, refs: 0 });
  assert.equal(api.savedFoundationalWorks("1/B"), undefined);
  // one that doesn't say which papers it was made from
  api.store.set("1/C", { ...api.store.get("1/A"), citing: ["10.1/p1"] });
  assert.equal(api.savedFoundationalWorks("1/C"), undefined);
});

/* ---- with the Refs plugin ---- */

const LANDMARK = {
  title: "Landmark trial of a new drug",
  authors: ["Martin Reck"],
  year: 2010,
};
const BOOK = {
  title: "Molecular oncology",
  authors: ["Kroemer G", "Galluzzi L"],
  year: 2008,
  venue: "Springer",
};
const landmark = detail(LANDMARK.title, {
  doi: "https://doi.org/10.9999/L",
  authorships: [{ author: { display_name: "Martin Reck" } }],
});
const DATA_ON_FILE = { text: "4. Data on file, 2017." };
/** what the counting says: title, papers, and how many each source knows */
const counted = ({ works }) =>
  Array.from(works, ({ title, count, from }) => [
    title,
    count,
    from.openAlex,
    from.refs,
  ]);

test("what Refs has read and what OpenAlex knows are counted together, each paper once", async () => {
  const service = openAlex({
    references: { "10.1/p1": [1, 2], "10.1/p2": [1] },
    works: {
      W1: landmark,
      "10.9999/d": detail("Known by its DOI", {
        id: W(5),
        doi: "https://doi.org/10.9999/D",
      }),
    },
  });
  const Refs = refsPlugin({
    saved: {
      1: list([{ doi: "10.9999/L" }, { doi: "10.9999/d" }, DATA_ON_FILE]),
      // twice in one list, under two names
      3: list([
        LANDMARK,
        { doi: "10.9999/l" },
        BOOK,
        { doi: "10.9999/d" },
        DATA_ON_FILE,
      ]),
      4: list([{ openAlex: "W1", doi: "10.9999/l" }, BOOK, DATA_ON_FILE]),
    },
  });
  const { findFoundationalWorks, papersWithout } = data(service, { Refs });
  const papers = [paper(1), paper(2), paper(3), paper(4, ""), paper(5)];
  const { kind, value } = await findFoundationalWorks(papers);
  assert.equal(kind, "ok");
  assert.deepEqual(counted(value), [
    [LANDMARK.title, 4, 2, 3],
    ["Known by its DOI", 2, 0, 2],
    ["Molecular oncology", 2, 0, 2],
  ]);
  assert.deepEqual({ ...value.from }, { openAlex: 2, refs: 3 });
  assert.equal(value.covered, 4);
  assert.deepEqual([...value.citing], ["1/KEY1", "1/KEY2", "1/KEY3", "1/KEY4"]);
  assert.deepEqual([...papersWithout(papers, value).map(({ id }) => id)], [5]);
  const [, byDOI, book] = value.works;
  assert.deepEqual([byDOI.id, byDOI.citedBy], ["W5", 500]);
  // OpenAlex doesn't have the book: it is as the papers cite it
  assert.deepEqual(
    [book.author, book.others, book.year, book.venue],
    ["Kroemer G", true, 2008, "Springer"],
  );
  assert.deepEqual([book.citedBy, book.recent], [undefined, undefined]);
  assert.match(book.id, /^title:/);
});

test("two works that turn out to be one stay one", async () => {
  const byDOI = { doi: "10.9999/l", text: "10.9999/l" };
  const byTitle = LANDMARK;
  const both = { ...LANDMARK, doi: "10.9999/l" };
  const Refs = refsPlugin({
    saved: Object.fromEntries(
      [byDOI, byTitle, both, byTitle, byDOI].map((one, i) => [i, list([one])]),
    ),
  });
  const service = openAlex({ references: {}, works: {} });
  const { value } = await data(service, { Refs }).findFoundationalWorks(
    [0, 1, 2, 3, 4].map((id) => paper(id)),
  );
  assert.deepEqual(counted(value), [[LANDMARK.title, 5, 0, 5]]);
});

test("a study with two DOIs is one work, under the one most papers name", async () => {
  const preprint = { ...LANDMARK, doi: "10.48550/preprint", arxiv: "1706.1" };
  const published = { ...LANDMARK, doi: "10.9999/l", pmid: "77" };
  // one list says little about it
  const barely = { doi: "10.9999/l", text: "[7] 10.9999/l", number: 7 };
  for (const lists of [
    [preprint, barely, published],
    [barely, published, preprint],
  ]) {
    const service = openAlex({ references: {}, works: {} });
    const Refs = refsPlugin({
      saved: Object.fromEntries(lists.map((one, i) => [i + 1, list([one])])),
    });
    const { value } = await data(service, { Refs }).findFoundationalWorks(
      [1, 2, 3].map((id) => paper(id)),
    );
    assert.deepEqual(counted(value), [[LANDMARK.title, 3, 0, 3]]);
    const [{ doi, pmid, arxiv, id, author, year }] = value.works;
    assert.deepEqual([doi, pmid, arxiv], ["10.9999/l", "77", "1706.1"]);
    assert.deepEqual([author, year], ["Martin Reck", 2010]);
    assert.match(id, /^doi:/);
  }
});

test("a paper without a DOI counts by its list, and one that is there twice counts once", async () => {
  const service = openAlex({ references: {}, works: {} });
  const saved = { 2: list([BOOK]), 3: list([BOOK]), 4: list([]) };
  const api = data(service, { Refs: refsPlugin({ saved }) });
  const twins = [paper(1, "10.1/TWIN"), paper(2, "10.1/twin")];
  const papers = [...twins, paper(3, ""), paper(4, "")];
  const { value } = await api.findFoundationalWorks(papers);
  assert.deepEqual([value.papers, value.covered], [3, 2]);
  assert.deepEqual([...value.citing], ["1/KEY1", "1/KEY3"]);
  assert.deepEqual(counted(value), [[BOOK.title, 2, 0, 2]]);
  assert.deepEqual(
    [...api.papersWithout(papers, value).map(({ id }) => id)],
    [4],
    "an empty list is not coverage",
  );

  // nothing to ask for and nothing to count: an answer all the same
  const none = await api.findFoundationalWorks([paper(8, ""), paper(9, "")]);
  assert.deepEqual([none.kind, none.value.covered], ["ok", 0]);
});

test("when OpenAlex can't be asked, what Refs has read is counted all the same", async () => {
  const down = () =>
    openAlex({ references: {}, works: {}, fail: () => "unreachable" });
  const papers = [paper(1), paper(2)];
  const Refs = refsPlugin({ saved: { 1: list([BOOK]), 2: list([BOOK]) } });
  const outcome = await data(down(), { Refs }).findFoundationalWorks(papers);
  assert.deepEqual([outcome.kind, outcome.failed], ["ok", "unreachable"]);
  assert.deepEqual(counted(outcome.value), [[BOOK.title, 2, 0, 2]]);
  for (const Zotero of [{}, { Refs: {} }, { Refs: refsPlugin() }]) {
    const alone = await data(down(), Zotero).findFoundationalWorks(papers);
    assert.equal(alone.kind, "unreachable");
  }
});

test("what Refs has is shown before anything is asked, and a stop is heard", async () => {
  const service = openAlex({
    references: { "10.1/p1": [1], "10.1/p2": [1] },
    works: { W1: landmark },
  });
  const Refs = refsPlugin({
    saved: { 1: list([BOOK]), 2: list([BOOK, LANDMARK]) },
  });
  const { findFoundationalWorks } = data(service, { Refs });
  const papers = [paper(1), paper(2)];
  const first = [];
  const outcome = await findFoundationalWorks(papers, {
    onPartial: (value) => first.push([service.urls.length, counted(value)]),
  });
  assert.deepEqual(first, [[0, [[BOOK.title, 2, 0, 2]]]]);
  assert.deepEqual(counted(outcome.value), [
    [LANDMARK.title, 2, 2, 1],
    [BOOK.title, 2, 0, 2],
  ]);
  service.urls.length = 0;
  const stopped = await findFoundationalWorks(papers, {
    shouldContinue: () => false,
  });
  assert.equal(stopped.kind, "cancelled");
  assert.equal(service.urls.length, 0);

  let going = true;
  const stopping = openAlex({
    references: {},
    works: {},
    fail: () => !going && "cancelled",
  });
  const later = await data(stopping, { Refs }).findFoundationalWorks(papers, {
    shouldContinue: () => going,
    onPartial: () => (going = false),
  });
  assert.equal(later.kind, "cancelled", "on the way it is a stop as well");
});

test("the library's own copy is remembered by its key", async () => {
  const service = openAlex({ references: {}, works: {} });
  const held = { ...BOOK, itemID: 7 };
  const Refs = refsPlugin({ saved: { 1: list([BOOK]), 2: list([held]) } });
  const Items = { get: (id) => id === 7 && paper(7) };
  const api = data(service, { Refs, Items });
  const { value } = await api.findFoundationalWorks([paper(1), paper(2)]);
  assert.equal(value.works[0].held, "1/KEY7");
  api.keepFoundationalWorks("1", value);
  assert.equal(api.savedFoundationalWorks("1").works[0].held, "1/KEY7");
});

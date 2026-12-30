const { URL } = require("node:url");
const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

const W = (id) => `https://openalex.org/W${id}`;
const WORKS = {
  W1: {
    title: "Landmark trial",
    doi: "https://doi.org/10.9999/w1",
    publication_year: 2015,
    type: "article",
    cited_by_count: 9310,
    counts_by_year: [{ year: 2026, cited_by_count: 812 }],
    citation_normalized_percentile: { is_in_top_1_percent: true },
    authorships: [
      { author: { display_name: "Hossein Borghaei" } },
      { author: { display_name: "Luis Paz-Ares" } },
    ],
  },
  W2: {
    title: "A review of it all",
    doi: "https://doi.org/10.9999/w2",
    publication_year: 2012,
    type: "review",
    cited_by_count: 13600,
    authorships: [{ author: { display_name: "Drew Pardoll" } }],
  },
  W3: {
    title: "The old book",
    publication_year: 1998,
    type: "book",
    cited_by_count: 40,
    authorships: [],
  },
};
const REFERENCES = {
  "10.1000/a": [1, 2, 3],
  "10.1000/b": [1, 2],
  "10.1000/c": [1, 3],
};

/** 奠基文献 over three papers that cite three works, one of them at hand. */
function setup({ answer, extra = [], store = new Map(), ...options } = {}) {
  const asked = [];
  const http = {
    async requestResult(_method, address, request) {
      asked.push(address);
      const early = await answer?.(asked.length, request);
      if (early) return early;
      const [name, values] = new URL(address).searchParams
        .get("filter")
        .split(/:(.*)/);
      const results = values.split("|").flatMap((value) => {
        if (name === "openalex")
          return WORKS[value] ? { id: W(value.slice(1)), ...WORKS[value] } : [];
        const references = REFERENCES[value];
        return references
          ? {
              id: W(900 + value.charCodeAt(8)),
              doi: `https://doi.org/${value}`,
              referenced_works: references.map(W),
            }
          : [];
      });
      return { kind: "ok", value: { results } };
    },
  };
  const app = workbench({
    papers: [
      { title: "Alpha", author: "Ames", year: 2018, doi: "10.1000/a" },
      { title: "Beta", author: "Boone", year: 2020, doi: "10.1000/B" },
      { title: "Gamma", author: "Cole", year: 2019, doi: "10.1000/c" },
      { title: "Landmark trial", author: "Borghaei", doi: "10.9999/W1" },
      ...extra,
    ],
    collections: [{ id: 11, name: "Immunotherapy" }],
    mocks: {
      "src/core/http.ts": { http, politeParam: () => "" },
      "src/core/storage.ts": {
        cache: {
          configure() {},
          onChange: () => () => {},
          get(ns, key, sanitize) {
            const data = sanitize(store.get(`${ns}/${key}`));
            return data ? { data, ts: 1 } : undefined;
          },
          set: (ns, key, value) =>
            store.set(`${ns}/${key}`, JSON.parse(JSON.stringify(value))),
        },
      },
    },
    ...options,
  });
  const button = (label) =>
    app
      .all("button")
      .find(
        (node) =>
          node.isConnected &&
          (node.textContent === label ||
            node.getAttribute("aria-label") === label),
      );
  /** Zotero's "Add by identifier" */
  app.Zotero.Translate = {
    Search: class {
      setIdentifier({ DOI }) {
        this.doi = DOI;
      }
      async getTranslators() {
        return ["Crossref"];
      }
      setTranslator() {}
      async translate({ libraryID, collections }) {
        const { title } = WORKS[`W${this.doi.at(-1)}`];
        const item = app.paper({ title, doi: this.doi, libraryID });
        item.collections = collections || [];
        app.library.push(item);
        await app.notify("add", "item", [item.id]);
        return [item];
      }
    },
  };
  return {
    ...app,
    asked,
    store,
    button,
    rows: () => app.texts(".zest-table-row > :nth-child(2)"),
    groups: () => app.texts(".zest-table-group"),
    said: () => app.texts(".zest-notice-text"),
    explained: () => {
      const node = app.find(".zest-page-empty");
      return node.hidden ? "" : node.textContent;
    },
    row: (title) =>
      app
        .all(".zest-table-row")
        .find((node) => node.textContent.includes(title)),
    chosen: () =>
      app.texts('.zest-table-row[aria-selected="true"] > :nth-child(2)'),
    popup: () => app.find("popupset").lastChild,
    async lookUp() {
      await app.open("works", "library");
      await app.click(button("works-find"));
    },
  };
}
const many = (count) =>
  Array.from({ length: count }, (_, i) => ({
    title: `Other ${i}`,
    doi: `10.1000/x${i}`,
  }));

test("nothing is asked until the reader says so; then the works stand in two groups", async () => {
  const t = setup();
  await t.open("works", "library");
  assert.equal(t.asked.length, 0);
  assert.match(t.explained(), /works-intro\[4\]/);
  await t.click(t.button("works-find"));
  assert.equal(t.asked.length, 2);
  assert.deepEqual(t.groups(), ["works-missing2", "works-held1"]);
  assert.deepEqual(t.rows(), [
    "A review of it all",
    "The old book",
    "Landmark trial",
  ]);
  assert.equal(
    t.row("Landmark").querySelector(".zest-cell-count").textContent,
    "3 / 3",
    "of the papers whose references are known",
  );
  assert.deepEqual(t.said(), [], "what is done needs no message");
  assert.deepEqual([...t.store.keys()], ["foundational-works/1"]);

  // the next time it is there at once
  const again = setup({ store: t.store });
  await again.open("works", "library");
  assert.equal(again.rows().length, 3);
  assert.equal(again.asked.length, 0);
});

test("a lookup can be stopped: what was found stays, and its late answer doesn't count", async () => {
  let late;
  const t = setup({
    extra: many(60),
    answer: (n) => n === 3 && new Promise((resolve) => (late = resolve)),
  });
  await t.lookUp();
  assert.deepEqual(t.said(), ["works-progress[50, 64]"]);
  assert.equal(t.rows().length, 3, "shown as soon as it is known");
  await t.click(t.button("batch-stop"));
  assert.deepEqual(t.said(), []);
  assert.equal(t.rows().length, 3);
  assert.match(t.page().body.textContent, /works-coverage-part\[50, 64\]/);
  late({ kind: "ok", value: { results: [] } });
  await t.pass(100);
  assert.match(t.page().body.textContent, /works-coverage-part/);
  assert.equal(t.store.size, 0, "half an answer is not kept");
  await t.click(t.button("works-update"));
  assert.match(t.page().body.textContent, /works-coverage\[3, /);
  assert.equal(t.store.size, 1);
});

test("a refusal says what is wrong and offers another try; the last answer stays", async () => {
  let refuse = true;
  const requests = [];
  const t = setup({
    answer: (_n, request) => {
      requests.push(request);
      return refuse && { kind: "throttled" };
    },
  });
  await t.lookUp();
  assert.deepEqual(t.said(), ["works-throttled"]);
  assert.match(t.explained(), /works-intro/, "the button is still there");
  refuse = false;
  await t.click(t.button("workbench-retry"));
  assert.deepEqual(t.said(), []);
  assert.equal(t.rows().length, 3);
  assert.ok(requests.every(({ noCache }) => !noCache));

  refuse = true;
  requests.length = 0;
  await t.click(t.button("works-update"));
  assert.deepEqual(t.said(), ["works-throttled"]);
  assert.equal(t.rows().length, 3);
  assert.equal(requests[0].noCache, true, "an update asks OpenAlex itself");
  t.bench().close();
  assert.deepEqual(t.did.logged, []);
});

test("a work is added on the second click, moves to those at hand, and can be taken back", async () => {
  const t = setup();
  await t.lookUp();
  const plus = (title) => t.row(title).querySelector(".zest-cell-add");
  assert.equal(plus("The old book"), null, "without a DOI there is no way");
  await t.click(t.row("The old book"));
  assert.equal(t.button("works-add").disabled, true);
  await t.click(plus("A review"));
  assert.deepEqual(t.chosen(), ["A review of it all"]);
  assert.equal(t.library.length, 4, "the first click only selects");
  await t.click(plus("A review"));
  assert.equal(t.library.length, 5);
  assert.deepEqual(t.said(), ["works-added[A review of it all]"]);
  assert.deepEqual(t.groups(), ["works-missing1", "works-held2"]);
  assert.deepEqual(t.chosen(), ["A review of it all"], "it stays chosen");
  await t.click(t.button("notice-undo"));
  assert.equal(t.library[4].deleted, true);
  assert.deepEqual(t.groups(), ["works-missing2", "works-held1"]);

  await t.click(t.row("A review"));
  t.Zotero.Translate.Search.prototype.translate = async () => [];
  await t.click(t.button("works-add"));
  assert.deepEqual(t.said().at(-1), "works-add-failed");
  assert.deepEqual(t.did.logged, []);
});

test("everything in the list works from the keyboard", async () => {
  const t = setup();
  await t.lookUp();
  t.row("A review").focus();
  await t.press("ArrowDown");
  assert.deepEqual(t.chosen(), ["The old book"]);
  await t.press("Enter");
  assert.deepEqual(t.did.launched, ["https://openalex.org/W3"]);
  await t.press("End");
  assert.deepEqual(t.chosen(), ["Landmark trial"]);
  await t.press("Enter");
  assert.equal(
    t.did.opened.length,
    1,
    "a paper at hand is opened, not looked up",
  );
  await t.press("l");
  assert.deepEqual(
    t.main.ZoteroPane.getSelectedItems().map((item) => item.fields.title),
    ["Landmark trial"],
  );

  await t.press("/");
  const field = t.page().activeElement;
  assert.equal(field.localName, "input");
  field.enter("pardoll 2012", { leave: false });
  assert.deepEqual(t.rows(), ["A review of it all"]);
  field.enter("nobody", { leave: false });
  assert.match(t.explained(), /workbench-no-match/);
  await t.press("Escape");
  assert.equal(t.rows().length, 3, "the first Escape clears the search");
  await t.press("Escape");
  assert.notEqual(t.page().activeElement, field, "the next leaves the field");
  assert.equal(t.bench().closed, false);
  await t.press("Escape", t.page().body);
  assert.equal(t.bench().closed, true);
});

test("the funnel narrows the list and shows that it does", async () => {
  const t = setup();
  await t.lookUp();
  const funnel = t.button("workbench-filter");
  assert.equal(funnel.getAttribute("aria-pressed"), "false");
  await t.click(funnel);
  t.popup().choose("works-filter-review");
  await t.pass(50);
  assert.deepEqual(t.rows(), ["A review of it all"]);
  assert.equal(funnel.getAttribute("aria-pressed"), "true");
  await t.press("Escape", t.page().body);
  assert.equal(t.rows().length, 3);
  assert.equal(funnel.getAttribute("aria-pressed"), "false");
  assert.equal(t.bench().closed, false);
});

test("a right click offers what can be done with a work that is or isn't at hand", async () => {
  const t = setup();
  await t.lookUp();
  const menu = (title) => {
    t.row(title).dispatch("contextmenu", { button: 2 });
    return t
      .popup()
      .childNodes.map((node) => node.getAttribute("label"))
      .filter(Boolean);
  };
  assert.deepEqual(menu("The old book"), [
    "works-add",
    "works-open",
    "works-copy",
  ]);
  assert.deepEqual(t.chosen(), ["The old book"]);
  t.popup().choose("works-copy");
  assert.deepEqual(t.did.copied, [
    "The old book. 1998. https://openalex.org/W3",
  ]);
  const own = menu("Landmark");
  assert.ok(own.includes("menu-resume.label"), own.join());
  assert.ok(!own.includes("works-add"));
});

test("beside a work stand the papers that cite it, newest first, and lead to the library", async () => {
  const t = setup();
  await t.lookUp();
  await t.click(t.row("A review"));
  const lines = () => t.all(".zest-paper-line");
  assert.deepEqual(
    lines().map((node) => node.textContent),
    ["Boone 2020 · Beta", "Ames 2018 · Alpha"],
  );
  assert.match(t.find(".zest-inspector").textContent, /A review of it all/);
  await t.click(lines()[0]);
  assert.deepEqual(
    t.main.ZoteroPane.getSelectedItems().map((item) => item.fields.title),
    ["Beta"],
  );
  assert.equal(t.main.focusCount, 1);

  // and a paper chosen there is chosen here, if it is one of these works
  t.select(t.library[3]);
  await t.pass(300);
  assert.deepEqual(t.chosen(), ["Landmark trial"]);
  assert.match(t.find(".zest-inspector").textContent, /works-cited-by\[3\]/);
});

test("each list of papers has its own answer; an empty one says where to look instead", async () => {
  const t = setup();
  t.library[0].collections = t.library[1].collections = [11];
  await t.lookUp();
  const scope = (name) =>
    t.bench().document.querySelector(`[data-scope="${name}"]`);
  await t.click(scope("collection-11"));
  assert.deepEqual(t.rows(), []);
  assert.match(t.explained(), /works-intro\[2\]/);
  await t.click(t.button("works-find"));
  assert.deepEqual(t.rows(), ["A review of it all", "Landmark trial"]);
  assert.deepEqual(
    [...t.store.keys()],
    ["foundational-works/1", "foundational-works/1/COLL11"],
  );
  await t.click(scope("use-background"));
  assert.match(t.explained(), /works-no-papers/);
  await t.click(t.button("workbench-whole-library"));
  assert.equal(t.rows().length, 3);
  assert.equal(t.asked.length, 4, "what is known is not asked again");
});

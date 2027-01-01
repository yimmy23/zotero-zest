const { URL } = require("node:url");
const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");
const { refsPlugin, list } = require("./refs-fixture.cjs");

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
/** cited by title, or with a PMID, and unknown to OpenAlex */
const THESIS = {
  title: "Immune escape in lung cancer",
  authors: ["Kroemer G"],
  year: 2004,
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
  app.identifiers = [];
  /** Zotero's "Add by identifier" */
  app.Zotero.Translate = {
    Search: class {
      setIdentifier(identifier) {
        app.identifiers.push(identifier);
        this.doi = identifier.DOI;
      }
      async getTranslators() {
        return ["Crossref"];
      }
      setTranslator() {}
      async translate({ libraryID, collections }) {
        const { title } = WORKS[`W${this.doi?.at(-1)}`] ?? THESIS;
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

test("a work without a DOI is found in the library by its title and year", async () => {
  WORKS.W3.title = "The old book of tumour immunology";
  try {
    const t = setup({
      extra: [
        { title: "The Old Book of Tumour-Immunology.", year: 1999 },
        { title: "The old book of tumour immunology", year: 2012 },
      ],
    });
    await t.lookUp();
    assert.deepEqual(t.groups(), ["works-missing1", "works-held2"]);
    await t.click(t.row("The old book"));
    await t.click(t.button("workbench-reveal"));
    assert.deepEqual(
      t.main.ZoteroPane.getSelectedItems().map((item) =>
        Number(item.getField("year")),
      ),
      [1999],
      "another edition is another book",
    );
  } finally {
    WORKS.W3.title = "The old book";
  }
});

/* ---- with the Refs plugin ---- */

/** Refs has read the papers named in `saved` and can find those in `online`. */
function withRefs({ saved = {}, online = {}, wait, ...options } = {}) {
  const t = setup(options);
  const byID = (lists) =>
    Object.fromEntries(
      Object.entries(lists).map(([title, value]) => [
        t.library.find((item) => item.fields.title === title).id,
        value,
      ]),
    );
  const refs = refsPlugin({ saved: byID(saved), online: byID(online), wait });
  t.Zotero.Refs = refs;
  const bar = () => t.find(".zest-page-bar");
  return {
    ...t,
    refs,
    bar,
    /** the button that has Refs look for more, should it be there */
    fill: () =>
      t
        .all("button")
        .find((node) => /^works-fill\[/.test(node.textContent) && node.shown),
  };
}
const REVIEW = { doi: "10.9999/w2" };

test("a paper that cites a work leads to the place in its list, or to itself", async () => {
  const t = withRefs({
    saved: { Beta: list([THESIS]), Gamma: list([THESIS]) },
  });
  await t.open("works", "library");
  await t.click(t.button("works-find"));
  await t.click(t.row(THESIS.title));
  const line = () =>
    t.all(".zest-paper-line").find((node) => /Gamma/.test(node.textContent));
  const gamma = t.library.find((item) => item.fields.title === "Gamma");
  assert.match(line().title, /workbench-reveal/);
  await t.click(line());
  assert.deepEqual(t.main.ZoteroPane.getSelectedItems(true), [gamma.id]);
  const shown = [];
  let answer = true;
  t.refs.api.show = async (place) => {
    shown.push(place);
    return answer;
  };
  await t.click(t.row(THESIS.title));
  await t.click(line());
  assert.equal(shown[0].itemID, gamma.id);
  assert.equal(shown[0].list, "references");
  assert.ok(shown[0].entry.some((name) => name.startsWith("title:")));
  answer = false;
  await t.click(line());
  assert.equal(shown.length, 2);
  assert.deepEqual(t.did.logged, []);
});

test("lists that Refs has read are counted too, and every work says who knows of it", async () => {
  const t = withRefs({
    saved: {
      Beta: list([REVIEW, THESIS]),
      Gamma: list([REVIEW, THESIS, { text: "4. Data on file.", keys: [] }]),
    },
  });
  await t.open("works", "library");
  assert.match(t.explained(), /works-intro-how-refs/);
  assert.equal(t.refs.asked.length, 0, "nothing is read until it is asked for");
  await t.click(t.button("works-find"));
  assert.deepEqual(t.rows(), [
    "A review of it all",
    "The old book",
    THESIS.title,
    "Landmark trial",
  ]);
  const cells = (title) =>
    t.row(title).childNodes.map((node) => node.textContent);
  assert.equal(cells("A review")[0], "3 / 3", "Beta cites it once");
  assert.equal(
    t.row("A review").querySelector(".zest-cell-count").title,
    "works-from[2, 2]",
  );
  const [count, , author, recent, all] = cells(THESIS.title);
  assert.deepEqual(
    [count, author, recent, all],
    ["2 / 3", "Kroemer 2004", "", ""],
    "what is not known is not a zero",
  );
  await t.click(t.row(THESIS.title));
  const beside = t.find(".zest-inspector").textContent;
  assert.match(beside, /works-unknown/);
  assert.match(beside, /works-from\[0, 2\]/);
  assert.match(beside, /Gamma/);
  assert.match(t.bar().textContent, /works-coverage\[3, /);
  assert.ok(
    t
      .all(".zest-page-note")
      .some((node) => node.title === "works-coverage-tip[3, 2]"),
  );
  assert.equal(t.refs.read.length, 0);
  assert.deepEqual(t.did.logged, []);

  // works that nobody counted stay last, from whichever end one looks
  const head = (name) =>
    t.all(".zest-table-sort").find((node) => node.textContent === name);
  for (const expected of [
    ["A review of it all", "The old book", THESIS.title],
    ["The old book", "A review of it all", THESIS.title],
  ]) {
    await t.click(head("works-col-all"));
    assert.deepEqual(t.rows().slice(0, 3), expected);
  }
});

test("a work known by its PMID can be added; one known by its title says why it can't", async () => {
  const cited = { ...THESIS, pmid: "123" };
  const t = withRefs({
    saved: {
      Alpha: list([cited, { ...THESIS, title: "Lost and found", year: 1990 }]),
      Beta: list([cited, { ...THESIS, title: "Lost and found", year: 1990 }]),
    },
  });
  await t.lookUp();
  await t.click(t.row("Lost and found"));
  const button = t.button("works-add");
  assert.deepEqual(
    [button.disabled, button.title],
    [true, "works-add-no-identifier"],
  );
  await t.click(t.button("works-open"));
  await t.click(t.button("works-copy"));
  await t.click(t.row(THESIS.title));
  assert.deepEqual([button.disabled, button.title], [false, "works-add"]);
  await t.click(t.button("works-open"));
  assert.deepEqual(t.did.launched, [
    "https://scholar.google.com/scholar?q=Lost%20and%20found",
    "https://pubmed.ncbi.nlm.nih.gov/123/",
  ]);
  assert.deepEqual(t.did.copied, ["Kroemer G. Lost and found. 1990"]);
  await t.click(button);
  assert.deepEqual({ ...t.identifiers[0] }, { PMID: "123" });
  assert.equal(t.said().at(-1), `works-added[${THESIS.title}]`);
  assert.ok(t.groups().includes("works-held2"), t.groups().join());
});

test("Refs looks for the references nobody has, when it is told to and only once", async () => {
  const waiting = [];
  const t = withRefs({
    extra: [{ title: "Delta" }, { title: "Epsilon" }],
    online: { Delta: list([REVIEW]) },
    wait: () => new Promise((resolve) => waiting.push(resolve)),
  });
  await t.lookUp();
  assert.match(t.bar().textContent, /works-coverage\[3, /);
  // the landmark trial itself, Delta and Epsilon
  assert.equal(t.fill().textContent, "works-fill[3]");
  assert.equal(t.refs.read.length, 0);
  await t.click(t.fill());
  assert.deepEqual(t.said(), ["works-fill-progress[0, 3]"]);
  assert.equal(t.fill().disabled, true);
  waiting.shift()();
  await t.pass(10);
  assert.deepEqual(t.said(), ["works-fill-progress[1, 3]"]);
  while (waiting.length) {
    waiting.shift()();
    await t.pass(10);
  }
  await t.pass(50);
  assert.deepEqual(t.said(), ["works-fill-some[1, 2]"]);
  assert.match(t.bar().textContent, /works-coverage\[4, /);
  assert.equal(
    t.row("A review").querySelector(".zest-cell-count").textContent,
    "3 / 4",
  );
  assert.equal(t.fill(), undefined, "what wasn't found isn't offered again");
  assert.equal(t.asked.length, 4, "OpenAlex answers from memory");
  assert.equal(t.store.size, 1);
});

test("stopping Refs counts what it has read by then", async () => {
  const waiting = [];
  const t = withRefs({
    extra: [{ title: "Delta" }, { title: "Epsilon" }],
    online: { "Landmark trial": list([REVIEW]), Delta: list([REVIEW]) },
    wait: () => new Promise((resolve) => waiting.push(resolve)),
  });
  await t.lookUp();
  await t.click(t.fill());
  waiting.shift()();
  await t.pass(10);
  await t.click(t.button("batch-stop"));
  await t.pass(50);
  assert.deepEqual(t.said(), []);
  assert.match(t.bar().textContent, /works-coverage\[4, /);
  assert.equal(t.fill().textContent, "works-fill[2]");
  waiting.shift()?.();
  await t.pass(50);
  assert.match(t.bar().textContent, /works-coverage\[4, /);
});

test("Refs without a connection can be asked again; one that goes away is no longer offered", async () => {
  const cut = list([], { complete: false });
  const t = withRefs({ online: { "Landmark trial": cut } });
  await t.lookUp();
  await t.click(t.fill());
  assert.deepEqual(t.said(), ["works-fill-unreachable[1]"]);
  assert.equal(t.fill().textContent, "works-fill[1]");
  t.refs.api.readReferences = () => new Promise(() => {});
  await t.click(t.button("workbench-retry"));
  assert.deepEqual(t.said(), ["works-fill-progress[0, 1]"]);
  t.Zotero.Refs = undefined;
  await t.pass(700);
  assert.deepEqual(t.said(), ["works-fill-gone"]);
  assert.equal(t.fill(), undefined);
  assert.equal(t.rows().length, 3, "what was found stays");

  // switched on again while the workbench was behind another window
  t.Zotero.Refs = t.refs;
  t.bench().dispatch("activate");
  await t.pass(50);
  assert.equal(t.fill().textContent, "works-fill[1]");
});

test("without OpenAlex the works Refs knows are shown, and not kept as the whole answer", async () => {
  let down = true;
  const t = withRefs({
    saved: { Alpha: list([REVIEW]), Beta: list([REVIEW]) },
    answer: () => down && { kind: "unreachable" },
  });
  await t.lookUp();
  assert.deepEqual(t.said(), ["works-unreachable"]);
  assert.match(t.bar().textContent, /works-coverage-part\[0, 4\]/);
  assert.equal(t.fill(), undefined);
  assert.equal(t.store.size, 0);
  down = false;
  await t.click(t.button("workbench-retry"));
  assert.deepEqual(t.said(), []);
  assert.equal(t.rows().length, 3);
  // and the whole answer is not given up for half of one
  down = true;
  await t.click(t.button("works-update"));
  assert.equal(t.rows().length, 3);
  assert.match(t.bar().textContent, /works-coverage\[3, /);
});

test("papers without a DOI are no dead end where Refs can look for them", async () => {
  const papers = { extra: [{ title: "Delta" }, { title: "Epsilon" }] };
  const t = withRefs({
    ...papers,
    online: { Delta: list([THESIS]), Epsilon: list([THESIS]) },
  });
  for (const item of t.library.slice(4)) item.collections = [11];
  await t.open("works", "library");
  const scope = t
    .bench()
    .document.querySelector('[data-scope="collection-11"]');
  await t.click(scope);
  await t.click(t.button("works-find"));
  assert.match(t.explained(), /works-no-lists.*works-fill\[2\]/);
  assert.equal(t.asked.length, 0);
  await t.click(t.fill());
  assert.deepEqual(t.rows(), [THESIS.title]);
  assert.deepEqual(t.said(), ["works-fill-all[2]"]);

  const alone = setup(papers);
  for (const item of alone.library.slice(4)) item.collections = [11];
  await alone.open("works", "library");
  await alone.click(
    alone.bench().document.querySelector('[data-scope="collection-11"]'),
  );
  await alone.click(alone.button("works-find"));
  assert.deepEqual(alone.said(), ["works-no-identifier"]);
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

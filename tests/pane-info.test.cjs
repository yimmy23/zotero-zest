const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes, later } = require("./pane-fixture.cjs");

const NEJM = {
  venue: "New England Journal of Medicine",
  issn: "0028-4793",
};

const JCR = {
  year: 2024,
  impactFactor: 96.2,
  source: "easyscholar",
  percentileMethod: "rank",
  categories: [
    { name: "MEDICINE", rank: "2/200", quartile: "Q1", percentile: 1 },
    { name: "ONCOLOGY", rank: "40/200", quartile: "Q1", percentile: 1 },
  ],
};

/** 判断依据 for one or more papers. */
function setup({ papers = [{}], mocks, show, ...options } = {}) {
  const host = itemPanes({
    papers: papers.map((data, i) => ({
      author: "",
      doi: `10.1000/${i + 1}`,
      ...data,
    })),
    mocks,
    ...options,
  });
  /** what a lookup of the journal leaves behind */
  function journal(values, more) {
    const { venue, issn } = NEJM;
    host.cache.set("rank", `issn:${issn}`, {
      key: `issn:${issn}`,
      name: venue,
      issn,
      issns: [issn],
      lookupVersion: 1,
      updated: Date.now(),
      values: Object.entries(values).map(([field, value]) => ({
        field,
        value,
        source: "easyscholar",
      })),
      ...more,
    });
    host.refreshInfoSections();
  }
  return {
    ...host,
    journal,
    pane: host.show("info", host.library[0], show),
  };
}

test("title, journal, figures, people, abstract, links: in this order, once each", () => {
  const s = setup({
    papers: [
      {
        title: "Perioperative pembrolizumab",
        ...NEJM,
        year: 2023,
        author: "Wakelee, Heather",
        abstract: "An abstract.",
        extra:
          "titleTranslation: 围手术期帕博利珠单抗\nCitations: 1234 (Crossref) [2026-08-18]\nCitation Key: Wakelee2023",
      },
    ],
  });
  s.journal({ sciif: "96.2", sciUp: "医学1区", sci: "Q1" }, { jcr: JCR });
  assert.deepEqual(
    s.pane.body.children
      .filter((node) => node.textContent)
      .map((node) => /zest-info-([\w-]+)(?!.*zest-info-)/.exec(node.className))
      .map(([, name]) => name),
    [
      "copyable", // the title, then the original
      "copyable",
      "venue",
      "figures",
      "jcr",
      "authors-block",
      "affiliations-block",
      "citation-key",
      "abstract",
      "links",
      "citedby",
    ],
  );
  assert.equal(s.pane.text(".zest-info-title"), "围手术期帕博利珠单抗");
  assert.equal(
    s.pane.text(".zest-info-original"),
    "Perioperative pembrolizumab",
  );
  assert.equal(s.pane.text(".zest-info-venue-name"), `${NEJM.venue} · 2023`);
  // reading and what was kept of it are in a section of their own
  assert.equal(s.pane.find("textarea"), null);
  const reading = s.show("reading");
  assert.ok(reading.find(".zest-info-state"));
  assert.ok(reading.find("textarea"));
  assert.equal(reading.find(".zest-info-venue"), null);
});

test("a title without a translation stands alone", () => {
  const s = setup({ papers: [{ title: "A study" }] });
  assert.equal(s.pane.text(".zest-info-title"), "A study");
  assert.equal(s.pane.find(".zest-info-original"), null);
});

test("ranks come before the journal's name; the impact factor is a figure, not a label too", () => {
  const s = setup({ papers: [NEJM] });
  s.journal({ sciif: "96.2", xr: "医学1区", sciUp: "医学2区", sci: "Q1" });
  const [ranks, name] = s.pane.find(".zest-info-venue").children;
  assert.equal(ranks.className, "zest-info-ranks");
  assert.equal(ranks.children.length, 2);
  assert.match(ranks.children[0].textContent, /Q1/);
  assert.match(ranks.children[1].textContent, /1/);
  assert.doesNotMatch(ranks.textContent, /96/);
  for (const label of ranks.children) {
    assert.ok(label.classList.contains("zest-badge"));
    assert.match(label.title, /rank-(badge-tip|tip-source)/);
  }
  assert.equal(name.className.split(" ")[0], "zest-info-venue-name");
  assert.equal(s.pane.text(".zest-info-if b"), "96.2");
});

test("no more than three labels, in the reader's own order and words", () => {
  const s = setup({
    papers: [NEJM],
    prefs: {
      "rank.fields": "cscd, sci, ssci, ahci",
      "rank.map": "/^Q1$/=顶刊",
    },
  });
  s.journal({ sci: "Q1", cscd: "核心库", ssci: "Q2", ahci: "Q3" });
  const labels = s.pane.texts(".zest-info-ranks .zest-badge");
  assert.equal(labels.length, 3);
  assert.equal(labels[1], "顶刊");
});

test("three figures: impact factor, citations, place in its best field", () => {
  const s = setup({
    papers: [
      { ...NEJM, extra: "Citations: 1234 (Crossref) [2026-08-18]" },
      { ...NEJM, extra: "" },
    ],
  });
  s.journal({ sciif: "96.2" }, { jcr: JCR });
  const figure = (name) => s.pane.find(`.zest-info-${name}`);
  assert.equal(figure("if").querySelector("b").textContent, "96.2");
  assert.equal(figure("cited").querySelector("b").textContent, "1,234");
  assert.equal(
    figure("cited").title,
    "citations-cell-tip[1234, Crossref, 2026-08-18]",
  );
  // 2nd of 200: the top 1 %, by the better of its two fields
  assert.equal(
    figure("top").querySelector("b").textContent,
    "info-figure-top-value[1]",
  );
  assert.equal(
    figure("top").title,
    "info-figure-top-tip[MEDICINE, 2/200, 2024]",
  );
  assert.equal(s.pane.find(".zest-info-figures .zest-link"), null);
});

test("a figure without a percentile says why in its tooltip", () => {
  const s = setup({ papers: [NEJM], prefs: { "if.field": "sciif5" } });
  s.journal({ sciif: "96.2" });
  assert.match(s.pane.find(".zest-info-if").title, /if-percentile-missing$/);
  s.journal({ sciif5: "88.1" });
  assert.match(
    s.pane.find(".zest-info-if").title,
    /if-percentile-not-applicable$/,
  );
});

test("what nobody has looked up yet can be asked for where it would stand", async () => {
  const asked = [];
  const s = setup({
    papers: [NEJM, { ...NEJM, extra: "Citations: 7" }, { venue: "", issn: "" }],
    mocks: {
      "src/cite/index.ts": (real) => ({
        ...real,
        updateCitations: async (item) => {
          asked.push(["citations", item.id]);
          return { status: "updated" };
        },
      }),
      "src/rank/index.ts": (real) => ({
        ...real,
        refreshJournal: async (item) => {
          asked.push(["journal", item.id]);
          return { values: [] };
        },
      }),
    },
  });
  const links = () => [
    ...s.pane.body.querySelectorAll(".zest-info-figures .zest-link"),
  ];
  const link = () =>
    links().find(({ textContent }) => /look-up/.test(textContent)) ?? null;
  // the tables come first: one press for every journal
  assert.deepEqual(
    links().map(({ textContent }) => textContent),
    ["info-get-tables", "info-look-up-both"],
  );
  assert.equal(link().title, "rank-offline-tip");
  link().click();
  await s.pass();
  const [first, second, third] = s.library;
  assert.deepEqual(asked.splice(0), [
    ["citations", first.id],
    ["journal", first.id],
  ]);
  s.pane.to(second);
  assert.equal(link().textContent, "info-look-up-journal");
  link().click();
  await s.pass();
  assert.deepEqual(
    asked.splice(0),
    [
      ["citations", second.id],
      ["journal", second.id],
    ],
    "the count is brought up to date on the way",
  );
  s.pane.to(third);
  assert.equal(link().textContent, "info-look-up-citations");
  assert.equal(link().title, "");
  // with lookups allowed the column asks by itself: only its answer is missing
  s.setPref("rank.autoFetch", true);
  s.pane.to(second);
  assert.equal(link(), null);
  assert.equal(s.pane.text(".zest-info-if b"), "–");
  assert.equal(s.pane.find(".zest-info-if").title, "rank-empty-tip");
});

test("a read-only library keeps no count, so none is offered", () => {
  const s = setup({ papers: [{ readOnly: true }] });
  assert.equal(s.pane.find(".zest-info-figures .zest-link"), null);
  assert.equal(s.pane.text(".zest-info-cited b"), "–");
  assert.equal(s.pane.find(".zest-info-cited").title, "info-citations-none");
  assert.equal(s.pane.buttons.get("zest-refresh").hidden, true);
});

test("without a DOI the pane says what is missing and brings the reader to the field", () => {
  const s = setup({
    papers: [{ doi: "" }, { doi: "", readOnly: true }, { doi: "", book: true }],
  });
  assert.equal(s.pane.find(".zest-info-figures"), null);
  assert.match(s.pane.text(".zest-info-missing"), /^info-no-doi/);
  // as Zotero lays it out: the label carries the name of its field too
  const [, field] = ["div", "editable-text"].map((tag) => {
    const node = s.main.document.createXULElement(tag);
    node.setAttribute("fieldname", "DOI");
    s.pane.details.append(node);
    return node;
  });
  s.pane.button("info-add-doi").click();
  assert.deepEqual(s.pane.details.scrolledTo, ["info"]);
  assert.ok(s.main.document.activeElement === field);
  for (const other of s.library.slice(1)) {
    s.pane.to(other);
    assert.match(s.pane.text(".zest-info-missing"), /^info-no-doi/);
    assert.equal(s.pane.button("info-add-doi"), undefined);
  }
});

/* ------------------------------------------------------------------ */
/* looking up                                                          */

const refreshing = (answer) => ({
  "src/cite/index.ts": (real) => ({ ...real, updateCitations: answer.ask }),
});

test("bringing the numbers up to date says that it runs, and how it ended", async () => {
  for (const [status, text] of [
    ["updated", "info-citations-updated"],
    ["unchanged", "info-citations-unchanged"],
    ["no-id", "info-citations-no-id"],
    ["not-found", "info-citations-not-found"],
    ["throttled", "info-citations-throttled"],
    ["failed", "info-citations-failed"],
    ["cancelled", ""],
    [new Error("offline"), "info-citations-failed"],
  ]) {
    const answer = later();
    const s = setup({ mocks: refreshing(answer) });
    const said = () => s.pane.text(".zest-info-citation-feedback");
    assert.equal(said(), "");
    s.pane.action("refresh");
    assert.equal(said(), "info-citations-loading");
    assert.equal(s.pane.buttons.get("zest-refresh").disabled, true);
    assert.equal(s.pane.button("info-look-up-citations").disabled, true);
    s.pane.action("refresh");
    assert.equal(answer.asked.length, 1);
    assert.equal(answer.asked[0].args[1], true, "whatever the cache says");
    if (status instanceof Error) answer.asked[0].reject(status);
    else answer.asked[0].resolve({ status });
    await s.pass();
    assert.equal(said(), text);
    assert.equal(s.pane.buttons.get("zest-refresh").disabled, false);
  }
});

test("a late answer about citations isn't shown on the next paper", async () => {
  const answer = later();
  const s = setup({ papers: [{}, {}], mocks: refreshing(answer) });
  s.pane.action("refresh");
  s.pane.to(s.library[1]);
  answer.asked[0].resolve({ status: "failed" });
  await s.pass();
  assert.equal(s.pane.text(".zest-info-citation-feedback"), "");
  assert.equal(s.pane.buttons.get("zest-refresh").disabled, false);
});

/* ------------------------------------------------------------------ */
/* folds                                                               */

test("the journal's fields start folded; how the reader leaves them holds for every paper", () => {
  const s = setup({
    papers: [NEJM, NEJM, NEJM].map((venue) => ({
      ...venue,
      abstract: "An abstract",
    })),
  });
  s.journal({ sciif: "96.2" }, { jcr: JCR });
  const fold = (name) => s.pane.find(`.zest-info-${name}`);
  assert.equal(fold("jcr").open, false);
  assert.equal(
    fold("jcr").querySelector("summary").textContent,
    "info-jcr-heading[2024, 2]",
  );
  assert.equal(s.pane.all(".zest-info-jcr-category").length, 2);
  fold("jcr").querySelector("summary").click();
  fold("abstract").querySelector("summary").click();
  s.refreshInfoSections(s.library[0].id);
  assert.equal(fold("jcr").open, true);
  assert.equal(fold("abstract").open, false);
  s.pane.to(s.library[1]);
  assert.equal(fold("jcr").open, true);
  assert.equal(fold("abstract").open, true, "the abstract starts afresh");
  fold("jcr").querySelector("summary").click();
  s.pane.to(s.library[2]);
  assert.equal(fold("jcr").open, false);
});

test("a fold of a pane that has been drawn again, or of another pane, changes nothing here", () => {
  const s = setup({ papers: [NEJM, NEJM] });
  s.journal({ sciif: "96.2" }, { jcr: JCR });
  const old = s.pane.find(".zest-info-jcr");
  old.querySelector("summary").click();
  s.refreshInfoSections(s.library[0].id);
  old.open = false;
  old.dispatch("toggle");
  const other = s.show("info", s.library[1]);
  assert.equal(other.find(".zest-info-jcr").open, false);
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.pane.find(".zest-info-jcr").open, true);
});

/* ------------------------------------------------------------------ */
/* the ways out                                                        */

test("every place to open the paper is a button in one group", () => {
  const s = setup({ papers: [{ title: "A study" }] });
  const group = s.pane.find(".zest-info-links");
  assert.equal(group.getAttribute("role"), "group");
  assert.equal(group.getAttribute("aria-label"), "info-open");
  assert.ok(
    group.children.every(
      (node) => node.localName === "button" && node.type === "button",
    ),
  );
  s.pane.button("Semantic Scholar").click();
  assert.deepEqual(s.did.launched, [
    "https://www.semanticscholar.org/search?q=10.1000%2F1",
  ]);
});

/* ------------------------------------------------------------------ */
/* citation key                                                        */

const keyOf = (s) => s.pane.text(".zest-info-citation-key-value");
const copyKey = (s) => s.pane.find(".zest-info-citation-key .zest-btn").click();
function withKey(fields = {}, more = {}) {
  const s = setup(more);
  Object.assign(s.library[0].fields, fields);
  s.refreshInfoSections();
  return s;
}

test("a paper without a citation key has no row for one", () => {
  for (const fields of [{}, { citationKey: " ", extra: "Citation Key: " }]) {
    const s = withKey(fields);
    assert.equal(s.pane.find(".zest-info-citation-key"), null);
    assert.ok(s.library[0].key, "Zotero's own key is something else");
  }
});

test("the native key or one kept in Extra is shown, and copied without anything added", () => {
  const strange = `Wang2025_${"NSCLC_".repeat(80)}<img src=x onerror="bad()">`;
  for (const [fields, key] of [
    [
      { citationKey: "Wang2025NSCLC", extra: "Citation Key: Old2020" },
      "Wang2025NSCLC",
    ],
    [
      { extra: "Author note\r\ncItAtIoN kEy: Wang2025NSCLC\r\nKeep: yes" },
      "Wang2025NSCLC",
    ],
    [{ citationKey: strange }, strange],
  ]) {
    const s = withKey(fields);
    assert.equal(keyOf(s), key);
    assert.equal(s.pane.find("img"), null);
    const button = s.pane.find(".zest-info-citation-key .zest-btn");
    assert.equal(button.getAttribute("aria-label"), "info-citation-key-copy");
    copyKey(s);
    assert.deepEqual(s.did.copied, [key]);
    const said = s.pane.find(".zest-info-citation-key-message");
    assert.equal(said.textContent, "info-citation-key-copied");
    assert.equal(said.getAttribute("role"), "status");
    assert.deepEqual(s.did.saved, []);
  }
});

test("a key can be copied from a library that can't be changed", () => {
  for (const more of [
    { papers: [{ readOnly: true }] },
    { show: { editable: false } },
  ]) {
    const s = withKey({ citationKey: "ReadOnly2025" }, more);
    copyKey(s);
    assert.deepEqual(s.did.copied, ["ReadOnly2025"]);
  }
});

test("a key changed a moment ago is the one that is copied, and a removed one isn't", () => {
  const s = withKey({ citationKey: "Before2024" });
  s.library[0].fields.citationKey = "After2025";
  copyKey(s);
  assert.deepEqual(s.did.copied.splice(0), ["After2025"]);
  assert.equal(keyOf(s), "After2025");
  s.library[0].fields.citationKey = "";
  copyKey(s);
  assert.deepEqual(s.did.copied, []);
  assert.equal(s.pane.find(".zest-info-citation-key"), null);
});

test("a key saved in Zotero shows at once, in the panes that show the paper", async () => {
  const s = withKey({ citationKey: "Before2024" }, { papers: [{}, {}] });
  const other = s.show("info", s.library[1]);
  const old = s.pane.find(".zest-info-citation-key .zest-btn");
  const { repaints } = s.pane;
  s.library[0].fields.citationKey = "After2025";
  await s.notify("modify", "item", [s.library[0].id, `${s.library[0].id}`]);
  assert.equal(s.pane.repaints, repaints + 1, "named twice, drawn once");
  assert.equal(other.repaints, 0);
  assert.equal(keyOf(s), "After2025");
  old.click();
  assert.deepEqual(s.did.copied, []);
  await s.notify("refresh", "item", s.library[0].id);
  await s.notify("modify", "collection", s.library[0].id);
  await s.notify("modify", "item", 999);
  assert.equal(s.pane.repaints, repaints + 1);
});

test("a watcher from before a re-registration stays silent", async () => {
  const s = setup();
  const watching = () =>
    [...s.observers.entries()].filter(([id]) => /info-section/.test(id));
  const [[, { observer }]] = watching();
  s.register();
  assert.equal(watching().length, 1);
  s.unregisterPanes();
  assert.equal(watching().length, 0);
  s.register();
  const next = s.show("info");
  observer.notify("modify", "item", [s.library[0].id]);
  assert.equal(next.repaints, 0);
  await s.notify("modify", "item", s.library[0].id);
  assert.equal(next.repaints, 1);
});

test("Better BibTeX's key is read, never made", () => {
  const calls = [];
  const records = new Map();
  const s = setup({ papers: [{ readOnly: true }, {}] });
  s.Zotero.BetterBibTeX = {
    KeyManager: {
      get: (id) => (calls.push(id), records.get(id)),
      fill: () => calls.push("fill"),
      update: () => calls.push("update"),
    },
  };
  const [first, second] = s.library;
  s.refreshInfoSections();
  assert.equal(s.pane.find(".zest-info-citation-key"), null, "not ready yet");
  records.set(first.id, { itemID: first.id, citationKey: "BBT2026_NSCLC" });
  records.set(second.id, { itemID: second.id, citationKey: "Second2026" });
  s.refreshInfoSections(first.id);
  assert.equal(keyOf(s), "BBT2026_NSCLC");
  const old = s.pane.find(".zest-info-citation-key .zest-btn");
  copyKey(s);
  assert.deepEqual(s.did.copied.splice(0), ["BBT2026_NSCLC"]);
  s.pane.to(second);
  old.click();
  assert.deepEqual(s.did.copied, []);
  copyKey(s);
  assert.deepEqual(s.did.copied, ["Second2026"]);
  assert.ok(calls.every(Number.isInteger));
  assert.deepEqual(s.did.saved, []);
});

test("a pane that was closed, taken down, hidden or moved on copies no old key", () => {
  for (const close of [
    (s) => s.pane.close(),
    (s) => s.unregisterPanes(),
    (s) => s.pane.body.remove(),
    (s) => s.pane.hide(),
    (s) => s.setPref("info.enable", false),
    (s) => {
      // Zotero has told of the next paper but not drawn it yet
      s.pane.props.item = s.library[1];
      s.pane.section.onItemChange(s.pane.props);
    },
  ]) {
    const s = withKey({ citationKey: "Stale2025" }, { papers: [{}, {}] });
    close(s);
    copyKey(s);
    assert.deepEqual(s.did.copied, []);
  }
});

test("a clipboard that fails is said, and nothing is thrown", () => {
  for (const [broken, logged] of [
    [undefined, 0],
    [
      () => {
        throw new Error("Clipboard unavailable");
      },
      1,
    ],
  ]) {
    const s = withKey({ citationKey: "Wang2025NSCLC" });
    s.Zotero.Utilities.Internal.copyTextToClipboard = broken;
    copyKey(s);
    assert.equal(
      s.pane.text(".zest-info-citation-key-message"),
      "info-citation-key-copy-failed",
    );
    assert.equal(s.did.logged.length, logged);
  }
});

/* ------------------------------------------------------------------ */
/* copying text                                                        */

test("what is text can be copied, what is edited keeps the menus of its own", () => {
  const s = setup({
    papers: [
      {
        title: "Selectable title",
        ...NEJM,
        author: ["Researcher1, A", "Researcher2, A"],
        abstract: "Background: A readable abstract.",
      },
    ],
  });
  s.journal({ sci: "Q1", sciif: "96.2" });
  for (const name of [
    ".zest-info-title",
    ".zest-info-venue-name",
    ".zest-info-ranks .zest-badge",
    ".zest-info-figure b",
    ".zest-info-author",
    ".zest-info-author-role",
    ".zest-info-abstract-text",
  ])
    assert.ok(s.pane.find(`${name}.zest-info-copyable`), name);
  const reading = s.show("reading");
  for (const name of [
    ".zest-info-input",
    ".zest-info-status",
    ".zest-info-star",
  ]) {
    assert.ok(reading.find(name), name);
    assert.equal(reading.find(`${name}.zest-info-copyable`), null, name);
  }
});

test("a pane copies for as long as what it shows is there, and once", () => {
  const s = setup({ papers: [{ title: "One" }, { title: "Two" }] });
  const copy = (pane) => {
    const title = pane.find(".zest-info-title");
    title.dispatch("contextmenu", { screenX: 1, screenY: 1 });
    const menus = s.main.document.querySelectorAll(".zest-info-copy-menu");
    assert.ok(menus.length <= 1);
    menus[0]?.choose("info-copy-field.label");
    return s.did.copied.splice(0);
  };
  assert.deepEqual(copy(s.pane), ["One"]);
  s.refreshInfoSections();
  assert.deepEqual(copy(s.pane), ["One"], "no handler is left from before");
  s.pane.to(s.library[1]);
  assert.deepEqual(copy(s.pane), ["Two"]);
  const other = s.show("info", s.library[0]);
  assert.deepEqual(copy(other), ["One"]);
  s.pane.section.onDestroy(s.pane.props);
  assert.deepEqual(copy(s.pane), []);
  assert.deepEqual(copy(other), ["One"]);
  s.unregisterPanes();
  assert.deepEqual(copy(other), []);
});

/* ------------------------------------------------------------------ */
/* how later papers cite it                                            */

const citing = (answer) => ({
  "src/cite/contexts.ts": { citationContexts: answer },
});
const SENTENCES = Array.from({ length: 7 }, (_, i) => ({
  text: `<b>Sentence ${i}</b>`,
  title: `Paper ${i}`,
  authors: "Li et al.",
  year: 2024,
  url: i ? `https://www.semanticscholar.org/paper/${i}` : "",
}));

test("the sentences later papers cite it in are asked for on a click and shown as text", async () => {
  const asked = [];
  const s = setup({
    mocks: citing(async (item) => {
      asked.push(item.id);
      return {
        kind: "ok",
        value: { papers: 40, more: false, contexts: SENTENCES },
      };
    }),
  });
  await s.pass(60_000);
  assert.deepEqual(asked, []);
  s.pane.button("citedby-ask").click();
  await s.pass();
  assert.deepEqual(asked, [s.library[0].id]);
  const sentences = () => s.pane.texts(".zest-info-citedby-text");
  assert.equal(sentences().length, 5);
  assert.equal(sentences()[0], "<b>Sentence 0</b>");
  assert.match(s.pane.text(".zest-info-citedby"), /citedby-count\[7, 40\]/);
  s.pane.button("citedby-all").click();
  assert.equal(sentences().length, 7);
  s.pane.button("citedby-fewer").click();
  assert.equal(sentences().length, 5);
  const sources = s.pane.all(".zest-info-citedby-source");
  assert.equal(sources[0].localName, "span", "nowhere to go");
  assert.equal(sources[1].textContent, "Li et al. · 2024 · Paper 1");
  sources[1].click();
  assert.deepEqual(s.did.launched, ["https://www.semanticscholar.org/paper/1"]);
  assert.deepEqual(s.did.saved, []);
});

test("why there are no sentences is said, and a failure can be tried again", async () => {
  for (const [answer, text] of [
    [
      { kind: "ok", value: { papers: 3, more: false, contexts: [] } },
      "citedby-none",
    ],
    [{ kind: "not-found" }, "citedby-not-found"],
    [{ kind: "throttled" }, "citedby-throttled"],
    [{ kind: "unreachable" }, "citedby-failed"],
  ]) {
    const s = setup({ mocks: citing(async () => answer) });
    s.pane.button("citedby-ask").click();
    await s.pass();
    assert.match(s.pane.text(".zest-info-citedby"), new RegExp(text));
    assert.equal(!!s.pane.button("citedby-ask"), answer.kind !== "ok");
  }
});

test("slow sentences never land on the next paper", async () => {
  const answer = later();
  const s = setup({ papers: [{}, {}], mocks: citing(answer.ask) });
  s.pane.button("citedby-ask").click();
  assert.equal(s.pane.button("citedby-loading").disabled, true);
  s.pane.to(s.library[1]);
  answer.asked[0].resolve({
    kind: "ok",
    value: { papers: 1, more: false, contexts: SENTENCES },
  });
  await s.pass();
  assert.equal(s.pane.button("citedby-ask").disabled, false);
  assert.equal(s.pane.find(".zest-info-citedby-text"), null);
});

/* ------------------------------------------------------------------ */
/* the section itself                                                  */

test("turning the section off and on again brings it back without another selection", () => {
  const s = setup();
  s.setPref("info.enable", false);
  s.refreshInfoSections();
  assert.equal(s.pane.body.getClientRects().length, 0);
  s.setPref("info.enable", true);
  s.refreshInfoSections();
  assert.equal(s.pane.body.getClientRects().length, 1);
  assert.ok(s.pane.find(".zest-info-title"));
});

test("notes, files and several papers at once hide it, and the next paper shows it", () => {
  const s = setup();
  const [file] = s.library[0].getAttachments().map((id) => s.items.get(id));
  for (const other of [file, undefined]) {
    s.pane.to(other);
    assert.equal(s.pane.body.getClientRects().length, 0);
    s.pane.to(s.library[0]);
    assert.equal(s.pane.body.getClientRects().length, 1);
    assert.ok(s.pane.find(".zest-info-title"));
  }
  assert.deepEqual(s.did.logged, []);
});

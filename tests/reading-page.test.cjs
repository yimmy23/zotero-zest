const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

/* 在读: what is on the desk, and the way back into each of it. */

const NOW = "2026-09-09T12:00:00"; // a Wednesday
const at = (day, hour = "10") =>
  new Date(`2026-${day}T${hour}:00:00`).getTime();
const status = (name, day) =>
  `Read_Status: ${name}\nRead_Status_Date: 2026-${day}T10:00:00.000Z`;

const PAPERS = [
  {
    title: "Alpha",
    author: "Ames, Ada",
    year: 2018,
    collections: [11],
    // four of ten pages, 40 minutes, most of them today
    reading: {
      seconds: [600, 600, 600, 600],
      pages: 10,
      days: { "2026-09-07": 600, "2026-09-09": 1800 },
      last: at("09-09"),
    },
    marks: [{ text: "one" }, { text: "two" }],
    extra: "rate: 5",
  },
  {
    title: "Beta",
    author: "Boone",
    collections: [11],
    reading: {
      seconds: [60],
      pages: 12,
      days: { "2026-09-08": 60 },
      last: at("09-08"),
    },
    extra: "Remark: blocks the late signal",
  },
  {
    title: "Gamma",
    author: "Cole",
    year: 2021,
    extra: `${status("Read", "09-02")}\nrate: 3`,
  },
  { title: "On the pile", extra: status("To Read", "09-01") },
  { title: "Never touched", collections: [12] },
];

function setup({ papers = PAPERS, ...options } = {}) {
  const app = workbench({
    at: NOW,
    papers,
    collections: [
      { id: 11, name: "Immunotherapy" },
      { id: 12, name: "Later" },
    ],
    ...options,
  });
  const rows = () => app.all(".zest-table-row");
  const row = (title) =>
    rows().find((node) => node.children[1].textContent === title);
  const button = (label) =>
    app
      .all("button")
      .find(
        (node) =>
          node.isConnected &&
          (node.textContent === label ||
            node.getAttribute("aria-label") === label),
      );
  return {
    ...app,
    row,
    button,
    rows: () => rows().map((node) => node.children[1].textContent),
    cells: (title) =>
      row(title)
        .children.slice(1)
        .map((node) => node.textContent),
    chosen: () =>
      rows()
        .filter((node) => node.getAttribute("aria-selected") === "true")
        .map((node) => node.children[1].textContent)
        .join(),
    choose: (title) => app.click(row(title)),
    titles: (label) => button(label).title,
    popup: () => app.find("popupset").lastChild,
    said: () => app.texts(".zest-notice-text"),
    strip: () => app.texts(".zest-strip > span"),
    explained: () => {
      const node = app.find(".zest-page-empty");
      return node.hidden ? "" : node.textContent;
    },
    paperOf: (title) =>
      app.library.find((item) => item.getField("title") === title),
    scope: (name) =>
      app.bench().document.querySelector(`[data-scope="${name}"]`).click(),
    show: async (kind = "library") => {
      await app.open("reading", kind);
      // the marks of the papers are read after the list is there
      await app.pass(1000);
    },
  };
}

test("papers in progress come first, newest on top, those read below; the rest isn't here", async () => {
  const t = setup();
  await t.show();
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma"]);
  assert.deepEqual(t.texts(".zest-table-group"), ["reading-finished1"]);
  assert.equal(
    t.find(".zest-page-scope").textContent,
    "workbench-about[My Library, 2]",
  );
  assert.deepEqual(t.cells("Alpha"), [
    "Alpha",
    "Ames 2018",
    "",
    "4/10",
    "stats-minutes[40]",
    "2",
    "★★★★★",
    "day-today",
  ]);
  assert.deepEqual(t.cells("Beta"), [
    "Beta",
    "Boone 2020",
    "",
    "1/12",
    "stats-minutes[1]",
    "",
    "★★★★★",
    "day-yesterday",
  ]);
  // nothing measured: no page count and no time, but the day it was marked
  assert.deepEqual(t.cells("Gamma").slice(2), [
    "",
    "",
    "",
    "",
    "★★★★★",
    "09-02",
  ]);
  // beside it the sections of the item pane; the toolbar has their buttons
  assert.equal(t.all(".zest-inspector-section").length, 3);
  assert.equal(t.all(".zest-inspector-bare").length, 1);
  const heat = (title) => t.row(title).querySelector(".zest-heatmap");
  assert.ok(heat("Alpha"));
  assert.equal(heat("Gamma"), null);
});

test("the numbers above are about all reading, and lead to the statistics", async () => {
  const t = setup();
  await t.show();
  const strip = [
    "reading-strip-today[stats-minutes[30]]",
    "reading-strip-week[stats-minutes[41]]",
    "reading-strip-month[1]",
  ];
  assert.deepEqual(t.strip(), strip);
  assert.deepEqual(t.texts(".zest-strip b"), [
    "stats-minutes[30]",
    "stats-minutes[41]",
    "1",
  ]);
  const bars = t.all(".zest-strip-days i");
  assert.equal(bars.length, 30);
  assert.deepEqual(
    bars.slice(-4).map((bar) => bar.style.getPropertyValue("--zest-bar")),
    ["", "33%", "8%", "100%"],
    "a minute can still be seen",
  );
  assert.equal(bars.at(-1).title, "2026-09-09 · stats-minutes[30]");
  assert.equal(bars.at(-4).title, "2026-09-06 · stats-nothing");

  // another scope is another list, not other goals
  t.scope("collection-12");
  await t.pass(1000);
  assert.deepEqual(t.strip(), strip);
  t.find(".zest-strip-days").click();
  await t.pass(500);
  assert.ok(t.page().querySelector(".zest-page-stats"));
});

test("each heading sorts by what its column says", async () => {
  const of = (pages, seen, day) => ({
    seconds: Array(seen).fill(60),
    pages,
    days: {},
    last: at(day),
  });
  const t = setup({
    papers: [
      { title: "Half", author: "Zhu", reading: of(4, 2, "09-01") },
      {
        title: "A tenth",
        author: "Abel",
        reading: of(50, 5, "09-02"),
        extra: "rate: 2",
        marks: [{ text: "one" }],
      },
      {
        title: "Marked by hand",
        author: "Moe",
        extra: status("Read", "09-03"),
      },
      { title: "Also by hand", author: "Lee", extra: status("Read", "09-04") },
    ],
    prefs: { "statusAuto.readThreshold": 100 },
  });
  await t.show();
  const by = async (name) => {
    await t.click(t.button(`workbench-col-${name}`));
    return t.rows().slice(0, 2);
  };
  assert.deepEqual(t.rows().slice(0, 2), ["A tenth", "Half"], "read last");
  assert.deepEqual(await by("pages"), ["Half", "A tenth"], "the share seen");
  assert.deepEqual(await by("time"), ["A tenth", "Half"]);
  assert.deepEqual(await by("title"), ["A tenth", "Half"]);
  assert.deepEqual(await by("title"), ["Half", "A tenth"]);
  assert.deepEqual(await by("author"), ["A tenth", "Half"]);
  assert.deepEqual(await by("last"), ["A tenth", "Half"]);
  assert.deepEqual(await by("last"), ["Half", "A tenth"]);
  assert.deepEqual(await by("marks"), ["A tenth", "Half"]);
  assert.deepEqual(t.rows().slice(2), ["Also by hand", "Marked by hand"]);
});

test("a paper goes on where it was left; one without a file says so", async () => {
  const t = setup({
    papers: [
      ...PAPERS.slice(0, 2),
      { title: "On paper", file: false, extra: status("In Progress", "09-01") },
    ],
  });
  await t.show();
  assert.equal(t.chosen(), "Alpha");
  await t.click(t.button("workbench-reading-continue"));
  const [file] = t.paperOf("Alpha").getAttachments();
  assert.equal(t.did.opened.at(-1)[0], file);
  // Enter and a double click do the same
  await t.choose("Beta");
  await t.press("Enter", t.row("Beta"));
  assert.equal(t.did.opened.at(-1)[0], t.paperOf("Beta").getAttachments()[0]);
  t.row("Alpha").children[1].dispatch("dblclick");
  await t.pass(100);
  assert.equal(t.did.opened.at(-1)[0], file);
  assert.equal(t.did.opened.length, 3);

  await t.choose("On paper");
  assert.equal(t.button("workbench-reading-continue").disabled, true);
  await t.press("Enter", t.row("On paper"));
  assert.deepEqual(t.said(), ["reading-no-file"]);
  assert.equal(t.did.opened.length, 3);
});

test("D marks the paper as read: it moves down, and only its own lines are written", async () => {
  const t = setup();
  await t.show();
  await t.choose("Beta");
  assert.equal(
    t.titles("workbench-finish"),
    "workbench-finish (D)",
    "the button names the key",
  );
  await t.press("d", t.row("Beta"));
  await t.pass(500);
  const extra = t.paperOf("Beta").getField("extra");
  assert.match(
    extra,
    /^Remark: blocks the late signal\nRead_Status: Read\nRead_Status_Date: 2026-09-09T/,
  );
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma"]);
  assert.deepEqual(t.texts(".zest-table-group"), ["reading-finished2"]);
  assert.equal(
    t.find(".zest-page-scope").textContent,
    "workbench-about[My Library, 1]",
  );
  assert.equal(t.chosen(), "Beta", "the reader stays with the paper");
  assert.ok(t.page().activeElement === t.row("Beta"));
  assert.equal(t.strip()[2], "reading-strip-month[2]");
  // it can't be finished twice
  assert.equal(t.button("workbench-finish").disabled, true);
  const saves = t.did.saved.length;
  await t.press("d", t.row("Beta"));
  assert.equal(t.did.saved.length, saves);
});

test("L shows the paper in the library, N opens its notes; a paper that is read-only keeps its own", async () => {
  const t = setup({
    papers: [...PAPERS.slice(0, 1), { ...PAPERS[1], readOnly: true }],
  });
  await t.show();
  await t.press("l", t.row("Alpha"));
  assert.deepEqual(t.main.ZoteroPane.getSelectedItems(true).map(Number), [
    t.paperOf("Alpha").id,
  ]);
  const field = () => t.find(".zest-inspector .zest-info-notes.open textarea");
  // with a modifier it is another command, in a field it is a letter
  await t.press("n", t.row("Alpha"), { altKey: true });
  const search = t.find(".zest-page-search input");
  search.focus();
  await t.press("n", search);
  assert.equal(field(), null);
  await t.press("n", t.row("Alpha"));
  assert.ok(field(), "the notes are written beside the list");
  assert.ok(field() === t.page().activeElement);
  // back in the list, the same key goes on writing
  await t.press("n", t.row("Alpha"));
  t.row("Alpha").focus();
  assert.ok(field() !== t.page().activeElement);
  await t.press("n", t.row("Alpha"));
  assert.ok(field() === t.page().activeElement);

  await t.choose("Beta");
  assert.equal(t.button("workbench-note").disabled, true);
  assert.equal(t.button("workbench-finish").disabled, true);
  await t.press("n", t.row("Beta"));
  assert.equal(field(), null);

  t.main.ZoteroPane.selectItem = async () => false;
  await t.press("l", t.row("Alpha"));
  assert.deepEqual(t.said(), ["reading-not-shown"]);
});

test("a key pressed in the page counts once, though Gecko tells the window around it too", async () => {
  const t = setup();
  await t.show();
  const shown = [];
  t.main.ZoteroPane.selectItem = async (id) => shown.push(id);
  // whether or not its default can be prevented
  await t.press("l", t.row("Alpha"), { cancelable: false });
  assert.deepEqual(shown, [t.paperOf("Alpha").id]);
});

test("the search finds words in either title, the author, the year and the finding", async () => {
  const t = setup({
    papers: [
      { ...PAPERS[0], extra: "titleTranslation: 甲的研究" },
      ...PAPERS.slice(1),
    ],
  });
  await t.show();
  const search = t.find(".zest-page-search input");
  const type = async (text) => {
    search.enter(text);
    await t.pass(200);
  };
  for (const [text, found] of [
    ["甲的", ["Alpha"]],
    ["alp", ["Alpha"]],
    ["LATE signal", ["Beta"]],
    ["2021 cole", ["Gamma"]],
    ["2020", ["Beta"]],
  ]) {
    await type(text);
    assert.deepEqual(t.rows(), found, text);
  }
  await type("cole 2018");
  assert.deepEqual(t.rows(), []);
  assert.match(t.explained(), /^workbench-no-match/);
  await t.click(t.button("workbench-filter-clear"));
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma"]);
  assert.equal(search.value, "");
  assert.equal(t.explained(), "");
});

test("the funnel narrows the list; Escape opens it again, and only then closes the window", async () => {
  const t = setup();
  await t.show();
  const funnel = () => t.button("workbench-filter");
  const pick = async (label) => {
    await t.click(funnel());
    t.popup().choose(label);
    await t.pass(200);
  };
  assert.equal(funnel().getAttribute("aria-pressed"), "false");
  await pick("reading-filter-unkept");
  assert.deepEqual(t.rows(), ["Alpha", "Gamma"], "Beta has a finding");
  assert.equal(funnel().getAttribute("aria-pressed"), "true");
  await pick("reading-filter-marked");
  assert.deepEqual(t.rows(), ["Alpha"], "both hold");
  await pick("reading-filter-unkept");
  await pick("reading-filter-marked");
  await pick("reading-filter-rated");
  assert.deepEqual(t.rows(), ["Alpha"]);
  const search = t.find(".zest-page-search input");
  search.enter("alpha");
  await t.pass(200);
  await t.press("Escape", t.row("Alpha"));
  assert.equal(search.value, "", "the words first");
  assert.equal(funnel().getAttribute("aria-pressed"), "true");
  await t.press("Escape", t.row("Alpha"));
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma"]);
  assert.equal(funnel().getAttribute("aria-pressed"), "false");
  assert.equal(t.bench().closed, false);
  await t.press("Escape", t.row("Alpha"));
  assert.equal(t.bench().closed, true);
});

test("status and stars are set in the row that is chosen, never by the click that chooses it", async () => {
  const t = setup();
  await t.show();
  const star = (title, n) => t.row(title).querySelector(`[data-star="${n}"]`);
  const lit = (title) => t.row(title).querySelectorAll("[data-star].on").length;
  assert.equal(lit("Alpha"), 5);
  await t.click(star("Beta", 4));
  assert.equal(t.chosen(), "Beta");
  assert.equal(lit("Beta"), 0, "this click has chosen the paper");
  await t.click(star("Beta", 4));
  assert.equal(lit("Beta"), 4);
  assert.match(t.paperOf("Beta").getField("extra"), /^rate: 4$/m);
  await t.click(star("Beta", 4));
  assert.equal(lit("Beta"), 0, "the same star again takes it away");

  const dot = (title) => t.row(title).querySelector(".zest-cell-status");
  await t.click(dot("Alpha"));
  assert.equal(t.chosen(), "Alpha");
  assert.equal(t.find("popupset")?.lastChild ?? null, null);
  await t.click(dot("Alpha"));
  t.popup().choose("status-not-reading");
  await t.pass(500);
  assert.deepEqual(t.rows(), ["Beta", "Gamma"], "it has left the desk");
});

test("a right click has the menu the paper has in the library", async () => {
  const t = setup();
  await t.show();
  const event = t
    .row("Beta")
    .dispatch("contextmenu", { button: 2, screenX: 5, screenY: 6 });
  assert.equal(event.defaultPrevented, true);
  assert.equal(t.chosen(), "Beta");
  const labels = t
    .popup()
    .children.map((node) => node.getAttribute("label"))
    .filter(Boolean);
  assert.ok(labels.includes("menu-notes.label"), labels.join());
  // a step aside, so that the button's release doesn't choose the first line
  assert.deepEqual([t.popup().openedAt.x, t.popup().openedAt.y], [6, 7]);
  t.popup().choose("menu-notes.label");
  await t.pass(300);
  assert.ok(
    t.find(".zest-inspector textarea"),
    "written here, not in a window",
  );
});

test("what changes in the library changes here, without reading everything again", async () => {
  const t = setup();
  const { startAnnotationWatch } = t.harness.load("src/annots/density.ts");
  startAnnotationWatch(() => {});
  await t.show();
  let read = 0;
  const { getAll } = t.Zotero.Items;
  t.Zotero.Items.getAll = (...args) => (read++, getAll(...args));

  const waiting = t.paperOf("On the pile");
  waiting.setField(
    "extra",
    status("In Progress", "09-09").replace("T10:", "T11:"),
  );
  await waiting.saveTx();
  await t.pass(400);
  assert.deepEqual(t.rows(), ["On the pile", "Alpha", "Beta", "Gamma"]);
  assert.equal(t.chosen(), "Alpha", "the reader's paper stays theirs");

  // a mark made in the file is counted
  const [file] = t.paperOf("Beta").getAttachments();
  const mark = t.addMark(t.items.get(file), { text: "new" });
  await t.notify("add", "item", [mark.id]);
  await t.pass(2500);
  assert.equal(t.cells("Beta")[5], "1");

  await t.Zotero.Items.trashTx([t.paperOf("Alpha").id]);
  await t.pass(1500);
  assert.deepEqual(t.rows(), ["On the pile", "Beta", "Gamma"]);
  assert.equal(t.chosen(), "On the pile");

  // a paper that isn't on the desk leaves the list alone
  const { writes } = t.page();
  const other = t.paperOf("Never touched");
  other.setField("title", "Still not");
  await other.saveTx();
  await t.pass(1500);
  assert.equal(t.page().writes, writes);
  assert.equal(read, 0);
});

test("the day it is told from is today's, also after midnight", async () => {
  const t = setup();
  await t.show();
  t.tabTo("synthesis");
  await t.pass(13 * 3600 * 1000);
  t.tabTo("reading");
  await t.pass(1000);
  assert.equal(t.cells("Alpha").at(-1), "day-yesterday");
  assert.equal(t.strip()[0], "reading-strip-today[stats-zero-time]");
  // coming back to the window is coming back to the page
  await t.pass(24 * 3600 * 1000);
  t.bench().dispatch("activate");
  await t.pass(1000);
  assert.equal(t.cells("Alpha").at(-1), "09-09");
});

test("a paper finished elsewhere counts above the list as soon as one looks", async () => {
  const t = setup();
  await t.show();
  t.scope("collection-12");
  await t.pass(1000);
  assert.equal(t.strip()[2], "reading-strip-month[1]");
  const beta = t.paperOf("Beta");
  beta.setField("extra", status("Read", "09-09"));
  await beta.saveTx();
  await t.pass(400);
  t.bench().dispatch("activate");
  await t.pass(400);
  assert.equal(t.strip()[2], "reading-strip-month[2]");
});

test("time read meanwhile is there on return, and not before", async () => {
  const t = setup();
  await t.show();
  const { readingStore } = t.harness.load("src/reading/store.ts");
  const beta = t.paperOf("Beta");
  const [file] = beta.getAttachments();
  const { writes } = t.page();
  readingStore.addSample(1, beta.key, t.items.get(file).key, 1, 540, 12);
  await t.pass(3000);
  assert.equal(t.page().writes, writes, "a sample comes every few seconds");
  t.bench().dispatch("activate");
  await t.pass(1000);
  assert.deepEqual(t.rows(), ["Beta", "Alpha", "Gamma"]);
  assert.deepEqual(t.cells("Beta").slice(3, 5), ["2/12", "stats-minutes[10]"]);
  assert.equal(t.strip()[0], "reading-strip-today[stats-minutes[39]]");
});

test("the paper chosen on one page is the one the next page stands at", async () => {
  const t = setup({
    papers: [
      PAPERS[0],
      { ...PAPERS[1], marks: [{ text: "three" }, { text: "four" }] },
    ],
  });
  await t.show();
  await t.choose("Beta");
  t.tabTo("synthesis");
  await t.pass(1000);
  await t.click('button[data-value="marks"]');
  const passage = () =>
    t.all(".zest-evidence .zest-passage").find((node) => node.tabIndex === 0);
  assert.match(passage().textContent, /three/, "Beta's first passage");
  passage().focus();
  await t.press("ArrowUp");
  assert.match(passage().textContent, /two/, "the last one of Alpha");
  t.tabTo("reading");
  await t.pass(1000);
  assert.equal(t.chosen(), "Alpha");
});

test("behind another page it does nothing, and is right again when it comes back", async () => {
  const t = setup();
  await t.show();
  const { writes } = t.page("reading");
  t.tabTo("synthesis");
  await t.pass(1000);
  const gamma = t.paperOf("Gamma");
  gamma.setField("title", "Gamma, corrected");
  await gamma.saveTx();
  await t.pass(2000);
  assert.equal(t.page("reading").writes, writes);
  t.tabTo("reading");
  await t.pass(1000);
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma, corrected"]);
});

test("an empty desk says what puts a paper on it; an empty collection leads back", async () => {
  const bare = setup({ papers: PAPERS.slice(3) });
  await bare.show();
  assert.equal(
    bare.explained(),
    "workbench-reading-emptyworkbench-reading-empty-how",
  );
  assert.equal(bare.find(".zest-table").hidden, true);
  assert.equal(bare.button("workbench-reading-continue").disabled, true);
  assert.equal(bare.button("workbench-reveal").disabled, true);

  const t = setup();
  await t.show();
  t.scope("collection-12");
  await t.pass(1000);
  assert.match(t.explained(), /^reading-none-here/);
  t.scope("library-1");
  t.scope("use-method");
  await t.pass(1000);
  assert.match(t.explained(), /^reading-none-here/, "nothing for this use");
  await t.click(t.button("workbench-whole-library"));
  await t.pass(1000);
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma"]);
});

test("a list that can't be read says so, and the second try brings it", async () => {
  const t = setup();
  const { getAll } = t.Zotero.Items;
  t.Zotero.Items.getAll = async () => {
    throw new Error("the library is busy");
  };
  await t.show();
  assert.match(t.explained(), /^workbench-load-failed/);
  assert.equal(t.find(".zest-table").hidden, true);
  t.Zotero.Items.getAll = getAll;
  await t.click(t.button("workbench-retry"));
  await t.pass(1000);
  assert.deepEqual(t.rows(), ["Alpha", "Beta", "Gamma"]);
  assert.equal(t.explained(), "");
});

test("a standing file has no notes, no status and no guide, but it opens", async () => {
  const t = setup({ papers: PAPERS.slice(0, 1) });
  const file = new t.Item("file", {
    attachmentContentType: "application/pdf",
    fields: { title: "A scan" },
    lastRead: at("09-09", "11") / 1000,
  });
  t.library.push(file);
  await t.show();
  assert.deepEqual(t.rows(), ["A scan", "Alpha"]);
  await t.choose("A scan");
  for (const label of ["workbench-note", "workbench-finish"])
    assert.equal(t.button(label).disabled, true, label);
  assert.equal(t.row("A scan").querySelector(".zest-cell-status"), null);
  assert.equal(t.row("A scan").querySelector("[data-star]"), null);
  await t.click(t.button("workbench-reading-continue"));
  assert.equal(t.did.opened.at(-1)[0], file.id);
  t.row("A scan").dispatch("contextmenu", { button: 2 });
  assert.equal(t.find("popupset")?.lastChild ?? null, null);
});

test("the guide has a button only for a reader who has turned the AI on", async () => {
  const off = setup();
  await off.show();
  assert.equal(off.button("workbench-locate").hidden, true);
  const on = setup({ prefs: { "ai.enable": true, "ai.service": "paste" } });
  await on.show();
  const guide = on.button("workbench-locate");
  assert.equal(guide.hidden, false);
  await on.click(guide);
  await on.pass(500);
  assert.ok(on.find(".zest-inspector .zest-ai"), "it asks beside the list");
});

test("of two windows each has its own workbench, which goes on without the other", async () => {
  const t = setup();
  await t.show();
  const first = t.bench();
  const { win: other } = t.openMain();
  other.openDialog = t.openDialog;
  t.openWorkbench(other, "reading", undefined, "library");
  await t.pass(1000);
  assert.ok(t.bench() !== first);
  const seen = t.main.focusCount;
  await t.click(t.button("workbench-reading-continue"));
  assert.equal(other.focusCount, 1, "it goes on in the window it came from");
  t.main.dispatch("unload");
  assert.equal(first.closed, true);
  await t.choose("Beta");
  await t.press("l", t.row("Beta"));
  assert.equal(other.focusCount, 2);
  assert.deepEqual(other.ZoteroPane.getSelectedItems(true), [
    t.paperOf("Beta").id,
  ]);
  assert.equal(t.main.focusCount, seen);
});

test("closing the window ends everything it had started", async () => {
  const t = setup();
  const before = t.observers.size;
  await t.show();
  assert.ok(t.observers.size > before);
  t.bench().close();
  await t.pass(100);
  assert.equal(t.observers.size, before);
  await t.notify("modify", "item", [t.library[0].id]);
  await t.pass(5000);
  assert.deepEqual(t.did.logged, []);
});

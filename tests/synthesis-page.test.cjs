const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

const YELLOW = "#ffd400";
const RED = "#ff6666";
const BLUE = "#2ea8e5";

const PAPERS = [
  {
    title: "Beta trial",
    author: "Boone",
    year: 2020,
    collections: [11],
    marks: [
      { text: "Survival was longer", color: YELLOW, page: 3 },
      {
        text: "Dose was reduced",
        comment: "in a third",
        color: BLUE,
        page: 7,
        tags: ["Method/Dose"],
      },
    ],
  },
  {
    title: "Alpha trial",
    author: "Ames",
    year: 2018,
    collections: [11],
    extra: "Remark: Works in non-squamous only",
    tags: ["Use/Background"],
    marks: [
      { text: "No difference at first", color: RED, page: 2 },
      { text: "Curves part after nine months", color: YELLOW, page: 4 },
      { comment: "why so late?", color: YELLOW, page: 5 },
    ],
  },
  { title: "Gamma review", author: "Cole", year: 2023, collections: [12] },
];

/** 证据综合 over a few papers, with a note editor. */
function setup({ papers = PAPERS, scope = "library-1", ...options } = {}) {
  const notes = [];
  const app = workbench({
    papers,
    collections: [
      { id: 11, name: "Immunotherapy" },
      { id: 12, name: "Reviews" },
    ],
    ...options,
  });
  app.answers.file = "/tmp/out";
  app.Zotero.EditorInstance = {
    async createNoteFromAnnotations(annotations) {
      const note = new app.Item("note", {
        libraryID: annotations[0].libraryID,
        note: `<div data-citation-items="[]"><p>quotes</p></div>`,
        addToCollection: (id) => note.collections.push(id),
        marks: annotations.map(({ id }) => id),
      });
      notes.push(note);
      app.library.push(note);
      return note;
    },
  };
  const { picksOf } = app.harness.load("src/annots/picks.ts");
  const picks = picksOf(app.main);
  const { syntheses } = app.harness.load("src/synthesis/store.ts");
  const button = (label, id) =>
    app
      .all("button", id)
      .find(
        (node) =>
          node.isConnected &&
          (node.textContent === label ||
            node.getAttribute("aria-label") === label),
      );
  const passage = (text) =>
    app
      .all(".zest-evidence .zest-passage")
      .find((node) => node.textContent.includes(text));
  const lead = (title) =>
    app
      .all(".zest-evidence-lead")
      .find((node) => node.textContent.includes(title));
  return {
    ...app,
    notes,
    picks,
    syntheses,
    button,
    passage,
    lead,
    /** paper by paper, column by column */
    table: () =>
      app
        .all(".zest-evidence-paper")
        .map((line) => [
          line.querySelector(".zest-evidence-title").textContent,
          ...line
            .querySelectorAll(".zest-evidence-cell")
            .map((cell) =>
              cell
                .querySelectorAll(".zest-passage-text")
                .map((node) => node.textContent),
            ),
        ]),
    listed: () => app.texts(".zest-evidence .zest-passage-text"),
    columns: () => app.texts(".zest-evidence-color"),
    /** in the order of the list */
    checked: () =>
      app
        .all(".zest-evidence .zest-passage")
        .filter((node) => node.getAttribute("aria-checked") === "true")
        .map((node) => node.querySelector(".zest-passage-text").textContent),
    applied: () => app.texts(".zest-page-applied > *"),
    picked: () =>
      app.texts(
        ".zest-pool-list .zest-annot-text, .zest-pool-list .zest-annot-comment",
      ),
    said: () => app.texts(".zest-notice-text"),
    explained: () => {
      const node = app.find(".zest-page-empty");
      return node.hidden ? "" : node.textContent;
    },
    about: () => app.find(".zest-page-scope").textContent,
    popup: () => app.find("popupset").lastChild,
    async scope(name) {
      app.bench().document.querySelector(`[data-scope="${name}"]`).click();
      await app.pass(500);
    },
    /** the lines of the menu that is open */
    menu: (popup = app.find("popupset").lastChild) =>
      popup.childNodes
        .filter((node) => node.getAttribute("label"))
        .map((node) => node.getAttribute("label")),
    /** what the menu of 未归类 offers, or one of it */
    async more(label) {
      await app.click(".zest-pool-head button");
      const lines = app.find("popupset").lastChild;
      if (!label) return lines.childNodes.map((n) => n.getAttribute("label"));
      lines.choose(label);
      await app.pass(50);
    },
    async right(node) {
      node.dispatch("mousedown", { button: 2 });
      node.dispatch("contextmenu", { button: 2 });
      await app.pass(10);
    },
    async double(node) {
      await app.click(node);
      await app.click(node);
      node.dispatch("dblclick");
      await app.pass(10);
    },
    async show() {
      await app.open("synthesis", "library");
      if (scope !== "library-1") {
        app.bench().document.querySelector(`[data-scope="${scope}"]`).click();
        await app.pass(500);
      }
    },
  };
}
const Y = "hue-yellow";
const R = "hue-red";
const B = "hue-blue";

/* ------------------------------------------------------------------ */
/* the passages                                                        */

test("what several papers say stands side by side, a column per colour in the reader's order", async () => {
  const t = setup();
  await t.show();
  assert.deepEqual(t.columns(), [`${Y}3`, `${R}1`, `${B}1`]);
  assert.deepEqual(t.table(), [
    [
      "Alpha trial",
      ["Curves part after nine months", "why so late?"],
      ["No difference at first"],
      [],
    ],
    ["Beta trial", ["Survival was longer"], [], ["Dose was reduced"]],
  ]);
  const alpha = t.lead("Alpha");
  assert.match(alpha.textContent, /Ames.*2018/);
  assert.match(alpha.textContent, /Works in non-squamous only/);
  assert.match(alpha.textContent, /notes-use-background/);
  assert.equal(t.about(), "synthesis-about[My Library, 2, 5]");
  assert.match(t.passage("Dose").textContent, /synthesis-page\[7\]/);
  assert.match(t.passage("Dose").textContent, /in a third/);
  assert.deepEqual(t.did.logged, []);
});

test("one below the other: in reading order, with tags in sight; the choice is remembered", async () => {
  const t = setup();
  await t.show();
  await t.click(t.button("synthesis-layout-list"));
  assert.equal(t.pref("matrix.layout"), "list");
  assert.deepEqual(t.table()[0], [
    "Alpha trial",
    ["No difference at first", "Curves part after nine months", "why so late?"],
  ]);
  const dose = t.passage("Dose");
  assert.match(dose.textContent, /Dose$/);
  assert.ok(
    dose.firstChild.classList.contains("zest-annot-source"),
    "with no heading of its colour above it, the page carries it",
  );
  assert.equal(
    t.button("synthesis-layout-list").getAttribute("aria-pressed"),
    "true",
  );
  const again = setup({ prefs: { "matrix.layout": "list" } });
  await again.show();
  assert.equal(again.table()[0].length, 2);
});

test("a title on one line ends with an ellipsis: no rule for several lines is left on it", () => {
  const t = setup();
  const { pageCSS } = t.harness.load("src/workbench/styles.ts");
  const [, rule] =
    /\.zest-evidence-list \.zest-evidence-title \{([^}]*)\}/.exec(pageCSS());
  assert.match(rule, /text-overflow: ellipsis/);
  assert.match(rule, /-webkit-line-clamp: none/);
});

test("a click puts a passage in the reader's list, a second one takes it out", async () => {
  const t = setup();
  await t.show();
  assert.equal(t.find(".zest-pool-empty").hidden, false);
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  assert.equal(t.picks.ids.length, 2);
  assert.deepEqual(t.picked().length, 2, "both stand in the right-hand column");
  const cards = t.all(".zest-pool-list .zest-annot-card");
  assert.deepEqual(
    cards.map((card) => card.querySelector(".zest-annot-text").textContent),
    [
      "Boone 2020 · synthesis-page[3] Survival was longer",
      "Ames 2018 · synthesis-page[4] Curves part after nine months",
    ],
    "each begins with where it is from",
  );
  for (const card of cards)
    assert.ok(card.querySelector(".zest-annot-source"), "in its colour");
  assert.equal(t.find(".zest-pool h2").textContent, "synthesis-pool-count[2]");
  assert.equal(t.checked().length, 2);
  await t.click(t.passage("Survival"));
  assert.deepEqual(t.checked(), ["Curves part after nine months"]);
  assert.equal(t.passage("Survival").getAttribute("aria-checked"), "false");
  assert.deepEqual(t.did.opened, [], "nothing was opened by it");
});

test("a double click or the page number opens the page, and the list stays as it was", async () => {
  const t = setup();
  await t.show();
  await t.double(t.passage("Survival"));
  assert.deepEqual([...t.picks.ids], [], "picked and let go again");
  assert.equal(t.did.opened.length, 1);
  const [mark] = t.items.get(t.library[0].getAttachments()[0]).getAnnotations();
  assert.equal(t.did.opened[0][1].location.annotationID, mark.key);
  await t.click(t.passage("Survival").querySelector("button"));
  assert.equal(t.did.opened.length, 2);
  assert.deepEqual([...t.picks.ids], []);
});

test("arrow keys move over papers and columns, Space picks, Enter opens; one tab stop", async () => {
  const t = setup();
  await t.show();
  const at = () =>
    (
      t.page().activeElement.querySelector(".zest-passage-text") ??
      t.page().activeElement.querySelector(".zest-evidence-title")
    ).textContent;
  const stops = () =>
    t
      .all(".zest-evidence .zest-passage, .zest-evidence-lead")
      .filter((node) => node.tabIndex === 0).length;
  assert.equal(stops(), 1);
  assert.equal(
    at(),
    "Curves part after nine months",
    "the page takes the keys",
  );
  await t.press("ArrowDown");
  assert.equal(at(), "why so late?");
  await t.press("ArrowDown");
  assert.equal(at(), "Survival was longer", "on to the next paper");
  await t.press("ArrowRight");
  assert.equal(at(), "Dose was reduced", "over the empty column");
  await t.press(" ");
  assert.deepEqual(t.checked(), ["Dose was reduced"]);
  assert.equal(at(), "Dose was reduced", "the repaint keeps the place");
  await t.press("ArrowUp");
  assert.equal(at(), "Dose was reduced", "nothing blue above it");
  await t.press("ArrowLeft");
  await t.press("ArrowLeft");
  assert.equal(at(), "Beta trial", "the paper itself is a stop as well");
  await t.press("Enter");
  assert.equal(t.did.opened.length, 1);
  await t.press("Home");
  assert.equal(at(), "Alpha trial");
  await t.press("End");
  assert.equal(at(), "Beta trial");
  assert.equal(stops(), 1);
  const kept = await t.press("ArrowUp", undefined, { metaKey: true });
  assert.equal(kept.defaultPrevented, false);
  // the paper is the one chosen in every page and in the sidebar's lists
  await t.press("l");
  assert.deepEqual(
    t.main.ZoteroPane.getSelectedItems().map((item) => item.fields.title),
    ["Beta trial"],
  );
});

test("text from a PDF is only ever text", async () => {
  const evil = '<img src=x onerror="fail()">';
  const t = setup({
    papers: [
      {
        title: evil,
        marks: [{ text: evil, comment: evil, color: YELLOW, tags: [evil] }],
      },
    ],
  });
  await t.show();
  await t.click(t.passage("onerror"));
  assert.equal(t.all("img").length, 0);
  assert.equal(
    t.passage("onerror").querySelector(".zest-passage-text").textContent,
    evil,
  );
  assert.equal(
    t.lead("onerror").querySelector(".zest-evidence-title").textContent,
    evil,
  );
});

test("a long list is drawn as it is scrolled or walked, and End brings the rest", async () => {
  const t = setup({
    papers: Array.from({ length: 60 }, (_, i) => ({
      title: `Paper ${String(i).padStart(2, "0")}`,
      marks: [{ text: `passage ${i}`, color: YELLOW }],
    })),
  });
  await t.show();
  assert.equal(t.table().length, 25);
  assert.equal(t.about(), "synthesis-about[My Library, 60, 60]");
  const list = t.find(".zest-evidence");
  Object.assign(list, { scrollHeight: 900, clientHeight: 500, scrollTop: 100 });
  list.dispatch("scroll");
  assert.ok(t.table().length > 25);
  await t.press("End");
  assert.equal(t.table().length, 60);
  assert.equal(
    t.page().activeElement.querySelector(".zest-passage-text").textContent,
    "passage 59",
  );
  // what was already drawn stays when the list is read again
  await t.click(t.passage("passage 59"));
  assert.equal(t.table().length, 60);
});

/* ------------------------------------------------------------------ */
/* narrowing                                                           */

test("a colour narrows the list, and the label above takes it away again", async () => {
  const t = setup();
  await t.show();
  await t.click(t.button(R));
  assert.deepEqual(t.listed(), ["No difference at first"]);
  assert.deepEqual(t.columns(), [`${R}1`]);
  assert.deepEqual(t.applied(), [`${R} ×`]);
  assert.equal(
    t.button("workbench-filter").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(t.button(R).getAttribute("aria-pressed"), "true");
  await t.click(t.find(".zest-page-applied > *"));
  assert.equal(t.listed().length, 5);
  assert.deepEqual(t.applied(), []);
  assert.equal(
    t.button("workbench-filter").getAttribute("aria-pressed"),
    "false",
  );
});

test("the funnel holds every other condition; several of one kind widen, kinds narrow", async () => {
  const t = setup();
  await t.show();
  const choose = async (label) => {
    await t.click(t.button("workbench-filter"));
    t.popup().choose(label);
    await t.pass(50);
  };
  await t.click(t.button("workbench-filter"));
  assert.deepEqual(t.menu(), [
    "matrix-comments-only",
    Y,
    R,
    B,
    "matrix-type",
    "matrix-col-tags",
    "matrix-sort-title",
    "synthesis-sort-year",
    "workbench-filter-clear",
  ]);
  await choose(Y);
  await choose(B);
  assert.equal(t.listed().length, 4);
  await choose("matrix-comments-only");
  assert.deepEqual(t.listed(), ["why so late?", "Dose was reduced"]);
  await choose("Method/Dose");
  assert.deepEqual(t.listed(), ["Dose was reduced"]);
  assert.deepEqual(t.applied(), [
    `${Y} ×`,
    `${B} ×`,
    "Dose ×",
    "matrix-comments-only ×",
  ]);
  await choose("workbench-filter-clear");
  assert.equal(t.listed().length, 5);
  await choose("matrix-type-note");
  assert.deepEqual(t.listed(), ["why so late?"]);
  await t.press("Escape", t.page().body);
  assert.equal(t.listed().length, 5, "Escape clears before it closes");
  assert.equal(t.bench().closed, false);
  await choose("synthesis-sort-year");
  assert.equal(t.table()[0][0], "Beta trial", "newest first");
});

test("the search knows quotes, bars and minus, and says what it didn't find", async () => {
  const t = setup();
  await t.show();
  await t.press("/");
  const field = t.page().activeElement;
  assert.equal(field.localName, "input");
  field.enter("survival | curves");
  assert.deepEqual(t.listed(), [
    "Curves part after nine months",
    "Survival was longer",
  ]);
  field.enter('"no difference"');
  assert.deepEqual(t.listed(), ["No difference at first"]);
  field.enter("trial -alpha");
  assert.equal(t.listed().length, 2);
  field.enter("nobody");
  assert.equal(
    t.explained(),
    "synthesis-no-matchsynthesis-no-query[5, nobody]workbench-filter-clear",
  );
  assert.equal(t.find(".zest-evidence").hidden, true);
  await t.click(t.button("workbench-filter-clear"));
  assert.equal(t.explained(), "");
  assert.equal(t.listed().length, 5);
  assert.equal(field.value, "");
});

test("a colour is called what the reader calls it, everywhere, and can have its own name back", async () => {
  const t = setup();
  await t.show();
  const rename = async (from, to, key = "Enter") => {
    await t.right(t.button(from));
    const field = t.page().activeElement;
    assert.equal(field.value, from);
    field.enter(to, { leave: false });
    await t.press(key, field);
  };
  await rename(Y, "  Main   result ");
  assert.deepEqual(t.columns(), ["Main result3", `${R}1`, `${B}1`]);
  assert.deepEqual(JSON.parse(t.pref("matrix.colorNames")), {
    [YELLOW]: "Main result",
  });
  assert.equal(t.page().activeElement, t.button("Main result"));
  await rename(R, "ignored", "Escape");
  assert.equal(t.columns()[1], `${R}1`);
  // two colours with one name are one column
  await rename(R, "Main result");
  assert.deepEqual(t.columns(), ["Main result4", `${B}1`]);
  await rename("Main result", "");
  assert.deepEqual(t.columns(), [`${Y}3`, `${R}1`, `${B}1`]);
  assert.deepEqual(t.did.saved, [], "no annotation was touched");
});

test("while a name is being typed the list waits with its news", async () => {
  const t = setup();
  await t.show();
  await t.right(t.button(Y));
  const field = t.page().activeElement;
  field.value = "Half a na";
  const mark = t.addMark(t.items.get(t.library[0].getAttachments()[0]), {
    text: "Just marked",
    color: YELLOW,
  });
  await t.notify("add", "item", [mark.id]);
  await t.pass(1500);
  assert.equal(t.page().activeElement, field);
  assert.equal(field.isConnected, true);
  assert.ok(!t.listed().includes("Just marked"));
  await t.press("Escape", field);
  assert.ok(t.listed().includes("Just marked"));
});

/* ------------------------------------------------------------------ */
/* what can be made of it                                              */

test("the picked passages become one Zotero note in the collection at hand", async () => {
  const t = setup({ scope: "collection-11" });
  await t.show();
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  await t.more("synthesis-note");
  assert.equal(t.notes.length, 1);
  assert.equal(t.notes[0].marks.length, 2);
  assert.deepEqual(t.notes[0].collections, [11]);
  // a new note sets the library in motion, and the list with it
  await t.notify("add", "item", [t.notes[0].id]);
  await t.notify("add", "collection-item", [`11-${t.notes[0].id}`]);
  await t.pass(2000);
  assert.deepEqual(t.said(), ["synthesis-note-made[2]"]);
  await t.click(t.button("workbench-reveal"));
  assert.deepEqual(
    t.main.ZoteroPane.getSelectedItems().map(({ id }) => id),
    [t.notes[0].id],
  );
  t.Zotero.EditorInstance.createNoteFromAnnotations = async () => {
    throw new Error("editor is busy");
  };
  await t.more("synthesis-note");
  assert.equal(t.said().at(-1), "synthesis-note-failed");
  assert.equal(t.picked().length, 2, "nothing that was picked is lost");
});

test("a note takes passages from one library only, and says so", async () => {
  const t = setup({
    papers: [
      PAPERS[0],
      {
        title: "In the group",
        libraryID: 2,
        marks: [{ text: "elsewhere", color: YELLOW }],
      },
    ],
  });
  await t.show();
  await t.click(t.passage("Survival"));
  await t.scope("library-2");
  await t.click(t.passage("elsewhere"));
  assert.equal(t.picked().length, 2, "the list goes along between libraries");
  await t.more("synthesis-note");
  assert.equal(t.notes.length, 0);
  assert.deepEqual(t.said(), ["synthesis-note-libraries"]);
});

test("the list can be emptied and brought back, and the keyboard is never lost", async () => {
  const t = setup();
  await t.show();
  for (const text of ["Survival", "Curves", "Dose"])
    await t.click(t.passage(text));
  const before = [...t.picks.ids];
  const at = () => t.page().activeElement.textContent;
  await t.click(t.all(".zest-pool-remove")[1]);
  assert.equal(t.picks.ids.length, 2);
  assert.match(at(), /Curves/, "on what took its place");
  t.picks.set(before);
  await t.pass(10);
  await t.more("synthesis-clear");
  assert.deepEqual([...t.picks.ids], []);
  assert.deepEqual(t.said(), ["synthesis-cleared[3]"]);
  assert.ok(
    t.page().activeElement.classList.contains("zest-passage"),
    "back among the passages",
  );
  await t.click(t.button("notice-undo"));
  assert.deepEqual([...t.picks.ids], before);
});

test("a passage that can't be found is still named, and is itself again once it can", async () => {
  const t = setup();
  await t.show();
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  const ids = [...t.picks.ids];
  const [paper] = t.library;
  await t.Zotero.Items.trashTx([paper.id]);
  await t.pass(1500);
  const gone = () => t.all(".zest-pool-gone").map((node) => node.textContent);
  assert.deepEqual(gone(), [
    "synthesis-colon[Boone 2020 · synthesis-page[3], Survival was longer]synthesis-gone-trash",
  ]);
  assert.equal(t.picked().length, 3);
  assert.deepEqual([...t.picks.ids], ids, "it stays in the list");
  paper.deleted = false;
  await t.notify("modify", "item", [paper.id]);
  await t.pass(1500);
  assert.deepEqual(gone(), []);
  assert.equal(t.picked().length, 2);

  // emptied and brought back, also the one that isn't shown
  paper.deleted = true;
  await t.notify("trash", "item", [paper.id]);
  await t.pass(1500);
  await t.more("synthesis-clear");
  assert.deepEqual(t.said(), ["synthesis-cleared[2]"]);
  assert.equal(t.picks.ids.length, 0);
  await t.click(t.button("notice-undo"));
  assert.deepEqual([...t.picks.ids], ids);
});

const FILE = "/data/zest-synthesis.json";

test("what was picked is there again after a restart, also from a group that is still to be loaded", async () => {
  const first = setup({
    papers: [
      PAPERS[0],
      {
        title: "In the group",
        libraryID: 2,
        marks: [{ text: "elsewhere", color: YELLOW }],
      },
    ],
  });
  await first.syntheses.init();
  await first.show();
  await first.click(first.passage("Survival"));
  await first.scope("library-2");
  await first.click(first.passage("elsewhere"));
  const saved = first.syntheses.shutdown();
  await first.pass(100);
  await saved;

  const t = setup({
    papers: [
      PAPERS[0],
      {
        title: "In the group",
        libraryID: 2,
        marks: [{ text: "elsewhere", color: YELLOW }],
      },
    ],
  });
  t.files.set(FILE, first.files.get(FILE));
  await t.syntheses.init();
  const { getByLibraryAndKey } = t.Zotero.Items;
  let loaded = false;
  let arrive;
  t.Zotero.Items.getByLibraryAndKey = (libraryID, key) => {
    if (libraryID === 2 && !loaded) throw new Error("not loaded yet");
    return getByLibraryAndKey(libraryID, key);
  };
  t.Zotero.Libraries.get(2).waitForDataLoad = () =>
    new Promise((resolve) => (arrive = resolve));
  await t.show();
  const shown = () => t.picked().map((text) => text.split("] ").at(-1));
  assert.equal(shown()[0], "Survival was longer");
  assert.match(shown()[1], /, elsewhere\]$/, "as it was when it was saved");
  assert.equal(t.all(".zest-pool-gone").length, 1);
  assert.deepEqual(t.said(), [], "it has not gone");
  loaded = true;
  arrive();
  await t.pass(100);
  assert.deepEqual(shown(), ["Survival was longer", "elsewhere"]);
  assert.equal(t.all(".zest-pool-gone").length, 0);
});

test("trouble with the file is said on the page, and what can be done", async () => {
  const t = setup();
  t.files.set(FILE, "{");
  await t.syntheses.init();
  await t.show();
  const [news] = t.said();
  assert.match(news, /^synthesis-file-empty\[zest-synthesis\.json\.damaged-/);
  await t.click(t.button("notice-close"));
  assert.deepEqual(t.said(), []);

  const { putContentsAsync } = t.Zotero.File;
  t.Zotero.File.putContentsAsync = async () => {
    throw new Error("disk full");
  };
  await t.click(t.passage("Survival"));
  await t.pass(1000);
  assert.deepEqual(t.said(), ["synthesis-unsaved"]);
  await t.pass(60_000);
  assert.deepEqual(t.said(), ["synthesis-unsaved"], "as long as it is so");
  assert.equal(t.picked().length, 1);
  await t.click(t.button("workbench-retry"));
  assert.deepEqual(t.said(), ["synthesis-unsaved"]);
  t.Zotero.File.putContentsAsync = putContentsAsync;
  await t.click(t.button("workbench-retry"));
  assert.deepEqual(t.said(), []);
  assert.match(t.files.get(FILE), /Survival was longer/);
});

test("with the file of a later Zest it says so, and works without saving", async () => {
  const t = setup();
  t.files.set(FILE, '{"version":2}');
  await t.syntheses.init();
  await t.show();
  assert.deepEqual(t.said(), ["synthesis-file-newer"]);
  await t.click(t.passage("Survival"));
  await t.pass(5000);
  assert.equal(t.picked().length, 1);
  assert.equal(t.files.get(FILE), '{"version":2}');
  assert.deepEqual(t.said(), ["synthesis-file-newer"]);
});

test("what is saved or copied is what was listed when the menu opened", async () => {
  const t = setup();
  await t.show();
  await t.click(t.button("matrix-export"));
  assert.deepEqual(t.menu(), [
    "matrix-copy-md",
    "matrix-export-md",
    "matrix-export-csv",
  ]);
  const popup = t.popup();
  await t.click(t.button(R));
  popup.choose("matrix-copy-md");
  await t.pass(100);
  assert.match(t.did.copied[0], /Survival was longer/);
  assert.deepEqual(t.said(), ["matrix-copied-md[5]"]);

  // now only one is listed, and two others are picked
  await t.click(t.button(R));
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  await t.click(t.button(B));
  await t.click(t.button("matrix-export"));
  assert.deepEqual(t.menu(), [
    "synthesis-export-all[2]",
    "synthesis-export-listed[1]",
  ]);
  const [picked, listed] = t.popup().childNodes;
  picked.querySelector('[label="matrix-export-csv"]').dispatch("command");
  await t.pass(100);
  assert.equal(t.files.get("/tmp/out").split("\n").length, 3);
  assert.equal(t.did.picked[0].name, "matrix-title.csv");
  listed.querySelector('[label="matrix-export-md"]').dispatch("command");
  await t.pass(100);
  assert.match(t.files.get("/tmp/out"), /Dose was reduced/);
  assert.doesNotMatch(t.files.get("/tmp/out"), /Survival/);
  t.answers.file = false;
  t.files.clear();
  listed.querySelector('[label="matrix-export-md"]').dispatch("command");
  await t.pass(100);
  assert.equal(t.files.size, 0, "Cancel writes nothing");
  assert.deepEqual(t.did.logged, []);
});

test("a very large export says that it is running and can be stopped", async () => {
  const t = setup({
    papers: [
      {
        title: "Everything",
        marks: Array.from({ length: 3200 }, (_, i) => ({
          text: `passage ${i}`,
          color: YELLOW,
        })),
      },
    ],
  });
  await t.show();
  let release;
  t.Zotero.Promise.delay = () => new Promise((resolve) => (release = resolve));
  // every checkpoint is late, so the work lets the window in at once
  let ticks = 0;
  t.harness.context.Date = class extends Date {
    static now = () => (ticks += 100);
  };
  await t.click(t.button("matrix-export"));
  t.popup().choose("matrix-copy-md");
  await t.pass(10);
  delete t.harness.context.Date;
  assert.deepEqual(t.said(), ["matrix-exporting[3200]"]);
  await t.click(t.button("batch-stop"));
  release();
  await t.pass(10);
  assert.deepEqual(t.said(), []);
  assert.deepEqual(t.did.copied, []);
});

test("a right click offers what can be done with a passage or its paper", async () => {
  const t = setup();
  await t.show();
  await t.right(t.passage("Survival"));
  assert.deepEqual(t.menu(), [
    "matrix-open",
    "synthesis-pick",
    "anno-copy",
    "menu-reveal.label",
  ]);
  assert.deepEqual([...t.picks.ids], [], "a right click picks nothing");
  t.popup().choose("anno-copy");
  assert.deepEqual(t.did.copied, ["Survival was longer"]);
  await t.right(t.passage("Survival"));
  t.popup().choose("synthesis-pick");
  assert.equal(t.picks.ids.length, 1);
  await t.right(t.passage("Survival"));
  assert.ok(t.menu().includes("synthesis-unpick"));
  await t.right(t.lead("Alpha"));
  assert.ok(t.menu().includes("menu-status.label"), "the menu of a paper");
});

/* ------------------------------------------------------------------ */
/* agreement and difference                                            */

/** The comparison under the list, asked for by copy and paste. */
function comparing(options) {
  const t = setup({
    ...options,
    prefs: { "ai.enable": true, "ai.service": "paste", ...options?.prefs },
  });
  return {
    ...t,
    result: () =>
      t
        .all(".zest-compare-points > *")
        .map((node) => node.textContent)
        .filter(Boolean),
    async answer(reply) {
      const field = t.find(".zest-compare textarea");
      field.enter(typeof reply === "string" ? reply : JSON.stringify(reply));
      await t.click(t.button("ai-paste-use"));
    },
  };
}
const FOUND = {
  agree: [{ point: "Survival improves late", sources: [1, 3] }],
  differ: [
    { point: "Doses differ", sources: [3, 2] },
    { point: "Rests on nothing", sources: [9] },
  ],
  open: [],
};

test("comparing is offered only to a reader who has turned the AI on", async () => {
  const off = setup();
  await off.show();
  await off.click(off.passage("Survival"));
  assert.ok(!(await off.more()).includes("ai-compare"));

  const t = comparing();
  await t.show();
  await t.click(t.passage("Survival"));
  await t.more("ai-compare");
  assert.match(t.find(".zest-compare").textContent, /ai-need-papers/);
  assert.equal(t.find(".zest-compare textarea"), null);
});

test("every point names its passages; only what was picked is sent, and only when asked", async () => {
  const t = comparing({ scope: "collection-11" });
  await t.show();
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  await t.click(t.passage("Dose was"));
  await t.click(t.passage("why so late"));
  await t.more("ai-compare");
  assert.match(t.find(".zest-compare").textContent, /ai-what-marks\[4\]/);
  assert.deepEqual(t.did.copied, [], "nothing leaves before a click");
  await t.click(t.button("ai-paste-copy"));
  const [prompt] = t.did.copied.splice(0);
  for (const words of ["Survival was longer", "why so late?", "in a third"])
    assert.ok(prompt.includes(words), words);
  assert.doesNotMatch(prompt, /No difference at first/, "it wasn't picked");
  assert.equal(t.button("ai-paste-use").disabled, true, "nothing pasted");

  await t.answer("Sorry, I can't.");
  assert.match(t.find(".zest-compare").textContent, /ai-error/);
  assert.deepEqual(t.result(), []);
  await t.answer(FOUND);
  assert.deepEqual(t.result(), [
    "ai-compare-agree",
    "Survival improves late Boone 2020 · synthesis-page[3]Ames 2018 · synthesis-page[4]",
    "ai-compare-differ",
    "Doses differ Boone 2020 · synthesis-page[7]Ames 2018 · synthesis-page[4]",
  ]);
  await t.click(t.find(".zest-compare-points .zest-annot-source"));
  assert.equal(t.did.opened.length, 1, "a source goes to its page");
  assert.equal(t.picks.ids.length, 4);
});

test("a point keeps its sources when one of them leaves the list", async () => {
  const t = comparing();
  await t.show();
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  await t.click(t.passage("Dose was"));
  await t.more("ai-compare");
  await t.answer(FOUND);
  await t.click(t.passage("Survival"));
  assert.deepEqual(t.result(), [
    "ai-compare-agree",
    "Survival improves late Boone 2020 · synthesis-page[3]Ames 2018 · synthesis-page[4]",
    "ai-compare-differ",
    "Doses differ Boone 2020 · synthesis-page[7]Ames 2018 · synthesis-page[4]",
  ]);

  await t.click(t.button("ai-compare-copy"));
  const [copied] = t.did.copied;
  assert.match(copied, /^ai-compare-draft\n\nai-compare-agree\n/);
  assert.match(
    copied,
    /Survival improves late \(Beta trial, .*; Alpha trial, /,
  );
  assert.doesNotMatch(copied, /Rests on nothing/);
  assert.deepEqual(t.said(), ["matrix-copied"]);
});

test("a note of the comparison holds its points and the passages they rest on", async () => {
  const t = comparing({ scope: "collection-11" });
  await t.show();
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  await t.click(t.passage("why so late"));
  await t.more("ai-compare");
  await t.answer({
    agree: [{ point: "Survival <b>improves</b> late", sources: [1, 2] }],
    differ: [],
    open: [],
  });
  await t.click(t.button("ai-compare-note"));
  assert.equal(t.notes.length, 1);
  const [note] = t.notes;
  assert.equal(note.marks.length, 2, "the third was not used");
  assert.deepEqual([...note.collections], [11]);
  assert.match(note.getNote(), /Survival &lt;b&gt;improves&lt;\/b&gt; late/);
  assert.ok(
    note.getNote().indexOf("ai-compare-draft") <
      note.getNote().indexOf("quotes"),
  );
  assert.deepEqual(t.said(), ["synthesis-note-made[2]"]);

  await t.click(t.button("ai-compare-close"));
  assert.deepEqual(t.result(), []);
  assert.equal(t.find(".zest-compare").textContent, "");
});

test("an answer without a source for anything says so and offers nothing to keep", async () => {
  const t = comparing();
  await t.show();
  await t.click(t.passage("Survival"));
  await t.click(t.passage("Curves"));
  await t.more("ai-compare");
  await t.answer({
    agree: [{ point: "One paper agrees with itself", sources: [1] }],
    differ: [],
    open: [{ point: "No source", sources: [] }],
  });
  assert.match(t.find(".zest-compare").textContent, /ai-compare-none/);
  assert.equal(t.button("ai-compare-note"), undefined);
  assert.equal(t.button("ai-compare-copy"), undefined);
});

/* ------------------------------------------------------------------ */
/* keeping up                                                          */

test("another list of papers replaces this one; conditions it doesn't know are dropped aloud", async () => {
  const t = setup({
    papers: [
      ...PAPERS.slice(0, 2),
      {
        ...PAPERS[2],
        marks: [{ text: "Reviewed", color: YELLOW }],
      },
    ],
  });
  await t.show();
  await t.click(t.button(R));
  await t.scope("collection-12");
  assert.deepEqual(t.listed(), ["Reviewed"]);
  assert.deepEqual(t.applied(), []);
  assert.deepEqual(t.said(), [`matrix-removed-filters[${R}]`]);
  await t.click(t.button(Y));
  await t.scope("collection-11");
  assert.deepEqual(t.applied(), [`${Y} ×`], "a colour that is there stays");
});

test("a change in the library is shown when it concerns these papers, and only then", async () => {
  const t = setup({ scope: "collection-11" });
  await t.show();
  let reads = 0;
  const file = t.items.get(t.library[0].getAttachments()[0]);
  const get = file.getAnnotations.bind(file);
  file.getAnnotations = () => {
    reads++;
    return get();
  };
  await t.notify("modify", "item", [t.library[2].id]);
  await t.pass(1500);
  assert.equal(reads, 0, "a paper of another collection");
  const [mark] = get();
  mark.annotationText = "Survival was much longer";
  await t.notify("modify", "item", [mark.id]);
  await t.pass(1500);
  assert.equal(reads, 1);
  assert.ok(t.listed().includes("Survival was much longer"));

  // out of sight nothing is read; back in front it is, once
  t.tabTo("works");
  await t.pass(100);
  mark.annotationText = "Survival doubled";
  await t.notify("modify", "item", [mark.id]);
  await t.notify("modify", "item", [mark.id]);
  await t.pass(3000);
  assert.equal(reads, 1);
  t.tabTo("synthesis");
  await t.pass(500);
  assert.equal(reads, 2);
  assert.ok(t.listed().includes("Survival doubled"));
});

test("an answer that comes too late never replaces the list that is asked for now", async () => {
  const t = setup();
  await t.show();
  let release;
  const all = t.Zotero.Items.getAll;
  t.Zotero.Items.getAll = async (libraryID) => {
    await new Promise((resolve) => (release = resolve));
    return all(libraryID);
  };
  await t.scope("collection-12");
  assert.match(t.explained(), /^synthesis-empty/);
  await t.scope("library-1");
  assert.equal(
    t.explained(),
    "matrix-loading",
    "never the last list under the name of this one",
  );
  assert.equal(t.find(".zest-evidence").hidden, true);
  await t.scope("collection-11");
  assert.equal(t.listed().length, 5);
  release();
  await t.pass(500);
  assert.equal(t.about(), "synthesis-about[Immunotherapy, 2, 5]");
});

test("a file that can't be read is said, the rest is shown, and a second try helps", async () => {
  const t = setup();
  const file = t.items.get(t.library[0].getAttachments()[0]);
  const get = file.getAnnotations;
  file.getAnnotations = () => {
    throw new Error("not loaded");
  };
  await t.show();
  assert.deepEqual(t.said(), ["matrix-partial[3]"]);
  assert.equal(t.listed().length, 3);
  assert.equal(
    t.button("matrix-export").disabled,
    true,
    "half a list is not exported as if it were whole",
  );
  file.getAnnotations = get;
  await t.click(t.button("workbench-retry"));
  assert.deepEqual(t.said(), []);
  assert.equal(t.listed().length, 5);
  assert.equal(t.button("matrix-export").disabled, false);
});

test("an empty or broken list says why, and what can be done about it", async () => {
  const t = setup({ scope: "collection-12" });
  await t.show();
  assert.equal(
    t.explained(),
    "synthesis-emptysynthesis-empty-howworkbench-whole-library",
  );
  await t.click(t.button("workbench-whole-library"));
  await t.pass(500);
  assert.equal(t.explained(), "");
  assert.equal(t.listed().length, 5);

  const all = t.Zotero.Items.getAll;
  t.Zotero.Items.getAll = async () => {
    throw new Error("database is locked");
  };
  t.library[0].getAttachments = () => [];
  await t.notify("modify", "item", [t.library[0].id]);
  await t.pass(1500);
  assert.equal(t.explained(), "matrix-load-failedworkbench-retry");
  assert.equal(t.button("matrix-export").disabled, true);
  t.Zotero.Items.getAll = all;
  await t.click(t.button("workbench-retry"));
  assert.equal(t.explained(), "");
  assert.equal(t.did.logged.length, 1);
});

test("picking in the side pane shows here, at once or on return", async () => {
  const t = setup();
  await t.show();
  const { pickID } = t.harness.load("src/annots/picks.ts");
  const mark = (paper, at) => {
    const file = t.items.get(t.library[paper].getAttachments()[0]);
    return pickID(1, file.getAnnotations()[at].key);
  };
  t.picks.toggle(mark(0, 0));
  await t.pass(10);
  assert.deepEqual(t.checked(), ["Survival was longer"]);
  t.tabTo("works");
  t.picks.toggle(mark(0, 1));
  await t.pass(10);
  t.tabTo("synthesis");
  await t.pass(10);
  assert.equal(t.checked().length, 2);
});

test("closing the window ends everything it had started", async () => {
  const t = setup();
  const before = t.observers.size;
  await t.show();
  assert.ok(t.observers.size > before);
  t.bench().close();
  await t.pass(100);
  assert.equal(t.observers.size, before);
  t.picks.toggle("1/KEY00001");
  await t.notify("modify", "item", [t.library[0].id]);
  await t.pass(2000);
  assert.deepEqual(t.did.logged, []);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

/*
 * 证据综合 while other things go on: the library, another window, a field that
 * is open, an answer or a note that is still to come.
 */

const PAPERS = [
  {
    title: "Late trial",
    author: "Zhou",
    year: 2022,
    marks: [
      { text: "Longer with the drug (HR 0.64).", page: 9 },
      { text: "Response in 24.0% and 2.2%.", page: 11 },
    ],
  },
  {
    title: "Early trial",
    author: "Ames",
    year: 2017,
    marks: [
      { text: "No difference (HR 1.03).", page: 3 },
      { text: "Given after surgery only.", page: 4 },
    ],
  },
];
const FILE = "/data/zest-synthesis.json";
const MANY = ["Does it help?", "Is it safe?"];

function setup({ questions = MANY, picked, papers = PAPERS, ...options } = {}) {
  const app = workbench({ papers, ...options });
  const load = app.harness.load;
  const model = load("src/synthesis/model.ts");
  const { syntheses } = load("src/synthesis/store.ts");
  const { picksOf } = load("src/annots/picks.ts");
  const marks = app.library.flatMap((paper) =>
    app.items.get(paper.getAttachments()[0]).getAnnotations(),
  );
  const ref = (i) =>
    `${marks[i].libraryID === 1 ? "user" : "group-99"}/${marks[i].key}`;
  const one = () => syntheses.of(app.main);
  const change = (edit, step) => syntheses.change(one().id, edit, step);
  questions.forEach((text, i) =>
    change((all) => model.addQuestion(all, `q${i + 1}`, text)),
  );
  app.Zotero.EditorInstance = { createNoteFromAnnotations: async () => {} };
  const picks = picksOf(app.main);
  if (picked) picks.set(picked.map((i) => `1/${marks[i].key}`));
  const at = (name) => app.find(`[data-focus="${name}"]`);
  return {
    ...app,
    load,
    model,
    syntheses,
    picks,
    marks,
    one,
    change,
    at,
    pool: () => app.find(".zest-pool"),
    toggle: () => app.click(at("pool")),
    row: (i) => at(`pool-${ref(i)}`),
    proof: (i, id = "q1") => at(`proof-${id}-${ref(i)}`),
    passage: (i, id = "q1") => at(`passage-${id}-${ref(i)}`),
    put: (i, side = "for", id = "q1") =>
      change((all) =>
        model.place(all, id, { ref: ref(i), was: "Was 1999: x" }, side),
      ),
    conclude: (conclusion, id = "q1") =>
      change((all) => model.write(all, id, { conclusion })),
    focused: () => app.page().activeElement?.dataset.focus,
    fields: () => app.all("textarea").length,
    asked: () => Array.from(one().questions, ({ text }) => text),
    target: () => at("pool-target").textContent,
    said: () => app.texts(".zest-notice-text"),
    show: () => app.open("synthesis"),
    view: (name) => app.click(`button[data-value="${name}"]`),
    undo: (node) => app.press("z", node, { ctrlKey: true }),
    popup: () => app.find("popupset").lastChild,
    async menu(node) {
      node.dispatch("mousedown", { button: 2 });
      node.dispatch("contextmenu", { button: 2 });
      await app.pass(10);
      return app.find("popupset").lastChild;
    },
    async type(text) {
      const field = app.page().activeElement;
      field.value = text;
      field.dispatch("input");
      await app.pass(20);
    },
  };
}

/* ---- a field that is open ---- */

test("N after a search without a match asks in sight, and what comes later is drawn", async () => {
  const t = setup();
  t.put(0);
  await t.show();
  const search = t.find(".zest-page-search input");
  search.focus();
  await t.type("no such words");
  assert.ok(t.find(".zest-questions").hidden);
  t.find(".zest-page-empty button").focus();
  await t.press("n");
  assert.equal(search.value, "");
  assert.equal(t.find(".zest-questions").hidden, false);
  assert.ok(t.find(".zest-questions").contains(t.page().activeElement));
  await t.type("And the cost?");
  await t.press("Enter");
  assert.deepEqual(t.asked(), [...MANY, "And the cost?"]);

  // a field that lost the keyboard without a word holds nothing up
  await t.press("F2", t.at("question-q1"));
  assert.equal(t.fields(), 1);
  t.page().activeElement = t.page().body;
  t.conclude("Yes.");
  await t.pass(50);
  assert.match(t.at("conclusion-q1").textContent, /Yes\./);
  assert.equal(t.fields(), 0);
  await t.view("detail");
  assert.equal(t.all(".zest-question-passage").length, 1);
});

test("leaving a field for another place, the keyboard arrives there", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("conclusion-q1"));
  await t.type("Yes ");
  const next = t.at("question-q2");
  next.focus();
  assert.ok(next.isConnected, "not drawn anew on the way");
  await t.pass(50);
  assert.equal(t.one().questions[0].conclusion, "Yes");
  assert.equal(t.fields(), 0);
  assert.equal(t.focused(), "question-q2");
});

test("a menu does what it says also when all was drawn anew under it", async () => {
  const t = setup();
  t.put(0);
  t.put(2, "against");
  await t.show();
  const edit = async (node, label) => {
    const menu = await t.menu(node);
    t.marks[2].annotationComment += "!";
    await t.notify("modify", "item", [t.marks[2].id]);
    await t.pass(1500);
    assert.ok(!node.isConnected, "drawn anew");
    menu.choose(label);
    await t.pass(10);
    assert.equal(t.fields(), 1);
    assert.equal(t.page().activeElement, t.find("textarea"));
  };
  await edit(t.proof(0), "synthesis-figure-edit");
  await t.type("HR 0.6");
  await t.press("Enter");
  assert.equal(t.one().questions[0].evidence[0].figure, "HR 0.6");
  await edit(t.at("question-q1"), "synthesis-question-edit");
  await t.type("Does it really?");
  await t.press("Enter");
  assert.match(t.at("question-q1").textContent, /Does it really\?/);
  const created = [];
  t.load("src/synthesis/note.ts").createSynthesisNote = async (what) => {
    created.push(what);
    return { note: new t.Item("note"), used: 1, missing: 0, long: false };
  };
  const menu = await t.menu(t.at("question-q1"));
  t.conclude("Since then.");
  menu.choose("synthesis-question-note");
  await t.pass(10);
  assert.equal(created[0].questions[0].conclusion, "Since then.");
});

test("typing in the panel or in the name draws the questions once, when it is over", async () => {
  const t = setup({ picked: [3] });
  t.put(0);
  await t.show();
  await t.toggle();
  for (const where of ["panel", "name"]) {
    if (where === "panel") {
      await t.press("q");
      t.popup().choose("synthesis-question-new");
    } else {
      await t.click(".zest-synthesis-name");
      t.popup().choose("synthesis-name-edit");
    }
    const field = t.page().activeElement;
    const before = t.at("question-q1");
    for (const text of ["W", "Wh", "Why"]) await t.type(text);
    assert.equal(t.at("question-q1"), before, "nothing was drawn");
    const draws = [];
    const { append } = before.parentNode.parentNode.parentNode;
    t.find(".zest-questions").append = function (...nodes) {
      draws.push(...nodes.filter((node) => /-add/.test(node.className)));
      append.apply(this, nodes);
    };
    await t.press("Enter", field);
    assert.equal(draws.length, 1, where);
  }
  assert.ok(t.texts(".zest-question-text").includes("Why"));
  assert.equal(t.one().name, "Why");
});

test("Escape in the panel or in the name can be taken back as well", async () => {
  const t = setup();
  await t.show();
  await t.toggle();
  await t.press("q");
  t.popup().choose("synthesis-question-new");
  await t.type("It took a minute to write this");
  await t.press("Escape");
  assert.deepEqual(t.asked(), MANY);
  await t.undo();
  assert.deepEqual(t.asked(), [...MANY, "It took a minute to write this"]);
  await t.undo();
  assert.deepEqual(t.asked(), MANY, "all of it was one step");

  await t.click(".zest-synthesis-name");
  t.popup().choose("synthesis-name-edit");
  await t.type("A good name");
  await t.press("Escape");
  assert.equal(t.one().name, "matrix-title");
  await t.undo();
  assert.equal(t.one().name, "A good name");
});

test("without a question Q opens the panel, and what waited for the question goes there", async () => {
  const t = setup({ questions: [], picked: [0] });
  await t.show();
  assert.ok(t.pool().hidden);
  t.at("note").focus();
  await t.press("q");
  assert.equal(t.pool().hidden, false);
  assert.ok(t.pool().contains(t.page().activeElement));

  // the field is there already when the annotation is to be filed
  await t.click(t.find(".zest-pool-sides button"));
  assert.equal(t.fields(), 2, "on the empty page and in the panel");
  await t.type("Does it help?");
  await t.press("Enter");
  assert.deepEqual(t.one().questions[0].evidence[0].side, "for");
  assert.equal(t.one().loose.length, 0);
});

test("words for something that another window deleted are said, and can be copied", async () => {
  const t = setup();
  t.put(0);
  await t.show();
  await t.click(t.at("conclusion-q1"));
  await t.type("It helps");
  t.change((all) => t.model.removeQuestion(all, "q1"));
  await t.type("It helps in most trials");
  assert.deepEqual(t.said(), []);
  await t.press("Enter");
  assert.deepEqual(t.said(), ["synthesis-lost[It helps in most trials]"]);
  await t.click(".zest-notice-action");
  assert.deepEqual(t.did.copied, ["It helps in most trials"]);
  assert.deepEqual(t.said(), []);
  // one that is there is written without a word
  await t.click(t.at("conclusion-q2"));
  await t.type("Yes");
  await t.press("Enter");
  assert.deepEqual(t.said(), []);
});

test("pasted lines become one, and nothing else is pasted over", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("conclusion-q1"));
  const inserted = [];
  t.page().execCommand = (...args) => inserted.push(args);
  const paste = (text) =>
    t.find("textarea").dispatch("paste", {
      clipboardData: { getData: () => text },
    });
  assert.ok(paste(" It helps\r\n  in most\ntrials\n").defaultPrevented);
  assert.deepEqual(inserted, [
    ["insertText", false, "It helps in most trials"],
  ]);
  assert.ok(!paste("one line").defaultPrevented);
  assert.equal(inserted.length, 1);
});

/* ---- the mouse ---- */

test("a double click opens the passage that was pressed, whatever the first click brings under it", async () => {
  const t = setup();
  t.put(0);
  t.put(2, "against");
  t.put(1, "for", "q2");
  await t.show();
  const press = async (node, detail) => {
    const down = node.dispatch("mousedown", { detail });
    node.dispatch("mouseup", { detail });
    node.click({ detail });
    await t.pass(10);
    return down;
  };
  await t.click(t.at("question-q2"));
  await press(t.proof(0), 1);
  assert.equal(t.page().activeElement, t.passage(0), "at once");
  // the list has moved: under the pointer is the page number of another one
  for (const under of [
    t.passage(1, "q2").querySelector("button"),
    t.passage(2),
  ]) {
    const down = await press(under, 2);
    assert.ok(down.defaultPrevented, "the keyboard stays too");
    assert.deepEqual(t.did.opened, []);
    under.dispatch("dblclick");
    await t.pass(10);
    const [[, { location }]] = t.did.opened.splice(0);
    assert.equal(location.annotationID, t.marks[0].key);
  }
  assert.equal(t.page().activeElement, t.passage(0));
  assert.equal(t.target(), "Does it help?");
  // afterwards a click is a click again
  await press(t.passage(1, "q2").querySelector("button"), 1);
  assert.equal(t.did.opened[0][1].location.annotationID, t.marks[1].key);
});

/* ---- the library ---- */

test("未归类 follows the library beside every view, and on return", async () => {
  for (const view of ["map", "detail", "marks"]) {
    const t = setup({ picked: [0, 2] });
    await t.show();
    if (view !== "map") await t.view(view);
    if (t.pool().hidden) await t.toggle();
    t.marks[0].annotationText = "Corrected";
    await t.notify("modify", "item", [t.marks[0].id]);
    await t.pass(2000);
    assert.match(t.row(0).textContent, /Corrected/, view);
    t.marks[0].deleted = true;
    await t.notify("trash", "item", [t.marks[0].id]);
    await t.pass(2000);
    assert.match(t.row(0).textContent, /synthesis-gone-trash/, view);
    // nobody tells of this one
    t.marks[2].annotationText = "While away";
    t.bench().dispatch("activate");
    await t.pass(500);
    assert.match(t.row(2).textContent, /While away/, view);
  }
});

test("questions of a group are complete as soon as Zotero has loaded it", async () => {
  const t = setup({
    papers: [
      ...PAPERS,
      { title: "In the group", libraryID: 2, marks: [{ text: "elsewhere" }] },
    ],
  });
  t.put(4);
  const { getByLibraryAndKey } = t.Zotero.Items;
  let arrive;
  let loaded = false;
  t.Zotero.Items.getByLibraryAndKey = (libraryID, key) => {
    if (libraryID === 2 && !loaded) throw new Error("not loaded yet");
    return getByLibraryAndKey(libraryID, key);
  };
  t.Zotero.Libraries.get(2).waitForDataLoad = () =>
    new Promise((resolve) => (arrive = resolve));
  await t.show();
  assert.ok(t.proof(4).classList.contains("zest-proof-gone"));
  loaded = true;
  arrive();
  await t.pass(50);
  assert.ok(!t.proof(4).classList.contains("zest-proof-gone"));
});

test("listeners of the picked ones hear of changes, not of every letter", async () => {
  const t = setup();
  let told = 0;
  const stop = t.load("src/annots/picks.ts").onPicksChange(() => told++);
  const step = Symbol("typing");
  for (const text of ["a", "ab"])
    t.change((all) => t.model.write(all, "q1", { conclusion: text }), step);
  assert.equal(told, 0);
  t.picks.toggle(`1/${t.marks[0].key}`);
  assert.equal(told, 1);
  stop();
  t.picks.clear();
  assert.equal(told, 1);
});

test("opened and closed, the page leaves no listener, observer or timer behind", async () => {
  const t = setup({ picked: [0] });
  t.put(1);
  let heard = 0;
  const { onChange } = t.syntheses;
  t.syntheses.onChange = (...args) => {
    const off = onChange.apply(t.syntheses, args);
    heard++;
    let on = true;
    return () => {
      if (on) heard--;
      on = false;
      return off();
    };
  };
  const count = (target) =>
    [...target.listeners.values()].reduce((sum, { size }) => sum + size, 0);
  // the record of the reading has a clock of its own
  await t.load("src/reading/store.ts").readingStore.load();
  await t.pass(2000);
  const now = () => [
    heard,
    t.observers.size,
    t.prefObservers.size,
    t.time.waiting.size,
    count(t.main),
    count(t.main.document),
  ];
  const before = now();
  for (let round = 0; round < 2; round++) {
    await t.show();
    await t.view("detail");
    await t.view("marks");
    await t.toggle();
    await t.view("map");
    t.proof(1).focus();
    await t.press("Delete");
    assert.ok(heard >= 5 && t.observers.size > before[1]);
    // both of these are still waiting when it goes
    await t.press("F2", t.at("question-q1"));
    await t.notify("modify", "item", [t.marks[0].id]);
    t.closeWorkbenches();
    await t.pass(1000);
    assert.deepEqual(now(), before);
    t.change((all) => t.model.place(all, "q1", all.loose.at(-1), "for"));
    await t.pass(1000);
  }
  assert.deepEqual(t.did.logged, []);
});

/* ---- another synthesis, another window ---- */

test("an answer that is still to come is not shown under another synthesis", async () => {
  const t = setup({ picked: [0, 2] });
  t.setPref("ai.enable", true);
  const replies = [];
  const signals = [];
  t.load("src/ai/client.ts").ask = (_service, _prompt, signal) => {
    signals.push(signal);
    return new Promise((resolve) => replies.push(resolve));
  };
  t.load("src/ai/client.ts").lacksKey = async () => false;
  t.setPref("ai.service", "openai");
  await t.show();
  await t.toggle();
  const ask = async () => {
    await t.click(".zest-pool-head button");
    t.popup().choose("ai-compare");
    await t.pass(50);
  };
  await ask();
  await t.click(".zest-compare .zest-btn-primary");
  assert.equal(replies.length, 1);
  await t.click(".zest-synthesis-name");
  t.popup().choose("synthesis-new");
  await t.pass(10);
  assert.ok(signals[0].aborted);
  replies[0]({
    agree: [{ point: "Both", sources: [1, 2] }],
    differ: [],
    open: [],
  });
  await t.pass(50);
  assert.equal(t.find(".zest-compare").textContent, "");

  // nor is what was only being collected
  await t.press("Enter");
  const [first] = t.syntheses.list;
  t.syntheses.view(t.main, first.id);
  let collected;
  t.load("src/ai/client.ts").lacksKey = () =>
    new Promise((resolve) => (collected = resolve));
  await ask();
  await t.click(".zest-synthesis-name");
  t.popup().choose("matrix-title 2");
  collected(false);
  await t.pass(50);
  assert.equal(t.find(".zest-compare").textContent, "");
});

test("a window that only draws its item pane follows the others; an open page stays", async () => {
  const t = setup({ picked: [0] });
  const second = t.openMain();
  const looks = (win) => t.syntheses.of(win).name;
  const first = t.one();
  looks(second.win);
  t.syntheses.add(t.main, "Another");
  assert.equal(looks(second.win), "Another");
  t.syntheses.view(t.main, first.id);
  assert.equal(looks(second.win), "matrix-title");
  // its page is open now
  second.win.openDialog = t.openDialog;
  t.openWorkbench(second.win, "synthesis");
  await t.pass(500);
  t.syntheses.add(t.main, "A third");
  assert.equal(looks(second.win), "matrix-title");
});

test("a page that was empty keeps the synthesis it begins, when another window goes on", async () => {
  const t = setup({ questions: [] });
  await t.show();
  await t.type("Mine?");
  await t.press("Enter");
  t.syntheses.add(t.openMain().win, "Theirs");
  await t.pass(50);
  assert.deepEqual(t.asked(), ["Mine?"]);
  assert.deepEqual(t.texts(".zest-question-text"), ["Mine?"]);
});

/* ---- what is said ---- */

test("what was taken back is in sight beside 标注, where nothing else shows it", async () => {
  const t = setup();
  await t.show();
  t.conclude("Yes");
  await t.undo();
  assert.deepEqual(t.said(), [], "the page shows it");
  t.conclude("Yes");
  await t.view("marks");
  await t.undo();
  assert.deepEqual(t.said(), ["notice-undone"]);
  await t.press("z", undefined, { ctrlKey: true, shiftKey: true });
  assert.deepEqual(t.said(), ["synthesis-redone"]);
  await t.pass(6000);
  assert.deepEqual(t.said(), []);
});

test("without an annotation that can be had, the button for a note says why there is none", async () => {
  const t = setup({ questions: [], picked: [0] });
  t.marks[0].deleted = true;
  await t.show();
  await t.click(t.at("note"));
  assert.deepEqual(t.said(), ["synthesis-note-nothing"]);
});

test("one note at a time, whichever way it is asked for", async () => {
  const t = setup({ picked: [3] });
  t.put(0);
  let made = 0;
  let ready;
  t.load("src/synthesis/note.ts").createSynthesisNote = async () => {
    made++;
    await new Promise((resolve) => (ready = resolve));
    return { note: new t.Item("note"), used: 1, missing: 0, long: false };
  };
  await t.show();
  await t.click(t.at("note"));
  (await t.menu(t.at("question-q1"))).choose("synthesis-question-note");
  await t.pass(10);
  assert.equal(made, 1);
  ready();
  await t.pass(10);
  (await t.menu(t.at("question-q1"))).choose("synthesis-question-note");
  await t.pass(10);
  assert.equal(made, 2);
});

test("a page behind another one keeps the news of the file until it is in front", async () => {
  const t = setup({ questions: [] });
  t.files.set(FILE, "{");
  await t.syntheses.init();
  const { news } = t.syntheses;
  assert.equal(news.id, "synthesis-file-empty");
  await t.open("reading");
  const mount = t.load("src/workbench/synthesisPage.ts").mountSynthesis;
  const host = t.bench();
  const inner = t.page().defaultView;
  // it finishes loading when the reader has gone on already
  const page = mount(inner, {
    host: t.main,
    library: () => undefined,
    scope: {
      current: () => ({ kind: "library", libraryID: 1 }),
      live: () => false,
      items: async () => [],
      includes: () => () => false,
      collection: () => undefined,
    },
    wholeLibrary() {},
    paper: { current: () => undefined, choose() {} },
    arrived() {},
    show() {},
    close() {},
  });
  page.setActive(false);
  assert.equal(t.syntheses.news, news);
  page.dispose();
  host.close();
  await t.show();
  assert.match(t.said()[0], /^synthesis-file-empty\[zest-/);
  assert.equal(t.syntheses.news, undefined);
});

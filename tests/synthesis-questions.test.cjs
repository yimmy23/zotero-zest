const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

/* 证据分布: the questions, and what speaks for and against an answer. */

const YELLOW = "#ffd400";
const PAPERS = [
  {
    title: "Late trial",
    author: "Zhou",
    year: 2022,
    marks: [
      { text: "Longer with the drug (HR 0.64).", color: YELLOW, page: 9 },
      { text: "Response in 24.0% and 2.2%.", color: YELLOW, page: 11 },
    ],
  },
  {
    title: "Early trial",
    author: "Ames",
    year: 2017,
    marks: [
      { text: "No difference (HR 1.03).", comment: "主要", page: 3 },
      { text: "Given after surgery only.", comment: "限于术后", page: 4 },
    ],
  },
];
const FIRST = "Does it help?";
const SECOND = "Is it safe?";

/** Two questions; the first has all four passages, unless told otherwise. */
function setup({ empty = false, ...options } = {}) {
  const app = workbench({ papers: PAPERS, ...options });
  const model = app.harness.load("src/synthesis/model.ts");
  const { syntheses } = app.harness.load("src/synthesis/store.ts");
  const marks = app.library.flatMap((paper) =>
    app.items.get(paper.getAttachments()[0]).getAnnotations(),
  );
  const [survival, response, none, after] = marks;
  const one = () => syntheses.of(app.main);
  const change = (edit, step) => syntheses.change(one().id, edit, step);
  const put = (id, mark, side) =>
    change((all) =>
      model.place(
        all,
        id,
        { ref: `user/${mark.key}`, was: "Was 1999: x" },
        side,
      ),
    );
  if (!empty) {
    change((all) => model.addQuestion(all, "q1", FIRST));
    change((all) => model.addQuestion(all, "q2", SECOND));
    put("q1", survival, "for");
    put("q1", response, "for");
    put("q1", none, "against");
    put("q1", after, "limits");
  }
  const at = (name) => app.find(`[data-focus="${name}"]`);
  return {
    ...app,
    model,
    syntheses,
    one,
    change,
    put,
    marks: { survival, response, none, after },
    at,
    proof: (mark, id = "q1") => at(`proof-${id}-user/${mark.key}`),
    passage: (mark, id = "q1") => at(`passage-${id}-user/${mark.key}`),
    focused: () => app.page().activeElement?.dataset.focus,
    field: () => app.find(".zest-questions textarea"),
    show: () => app.open("synthesis"),
    async type(text, more) {
      const field = app.page().activeElement;
      field.value = text;
      field.dispatch("input", more);
      await app.pass(20);
    },
    asked: () => app.texts(".zest-question-text"),
    view: (name) => app.click(`button[data-value="${name}"]`),
  };
}

test("for and against stand apart, a paper once on a side, the earliest first, with its key figures", async () => {
  const t = setup();
  t.put("q2", t.marks.survival, "for");
  t.put("q2", t.marks.none, "for");
  await t.show();
  const [row, next] = t.all(".zest-question");
  const side = (box, name) =>
    box
      .querySelectorAll(`.zest-question-${name} .zest-proof`)
      .map((card) =>
        card
          .querySelectorAll(".zest-proof-line")
          .map((line) => line.textContent),
      );
  assert.deepEqual(side(row, "for"), [
    ["Zhou 2022 HR 0.64", "synthesis-page[11] 24.0% · 2.2%"],
  ]);
  assert.deepEqual(side(row, "against"), [["Ames 2017 HR 1.03"]]);
  assert.deepEqual(side(row, "limits"), [["Ames 2017 限于术后"]]);
  assert.deepEqual(
    side(next, "for").map(([line]) => line.slice(0, 9)),
    ["Ames 2017", "Zhou 2022"],
  );
  const hue = (name) => row.querySelector(`.zest-question-${name} .zest-proof`);
  assert.ok(hue("for").classList.contains("zest-hue-blue"));
  assert.ok(hue("against").classList.contains("zest-hue-orange"));
  assert.doesNotMatch(hue("limits").className, /zest-hue/);
  assert.match(
    t.proof(t.marks.none).getAttribute("aria-label"),
    /^synthesis-side-against, Ames 2017 · synthesis-page\[3\], HR 1\.03/,
  );
  assert.equal(t.find(".zest-page-scope").textContent, "synthesis-holds[2, 4]");
  assert.equal(t.find(".zest-question-passages"), null, "closed at first");
  assert.ok(t.find(".zest-pool").hidden);
  assert.deepEqual(t.did.logged, []);
});

test("a question opens its passages, and a cell opens them at its own", async () => {
  const t = setup();
  await t.show();
  const before = JSON.stringify(t.one());
  await t.click(t.at("question-q1"));
  assert.equal(t.all(".zest-question-passage").length, 4);
  assert.equal(t.at("question-q1").getAttribute("aria-expanded"), "true");
  await t.click(t.at("question-q1"));
  assert.equal(t.all(".zest-question-passage").length, 0);
  await t.click(t.proof(t.marks.response));
  assert.equal(t.page().activeElement, t.passage(t.marks.response));
  assert.equal(JSON.stringify(t.one()), before, "nothing that could be undone");
  assert.deepEqual(t.did.opened, []);
  // the second click of two doesn't draw: the double click must arrive
  const cell = t.proof(t.marks.response);
  await t.click(cell, { detail: 2 });
  assert.ok(cell.isConnected);
  cell.dispatch("dblclick");
  await t.pass(10);
  assert.equal(t.did.opened.length, 1);
  await t.click(t.passage(t.marks.none).querySelector("button"));
  assert.equal(t.did.opened.length, 2);
  // opened again, the window is as it was left
  t.closeWorkbenches();
  await t.show();
  assert.equal(t.all(".zest-question-passage").length, 4);
});

test("one tab stop; the arrow keys go through questions, cells and passages", async () => {
  const t = setup();
  await t.show();
  const walk = async (...keys) => {
    const seen = [];
    for (const key of keys) {
      await t.press(key);
      seen.push(t.focused());
      assert.equal(t.all('.zest-questions [tabindex="0"]').length, 1);
    }
    return seen;
  };
  const proof = (mark) => `proof-q1-user/${mark.key}`;
  assert.equal(t.focused(), "question-q1", "the keyboard is there at once");
  assert.deepEqual(
    await walk("ArrowDown", "ArrowRight", "ArrowRight", "ArrowDown"),
    [
      "conclusion-q1",
      proof(t.marks.none),
      proof(t.marks.survival),
      proof(t.marks.response),
    ],
  );
  assert.deepEqual(await walk("ArrowDown", "ArrowLeft", "End", "Home"), [
    "gather-q2",
    "question-q2",
    "new",
    "question-q1",
  ]);
  await t.press("Enter");
  assert.equal(t.focused(), "question-q1");
  assert.deepEqual(await walk("ArrowDown", "ArrowDown"), [
    "conclusion-q1",
    `passage-q1-user/${t.marks.none.key}`,
  ]);
  await t.press("Enter");
  assert.equal(t.did.opened.length, 1, "Enter on a passage goes to its page");
  await t.press("Home");
  await t.press("Enter");
  assert.equal(t.focused(), "question-q1");
});

test("a conclusion is written where it stands: every letter is kept, all of it is one step", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("conclusion-q1"));
  const field = t.field();
  assert.equal(t.page().activeElement, field);
  await t.type("It");
  assert.equal(t.one().questions[0].conclusion, "It", "not only at the end");
  await t.type("It  ni", { isComposing: true });
  assert.equal(t.one().questions[0].conclusion, "It", "still being composed");
  assert.equal(t.field(), field, "nothing is drawn under the reader's hands");
  field.value = "It does.\nMostly. ";
  field.dispatch("compositionend");
  assert.equal(t.one().questions[0].conclusion, "It does. Mostly. ");
  const enter = await t.press("Enter", field, { isComposing: true });
  assert.ok(!enter.defaultPrevented && t.field(), "that one chose a word");
  await t.press("Enter", field);
  assert.equal(t.one().questions[0].conclusion, "It does. Mostly.");
  assert.equal(t.focused(), "conclusion-q1");
  assert.equal(t.field(), null);
  t.syntheses.undo(t.one().id);
  assert.equal(t.one().questions[0].conclusion, "");
});

test("Escape brings the words back, and even that can be undone; leaving keeps them", async () => {
  const t = setup();
  await t.show();
  await t.press("F2", t.at("question-q1"));
  await t.type("Spoilt");
  await t.press("Escape");
  assert.deepEqual(t.asked(), [FIRST, SECOND]);
  assert.ok(t.bench() && !t.bench().closed, "the window stays");
  t.syntheses.undo(t.one().id);
  await t.pass(10);
  assert.deepEqual(t.asked(), ["Spoilt", SECOND]);
  await t.press("F2", t.at("question-q1"));
  await t.type("  ");
  await t.press("Enter");
  assert.deepEqual(t.asked(), ["Spoilt", SECOND], "a question is never empty");

  // from one thing that is written straight to the next
  await t.click(t.at("conclusion-q1"));
  await t.type("Left");
  const next = t.at("conclusion-q2");
  next.dispatch("mousedown");
  t.page().activeElement.blur?.();
  next.dispatch("mouseup");
  next.click();
  await t.pass(50);
  assert.equal(t.one().questions[0].conclusion, "Left");
  assert.equal(t.all(".zest-questions textarea").length, 1);
  assert.equal(t.focused(), "conclusion-q2");

  // another window comes to the front: that is not leaving
  const field = t.field();
  t.bench().document.hasFocus = () => false;
  field.dispatch("blur");
  assert.equal(t.field(), field);
  t.bench().document.hasFocus = () => true;
  field.dispatch("blur");
  await t.pass(50);
  assert.equal(t.field(), null);
});

test("what another window changes waits until the sentence is finished", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("conclusion-q1"));
  const field = t.field();
  await t.type("Mine");
  t.change((all) => t.model.write(all, "q2", { conclusion: "Theirs" }));
  await t.pass(50);
  assert.equal(t.field(), field);
  assert.equal(field.value, "Mine");
  assert.doesNotMatch(t.at("conclusion-q2").textContent, /Theirs/);
  await t.type("Mine too");
  await t.press("Enter");
  assert.match(t.at("conclusion-q1").textContent, /Mine too/);
  assert.match(t.at("conclusion-q2").textContent, /Theirs/);

  // what is typed there is seen here as it goes on
  const step = Symbol("there");
  t.change((all) => t.model.write(all, "q2", { conclusion: "Live" }), step);
  await t.pass(10);
  assert.match(t.at("conclusion-q2").textContent, /Live/);
});

test("the first question is asked on the empty page, the next ones with N", async () => {
  const t = setup({ empty: true });
  await t.show();
  assert.equal(t.focused(), "first");
  assert.equal(t.field().placeholder, "synthesis-question-hint");
  await t.press("Escape");
  assert.ok(t.find(".zest-question-first") && !t.bench().closed);
  t.field().focus();
  await t.type(FIRST);
  assert.equal(t.one().questions[0].text, FIRST);
  await t.press("Enter");
  assert.deepEqual(t.asked(), [FIRST]);
  assert.match(t.focused(), /^question-/);
  await t.press("n");
  await t.type(SECOND);
  await t.press("Enter");
  assert.deepEqual(t.asked(), [FIRST, SECOND]);
  await t.press("n");
  await t.type("Never mind");
  await t.press("Escape");
  assert.deepEqual(t.asked(), [FIRST, SECOND]);
  assert.equal(t.focused(), "new");
  await t.click(t.find(".zest-question-side > button"));
  assert.ok(t.find(".zest-questions").hidden, "to where passages are picked");
  assert.equal(t.all(".zest-evidence .zest-passage").length, 4);
});

test("a key figure can be corrected, left empty, and be the passage's own again", async () => {
  const t = setup();
  await t.show();
  const figure = () =>
    t
      .one()
      .questions[0].evidence.find(
        ({ ref }) => ref === `user/${t.marks.survival.key}`,
      ).figure;
  const write = async (text) => {
    await t.press("F2", t.proof(t.marks.survival));
    await t.type(text);
    await t.press("Enter");
  };
  await write("HR 0.64, p. 9");
  assert.equal(figure(), "HR 0.64, p. 9");
  assert.match(t.proof(t.marks.survival).textContent, /HR 0\.64, p\. 9$/);
  await write("");
  assert.equal(figure(), "");
  await write("HR 0.64");
  assert.equal(figure(), undefined);
  t.proof(t.marks.after).focus();
  await t.press("F2");
  assert.equal(t.field(), null, "limits have words, not figures");
});

test("what has gone is still named, says why, and comes back", async () => {
  const t = setup();
  await t.show();
  const [late] = t.library;
  await t.Zotero.Items.trashTx([late.id]);
  await t.pass(1500);
  assert.equal(
    t.proof(t.marks.survival).textContent,
    "Was 1999 synthesis-gone-trash",
  );
  assert.equal(t.find(".zest-page-scope").textContent, "synthesis-holds[1, 4]");
  late.deleted = false;
  await t.notify("modify", "item", [late.id]);
  await t.pass(1500);
  assert.match(t.proof(t.marks.survival).textContent, /^Zhou 2022/);
});

test("the search shows or hides whole questions, and is over in another view", async () => {
  const t = setup();
  await t.show();
  const field = t.find(".zest-page-search input");
  const search = async (text) => {
    field.value = text;
    field.dispatch("input");
    await t.pass(10);
  };
  await search("zhou longer");
  assert.deepEqual(t.asked(), [FIRST]);
  assert.equal(t.all(".zest-proof-line").length, 4, "with all its evidence");
  await search("safe");
  assert.deepEqual(t.asked(), [SECOND]);
  await search("nowhere");
  assert.ok(t.find(".zest-questions").hidden);
  assert.match(t.find(".zest-page-empty").textContent, /question-none/);
  await t.view("marks");
  assert.equal(t.find(".zest-page-search input").value, "");
  await t.view("map");
  assert.deepEqual(t.asked(), [FIRST, SECOND]);
  assert.equal(t.find(".zest-page-empty").hidden, true);
});

test("annotations are read when they are looked at; asking for papers leads there", async () => {
  const t = setup();
  let reads = 0;
  const { getAll } = t.Zotero.Items;
  t.Zotero.Items.getAll = (...args) => {
    reads++;
    return getAll(...args);
  };
  await t.show();
  await t.notify("modify", "item", [t.library[0].id]);
  await t.pass(1500);
  assert.equal(reads, 0);
  t.bench().document.querySelector('[data-scope="library-1"]').click();
  await t.pass(500);
  assert.ok(reads > 0);
  assert.equal(t.all(".zest-evidence .zest-passage").length, 4);
  assert.ok(t.find(".zest-questions").hidden);
  // behind another page nothing is drawn, and it has caught up on return
  await t.view("map");
  t.tabTo("reading");
  await t.pass(500);
  t.change((all) => t.model.write(all, "q1", { text: "Changed meanwhile" }));
  await t.pass(50);
  assert.deepEqual(t.texts(".zest-question-text", "synthesis"), [
    FIRST,
    SECOND,
  ]);
  t.tabTo("synthesis");
  await t.pass(500);
  assert.deepEqual(t.asked(), ["Changed meanwhile", SECOND]);
  assert.deepEqual(t.did.logged, []);
});

test("the last characters of a question in Chinese stay on one line", async () => {
  const t = setup({ empty: true });
  const text = "新辅助免疫治疗能否改善可切除肺癌的生存吗？";
  t.change((all) => t.model.addQuestion(all, "q1", text));
  t.change((all) => t.model.addQuestion(all, "q2", FIRST));
  await t.show();
  assert.deepEqual(t.asked(), [text, FIRST]);
  assert.deepEqual(t.texts(".zest-question-tail"), ["的生存吗？"]);
  const { pageCSS } = t.harness.load("src/workbench/styles.ts");
  assert.match(pageCSS(), /\.zest-question-tail \{ white-space: nowrap; \}/);
  // Gecko knows no such value, and says nothing
  assert.doesNotMatch(pageCSS(), /text-wrap: pretty/);
});

/* ------------------------------------------------------------------ */
/* 证据详情                                                            */

test("the details show every passage in full, a ground for each side and none for the limits", async () => {
  const t = setup();
  await t.show();
  await t.view("detail");
  assert.deepEqual(t.asked(), [FIRST, SECOND]);
  assert.equal(t.all(".zest-proof").length, 0);
  assert.equal(t.find(".zest-pool").hidden, false, "what is left is at hand");
  const [box, next] = t.all(".zest-question");
  assert.deepEqual(
    box
      .querySelectorAll(".zest-question-label")
      .map((label) => label.textContent),
    ["synthesis-side-for", "synthesis-side-against", "synthesis-side-limits"],
  );
  const [helps, doesNot, limits] = box.querySelectorAll(".zest-question-block");
  assert.ok(helps.classList.contains("zest-hue-blue"));
  assert.ok(doesNot.classList.contains("zest-hue-orange"));
  assert.doesNotMatch(limits.className, /zest-hue/);
  for (const source of box.querySelectorAll(".zest-annot-source"))
    assert.doesNotMatch(source.className, /zest-hue/, "not the annotation's");
  assert.equal(
    t.passage(t.marks.after).textContent,
    "Ames 2017 · synthesis-page[4] Given after surgery only. 限于术后",
  );
  const facing = box.querySelector(".zest-question-facing");
  const share = parseInt(facing.style.getPropertyValue("--zest-share"), 10);
  assert.ok(share > 50 && share <= 68, `${share}: where there is more to read`);
  assert.ok(next.querySelector(".zest-question-alone > button"), "add some");
  // with one side alone there is nothing to share
  t.passage(t.marks.none).focus();
  await t.press("Delete");
  assert.equal(
    t.find(".zest-question-facing").style.getPropertyValue("--zest-share"),
    "",
  );
  assert.equal(t.all(".zest-question-block").length, 2);
  assert.deepEqual(t.did.logged, []);
});

test("in the details the same keys walk, sort and write", async () => {
  const t = setup();
  await t.show();
  await t.press("ArrowRight", t.at("conclusion-q1"));
  const name = (mark) => `passage-q1-user/${mark.key}`;
  assert.equal(t.focused(), `proof-q1-user/${t.marks.none.key}`);
  await t.view("detail");
  assert.equal(
    t.find('.zest-questions [tabindex="0"]').dataset.focus,
    name(t.marks.none),
    "the place is the same one as before",
  );
  t.at("question-q1").focus();
  const walk = async (...keys) => {
    const seen = [];
    for (const key of keys) {
      await t.press(key);
      seen.push(t.focused());
    }
    return seen;
  };
  const { survival, response, none, after } = t.marks;
  assert.deepEqual(
    await walk("ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown"),
    [
      "conclusion-q1",
      name(survival),
      name(response),
      name(after),
      "question-q2",
    ],
  );
  await walk("ArrowUp", "ArrowUp");
  assert.deepEqual(
    await walk("ArrowRight", "ArrowDown", "ArrowUp", "ArrowUp", "ArrowDown"),
    [name(none), name(after), name(response), name(survival), name(response)],
  );
  assert.deepEqual(await walk("ArrowRight", "ArrowUp"), [
    name(none),
    "conclusion-q1",
  ]);
  // to the other side, and back
  t.passage(none).focus();
  await t.press("1");
  assert.equal(t.one().questions[0].evidence.at(-1).side, "for");
  assert.equal(t.focused(), name(none));
  await t.press("z", t.passage(none), { ctrlKey: true });
  // the figure is written at the end of its passage, and stays in sight
  await t.press("F2", t.passage(survival));
  assert.equal(t.field().value, "HR 0.64");
  await t.type("HR 0.64, adjusted");
  await t.press("Enter");
  assert.match(
    t.passage(survival).textContent,
    /synthesis-figure HR 0\.64, adjusted$/,
  );
  assert.equal(t.focused(), name(survival));
  // the question itself is reworded with a click
  await t.click(t.at("question-q2"));
  await t.type("Is it really safe?");
  await t.press("Enter");
  assert.deepEqual(t.asked(), [FIRST, "Is it really safe?"]);
  assert.deepEqual(t.did.logged, []);
});

test("below the cells the sides stand as the cells do", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("question-q1"));
  assert.deepEqual(t.texts(".zest-question-label"), [
    "synthesis-side-against",
    "synthesis-side-for",
    "synthesis-side-limits",
  ]);
});

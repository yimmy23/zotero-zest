const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

/* 未归类: what is put aside, and giving it to the sides of a question. */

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
      { text: "No difference (HR 1.03).", page: 3 },
      { text: "Given after surgery only.", comment: "限于术后", page: 4 },
    ],
  },
];

const lines = (popup) =>
  popup.childNodes.filter((line) => line.hasAttribute("label"));
const labels = (popup) => lines(popup).map((one) => one.getAttribute("label"));
const FOR = "synthesis-side-for";
const AGAINST = "synthesis-side-against";

/** Two questions without evidence, unless told otherwise. */
function setup({ questions = ["Does it help?", "Is it safe?"], picked } = {}) {
  const app = workbench({ papers: PAPERS });
  const model = app.harness.load("src/synthesis/model.ts");
  const { syntheses } = app.harness.load("src/synthesis/store.ts");
  const { picksOf } = app.harness.load("src/annots/picks.ts");
  const marks = app.library.flatMap((paper) =>
    app.items.get(paper.getAttachments()[0]).getAnnotations(),
  );
  const picks = picksOf(app.main);
  const one = () => syntheses.of(app.main);
  const change = (edit) => syntheses.change(one().id, edit);
  questions.forEach((text, i) =>
    change((all) => model.addQuestion(all, `q${i + 1}`, text)),
  );
  app.Zotero.EditorInstance = { createNoteFromAnnotations: async () => {} };
  /** the syntheses that a note was made of, and how each of them ends */
  const made = [];
  let outcome = { used: 3, missing: 0, long: false };
  app.harness.load("src/synthesis/note.ts").createSynthesisNote = async (
    ...args
  ) => {
    made.push(args);
    await outcome.wait;
    if (outcome.error) throw new Error(outcome.error);
    return { note: new app.Item("note"), ...outcome };
  };
  if (picked) picks.set(picked.map((i) => `1/${marks[i].key}`));
  const at = (name) => app.find(`[data-focus="${name}"]`);
  return {
    ...app,
    picks,
    marks,
    one,
    change,
    model,
    at,
    toggle: () => at("pool"),
    pool: () => app.find(".zest-pool"),
    row: (i) => at(`pool-user/${marks[i].key}`),
    mark: (i) => at(`mark-1/${marks[i].key}`),
    proof: (i, id = "q1") => at(`proof-${id}-user/${marks[i].key}`),
    focused: () => app.page().activeElement?.dataset.focus,
    said: () => app.texts(".zest-notice-text"),
    spoken: () => app.find('.zest-page > [role="status"]').textContent,
    /** "for 0,2": what a question has */
    has: (id = "q1") =>
      Array.from(
        one().questions.find((question) => question.id === id).evidence,
        ({ ref, side }) =>
          `${side} ${marks.findIndex(({ key }) => ref === `user/${key}`)}`,
      ),
    view: (name) => app.click(`button[data-value="${name}"]`),
    async type(text) {
      const field = app.page().activeElement;
      field.value = text;
      field.dispatch("input");
      await app.pass(20);
    },
    show: () => app.open("synthesis"),
    made,
    noteIs: (next) => (outcome = { ...outcome, ...next }),
    texts: app.texts,
    asked: () => Array.from(one().questions, ({ text }) => text),
    put: (i, side = "for", id = "q1", more) =>
      change((all) =>
        model.place(
          all,
          id,
          { ref: `user/${marks[i].key}`, was: "was", ...more },
          side,
        ),
      ),
    /** the menu of a node; then a line of it, or one in the menus beside it */
    async menu(node) {
      node.dispatch("mousedown", { button: 2 });
      node.dispatch("contextmenu", { button: 2 });
      await app.pass(10);
      return app.find("popupset").lastChild;
    },
    async pick(node, ...way) {
      let line = await this.menu(node);
      for (const label of way) {
        line = lines(line).find((one) => one.getAttribute("label") === label);
        assert.ok(line, label);
        assert.ok(!line.hasAttribute("disabled"), label);
        if (line.tagName.toLowerCase() === "menu") line = line.firstChild;
      }
      line.dispatch("command");
      app.find("popupset").lastChild.hidePopup();
      await app.pass(10);
    },
    undo: (more) => app.press("z", undefined, { ctrlKey: true, ...more }),
    offer: () => app.find(".zest-notice-action"),
  };
}

test("it is there beside 标注 and put away beside 证据分布, until the reader says otherwise", async () => {
  const t = setup({ picked: [0, 2] });
  await t.show();
  assert.ok(
    t.pool().lastElementChild.contains(t.at("pool-target")),
    "nothing is below the buttons",
  );
  assert.ok(t.pool().hidden);
  assert.equal(t.toggle().textContent, "synthesis-pool-count[2]");
  assert.equal(t.all(".zest-pool .zest-annot-card").length, 0, "not read yet");
  await t.click(t.toggle());
  assert.equal(t.pool().hidden, false);
  assert.equal(t.toggle().getAttribute("aria-pressed"), "true");
  assert.equal(t.all(".zest-pool .zest-annot-card").length, 2);
  await t.view("marks");
  assert.equal(t.pool().hidden, false);
  await t.click(t.toggle());
  assert.ok(t.pool().hidden);
  t.closeWorkbenches();
  await t.show();
  assert.ok(t.pool().hidden, "as it was left in this window");
  await t.view("map");
  assert.equal(t.pool().hidden, false);
  assert.deepEqual(t.did.logged, []);
});

test("in a narrow window it waits to be asked for, and stands below", async () => {
  const t = setup({ picked: [0] });
  await t.show();
  await t.view("marks");
  assert.equal(t.pool().hidden, false);
  const page = t.page().defaultView;
  page.top.innerWidth = 700;
  page.dispatch("resize");
  assert.ok(t.pool().hidden);
  assert.ok(t.find(".zest-page").classList.contains("zest-page-stacked"));
  await t.click(t.toggle());
  assert.equal(t.pool().hidden, false);
});

test("1, 2 and 3 empty the list with the keyboard alone: each time the next one is at hand", async () => {
  const t = setup({ picked: [0, 1, 2, 3] });
  await t.show();
  await t.click(t.toggle());
  assert.equal(t.all('.zest-pool-list [tabindex="0"]').length, 1);
  await t.click(t.at("question-q1"));
  t.row(0).focus();
  await t.press("1");
  assert.deepEqual(t.has(), ["for 0"]);
  assert.equal(t.page().activeElement, t.row(1));
  assert.equal(
    t.spoken(),
    "synthesis-filed[Does it help?, synthesis-side-for]",
  );
  assert.deepEqual(t.said(), [], "the page shows it");
  await t.press("ArrowDown");
  await t.press("2");
  assert.equal(t.page().activeElement, t.row(3));
  await t.press("3");
  assert.equal(t.page().activeElement, t.row(1), "the last one left");
  await t.press("Delete");
  assert.deepEqual(t.has(), ["for 0", "against 2", "limits 3"]);
  assert.equal(t.one().loose.length, 0);
  assert.equal(t.find(".zest-pool-empty").hidden, false);
  assert.ok(t.find(".zest-questions").contains(t.page().activeElement));
});

test("the buttons below give the one at hand to the question named there, which can be another", async () => {
  const t = setup({ picked: [0, 1] });
  await t.show();
  await t.click(t.toggle());
  const name = () => t.at("pool-target").textContent;
  assert.equal(name(), "Is it safe?", "the newest");
  await t.click(t.at("question-q1"));
  assert.equal(name(), "Does it help?", "where the reader was");
  await t.press("q");
  const lines = t.find("popupset").lastChild;
  assert.deepEqual(
    lines.childNodes
      .filter((line) => line.getAttribute("label"))
      .map((line) => line.getAttribute("label")),
    ["Does it help?", "Is it safe?", "synthesis-question-new"],
  );
  lines.choose("Is it safe?");
  assert.equal(name(), "Is it safe?");
  await t.click(t.row(1));
  const [, against] = t.all(".zest-pool-sides button");
  await t.click(against);
  assert.deepEqual(t.has("q2"), ["against 1"]);
  await t.click(against);
  assert.deepEqual(t.has("q2"), ["against 1", "against 0"]);
  assert.ok(against.disabled);

  // a new one is written in the same place
  await t.press("q");
  t.find("popupset").lastChild.choose("synthesis-question-new");
  await t.type("And the cost?");
  assert.equal(t.one().questions[2].text, "And the cost?");
  await t.press("Enter");
  assert.equal(name(), "And the cost?");
});

test("without a question one is asked for first, and then it goes there", async () => {
  const t = setup({ questions: [] });
  await t.show();
  await t.view("marks");
  await t.click(t.toggle());
  t.mark(2).focus();
  await t.press("1");
  const field = t.page().activeElement;
  assert.equal(field.placeholder, "synthesis-question-hint");
  await t.press("Escape");
  assert.equal(t.one().questions.length, 0);
  assert.equal(t.page().activeElement, t.mark(2));
  assert.ok(!t.bench().closed);
  await t.press("2");
  await t.type("Does it help?");
  await t.press("Enter");
  const [{ id }] = t.one().questions;
  assert.deepEqual(t.has(id), ["against 2"]);
  assert.equal(t.page().activeElement, t.mark(2));
});

test("in 标注 a key files what is under it, in sight and out loud", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("question-q1"));
  await t.view("marks");
  t.mark(0).focus();
  await t.press("1");
  const label = (i) => t.mark(i).querySelector(".zest-passage-filed");
  assert.deepEqual(t.has(), ["for 0"]);
  assert.equal(t.focused(), t.mark(0).dataset.focus, "the keyboard stays");
  assert.equal(label(0).textContent, "synthesis-side-for");
  assert.deepEqual(t.said(), []);
  await t.press("2");
  assert.deepEqual(t.has(), ["against 0"]);
  assert.equal(label(0).textContent, "synthesis-side-against");

  // one in 未归类 leaves it; put away, a notice says where it went
  await t.click(t.mark(1));
  assert.deepEqual(t.texts(".zest-pool-head h2"), ["synthesis-pool-count[1]"]);
  await t.click(t.toggle());
  t.mark(1).focus();
  await t.press("3");
  assert.equal(t.one().loose.length, 0);
  assert.deepEqual(t.said(), [
    "synthesis-filed[Does it help?, synthesis-side-limits]",
  ]);

  // for another question it only says that it has been used
  await t.press("q");
  t.find("popupset").lastChild.choose("Is it safe?");
  await t.pass(10);
  assert.equal(label(0).textContent, "synthesis-filed-elsewhere");
  await t.press("1");
  assert.deepEqual(t.has("q2"), ["for 1"]);
  assert.deepEqual(t.has(), ["against 0", "limits 1"], "nothing moved there");
  t.find(".zest-page-search input").focus();
  await t.press("1");
  assert.equal(t.did.logged.length, 0);
});

test("a click on a filed one lets it stay, says where it is and leads there", async () => {
  const t = setup();
  t.change((all) =>
    t.model.place(all, "q1", { ref: `user/${t.marks[0].key}`, was: "" }, "for"),
  );
  await t.show();
  await t.view("marks");
  // a double click still opens the page, with nothing moving in between
  const mark = t.mark(0);
  mark.click();
  mark.click();
  mark.dispatch("dblclick");
  await t.pass(1000);
  assert.deepEqual(t.said(), []);
  assert.equal(t.did.opened.length, 1);
  await t.click(mark);
  await t.pass(100);
  assert.deepEqual(t.has(), ["for 0"]);
  assert.deepEqual(t.said(), [
    "synthesis-filed[Does it help?, synthesis-side-for]",
  ]);
  await t.click(".zest-notice-action");
  assert.equal(t.find(".zest-questions").hidden, false);
  assert.equal(t.page().activeElement, t.proof(0));
  assert.deepEqual(t.said(), []);
  await t.view("marks");
  await t.press(" ", t.mark(0));
  assert.equal(t.said().length, 1);
});

test("in 证据分布 the keys move evidence to another side, and Delete puts it back", async () => {
  const t = setup();
  const put = (id, i, more) =>
    t.change((all) =>
      t.model.place(
        all,
        id,
        { ref: `user/${t.marks[i].key}`, was: "was", ...more },
        "for",
      ),
    );
  put("q1", 0, { figure: "mine" });
  put("q1", 2);
  put("q2", 0);
  t.Zotero.isMac = false;
  await t.show();
  t.proof(0).focus();
  await t.press("2");
  assert.deepEqual(t.has(), ["for 2", "against 0"]);
  assert.equal(t.page().activeElement, t.proof(0), "the keyboard goes along");
  assert.match(t.proof(0).textContent, /mine/);
  assert.deepEqual(t.has("q2"), ["for 0"]);
  await t.press("Backspace");
  assert.equal(t.has().length, 2, "only where that key deletes");
  await t.press("Delete");
  assert.deepEqual(t.has(), ["for 2"]);
  assert.equal(t.one().loose.length, 0, "the other question has it");
  assert.deepEqual(t.said(), [
    "synthesis-filed[Is it safe?, synthesis-side-for]",
  ]);
  t.proof(0, "q2").focus();
  await t.press("Delete");
  t.proof(2).focus();
  await t.press("Delete");
  assert.equal(t.one().loose.length, 2);
  assert.equal(t.said().at(-1), "synthesis-put-back");
  assert.match(t.focused(), /^question-|^gather-/);
  assert.deepEqual(t.did.logged, []);
});

test("annotations are added for the question that asked for them", async () => {
  const t = setup();
  await t.show();
  await t.click(t.at("gather-q1"));
  assert.equal(t.at("pool-target").textContent, "Does it help?");
  await t.press("1", t.mark(3));
  assert.equal(t.has("q2").length, 0);
});

/* ---- menus ---- */

test("the menu of evidence: to another side, another question, one more, or back", async () => {
  const t = setup();
  t.put(0, "for", "q1", { figure: "mine" });
  await t.show();
  const popup = await t.menu(t.proof(0));
  assert.deepEqual(labels(popup), [
    "matrix-open",
    "menu-reveal.label",
    "anno-copy",
    `synthesis-to-side[${AGAINST}]`,
    "synthesis-to-side[synthesis-side-limits]",
    "synthesis-to-question",
    "synthesis-also-in",
    "synthesis-to-pool",
    "synthesis-figure-edit",
    "synthesis-figure-own",
  ]);
  popup.choose("anno-copy");
  assert.deepEqual(t.did.copied, ["Longer with the drug (HR 0.64)."]);
  await t.pick(t.proof(0), `synthesis-to-side[${AGAINST}]`);
  assert.deepEqual(t.has(), ["against 0"]);
  assert.equal(t.page().activeElement, t.proof(0));

  await t.pick(t.proof(0), "synthesis-also-in", "Is it safe?", FOR);
  assert.deepEqual([t.has(), t.has("q2")], [["against 0"], ["for 0"]]);
  assert.deepEqual(t.said(), [
    "matrix-copied",
    `synthesis-filed[Is it safe?, ${FOR}]`,
  ]);
  // it is there already: there is no other question to add it to
  const again = lines(await t.menu(t.proof(0)));
  assert.ok(again[6].hasAttribute("disabled"));

  await t.click(t.offer());
  assert.deepEqual([t.has(), t.has("q2")], [["against 0"], []]);
  await t.pick(t.proof(0), "synthesis-to-question", "Is it safe?", AGAINST);
  assert.deepEqual([t.has(), t.has("q2")], [[], ["against 0"]]);
  assert.match(t.proof(0, "q2").textContent, /mine/, "what was written too");

  await t.pick(t.proof(0, "q2"), "synthesis-figure-own");
  assert.match(t.proof(0, "q2").textContent, /HR 0.64/);
  assert.ok(
    !labels(await t.menu(t.proof(0, "q2"))).includes("synthesis-figure-own"),
  );
  await t.pick(t.proof(0, "q2"), "synthesis-figure-edit");
  assert.equal(t.page().activeElement.value, "HR 0.64");
  await t.press("Escape");
  await t.pick(t.proof(0, "q2"), "synthesis-to-pool");
  assert.equal(t.one().loose.length, 1);
  assert.deepEqual(t.did.logged, []);
});

test("a passage that is open below has the same menu, and F2 writes in the cell above", async () => {
  const t = setup();
  t.put(0);
  await t.show();
  await t.click(t.at("question-q1"));
  const passage = () => t.at(`passage-q1-user/${t.marks[0].key}`);
  passage().focus();
  await t.press("F2");
  assert.equal(t.page().activeElement.value, "HR 0.64");
  await t.type("0.64");
  await t.press("Enter");
  assert.equal(t.one().questions[0].evidence[0].figure, "0.64");
  await t.pick(passage(), `synthesis-to-side[${AGAINST}]`);
  assert.deepEqual(t.has(), ["against 0"]);
  assert.equal(t.page().activeElement, passage());
});

test("the menu of an annotation that has gone offers only what can still be done", async () => {
  const t = setup();
  t.put(0);
  t.marks[0].deleted = true;
  await t.show();
  const open = lines(await t.menu(t.proof(0))).filter(
    (line) => !line.hasAttribute("disabled"),
  );
  assert.deepEqual(
    open.map((line) => line.getAttribute("label")),
    [
      `synthesis-to-side[${AGAINST}]`,
      "synthesis-to-side[synthesis-side-limits]",
      "synthesis-to-question",
      "synthesis-also-in",
      "synthesis-to-pool",
    ],
  );
});

test("the menu in 未归类 gives to any question, whichever the buttons are for", async () => {
  const t = setup({ picked: [0, 1] });
  await t.show();
  await t.click(t.toggle());
  await t.pick(t.row(0), "synthesis-file-in", "Does it help?", AGAINST);
  assert.deepEqual(t.has(), ["against 0"]);
  assert.equal(t.at("pool-target").textContent, "Is it safe?");
  assert.deepEqual(t.said(), [`synthesis-filed[Does it help?, ${AGAINST}]`]);
  assert.equal(t.page().activeElement, t.row(1));
  await t.pick(t.row(1), "synthesis-unpick");
  assert.equal(t.one().loose.length, 0);
  assert.deepEqual(t.said(), [], "there is something newer to take back");

  const none = setup({ questions: [], picked: [0] });
  await none.show();
  await none.click(none.toggle());
  await none.pick(none.row(0), "synthesis-file-in", FOR);
  await none.type("Why?");
  await none.press("Enter");
  assert.deepEqual(none.has(none.one().questions[0].id), ["for 0"]);
});

test("a question is moved, past those that the search hides, and its keys stay with it", async () => {
  const t = setup({ questions: ["One a", "Two", "Three a"] });
  await t.show();
  t.at("question-q1").focus();
  await t.press("ArrowDown", undefined, { altKey: true });
  assert.deepEqual(t.asked(), ["Two", "One a", "Three a"]);
  assert.equal(t.focused(), "question-q1");
  assert.equal(t.spoken(), "synthesis-question-moved[2]");
  await t.press("ArrowUp", undefined, { altKey: true });
  await t.press("ArrowUp", undefined, { altKey: true });
  assert.deepEqual(t.asked(), ["One a", "Two", "Three a"], "no further");
  const [, up, down] = lines(await t.menu(t.at("question-q1")));
  assert.ok(up.hasAttribute("disabled") && !down.hasAttribute("disabled"));

  t.find(".zest-page-search input").enter("a", { leave: false });
  await t.pass(50);
  await t.pick(t.at("question-q3"), "synthesis-question-up");
  assert.deepEqual(t.asked(), ["Three a", "One a", "Two"]);
});

test("a question goes, its evidence does not, and both can be had back", async () => {
  const t = setup();
  t.put(0);
  t.put(1);
  t.put(1, "for", "q2");
  await t.show();
  const before = t.one();
  await t.pick(t.at("conclusion-q1"), "synthesis-question-delete");
  assert.deepEqual(t.asked(), ["Is it safe?"]);
  assert.equal(t.one().loose.length, 1, "the other one is still in a question");
  assert.deepEqual(t.said(), ["synthesis-question-deleted[1]"]);
  assert.equal(t.focused(), "conclusion-q2");
  await t.click(t.offer());
  assert.equal(t.one(), before);
  assert.deepEqual(t.said(), []);

  // the same from the button beside the question, down to the last one
  for (let i = 0; i < 2; i++) {
    await t.click(t.find(".zest-question-more"));
    t.find("popupset").lastChild.choose("synthesis-question-delete");
    await t.pass(10);
  }
  assert.equal(t.focused(), "first");
  await t.undo();
  await t.undo();
  assert.equal(t.one(), before, "an untouched field has nothing of its own");
  await t.undo({ shiftKey: true });
  assert.deepEqual(t.asked(), ["Is it safe?"]);
  assert.deepEqual(t.did.logged, []);
});

/* ---- back and forth ---- */

test("Ctrl+Z takes back step by step and Shift does it again, but a field keeps its own", async () => {
  const t = setup({ picked: [0] });
  await t.show();
  await t.click(t.toggle());
  t.row(0).focus();
  await t.press("3");
  t.proof(0, "q2").focus();
  await t.press("1");
  await t.undo();
  assert.deepEqual(t.has("q2"), ["limits 0"]);
  assert.equal(t.page().activeElement, t.proof(0, "q2"), "the keys go along");
  assert.equal(t.spoken(), "notice-undone");
  await t.undo();
  assert.equal(t.one().loose.length, 1);
  await t.undo({ shiftKey: true });
  await t.press("Z", undefined, { metaKey: true, shiftKey: true });
  assert.deepEqual(t.has("q2"), ["for 0"]);
  assert.equal(t.spoken(), "synthesis-redone");

  await t.press("Enter", t.at("conclusion-q2"));
  await t.type("Yes");
  const event = await t.undo();
  assert.ok(!event.defaultPrevented);
  assert.equal(t.one().questions[1].conclusion, "Yes");
  await t.press("Enter");
  await t.undo();
  assert.equal(t.one().questions[1].conclusion, "");
  assert.deepEqual(t.has("q2"), ["for 0"]);
});

test("the offer to undo is for the last change only", async () => {
  const t = setup({ picked: [0, 1] });
  await t.show();
  t.put(2);
  await t.pass(10);
  t.proof(2).focus();
  await t.press("Delete");
  assert.ok(t.offer());
  // somebody else, perhaps in another window, goes on
  t.put(3);
  assert.equal(t.offer(), null);
  assert.deepEqual(t.said(), []);

  // what changes nothing offers nothing
  await t.view("marks");
  await t.click(t.toggle());
  t.mark(2).focus();
  await t.press("1");
  const before = t.one();
  assert.ok(t.offer());
  await t.press("1");
  assert.equal(t.one(), before);
  assert.equal(t.said().length, 1);
  assert.equal(t.offer(), null);
});

/* ---- the note ---- */

test("the note is of the questions, and says what is not in it", async () => {
  const t = setup({ picked: [3] });
  t.put(0);
  await t.show();
  let ready;
  t.noteIs({ missing: 1, long: true, wait: new Promise((r) => (ready = r)) });
  const button = t.at("note");
  await t.click(button);
  await t.click(button);
  assert.equal(t.made.length, 1, "one at a time");
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.deepEqual(t.said(), ["synthesis-note-making"]);
  ready();
  await t.pass(10);
  assert.deepEqual(t.said(), ["synthesis-note-result[3, 1, 1, true]"]);
  assert.ok(!button.hasAttribute("aria-busy"));
  assert.equal(t.made[0][0], t.one());
  await t.click(t.offer());
  assert.equal(t.main.ZoteroPane.getSelectedItems()[0].kind, "note");

  await t.pick(t.at("question-q2"), "synthesis-question-note");
  assert.deepEqual(
    Array.from(t.made[1][0].questions, ({ id }) => id),
    ["q2"],
  );
  assert.equal(t.said()[0], "synthesis-note-result[3, 0, 1, true]");
  t.noteIs({ error: "no" });
  await t.click(button);
  assert.deepEqual(t.said(), ["synthesis-note-failed"]);
  assert.ok(!button.hasAttribute("aria-busy"));
});

test("without questions the note is of 未归类, and without anything there is none", async () => {
  const t = setup({ questions: [] });
  await t.show();
  assert.ok(t.at("note").disabled);
  await t.type("W");
  assert.ok(!t.at("note").disabled, "from the first letter of a question");
  await t.type("");
  assert.ok(t.at("note").disabled);
  const rows = [];
  t.Zotero.EditorInstance.createNoteFromAnnotations = async (all) => {
    rows.push(...all);
    return new t.Item("note");
  };
  t.picks.set([`1/${t.marks[1].key}`]);
  await t.pass(10);
  await t.click(t.at("note"));
  assert.deepEqual(rows, [t.marks[1]]);
  assert.equal(t.made.length, 0);
  assert.deepEqual(t.said(), ["synthesis-note-made[1]"]);
});

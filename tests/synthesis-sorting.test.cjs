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
  };
}

test("it is there beside 标注 and put away beside 证据分布, until the reader says otherwise", async () => {
  const t = setup({ picked: [0, 2] });
  await t.show();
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

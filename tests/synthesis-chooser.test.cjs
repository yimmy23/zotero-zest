const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

/* Several syntheses, and what is written of one to a file. */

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
      { text: "Given after surgery only.", comment: "限于术后", page: 4 },
    ],
  },
];
const BASE = "matrix-title";

function setup({ empty = false } = {}) {
  const app = workbench({ papers: PAPERS });
  const model = app.harness.load("src/synthesis/model.ts");
  const { syntheses } = app.harness.load("src/synthesis/store.ts");
  const marks = app.library.flatMap((paper) =>
    app.items.get(paper.getAttachments()[0]).getAnnotations(),
  );
  const one = () => syntheses.of(app.main);
  const change = (edit) => syntheses.change(one().id, edit);
  const loose = (mark) => ({ ref: `user/${mark.key}`, was: "Was 1999: x" });
  const put = (id, mark, side) =>
    change((all) => model.place(all, id, loose(mark), side));
  if (!empty) {
    const [survival, response, none, after] = marks;
    change((all) => model.addQuestion(all, "q1", "Does it *help*?"));
    change((all) => model.addQuestion(all, "q2", "Is it safe?"));
    change((all) => model.write(all, "q1", { conclusion: "Mostly." }));
    put("q1", after, "limits");
    put("q1", none, "for");
    put("q1", survival, "for");
    put("q2", survival, "against");
    change((all) => model.addLoose(all, loose(response)));
  }
  app.answers.file = "/tmp/out";
  const popup = () => app.find("popupset").lastChild;
  return {
    ...app,
    model,
    syntheses,
    marks,
    one,
    change,
    popup,
    show: () => app.open("synthesis"),
    view: (name) => app.click(`button[data-value="${name}"]`),
    name: () => app.find(".zest-page-bar h1").textContent,
    /** each of them, the one in front with a star */
    names: async () => {
      await app.click(".zest-synthesis-name");
      const lines = popup().querySelectorAll('[type="radio"]');
      popup().hidePopup();
      return lines.map(
        (line) =>
          line.getAttribute("label") +
          (line.hasAttribute("checked") ? "*" : ""),
      );
    },
    async choose(label) {
      await app.click(".zest-synthesis-name");
      popup().choose(label);
      await app.pass(50);
    },
    async type(text) {
      const field = app.page().activeElement;
      field.value = text;
      field.dispatch("input");
      await app.pass(20);
    },
    said: () => app.texts(".zest-notice-text"),
    asked: () => app.texts(".zest-question-text"),
    async export(kind, menu) {
      const button = app
        .all("button")
        .find((node) => node.textContent === "matrix-export");
      assert.ok(!button.disabled && !button.hidden);
      await app.click(button);
      const line = menu ? popup().childNodes[menu - 1] : popup();
      line.querySelector(`[label="${kind}"]`).dispatch("command");
      await app.pass(100);
      return app.files.get("/tmp/out");
    },
  };
}

test("a new synthesis has a name of its own, which is written over at once", async () => {
  const t = setup();
  await t.show();
  assert.equal(t.name(), BASE);
  await t.click(t.find('[data-focus="question-q1"]'));
  const [first] = t.syntheses.list;
  await t.choose("synthesis-new");
  const field = t.page().activeElement;
  assert.equal(field.value, `${BASE} 2`);
  assert.deepEqual(t.asked(), [], "it is empty");
  await t.type("Safety");
  await t.press("Enter");
  assert.equal(t.name(), "Safety");
  assert.ok(t.page().activeElement.classList.contains("zest-synthesis-name"));
  assert.deepEqual(await t.names(), [BASE, "Safety*"]);

  await t.choose(BASE);
  assert.equal(t.one().id, first.id);
  assert.equal(t.asked().length, 2);
  // Escape and nothing at all leave the name as it was
  for (const key of ["Escape", "Enter"]) {
    await t.choose("synthesis-name-edit");
    await t.type(key === "Escape" ? "Spoilt" : " ");
    await t.press(key);
    assert.equal(t.name(), BASE);
  }
  assert.ok(!t.bench().closed);
  assert.deepEqual(t.did.logged, []);
});

test("annotations go to a question of the synthesis in front, not of the last one", async () => {
  const t = setup();
  await t.show();
  t.find('[data-focus="question-q1"]').dispatch("mousedown");
  await t.view("detail");
  assert.equal(t.find(".zest-pool-target").textContent, "Does it *help*?");
  await t.choose("synthesis-new");
  await t.press("Enter");
  assert.equal(
    t.find(".zest-pool-target").textContent,
    "synthesis-question-hint",
  );
  await t.choose(BASE);
  assert.equal(
    t.find(".zest-pool-target").textContent,
    "Is it safe?",
    "the newest, as at first",
  );
});

test("one with questions is deleted after a question, and comes back with Undo or Ctrl+Z", async () => {
  const t = setup();
  await t.show();
  const { id } = t.one();
  t.answers.confirm = false;
  await t.choose("synthesis-delete");
  assert.equal(t.did.asked.at(-1).title, `synthesis-delete-title[${BASE}]`);
  assert.equal(t.syntheses.list.length, 1);
  t.answers.confirm = true;
  for (const back of ["button", "key"]) {
    await t.choose("synthesis-delete");
    assert.equal(t.syntheses.list.length, 0);
    assert.deepEqual(t.asked(), []);
    assert.deepEqual(t.said(), [`synthesis-deleted[${BASE}]`]);
    if (back === "button") await t.click(".zest-notice-action");
    else await t.press("z", t.find(".zest-synthesis-name"), { ctrlKey: true });
    assert.equal(t.one().id, id);
    assert.equal(t.asked().length, 2);
    assert.deepEqual(t.said(), []);
  }
  // an empty one is not worth a question
  const before = t.did.asked.length;
  await t.choose("synthesis-new");
  await t.press("Enter");
  await t.choose("synthesis-delete");
  assert.equal(t.did.asked.length, before);
  assert.equal(t.one().id, id);
  assert.deepEqual(t.did.logged, []);
});

test("the table has the columns it always had, then what the synthesis adds", async () => {
  const t = setup();
  const ref = `user/${t.marks[0].key}`;
  t.change((all) => t.model.setFigure(all, "q2", ref, "0.64, own"));
  await t.show();
  const lines = (await t.export("matrix-export-csv")).split("\n");
  assert.equal(t.did.picked[0].name, `${BASE}.csv`);
  assert.equal(
    lines[0],
    "item,page,text,comment,color,tags,type,attachment,sourceURL,itemIdentity,key,question,conclusion,side,keyFigure",
  );
  const asked = ["Does it *help*?", "Mostly."];
  const row = (line) => JSON.parse(`[${line}]`);
  assert.deepEqual(
    lines.slice(1).map((line) => [row(line)[0], ...row(line).slice(11)]),
    [
      ["Early trial", ...asked, "synthesis-side-for", "HR 1.03"],
      ["Late trial", ...asked, "synthesis-side-for", "HR 0.64"],
      ["Early trial", ...asked, "synthesis-side-limits", ""],
      ["Late trial", "Is it safe?", "", "synthesis-side-against", "0.64, own"],
      ["Late trial", "", "", "", ""],
    ],
  );
  assert.deepEqual(t.said(), ["matrix-exported[4]"]);
});

test("the text follows the questions, and what can't be found is said", async () => {
  const t = setup();
  await t.show();
  await t.Zotero.Items.trashTx([t.library[1].id]);
  await t.pass(1500);
  const text = await t.export("matrix-export-md");
  assert.deepEqual(
    text
      .split("\n")
      .filter((line) => /^(#|\*\*|- |syn)/.test(line))
      .map((line) => line.split(" · ")[0]),
    [
      `# ${BASE.replace("-", "\\-")}`,
      "## Does it \\*help\\*?",
      "**Mostly\\.**",
      "### synthesis-side-for",
      "- Zhou 2022",
      "## Is it safe?",
      "synthesis\\-no\\-conclusion",
      "### synthesis-side-against",
      "- Zhou 2022",
      "## synthesis\\-pool",
      "- Zhou 2022",
    ],
  );
  assert.match(text, /> Longer with the drug/);
  assert.deepEqual(t.said(), [
    "synthesis-export-missing[matrix-exported[2], 2]",
  ]);
  // 标注 has its own list besides
  await t.view("marks");
  const listed = await t.export("matrix-export-csv", 2);
  assert.ok(!/keyFigure/.test(listed));
  assert.deepEqual(t.did.logged, []);
});

test("nothing is offered for export before there is anything", async () => {
  const t = setup({ empty: true });
  await t.show();
  const button = () =>
    t.all("button").find((node) => node.textContent === "matrix-export");
  assert.ok(button().disabled);
  t.change((all) =>
    t.model.addLoose(all, { ref: `user/${t.marks[0].key}`, was: "" }),
  );
  await t.pass(50);
  assert.ok(!button().disabled);
});

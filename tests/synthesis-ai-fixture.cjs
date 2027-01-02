const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

/* 证据综合 with a model that answers when the test says so. */

const PAPERS = [
  {
    title: "Secret title",
    author: "Zhou",
    year: 2022,
    marks: [
      { text: "Longer with the drug (HR 0.64).", page: 9 },
      { text: "Response in 24.0% and 2.2%.", page: 11, comment: "my remark" },
      { type: "image", page: 12 },
    ],
  },
  {
    title: "Other title",
    author: "Ames",
    year: 2017,
    marks: [
      { text: "No difference (HR 1.03).", page: 3 },
      { text: "Given after surgery only.", page: 4 },
      { text: "Cells were kept at 4 degrees.", page: 5 },
    ],
  },
];
const QUESTIONS = ["Does it help?", "Is it safe?"];
/** as the model answers: sentence, question, side */
const items = (...all) =>
  JSON.stringify({
    items: all.map(([sentence, question, side]) => ({
      sentence,
      question,
      side,
    })),
  });
const WHOLE = items(
  [1, "A", "for"],
  [2, "B", "for"],
  [3, "A", "against"],
  [4, "A", "limits"],
  [5, "none", "none"],
);

function setup({ questions = QUESTIONS, prefs = {}, papers = PAPERS } = {}) {
  const app = workbench({
    papers,
    prefs: {
      "ai.enable": true,
      "ai.service": "openai",
      "ai.model.openai": "gpt-x",
      ...prefs,
    },
  });
  const load = app.harness.load;
  const model = load("src/synthesis/model.ts");
  const client = load("src/ai/client.ts");
  const { syntheses } = load("src/synthesis/store.ts");
  const { picksOf } = load("src/annots/picks.ts");
  const requests = [];
  client.lacksKey = async () => false;
  client.ask = (service, prompt, { signal, onText }) =>
    new Promise((resolve, reject) => {
      const one = { service, prompt, signal, text: "" };
      one.says = (text) => {
        one.text += text;
        onText(text);
      };
      one.ends = async () => (resolve(one.text), app.pass(50));
      one.fails = async (kind, wait) => {
        reject(new client.AIError(kind, "", wait));
        await app.pass(50);
      };
      signal.addEventListener("abort", () =>
        reject(new client.AIError("cancelled")),
      );
      requests.push(one);
    });
  const marks = app.library.flatMap((paper) =>
    app.items.get(paper.getAttachments()[0]).getAnnotations(),
  );
  const ref = (i) => `user/${marks[i].key}`;
  const one = () => syntheses.of(app.main);
  const change = (edit, step) => syntheses.change(one().id, edit, step);
  questions.forEach((text, i) =>
    change((all) => model.addQuestion(all, `q${i + 1}`, text)),
  );
  picksOf(app.main).set(marks.map(({ key }) => `1/${key}`));
  const at = (name) => app.find(`[data-focus="${name}"]`);
  const press = async (label) => {
    const button = app
      .all("button")
      .find(
        (node) =>
          node.isConnected && !node.hidden && node.textContent === label,
      );
    assert.ok(button, label);
    button.focus();
    await app.click(button);
  };
  const t = {
    ...app,
    load,
    model,
    syntheses,
    requests,
    marks,
    one,
    change,
    at,
    press,
    sort: () => at("suggest"),
    proof: (i, id = "q1") => at(`proof-${id}-${ref(i)}`),
    passage: (i, id = "q1") => at(`passage-${id}-${ref(i)}`),
    row: (i) => at(`pool-${ref(i)}`),
    bar: () => {
      const node = app.find(".zest-suggestions");
      return node.hidden
        ? ""
        : (node.querySelector(".zest-ai-words")?.textContent ?? "");
    },
    focused: () => app.page().activeElement?.dataset.focus,
    /** "q1 for 0" for each that a question has */
    filed: () =>
      one()
        .questions.flatMap(({ id, evidence }) =>
          evidence.map(
            (each) =>
              `${id} ${each.side} ${marks.findIndex((_, i) => ref(i) === each.ref)}`,
          ),
        )
        .join("; "),
    /** whose suggestions are in it now */
    by: () => [...model.sourcesOf(one().questions)],
    target: () => at("pool-target").textContent,
    view: (name) => app.click(`button[data-value="${name}"]`),
    async show() {
      await app.open("synthesis");
      await app.click(at("pool"));
    },
    async ask() {
      t.sort().focus();
      await app.click(t.sort());
      await press("ai-send");
      return requests.at(-1);
    },
    async answered(text = WHOLE) {
      const request = await t.ask();
      request.says(text);
      await request.ends();
    },
    async menu(node, label) {
      node.dispatch("mousedown", { button: 2 });
      node.dispatch("contextmenu", { button: 2 });
      await app.pass(10);
      const menu = app.find("popupset").lastChild;
      if (label) menu.choose(label);
      await app.pass(50);
      return menu.childNodes
        .map((line) => line.getAttribute("label"))
        .filter(Boolean);
    },
  };
  return t;
}

const pressKey = async (t, key, more = {}) => {
  (t.page().activeElement ?? t.page().body).dispatch("keydown", {
    key,
    ...more,
  });
  await t.pass(50);
};

module.exports = { setup, items, pressKey, WHOLE };

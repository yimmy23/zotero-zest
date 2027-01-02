const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, pressKey } = require("./synthesis-ai-fixture.cjs");

/* AI 起草 and AI 检查: one sentence, or what one lacks, for the reader to decide. */

const parts = (...all) =>
  JSON.stringify({
    parts: all.map(([text, ...passages]) => ({ text, passages })),
  });
const missing = (...all) =>
  JSON.stringify({
    missing: all.map(([point, passage]) => ({ point, passage })),
  });
const plain = (value) => JSON.parse(JSON.stringify(value));

/** of which mark it is, and the side */
const SIDES = [
  [0, "for"],
  [3, "against"],
  [4, "limits"],
];
/** A question with one paper for it and another one against it. */
function sorted({ conclusion = "", sides = SIDES, ...options } = {}) {
  const t = setup(options);
  const put = (i, side) =>
    t.change((all) =>
      t.model.place(
        all,
        "q1",
        { ref: `user/${t.marks[i].key}`, was: "" },
        side,
      ),
    );
  for (const each of sides) put(...each);
  if (conclusion) t.change((all) => t.model.write(all, "q1", { conclusion }));
  return {
    ...t,
    first: () => t.one().questions[0],
    line: () => t.at("conclusion-q1"),
    async draft(text) {
      await t.click(t.at("draft-q1"));
      await t.press("ai-send");
      if (text) {
        t.requests.at(-1).says(text);
        await t.requests.at(-1).ends();
      }
      return t.requests.at(-1);
    },
    async check(text) {
      await t.menu(t.at("question-q1"), "synthesis-ai-check");
      await t.press("ai-send");
      t.requests.at(-1).says(text);
      await t.requests.at(-1).ends();
      return t.requests.at(-1);
    },
  };
}
const GOOD = parts(
  ["One trial was longer (HR 0.64);", 1],
  ["one was not (HR 1.03).", 2],
);
const SAID = "One trial was longer (HR 0.64); one was not (HR 1.03).";

test("a draft is offered only where there is evidence, no conclusion and nothing to decide", async () => {
  const off = sorted({ prefs: { "ai.enable": false } });
  await off.show();
  assert.equal(off.at("draft-q1"), null);
  const t = sorted();
  await t.show();
  assert.ok(t.at("draft-q1"));
  assert.equal(t.at("draft-q2"), null, "nothing is sorted there");
  const ref = t.one().loose[0].ref;
  const hint = { question: "q1", side: "for", by: "x" };
  t.change((all) => t.model.suggest(all, new Map([[ref, hint]]), ["q1"]));
  await t.pass(50);
  assert.equal(t.at("draft-q1"), null, "first the suggestions");
  t.change((all) => t.model.ignore(all, new Set([ref])));
  await t.pass(50);
  assert.ok(t.at("draft-q1"));
  t.change((all) => t.model.write(all, "q1", { conclusion: "Mine." }));
  await t.pass(50);
  assert.equal(t.at("draft-q1"), null);
});

test("only this question's passages are sent, after a press, and nothing is written by it", async () => {
  const t = sorted();
  await t.show();
  await t.click(t.at("draft-q1"));
  assert.match(t.bar(), /synthesis-ai-what\[1, 3, 0\]/);
  assert.equal(t.requests.length, 0);
  assert.equal(t.at("draft-q1").getAttribute("aria-disabled"), "true");
  await t.press("ai-cancel");
  assert.equal(t.focused(), "draft-q1", "back where it was asked");
  const { prompt } = await t.draft();
  assert.match(prompt.input, /\[1\] \(for\) Zhou 2022: Longer/);
  assert.match(prompt.input, /\[2\] \(against\) Ames 2017/);
  assert.match(prompt.input, /\[3\] \(limits\)/);
  assert.doesNotMatch(prompt.input, /Is it safe|24\.0%|Secret title|user\//);
  t.requests[0].says(GOOD.slice(0, 40));
  await t.pass(1000);
  assert.match(t.bar(), /^ai-doing-written\[synthesis-ai-doing-draft/);
  t.requests[0].says(GOOD.slice(40));
  await t.requests[0].ends();
  assert.equal(t.first().conclusion, "");
  assert.equal(t.bar(), "synthesis-ai-pending-drafts[1]");
  assert.match(t.line().textContent, /HR 0\.64\).*Zhou 2022/);
  assert.match(t.line().textContent, /; one was not/, "a blank between parts");
  assert.match(t.line().getAttribute("aria-label"), /^synthesis-ai-suggested/);
  assert.equal(t.focused(), "conclusion-q1");
});

test("A takes the whole sentence, without its sources; undo brings the draft back", async () => {
  const t = sorted();
  await t.show();
  await t.draft(GOOD);
  await pressKey(t, "a");
  assert.equal(t.first().conclusion, SAID);
  assert.match(t.by()[0], /gpt-x/);
  assert.equal(t.focused(), "conclusion-q1");
  assert.equal(t.bar(), "");
  await pressKey(t, "z", { ctrlKey: true });
  assert.equal(t.first().conclusion, "");
  assert.equal(t.bar(), "synthesis-ai-pending-drafts[1]");
  await pressKey(t, "x");
  assert.equal(t.first().draft, undefined);
  assert.equal(t.focused(), "conclusion-q1");
  assert.ok(t.at("draft-q1"), "it can be asked for again");
});

test("edited, it is the reader's own; Escape leaves the draft, Enter takes it as it is", async () => {
  const t = sorted();
  await t.show();
  await t.draft(GOOD);
  const field = () => t.page().activeElement;
  await t.press("synthesis-ai-edit");
  assert.equal(field().value, SAID);
  await pressKey(t, "Escape");
  assert.equal(t.first().conclusion, "");
  assert.deepEqual(t.by(), []);
  assert.ok(t.find(".zest-draft"));

  await pressKey(t, "F2");
  field().value = "My words.";
  field().dispatch("input");
  await t.pass(50);
  assert.equal(t.first().conclusion, "My words.");
  await pressKey(t, "Escape");
  assert.equal(t.first().conclusion, "");
  assert.deepEqual(t.by(), []);
  assert.ok(t.find(".zest-draft"));

  await pressKey(t, "Enter");
  await pressKey(t, "Enter");
  assert.equal(t.first().conclusion, SAID);
  assert.equal(t.by().length, 1);
});

test("a number that no passage has: nothing of the draft is shown, and it can be asked again", async () => {
  const t = sorted();
  await t.show();
  await t.draft(parts(["Longer (HR 0.64);", 1], ["not so (HR 1.30).", 2]));
  assert.equal(t.bar(), "synthesis-ai-held");
  assert.equal(t.first().draft, undefined);
  assert.equal(t.find(".zest-draft"), null);
  await t.press("ai-retry");
  assert.equal(t.requests.length, 2);
  // a passage that doesn't exist is no source either
  t.requests[1].says(parts(["Longer (HR 0.64).", 9]));
  await t.requests[1].ends();
  assert.equal(t.bar(), "synthesis-ai-bare", "and that is another reason");
  await t.press("ai-retry");
  t.requests[2].says('{"items":[]}');
  await t.requests[2].ends();
  assert.match(t.bar(), /ai-error-format/);
});

test("Zest counts itself which papers a draft leaves out, and a source opens its passage", async () => {
  const t = sorted();
  await t.show();
  await t.draft(parts(["One trial was longer.", 1]));
  assert.match(t.texts(".zest-draft-unused")[0], /unused\[Ames 2017\]/);
  await t.click(t.find(".zest-draft-text .zest-link"));
  assert.equal(t.page().activeElement, t.passage(0));
  await t.press("synthesis-ai-ignore");
  // named for its limits, the paper isn't left out
  await t.draft(
    parts(["One trial was longer,", 1], ["after surgery only.", 3]),
  );
  assert.deepEqual(t.texts(".zest-draft-unused"), []);
});

test("what a conclusion lacks is added to it, or not, one by one", async () => {
  const t = sorted({ conclusion: "It helps" });
  await t.show();
  const { prompt } = await t.check(
    missing(
      ["One trial found no difference (HR 1.03).", 2],
      ["It was given after surgery only.", 3],
      ["It took 9 months.", 1],
    ),
  );
  assert.match(prompt.input, /<conclusion>\nIt helps\n<\/conclusion>/);
  const gaps = () => t.all(".zest-draft-gap");
  assert.equal(
    gaps().length,
    2,
    "the one with a number of its own is not shown",
  );
  assert.match(t.bar(), /synthesis-ai-held-gaps\[1\]/);
  await t.click(".zest-suggestions .zest-ai-close");
  assert.equal(t.bar(), "synthesis-ai-pending-drafts[2]");
  assert.equal(t.first().conclusion, "It helps");
  assert.equal(t.focused(), "gap-q1-0");
  await pressKey(t, "a");
  assert.equal(
    t.first().conclusion,
    "It helps. One trial found no difference (HR 1.03).",
  );
  assert.equal(t.focused(), "gap-q1-0", "the next one");
  await t.click(gaps()[0].querySelector(".zest-hint-ignore"));
  assert.equal(gaps().length, 0);
  assert.match(t.first().conclusion, /1\.03\)\.$/);
  assert.equal(t.focused(), "conclusion-q1");

  await t.check(missing());
  assert.equal(t.bar(), "synthesis-ai-complete");
});

test("two remarks on one passage are decided apart; Chinese words follow without a blank", () => {
  const t = sorted({ conclusion: "有效" });
  const { model } = t;
  const ref = t.first().evidence[0].ref;
  const gaps = [
    { text: "一。", ref },
    { text: "二。", ref },
  ];
  t.change((one) => model.setDraft(one, "q1", { gaps, by: "x" }));
  t.change((one) => model.decideGap(one, "q1", gaps[1], true));
  assert.equal(t.first().conclusion, "有效。二。");
  assert.deepEqual(plain(t.first().draft.gaps), [gaps[0]]);
});

test("a draft goes with the evidence it rests on, and never under a question that has gone", async () => {
  const t = sorted();
  await t.show();
  const request = await t.draft();
  t.change((one) => t.model.removeQuestion(one, "q1"));
  request.says(GOOD);
  await request.ends();
  assert.equal(t.find(".zest-draft"), null);
  assert.equal(t.bar(), "");
});

test("a draft and a check by copy and paste pass the same test", async () => {
  const t = sorted({ prefs: { "ai.service": "paste" } });
  await t.show();
  await t.click(t.at("draft-q1"));
  await t.press("ai-paste-copy");
  t.did.clipboard = parts(["Longer (HR 0.46).", 1]);
  await t.press("ai-paste-take");
  assert.match(t.find(".zest-suggestions").textContent, /synthesis-ai-held/);
  assert.equal(t.first().draft, undefined);
  t.did.clipboard = `Here it is:\n${GOOD}`;
  await t.press("ai-paste-take");
  assert.equal(t.bar(), "synthesis-ai-pending-drafts[1]");
  await pressKey(t, "a");
  assert.equal(t.first().conclusion, SAID);
  assert.match(t.by()[0], /^AI · \d{4}-/);

  await t.menu(t.at("question-q1"), "synthesis-ai-check");
  t.did.clipboard = missing(["It was given after surgery only.", 3]);
  await t.press("ai-paste-take");
  assert.equal(t.bar(), "synthesis-ai-pending-drafts[1]");
  assert.equal(t.requests.length, 0);
});

test("Escape brings back the draft and nothing else: what was sorted meanwhile stays", async () => {
  const t = sorted();
  await t.show();
  await t.draft(GOOD);
  const field = () => t.page().activeElement;
  await pressKey(t, "F2");
  field().value = "My words.";
  field().dispatch("input");
  const [{ ref }] = t.one().loose;
  t.change((all) => t.model.place(all, "q1", { ref, was: "" }, "for"));
  t.change((all) => t.model.write(all, "q1", { text: "Does it still?" }));
  await t.pass(50);
  await pressKey(t, "Escape");
  assert.equal(t.first().evidence.length, 4);
  assert.equal(t.first().text, "Does it still?");
  assert.equal(t.first().conclusion, "");
  assert.ok(t.first().draft);
  assert.deepEqual(t.by(), []);
});

test("a draft that was opened and emptied leaves no trace of who wrote it", async () => {
  const t = sorted();
  await t.show();
  await t.draft(GOOD);
  await pressKey(t, "F2");
  const field = t.page().activeElement;
  field.value = "";
  field.dispatch("input");
  await pressKey(t, "Enter");
  assert.equal(t.first().conclusion, "");
  assert.deepEqual(t.by(), []);
});

test("with the AI off a draft isn't there, and its keys do nothing", async () => {
  const t = sorted();
  await t.show();
  await t.draft(GOOD);
  t.line().focus();
  t.setPref("ai.enable", false);
  // before anything is drawn again
  (t.page().activeElement ?? t.page().body).dispatch("keydown", { key: "a" });
  await t.pass(50);
  assert.equal(t.first().conclusion, "");
  assert.equal(t.find(".zest-draft"), null);
  assert.equal(t.bar(), "");
  assert.equal(t.at("draft-q1"), null);
  t.setPref("ai.enable", true);
  await t.pass(50);
  assert.ok(t.find(".zest-draft"), "at once");
});

test("what is drafted is the question as it is at Send; with a conclusion there is nothing to draft", async () => {
  const t = sorted();
  await t.show();
  await t.click(t.at("draft-q1"));
  t.change((all) => t.model.write(all, "q1", { text: "Does it harm?" }));
  t.change((all) => t.model.putBack(all, "q1", t.first().evidence[2].ref));
  await t.pass(50);
  assert.match(t.bar(), /synthesis-ai-what\[1, 2, 0\]/);
  await t.press("ai-send");
  assert.match(t.requests[0].prompt.input, /Does it harm\?/);
  assert.doesNotMatch(t.requests[0].prompt.input, /Does it help|\[3\]/);
  await t.press("ai-stop");
  t.change((all) => t.model.removeQuestion(all, "q1"));
  await t.press("ai-retry");
  assert.equal(t.requests.length, 1, "its question has gone");

  const other = sorted();
  await other.show();
  await other.click(other.at("draft-q1"));
  other.change((all) => other.model.write(all, "q1", { conclusion: "Mine." }));
  await other.pass(50);
  assert.equal(other.bar(), "");
});

test("points without a passage aren't shown, and that is said; a long one isn't cut", async () => {
  const t = sorted({ conclusion: "It helps" });
  await t.show();
  await t.check(missing(["Not so.", 9], ["x".repeat(401), 1]));
  assert.equal(t.bar(), "synthesis-ai-held-gaps[2]");
  assert.equal(t.first().draft, undefined);
});

test("two papers of the same author and year are two", async () => {
  const PAPERS = [1, 2].map((n) => ({
    title: `Title ${n}`,
    author: "Zhou",
    year: 2022,
    marks: [{ text: `Longer with the drug, trial ${n === 1 ? "A" : "B"}.` }],
  }));
  const t = sorted({
    papers: PAPERS,
    sides: [0, 1].map((i) => [i, "for"]),
  });
  await t.show();
  await t.draft(parts(["Two trials found it longer.", 1, 2]));
  assert.ok(t.first().draft, t.bar());
});

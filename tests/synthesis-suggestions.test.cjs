const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, items, pressKey, WHOLE } = require("./synthesis-ai-fixture.cjs");

/* AI 归类 on the page: asking, what is shown, and the reader's yes or no. */

test("the button is there only when something can be asked, and nothing is sent by it", async () => {
  const off = setup({ prefs: { "ai.enable": false } });
  await off.show();
  assert.ok(off.sort().hidden);
  const empty = setup({ questions: [] });
  await empty.show();
  assert.ok(empty.sort().hidden, "without a question there is nothing to ask");

  const t = setup();
  await t.show();
  assert.equal(t.sort().hidden, false);
  t.sort().focus();
  await t.click(t.sort());
  assert.match(t.bar(), /gpt-x.*synthesis-ai-what\[2, 5, 1\]/);
  assert.equal(t.requests.length, 0);
  assert.ok(t.sort().disabled);
  assert.ok(
    t.find(".zest-suggestions").contains(t.page().activeElement),
    "the keyboard is where the question is",
  );
  await t.click(".zest-ai-cancel");
  assert.equal(t.bar(), "");
  assert.equal(t.requests.length, 0);

  const { prompt } = await t.ask();
  for (const words of ["Does it help?", "HR 0.64", "my remark", "Zhou 2022"])
    assert.ok(prompt.input.includes(words), words);
  assert.doesNotMatch(prompt.input, /Secret title|KEY0|user\//);
});

test("what a model suggests stands apart in every view and counts for nothing", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  assert.equal(t.filed(), "");
  assert.equal(t.bar(), "synthesis-ai-pending[4]");
  assert.ok(t.sort().hidden, "all were asked");
  const label = (node) => node.getAttribute("aria-label");
  const hint = t.proof(0);
  assert.ok(hint.closest(".zest-hint"));
  assert.match(label(hint), /^synthesis-ai-suggested, synthesis-side-for, Zho/);
  assert.match(label(hint), /HR 0\.64/);
  assert.ok(t.proof(3).closest(".zest-question-against"));
  assert.match(label(t.row(0)), /^synthesis-ai-suggested, synthesis-side-for/);
  assert.match(t.row(0).textContent, /Does it help\?/);
  assert.match(t.row(5).textContent, /synthesis-ai-none/);
  assert.doesNotMatch(t.row(2).textContent, /synthesis-ai-none/, "not sent");

  // a click opens the passage itself
  await t.click(hint);
  assert.match(label(t.passage(0)), /^synthesis-ai-suggested/);
  await t.view("detail");
  for (const i of [0, 3, 4])
    assert.match(label(t.passage(i)), /^synthesis-ai-suggested/);
  assert.match(t.passage(4).textContent, /^synthesis-ai-limits/);

  // without the AI there is no trace of it, and it is not forgotten
  t.setPref("ai.enable", false);
  await t.view("map");
  assert.equal(t.proof(0), null);
  t.setPref("ai.enable", true);
  await t.view("detail");
  assert.ok(t.passage(0));
});

test("A, X and 1, 2, 3 decide, and the keyboard goes on to what is left", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  const key = (name) => pressKey(t, name);
  assert.equal(t.page().activeElement, t.proof(3), "the first one in sight");
  await key("a");
  assert.equal(t.filed(), "q1 against 3");
  assert.equal(t.page().activeElement, t.proof(0));
  await key("3");
  assert.equal(t.filed(), "q1 against 3; q1 limits 0", "another side");
  assert.equal(t.page().activeElement, t.proof(4));
  await key("x");
  assert.equal(t.proof(4), null);
  assert.equal(t.page().activeElement, t.proof(1, "q2"), "the next question");
  assert.equal(t.target(), "Is it safe?");
  await key("a");
  assert.equal(t.bar(), "");
  assert.ok(
    t.find(".zest-questions").contains(t.page().activeElement),
    "the keyboard is still here",
  );
  assert.equal(t.by().length, 1);
  assert.match(t.by()[0], /^ai-service-openai · gpt-x · \d{4}-\d\d-\d\d$/);

  for (const left of [1, 2, 3, 4]) {
    await pressKey(t, "z", { ctrlKey: true });
    assert.equal(t.bar(), `synthesis-ai-pending[${left}]`);
  }
  await pressKey(t, "z", { ctrlKey: true });
  assert.equal(t.bar(), "", "the answer itself");
  assert.equal(t.sort().hidden, false);
});

test("in 未归类 the question to give to follows the suggestion at hand", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  t.row(0).focus();
  assert.equal(t.target(), "Does it help?");
  await pressKey(t, "ArrowDown");
  assert.equal(t.target(), "Is it safe?");
  await pressKey(t, "2");
  assert.equal(t.filed(), "q2 against 1");
  assert.equal(t.page().activeElement, t.row(3), "past what has none");
  assert.equal(t.target(), "Does it help?");
  await pressKey(t, "x");
  assert.ok(t.row(3), "it stays without a question");
  assert.equal(t.page().activeElement, t.row(4));
  await pressKey(t, "a");
  assert.equal(t.page().activeElement, t.row(0), "back to the one left");
  await t.click(t.row(0).querySelector(".zest-hint-accept"));
  assert.equal(t.filed(), "q1 limits 4; q1 for 0; q2 against 1");
  assert.equal(t.bar(), "");
});

test("✓ and × do it with the mouse; a double click decides one, not two", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  const box = (i) => t.proof(i).closest(".zest-hint");
  await t.click(box(3).querySelector(".zest-hint-accept"));
  assert.equal(t.filed(), "q1 against 3");
  await t.click(box(0).querySelector(".zest-hint-accept"), { detail: 2 });
  assert.equal(t.filed(), "q1 against 3");
  await t.click(box(0).querySelector(".zest-hint-ignore"));
  assert.equal(t.proof(0), null);
  await t.menu(t.proof(4), "synthesis-ai-accept");
  assert.equal(t.filed(), "q1 against 3; q1 limits 4");
  await t.menu(t.row(1), "synthesis-ai-ignore");
  assert.equal(t.bar(), "");
});

test("all at once is one step, and can be taken back from the notice", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  await t.press("synthesis-ai-accept-all");
  assert.equal(t.filed(), "q1 for 0; q1 against 3; q1 limits 4; q2 for 1");
  assert.deepEqual(t.texts(".zest-notice-text"), ["synthesis-ai-accepted[4]"]);
  assert.ok(t.page().activeElement !== t.page().body, "the keyboard is kept");
  await t.press("notice-undo");
  assert.equal(t.filed(), "");
  assert.equal(t.bar(), "synthesis-ai-pending[4]");
  // where a click gives a button no keyboard, it isn't lost either
  t.page().activeElement = t.page().body;
  const [, ignoreAll] = t.all(".zest-suggestions .zest-ai-actions button");
  await t.click(ignoreAll);
  assert.ok(t.find(".zest-questions").contains(t.page().activeElement));
  assert.equal(t.filed(), "");
  assert.equal(t.bar(), "");
  assert.ok(t.sort().hidden, "turned down is not asked again");

  await t.change((all) => t.model.addQuestion(all, "q3", "At what cost?"));
  await t.pass(50);
  assert.equal(t.sort().hidden, false);
  await t.answered(
    items([1, "A", "for"], [2, "C", "for"], [3, "none", "none"]),
  );
  assert.equal(t.bar(), "synthesis-ai-pending[1]", "only for the new one");

  // from the beginning
  await t.click(".zest-pool-head button");
  t.find("popupset").lastChild.choose("synthesis-ai-again");
  await t.pass(50);
  assert.match(t.bar(), /synthesis-ai-what\[3, 5, 1\]/);
  await t.press("ai-send");
  t.requests.at(-1).says(items([1, "A", "for"]));
  await t.requests.at(-1).ends();
  assert.ok(t.proof(0), "also what was turned down");
});

test("stopped or cut off, what came whole stays; going on sends the rest", async () => {
  const t = setup();
  await t.show();
  const first = await t.ask();
  first.says(WHOLE.slice(0, WHOLE.indexOf('{"sentence":3') + 9));
  await t.pass(1000);
  assert.match(t.bar(), /^ai-doing-of\[synthesis-ai-doing,.*2, 5\]/);
  await t.press("ai-stop");
  assert.ok(first.signal.aborted);
  assert.match(t.bar(), /^ai-stopped-of\[2, 5/);
  assert.ok(t.proof(0) && t.proof(1, "q2"));
  // one of the rest is the reader's own now: it isn't sent
  t.row(3).focus();
  await pressKey(t, "1");
  await t.press("ai-resume");
  const second = t.requests.at(-1);
  assert.doesNotMatch(second.prompt.input, /HR 0\.64|HR 1\.03/);
  assert.match(second.prompt.input, /\[1\] Ames 2017: Given after/);
  second.says(items([1, "B", "limits"], [2, "none", "none"]));
  await second.ends();
  assert.ok(t.proof(4, "q2"));
  assert.equal(t.bar(), "synthesis-ai-pending[3]");
});

test("many go in several requests, fewer at once to a model on this computer", async () => {
  const papers = [
    {
      marks: Array.from({ length: 50 }, (_, i) => ({
        text: `Finding ${i + 1}.`,
        page: i + 1,
      })),
    },
  ];
  const t = setup({ papers });
  await t.show();
  const first = await t.ask();
  assert.match(first.prompt.input, /\[40\]/);
  assert.doesNotMatch(first.prompt.input, /\[41\]/);
  first.says(
    items(...Array.from({ length: 40 }, (_, i) => [i + 1, "A", "for"])),
  );
  await first.ends();
  assert.equal(t.requests.length, 2);
  assert.equal(t.one().loose.filter(({ hint }) => hint).length, 40);
  await t.requests[1].fails("network");
  assert.equal(t.one().loose.filter(({ hint }) => hint).length, 40);
  assert.match(t.bar(), /ai-done-of\[40, 50/);

  const here = setup({
    papers,
    prefs: {
      "ai.service": "lmstudio",
      "ai.model.lmstudio": "small",
      "ai.url.lmstudio": "http://localhost:1234",
    },
  });
  await here.show();
  const small = await here.ask();
  assert.match(small.prompt.input, /\[12\]/);
  assert.doesNotMatch(small.prompt.input, /\[13\]/);

  const long = setup({
    papers: [
      {
        marks: [1, 2, 3].map((i) => ({ text: `${i}字`.repeat(2500), page: i })),
      },
    ],
  });
  await long.show();
  assert.ok(!(await long.ask()).prompt.input.includes("[3]"), "too long");
});

test("no question suits any: that is said, and a wrong answer is no answer", async () => {
  const t = setup();
  await t.show();
  await t.answered(items([0, "A", "for"], [1, "A", "for"]));
  assert.match(t.bar(), /ai-error-format/);
  assert.equal(t.one().loose.filter((one) => one.asked).length, 0);
  await t.press("ai-retry");
  t.requests
    .at(-1)
    .says(items(...[1, 2, 3, 4, 5].map((i) => [i, "none", "none"])));
  await t.requests.at(-1).ends();
  assert.equal(t.bar(), "synthesis-ai-nothing");
  await t.click(".zest-suggestions .zest-ai-close");
  assert.equal(t.bar(), "");
  assert.ok(t.sort().hidden);
});

test("two windows have one request; only the last one to go ends it", async () => {
  const t = setup();
  await t.show();
  const first = t.page();
  const line = (doc) => doc.querySelector(".zest-suggestions");
  const { createSuggestions } = t.load("src/workbench/suggestions.ts");
  const { pageFrame } = t.load("src/workbench/dom.ts");
  const { createSorting } = t.load("src/workbench/sorting.ts");
  const other = t.panel();
  t.windows.push(other);
  const second = createSuggestions(other, pageFrame(other, "synthesis", ""), {
    sorting: createSorting(t.main, {}),
    act: (change) => change(),
    changed() {},
    switched() {},
    leave() {},
  });
  second.follow();
  const request = await t.ask();
  request.says(items([1, "A", "for"]).slice(0, -2));
  await t.pass(1000);
  const words = line(first).querySelector(".zest-ai-text").textContent;
  assert.match(words, /1, 5/);
  assert.equal(
    line(other.document).querySelector(".zest-ai-text").textContent,
    words,
  );
  second.dispose();
  await t.pass(50);
  assert.equal(request.signal.aborted, false);
  // the window turns to another synthesis
  await t.click(".zest-synthesis-name");
  t.find("popupset").lastChild.choose("synthesis-new");
  await t.pass(50);
  assert.ok(request.signal.aborted);
  assert.equal(t.bar(), "");
  const [kept] = t.syntheses.list;
  assert.equal(kept.loose.filter(({ hint }) => hint).length, 1);
});

test("a paper keeps its place in 未归类 while its suggestions are decided", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  const order = () =>
    t
      .all(".zest-pool-list > [data-focus]")
      .map(({ dataset }) =>
        t.marks.findIndex(({ key }) => dataset.focus.endsWith(key)),
      );
  // the reader has put the papers aside in turns
  const loose = t.one().loose;
  t.change((all) =>
    t.model.setLoose(
      all,
      [0, 3, 1, 4, 2, 5].map((i) => loose[i]),
    ),
  );
  await t.pass(50);
  assert.deepEqual(order(), [0, 1, 2, 3, 4, 5]);
  t.row(0).focus();
  await pressKey(t, "a");
  assert.deepEqual(order(), [1, 2, 3, 4, 5]);
  await pressKey(t, "z", { ctrlKey: true });
  assert.deepEqual(order(), [0, 1, 2, 3, 4, 5]);
  // one that was gone as a whole is back where it was
  const all = t.one().loose;
  t.change((one) =>
    t.model.setLoose(
      one,
      all.filter((_, i) => i % 2),
    ),
  );
  await t.pass(50);
  assert.deepEqual(order(), [3, 4, 5]);
  await pressKey(t, "z", { ctrlKey: true });
  assert.deepEqual(order(), [0, 1, 2, 3, 4, 5]);
});

test("标注 says at once what an annotation is for the question at hand", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  const [first] = t.one().questions;
  t.change((all) =>
    t.model.place(
      all,
      first.id,
      { ref: `user/${t.marks[5].key}`, was: "" },
      "for",
    ),
  );
  await t.view("marks");
  const filed = () => t.texts(".zest-passage-filed");
  t.row(0).focus();
  await t.pass(50);
  assert.deepEqual(filed(), ["synthesis-side-for"]);
  await pressKey(t, "ArrowDown");
  assert.equal(t.target(), "Is it safe?");
  assert.deepEqual(filed(), ["synthesis-filed-elsewhere"]);
});

test("by copy and paste it is forty at a time, and the line names what is really sent", async () => {
  const papers = [
    {
      marks: Array.from({ length: 50 }, (_, i) => ({
        text: `Finding ${i + 1}.`,
        page: i + 1,
      })),
    },
  ];
  const t = setup({ papers, prefs: { "ai.service": "paste" } });
  await t.show();
  await t.click(t.sort());
  assert.match(t.bar(), /ai-rest\[synthesis-ai-what\[2, 40, 0\], 10\]/);
  await t.press("ai-paste-copy");
  const first = t.did.copied.at(-1);
  assert.match(first, /\[40\] .*Finding 40\./);
  assert.doesNotMatch(first, /Finding 41\./);
  // the prompt itself has an example in it, which is no answer
  t.did.clipboard = first;
  await t.press("ai-paste-take");
  assert.match(t.find(".zest-suggestions").textContent, /ai-paste-none/);
  assert.equal(t.model.hinted(t.one()).length, 0);

  // one is sorted meanwhile: the answer is still for what was copied
  const [ref] = t.one().loose.map((one) => one.ref);
  t.change((all) => t.model.place(all, "q2", { ref, was: "" }, "for"));
  await t.pass(50);
  const answer = (count) =>
    items(
      ...Array.from({ length: count }, (_, i) => [
        i + 1,
        i === 1 ? "B" : "A",
        "for",
      ]),
    );
  t.did.clipboard = answer(40);
  await t.press("ai-paste-take");
  const found = t.model.hinted(t.one());
  assert.equal(found.length, 39);
  assert.equal(found[0].ref, `user/${t.marks[1].key}`);
  assert.equal(found[0].hint.question, "q2");
  assert.match(found[0].hint.by, /^AI · \d/);

  assert.match(t.bar(), /synthesis-ai-what\[2, 10, 0\]/);
  await t.press("ai-paste-take");
  assert.equal(t.model.hinted(t.one()).length, 39, "the same answer again");
  await t.press("ai-paste-copy");
  assert.match(t.did.copied.at(-1), /\[1\] .*Finding 41\./);
  t.did.clipboard = answer(10);
  await t.press("ai-paste-take");
  assert.equal(t.bar(), "synthesis-ai-pending[49]");
});

test("what is counted before sending follows what the reader sorts meanwhile", async () => {
  const t = setup();
  await t.show();
  await t.click(t.sort());
  t.row(0).focus();
  await pressKey(t, "1");
  assert.match(t.bar(), /synthesis-ai-what\[2, 4, 1\]/);
  for (const i of [1, 3, 4, 5]) {
    t.row(i).focus();
    await pressKey(t, "1");
  }
  assert.equal(t.bar(), "", "nothing is left to send");
});

/** So many annotations of one paper. */
const many = (count) => [
  {
    marks: Array.from({ length: count }, (_, i) => ({
      text: `Finding ${i + 1}.`,
      page: i + 1,
    })),
  },
];
const allFor = (count, question = "A") =>
  items(...Array.from({ length: count }, (_, i) => [i + 1, question, "for"]));

test("the questions are sent as they are at Send, and the line counts them", async () => {
  const t = setup({ questions: ["Does it help?", "Is it safe?", "For whom?"] });
  await t.show();
  await t.click(t.sort());
  await t.click(".zest-ai-look");
  t.change((all) => t.model.write(all, "q1", { text: "Does it harm?" }));
  t.change((all) => t.model.removeQuestion(all, "q3"));
  await t.pass(50);
  assert.match(t.bar(), /synthesis-ai-what\[2, 5, 1\]/);
  assert.match(t.find("pre").textContent, /Does it harm\?/);
  t.change(
    (all) => t.model.write(all, "q2", { text: "Is it safe for all?" }),
    Symbol("typing"),
  );
  assert.match(
    t.find("pre").textContent,
    /safe for all/,
    "also as it is typed",
  );
  await t.press("ai-send");
  const { input } = t.requests[0].prompt;
  assert.match(input, /A\. Does it harm\?\nB\. Is it safe for all\?\n</);
  // none left: nothing to ask
  const none = setup();
  await none.show();
  await none.click(none.sort());
  for (const id of ["q1", "q2"])
    none.change((all) => none.model.removeQuestion(all, id));
  await none.pass(50);
  assert.equal(none.bar(), "");
});

test("an answer for a question that has gone is none: it can be asked again", async () => {
  const t = setup();
  await t.show();
  const request = await t.ask();
  t.change((all) => t.model.removeQuestion(all, "q2"));
  request.says(WHOLE);
  await request.ends();
  assert.equal(t.bar(), "synthesis-ai-pending[3]");
  assert.equal(t.model.unasked(t.one()).length, 2, "and the picture");
  assert.equal(t.sort().hidden, false);
  // also when it goes later
  const other = setup();
  await other.show();
  await other.answered();
  assert.ok(other.sort().hidden);
  other.change((all) => other.model.removeQuestion(all, "q2"));
  await other.pass(50);
  assert.equal(other.sort().hidden, false);
  await other.answered(items([1, "A", "limits"]));
  assert.ok(other.proof(1));
});

test("what was sorted or taken away while a request ran is not in a later one", async () => {
  const t = setup({ papers: many(90) });
  await t.show();
  const first = await t.ask();
  const ref = (i) => `user/${t.marks[i].key}`;
  t.change((all) => t.model.dropLoose(all, ref(85)));
  t.change((all) => t.model.place(all, "q1", { ref: ref(45), was: "" }, "for"));
  t.change((all) => t.model.addQuestion(all, "q3", "At what cost?"));
  t.change((all) => t.model.write(all, "q2", { text: "Is it harmless?" }));
  first.says(allFor(40));
  await first.ends();
  const { input } = t.requests[1].prompt;
  assert.doesNotMatch(input, /Finding 46\.|At what cost/);
  assert.match(input, /Is it harmless\?/);
  assert.match(input, /\[39\] .*Finding 80\./);
  t.requests[1].says(allFor(39));
  await t.requests[1].ends();
  assert.doesNotMatch(t.requests[2].prompt.input, /Finding 86\./);
  t.requests[2].says(allFor(9));
  await t.requests[2].ends();
  assert.equal(t.model.hinted(t.one()).length, 88);
});

test("the answers to several requests are one step to take back", async () => {
  const t = setup({ papers: many(90) });
  await t.show();
  t.change((all) => t.model.write(all, "q1", { conclusion: "Mine." }));
  await t.ask();
  for (const [i, count] of [40, 40, 10].entries()) {
    t.requests[i].says(allFor(count));
    await t.requests[i].ends();
    assert.ok(t.proof(i * 40), "each is there as it comes");
  }
  assert.equal(t.model.hinted(t.one()).length, 90);
  await pressKey(t, "z", { ctrlKey: true });
  assert.equal(t.model.hinted(t.one()).length, 0);
  assert.equal(t.one().questions[0].conclusion, "Mine.");
  await pressKey(t, "z", { ctrlKey: true });
  assert.equal(t.one().questions[0].conclusion, "");
});

test("switched off, the AI stops at once and its keys do nothing; switched on, it is there at once", async () => {
  const t = setup({ papers: many(50) });
  await t.show();
  const first = await t.ask();
  first.says(allFor(3).slice(0, -2));
  t.setPref("ai.enable", false);
  assert.ok(first.signal.aborted);
  await t.pass(50);
  assert.equal(t.bar(), "");
  assert.ok(t.sort().hidden);
  assert.equal(t.requests.length, 1);

  const other = setup();
  await other.show();
  await other.answered();
  other.proof(0).focus();
  other.setPref("ai.enable", false);
  for (const key of ["a", "x"])
    (other.page().activeElement ?? other.page().body).dispatch("keydown", {
      key,
    });
  await other.pass(50);
  assert.equal(other.filed(), "");
  assert.equal(other.proof(0), null);
  assert.equal(other.find(".zest-pool-hint"), null);
  other.setPref("ai.enable", true);
  await other.pass(50);
  assert.ok(other.proof(0), "neither accepted nor turned down");
  assert.ok(other.find(".zest-pool-hint"));
  assert.equal(other.bar(), "synthesis-ai-pending[4]");
});

test("sorted by hand without the AI, it isn't put down to a suggestion nobody saw", async () => {
  const t = setup();
  await t.show();
  await t.answered();
  t.setPref("ai.enable", false);
  await t.pass(50);
  t.row(0).focus();
  await t.click(t.at("pool-target"));
  t.find("popupset").lastChild.choose("Does it help?");
  await pressKey(t, "1");
  assert.equal(t.filed(), "q1 for 0");
  assert.deepEqual(t.by(), []);
  t.setPref("ai.enable", true);
  await t.pass(50);
  t.proof(3).focus();
  await pressKey(t, "1");
  assert.equal(t.by().length, 1);
});

test("a window that looks away and comes back has the same request, not one of its own", async () => {
  const t = setup();
  await t.show();
  const { createSuggestions } = t.load("src/workbench/suggestions.ts");
  const { pageFrame } = t.load("src/workbench/dom.ts");
  const { createSorting } = t.load("src/workbench/sorting.ts");
  const other = t.panel();
  t.windows.push(other);
  const main = {};
  const { id } = t.one();
  const second = createSuggestions(other, pageFrame(other, "synthesis", ""), {
    sorting: createSorting(main, {}),
    act: (change) => change(),
    changed() {},
    switched() {},
    leave() {},
  });
  t.syntheses.view(main, id);
  second.follow();
  t.syntheses.add(main, "Other");
  second.follow();
  t.syntheses.view(main, id);
  t.syntheses.view(t.main, id);
  second.follow();
  const request = await t.ask();
  assert.ok(second.busy, "it waits for the same one");
  second.ask();
  await t.pass(50);
  assert.equal(t.requests.length, 1);
  second.dispose();
  assert.equal(request.signal.aborted, false);
});

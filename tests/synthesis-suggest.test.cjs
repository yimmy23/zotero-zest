const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const model = createHarness({}).load("src/synthesis/model.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));
const BY = "Service · model · 2027-01-02";
const [A, B, C] = ["user/AAAA", "user/BBBB", "user/CCCC"];
const refs = (list) => list.map(({ ref }) => ref.at(-1)).join("");
const hint = (question, side = "for", by = BY) => ({ question, side, by });
const answer = (all) => new Map(Object.entries(all));
const only = (...all) => new Set(all);

/** Two questions, and three annotations without one. */
function start(loose = [A, B, C]) {
  let one = { id: "s1", name: "Mine", questions: [], loose: [] };
  one = model.addQuestion(one, "q1", "Does it work?");
  one = model.addQuestion(one, "q2", "For whom?");
  return loose.reduce(
    (now, ref) => model.addLoose(now, { ref, was: `was ${ref}` }),
    one,
  );
}
const Q = ["q1", "q2"];
const by = ({ questions }) => [...model.sourcesOf(questions)];

test("what was answered is not asked again; what had no answer is", () => {
  const one = start();
  assert.equal(refs(model.unasked(one)), "ABC");
  const some = model.suggest(one, answer({ [A]: hint("q1"), [B]: null }), Q);
  assert.equal(refs(model.hinted(some)), "A");
  assert.equal(refs(model.unasked(some)), "C");
  assert.ok(model.fitsNone(some, some.loose[1]));
  assert.ok(!model.fitsNone(some, some.loose[2]), "nobody has asked");
  assert.deepEqual(plain(some.questions), plain(one.questions), "only a hint");
  assert.equal(
    model.suggest(one, answer({ "user/GONE": hint("q1") }), Q),
    one,
    "what isn't there any more is left alone",
  );

  const more = model.addQuestion(some, "q3", "At what cost?");
  assert.equal(refs(model.unasked(more)), "BC", "a new question is a reason");
  assert.ok(!model.fitsNone(more, more.loose[1]));
});

test("turned down is turned down, also for what was taken out of a question", () => {
  const one = model.suggest(start(), answer({ [A]: hint("q1") }), Q);
  const no = model.ignore(one, only(A));
  assert.equal(refs(model.hinted(no)), "");
  assert.equal(refs(no.loose), "ABC");
  assert.equal(refs(model.unasked(no)), "BC");
  assert.ok(!model.fitsNone(no, no.loose[0]), "one did suit, said the model");

  const more = model.addQuestion(no, "q3", "At what cost?");
  const all = [...Q, "q3"];
  const old = model.suggest(more, answer({ [A]: hint("q1") }), all);
  assert.equal(refs(model.hinted(old)), "");
  assert.equal(refs(model.unasked(old)), "BC");
  const other = model.suggest(more, answer({ [A]: hint("q3") }), all);
  assert.equal(refs(model.hinted(other)), "A");

  const filed = model.place(start(), "q1", { ref: A, was: "" }, "for");
  const out = model.putBack(filed, "q1", A);
  const again = model.suggest(out, answer({ [A]: hint("q1") }), Q);
  assert.equal(refs(model.hinted(again)), "");

  // what was refused is still known after a detour through a question
  const detour = model.putBack(
    model.place(no, "q2", no.loose[0], "limits"),
    "q2",
    A,
  );
  const last = model.suggest(detour, answer({ [A]: hint("q1") }), Q);
  assert.equal(refs(model.hinted(last)), "");

  // unless all is to be asked anew
  const anew = model.suggest(no, answer({ [A]: hint("q1") }), Q, true);
  assert.equal(refs(model.hinted(anew)), "A");
});

test("accepted, it is evidence like any other, and who suggested it is noted once", () => {
  const one = model.suggest(
    start(),
    answer({ [A]: hint("q1"), [B]: hint("q2", "limits"), [C]: null }),
    Q,
  );
  const all = model.accept(one, only(A, B, C));
  assert.deepEqual(plain(all.questions.map(({ evidence }) => evidence)), [
    [{ ref: A, was: `was ${A}`, asked: Q, side: "for", by: BY }],
    [{ ref: B, was: `was ${B}`, asked: Q, side: "limits", by: BY }],
  ]);
  assert.equal(refs(all.loose), "C");
  assert.deepEqual(by(all), [BY]);

  const turned = model.place(one, "q1", one.loose[0], "against", BY);
  assert.deepEqual(by(turned), [BY], "another side of that question");
  assert.equal("hint" in turned.questions[0].evidence[0], false);
  const back = model.place(
    turned,
    "q1",
    turned.questions[0].evidence[0],
    "for",
  );
  assert.deepEqual(by(back), [BY]);
  const ref = (id) => [all, "q1", id, A, "for"];
  assert.deepEqual(by(model.moveEvidence(...ref("q2"))), [BY], "B's");
  const alone = model.moveEvidence(turned, "q1", "q2", A, "for");
  assert.deepEqual(by(alone), [], "that was the reader alone");
  assert.deepEqual(by(model.putBack(turned, "q1", A)), []);
  // nobody has said that the reader saw it
  assert.deepEqual(by(model.place(one, "q1", one.loose[0], "for")), []);
  assert.deepEqual(by(model.ignore(one, only(A, B))), []);
});

test("a suggestion goes with its question and is back with it", () => {
  const one = model.suggest(start(), answer({ [A]: hint("q1") }), Q);
  const gone = model.removeQuestion(one, "q1");
  assert.equal(refs(model.hinted(gone)), "");
  assert.equal(refs(model.hinted({ ...gone, questions: one.questions })), "A");
  assert.equal(model.accept(gone, only(A)), gone);

  // without its question nobody has said what else might suit it
  assert.equal(refs(model.unasked(gone)), "ABC");
  const again = model.suggest(gone, answer({ [A]: hint("q2") }), ["q2"]);
  assert.equal(refs(model.hinted(again)), "A", "asked before, not turned down");
  const late = model.suggest(gone, answer({ [B]: hint("q1") }), Q);
  assert.equal(late, gone, "an answer that comes after it is none");
  assert.equal(
    refs(model.unasked(model.removeQuestion(gone, "q2"))),
    "",
    "nothing to ask",
  );
});

test("a batch, one decision and all of them are one step each to take back", async () => {
  const files = new Map();
  const harness = createHarness({
    mocks: {
      "src/utils/locale.ts": { getString: (id) => id },
      "src/utils/timers.ts": { setTimeout: () => 1, clearTimeout() {} },
      "src/core/files.ts": { textOf: async () => undefined, UNREAD: Symbol() },
    },
    globals: {
      PathUtils: { join: (...all) => all.join("/") },
      IOUtils: {},
      Zotero: {
        DataDirectory: { dir: "/data" },
        File: { putContentsAsync: async (path, text) => files.set(path, text) },
      },
      ztoolkit: { log() {} },
    },
  });
  const { SynthesisStore } = harness.load("src/synthesis/store.ts");
  const { readFile } = harness.load("src/synthesis/model.ts");
  const store = new SynthesisStore();
  await store.init();
  const main = {};
  const { id } = store.of(main);
  const now = () => store.of(main);
  store.change(id, () => ({ ...start(), id }));
  const all = answer({ [A]: hint("q1"), [B]: hint("q2"), [C]: null });
  const states = [() => model.suggest(now(), all, Q)];
  states.push(() => model.ignore(now(), only(A)));
  states.push(() => model.accept(now(), only(A, B, C)));
  const seen = [plain(now())];
  for (const step of states) {
    store.change(id, step);
    seen.push(plain(now()));
  }
  assert.equal(new Set(seen.map((one) => JSON.stringify(one))).size, 4);
  for (const one of seen.slice(0, -1).reverse()) {
    assert.ok(store.undo(id));
    assert.deepEqual(plain(now()), one);
  }
  for (const one of seen.slice(1)) {
    assert.ok(store.redo(id));
    assert.deepEqual(plain(now()), one);
  }
  await store.flush();
  const { file, lost } = readFile(
    JSON.parse(files.get("/data/zest-synthesis.json")),
  );
  assert.equal(lost, false);
  assert.deepEqual(plain(file.list[0]), seen.at(-1));
});

test("drafts: shown where they belong, taken whole, and no longer than their sources", () => {
  const parts = [
    { text: "One is longer;", refs: [A] },
    { text: " one is not.", refs: [B] },
  ];
  let one = start();
  for (const ref of [A, B])
    one = model.place(one, "q1", { ref, was: "" }, "for");
  one = model.setDraft(one, "q1", { parts, by: BY });
  assert.ok(model.draftOf(one.questions[0]));
  const left = model.putBack(one, "q1", B);
  assert.equal(model.draftOf(left.questions[0]), undefined);
  assert.equal(model.takeDraft(left, "q1"), left);
  const said = model.takeDraft(one, "q1");
  assert.equal(said.questions[0].conclusion, "One is longer; one is not.");
  assert.equal("draft" in said.questions[0], false);
  assert.deepEqual(by(said), [BY]);
  const blank = model.write(said, "q1", { conclusion: " " });
  assert.deepEqual(by(blank), [], "nothing of it is left");

  const gaps = [
    { text: " Only briefly.", ref: A },
    { text: " Phase two.", ref: B },
  ];
  const lacks = model.setDraft(said, "q1", { gaps, by: BY });
  assert.equal(model.draftOf(lacks.questions[0]).gaps.length, 2);
  const empty = model.write(lacks, "q1", { conclusion: "" });
  assert.equal(model.draftOf(empty.questions[0]), undefined);
  const added = model.decideGap(lacks, "q1", gaps[0], true);
  assert.match(added.questions[0].conclusion, /is not\. Only briefly\.$/);
  const mine = model.write(said, "q1", { conclusion: "" });
  const own = model.setDraft(
    model.write(mine, "q1", { conclusion: "Mine." }),
    "q1",
    { gaps, by: "Other" },
  );
  assert.deepEqual(by(own), []);
  assert.deepEqual(by(model.decideGap(own, "q1", gaps[0], false)), []);
  assert.deepEqual(by(model.decideGap(own, "q1", gaps[0], true)), ["Other"]);
  const done = model.decideGap(added, "q1", gaps[1], false);
  assert.equal("draft" in done.questions[0], false);
  assert.equal(done.questions[0].conclusion, added.questions[0].conclusion);
});

test("odd suggestions in a file are dropped alone; an older file reads as it did", () => {
  const file = (change = () => {}) => {
    const one = plain(
      model.suggest(start(), answer({ [A]: hint("q1"), [B]: null }), Q),
    );
    one.questions[0].by = [BY];
    one.questions[0].evidence = [
      { ref: "user/DDDD", was: "", side: "for", by: BY },
    ];
    one.questions[0].draft = { parts: [{ text: "x", refs: [A] }], by: BY };
    change(one);
    return { version: 1, last: "s1", list: [one] };
  };
  const read = (raw) => plain(model.readFile(plain(raw)));
  assert.deepEqual(read(file()), { file: file(), lost: false });
  const old = { version: 1, last: "s1", list: [plain(start())] };
  assert.deepEqual(read(old), { file: old, lost: false });

  for (const odd of [7, "x", {}, { question: "q1", side: "maybe", by: BY }]) {
    const { file: got, lost } = read(
      file((one) => {
        one.loose[0].hint = odd;
        one.loose[0].asked = odd;
        one.questions[0].by = odd;
        one.questions[0].evidence[0].by = odd === "x" ? 1 : odd;
        one.questions[0].draft = odd;
      }),
    );
    const [one] = got.list;
    assert.equal(lost, false, "nothing of the reader's");
    assert.equal(refs(one.loose), "ABC");
    assert.equal("hint" in one.loose[0], false);
    assert.deepEqual([one.loose[0].asked, one.questions[0].by], [[], []]);
    assert.equal("by" in one.questions[0].evidence[0], false);
    assert.equal(one.questions[0].draft, undefined);
  }
});

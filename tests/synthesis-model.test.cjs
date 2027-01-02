const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const model = createHarness({}).load("src/synthesis/model.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));
const [A, B, C] = ["user/AAAA", "user/BBBB", "group-12/CCCC"];
const loose = (ref) => ({ ref, was: `was ${ref}` });

/** Two questions: A for the first one, B without any. */
function start() {
  let one = { id: "s1", name: "Mine", questions: [], loose: [] };
  one = model.addQuestion(one, "q1", "Does it work?");
  one = model.addQuestion(one, "q2", "For whom?");
  one = model.place(one, "q1", { ...loose(A), figure: "HR 0.5" }, "for");
  return model.addLoose(one, loose(B));
}
/** "q1: A for, B limits" for each question, and what has none */
const look = ({ questions, loose: rest }) => [
  ...questions.map(
    ({ id, evidence }) =>
      `${id}: ${evidence.map(({ ref, side }) => `${ref.at(-1)} ${side}`).join(", ")}`,
  ),
  rest.map(({ ref }) => ref.at(-1)).join(""),
];

test("an annotation is in one list or in questions, in each of them once", () => {
  const one = start();
  assert.deepEqual(look(one), ["q1: A for", "q2: ", "B"]);
  assert.equal(model.addLoose(one, loose(A)), one, "a question has it");
  assert.equal(model.addLoose(one, loose(B)), one);
  assert.ok(model.holds(one, A) && model.holds(one, B) && !model.holds(one, C));

  const filed = model.place(one, "q1", loose(B), "for");
  assert.deepEqual(look(filed), ["q1: A for, B for", "q2: ", ""]);
  assert.equal(model.place(filed, "q1", loose(B), "for"), filed);
  const turned = model.place(filed, "q1", loose(A), "against");
  assert.deepEqual(look(turned), ["q1: B for, A against", "q2: ", ""]);
  assert.equal(
    turned.questions[0].evidence[1].figure,
    "HR 0.5",
    "what was written about it goes along",
  );
  const twice = model.place(turned, "q2", loose(A), "limits");
  assert.deepEqual(look(twice), ["q1: B for, A against", "q2: A limits", ""]);
  assert.deepEqual(
    [...model.questionsOf(twice, A)].map(({ id }) => id),
    ["q1", "q2"],
  );
  // back to the list only when the last question has let go
  const once = model.putBack(twice, "q2", A);
  assert.deepEqual(look(once), ["q1: B for, A against", "q2: ", ""]);
  const back = model.putBack(once, "q1", A);
  assert.deepEqual(look(back), ["q1: B for", "q2: ", "A"]);
  assert.deepEqual(plain(back.loose), [{ ...loose(A), asked: ["q1"] }]);
  assert.deepEqual(look(model.dropLoose(back, A)), ["q1: B for", "q2: ", ""]);
  assert.deepEqual(look(one), ["q1: A for", "q2: ", "B"], "nothing is altered");
});

test("evidence moves between questions, and a question that goes gives it back", () => {
  const one = start();
  const moved = model.moveEvidence(one, "q1", "q2", A, "limits");
  assert.deepEqual(look(moved), ["q1: ", "q2: A limits", "B"]);
  assert.equal(moved.questions[1].evidence[0].figure, "HR 0.5");
  assert.equal(model.moveEvidence(one, "q1", "gone", A, "for"), one);
  assert.equal(model.moveEvidence(one, "q2", "q1", A, "for"), one);
  const same = model.moveEvidence(one, "q1", "q1", A, "against");
  assert.deepEqual(look(same), ["q1: A against", "q2: ", "B"]);

  assert.deepEqual(look(model.removeQuestion(one, "q1")), ["q2: ", "BA"]);
  assert.equal(model.removeQuestion(one, "q9"), one);
  const both = model.place(one, "q2", loose(A), "for");
  assert.deepEqual(look(model.removeQuestion(both, "q1")), ["q2: A for", "B"]);
});

test("questions are written, put in order and given figures; no change is no change", () => {
  const one = start();
  const answered = model.write(one, "q1", { conclusion: "It does." });
  assert.equal(answered.questions[0].conclusion, "It does.");
  assert.equal(answered.questions[0].text, "Does it work?");
  assert.equal(answered.questions[1], one.questions[1]);
  assert.equal(
    model.write(answered, "q1", { conclusion: "It does." }),
    answered,
  );
  assert.equal(model.write(one, "q9", { text: "?" }), one);

  const order = (next) => [...next.questions].map(({ id }) => id).join();
  assert.equal(order(model.moveQuestion(one, "q2", -1)), "q2,q1");
  assert.equal(order(model.moveQuestion(one, "q1", 1)), "q2,q1");
  assert.equal(model.moveQuestion(one, "q1", -1), one);
  assert.equal(model.moveQuestion(one, "q2", 1), one);
  assert.equal(model.moveQuestion(one, "q9", 1), one);

  const figure = (next) => next.questions[0].evidence[0].figure;
  assert.equal(figure(model.setFigure(one, "q1", A, "")), "");
  assert.equal(
    "figure" in
      model.setFigure(one, "q1", A, undefined).questions[0].evidence[0],
    false,
    "what the passage says",
  );
  assert.equal(model.setFigure(one, "q1", A, "HR 0.5"), one);
  assert.equal(model.rename(one, "Mine"), one);
  assert.equal(model.rename(one, "Yours").name, "Yours");
});

test("what a file says is checked field by field, and what isn't known stays", () => {
  const file = {
    version: 1,
    last: "s1",
    later: { a: 1 },
    list: [
      {
        ...plain(start()),
        colour: "red",
        loose: [{ ...loose(B), note: "kept" }],
      },
    ],
  };
  file.list[0].questions[0].evidence[0].weight = 3;
  const read = model.readFile(plain(file));
  assert.deepEqual(plain(read), { file, lost: false });

  // the same annotation twice says nothing new
  const double = plain(file);
  double.list[0].loose.push(loose(A), loose(B));
  assert.deepEqual(plain(model.readFile(double)), { file, lost: false });
});

test("what can't be understood is left out, and that is said", () => {
  const broken = (change) => {
    const file = {
      version: 1,
      last: "s1",
      list: [plain(start()), { ...plain(start()), id: "s2" }],
    };
    change(file.list[0], file);
    const { file: read, lost } = model.readFile(file);
    assert.equal(lost, true, String(change));
    return read.list;
  };
  const first = (change) => look(broken(change)[0]);
  assert.equal(broken((one) => (one.id = "s2")).length, 1);
  assert.equal(broken((one) => delete one.id).length, 1);
  assert.equal(broken((one, file) => file.list.push(7, null)).length, 2);
  assert.deepEqual(
    first((one) => (one.questions[0].evidence[0].side = "maybe")),
    ["q1: ", "q2: ", "B"],
  );
  assert.deepEqual(
    first((one) => one.loose.push({ ref: "1/AAAA" }, { ref: 5 }, "x")),
    ["q1: A for", "q2: ", "B"],
  );
  assert.deepEqual(
    first((one) => (one.questions[1].id = "q1")),
    ["q1: A for", "B"],
  );
  assert.deepEqual(
    first((one) => (one.questions = "none")),
    ["B"],
  );
  assert.equal(broken((one) => (one.name = 5))[0].name, "");

  for (const raw of [null, [], "x", {}, { version: 1 }, { list: [] }])
    assert.throws(() => model.readFile(raw));
  assert.equal(model.readFile({ version: 2, other: true }), "newer");
});

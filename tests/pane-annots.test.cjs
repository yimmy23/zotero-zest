const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes } = require("./pane-fixture.cjs");

/** The section 标注 of a pretend library whose marks are watched. */
function setup(options) {
  const t = itemPanes(options);
  t.harness.load("src/annots/density.ts").startAnnotationWatch(() => {});
  const show = (n = 0, more) => {
    const pane = t.show("annots", t.library[n], more);
    return Object.assign(pane, {
      cards: () => pane.all(".zest-annot-card"),
      labels: () =>
        pane
          .all(".zest-annot-filters button")
          .map((node) => `${node.textContent} ${node.classList.names.at(-1)}`),
      said: () => pane.texts(".zest-annot-text .zest-info-copyable"),
    });
  };
  const fileOf = (n = 0) => t.items.get(t.library[n].kids[0]);
  return { ...t, show, fileOf, marks: (n) => fileOf(n).getAnnotations() };
}

test("a colour goes by the reader's name for it; one name is one label", () => {
  const t = setup({
    papers: [
      {
        marks: [
          { text: "a", color: "#2ea8e5" },
          { text: "b", color: "#ffd400" },
          { text: "c", color: "#ffd200" }, // another yellow
          { text: "d", color: "#5fb236" },
          { text: "e", color: "#ff6666" },
        ],
      },
    ],
    prefs: {
      "matrix.colorNames": '{"#5fb236":"Methods","#ff6666":"Methods"}',
    },
  });
  const pane = t.show();
  // in Zotero's order, whatever order the marks are in
  assert.deepEqual(pane.labels(), [
    "hue-yellow 2 zest-hue-yellow",
    "Methods 2 zest-hue-red",
    "hue-blue 1 zest-hue-blue",
  ]);
  pane.all(".zest-annot-filters button")[1].click();
  assert.deepEqual(pane.said(), ["d", "e"]);
  // a second label widens
  pane.all(".zest-annot-filters button")[0].click();
  assert.deepEqual(pane.said(), ["b", "c", "d", "e"]);
});

test("a long mark starts shortened with all of its words; each begins with its page", () => {
  const long = "Overall survival was longer with the combination. ".repeat(12);
  const chinese = "免疫检查点抑制剂联合化疗延长了总生存期。".repeat(10);
  const t = setup({
    papers: [
      {
        marks: [
          { text: "Short.", page: 7 },
          { text: long, comment: "Mine" },
          { text: chinese },
          { text: "one\ntwo\nthree\nfour\nfive\nsix\nseven" },
          { text: "Short again", comment: long },
        ],
      },
    ],
  });
  const pane = t.show();
  const clamped = pane
    .cards()
    .map((card) => card.classList.contains("zest-annot-clamped"));
  assert.deepEqual(clamped, [false, true, true, true, true]);
  const [short, first] = pane.cards();
  assert.equal(short.querySelector(".zest-annot-expand"), null);
  assert.equal(
    short.querySelector(".zest-annot-text").textContent,
    "anno-page[7] Short.",
  );
  const button = first.querySelector(".zest-annot-expand");
  assert.ok(
    button.parentNode.classList.contains("zest-annot-comment"),
    "beside a short comment, on no line of its own",
  );
  assert.equal(
    pane.cards()[4].querySelector(".zest-annot-expand").parentNode,
    pane.cards()[4],
    "never inside what is cut off",
  );
  assert.equal(pane.said()[1], long, "what is hidden can still be copied");
  const more = first.querySelector(".zest-annot-expand");
  assert.equal(more.getAttribute("aria-expanded"), "false");
  more.click();
  assert.equal(first.classList.contains("zest-annot-clamped"), false);
  assert.equal(more.textContent, "matrix-collapse");
  assert.equal(more.getAttribute("aria-expanded"), "true");
});

test("a mark made or changed in the file shows at once, beside its paper only", async () => {
  const t = setup({ papers: [{ marks: [{ text: "old" }] }, { title: "B" }] });
  const pane = t.show(0);
  const other = t.show(1);
  const [mark] = t.marks();
  mark.annotationText = "changed";
  await t.notify("modify", "item", mark.id);
  assert.deepEqual(pane.said(), ["changed"]);
  const added = t.addMark(t.fileOf(), { text: "new" });
  await t.notify("add", "item", added.id);
  assert.deepEqual(pane.said(), ["changed", "new"]);
  assert.equal(pane.summary, "2");
  t.items.delete(mark.id);
  t.fileOf().kids.splice(0, 1);
  await t.notify("delete", "item", mark.id);
  assert.deepEqual(pane.said(), ["new"]);
  assert.equal(other.repaints, 0);
  // when the paper itself changes, once is enough
  const before = pane.repaints;
  await t.notify("modify", "item", t.library[0].id);
  assert.equal(pane.repaints, before + 1);
});

test("of very many marks sixty are drawn; a button brings the rest", () => {
  const many = (count) =>
    Array.from({ length: count }, (_, i) => ({ text: `Mark ${i}` }));
  const t = setup({ papers: [{ marks: many(95) }, { marks: many(68) }] });
  const pane = t.show(0);
  assert.equal(pane.cards().length, 60);
  assert.equal(pane.summary, "95", "the count is of all of them");
  const rest = pane.find(".zest-annot-rest");
  assert.equal(rest.textContent, "anno-rest[35]");
  rest.click();
  assert.equal(pane.cards().length, 95);
  assert.equal(pane.find(".zest-annot-rest"), null);
  // a button for a few more would take as much room as they do
  assert.equal(t.show(1).cards().length, 68);
});

test("what is put aside shows in every pane, and is listed paper by paper", () => {
  const t = setup({
    papers: [
      { title: "A", marks: [{ text: "a1" }, { text: "a2" }] },
      { title: "B", marks: [{ text: "b1" }] },
    ],
  });
  const { picksOf } = t.harness.load("src/annots/picks.ts");
  const { byPaper } = t.harness.load("src/synthesis/evidence.ts");
  const { syntheses } = t.harness.load("src/synthesis/store.ts");
  const read = () => byPaper(syntheses.of(t.main).loose).flat();
  const picks = picksOf(t.main);
  const pane = t.show(0);
  const twin = t.show(0);
  const b = t.show(1);
  const plus = (one, n = 0) => one.all(".zest-annot-pick")[n];
  const pressed = (one) =>
    one
      .all(".zest-annot-pick")
      .map((button) => button.getAttribute("aria-pressed"));
  plus(pane, 1).click();
  plus(b).click();
  plus(twin, 0).click();
  assert.deepEqual(pressed(pane), ["true", "true"]);
  assert.deepEqual(pressed(twin), ["true", "true"]);
  assert.equal(plus(twin).title, "anno-unpick");
  // b1 was the second one, but the papers stay together
  assert.deepEqual(
    [...read()].map(({ row }) => row.text),
    ["a2", "a1", "b1"],
  );

  t.items.delete(t.marks(1)[0].id);
  assert.deepEqual(
    [...read()].map(({ why }) => why),
    [undefined, undefined, "deleted"],
  );
  plus(twin, 1).click();
  assert.deepEqual(pressed(pane), ["true", "false"]);
  assert.equal(picks.ids.length, 2);
  // the same list again is no news
  let told = 0;
  t.harness.load("src/annots/picks.ts").onPicksChange(() => told++);
  picks.set([...picks.ids]);
  assert.equal(told, 0);
  picks.set([]);
  assert.equal(told, 1);
  assert.deepEqual(pressed(pane), ["false", "false"]);
});

test("“+” says so when what it puts aside can't be saved", async () => {
  const t = setup({ papers: [{ marks: [{ text: "a" }] }] });
  const { syntheses } = t.harness.load("src/synthesis/store.ts");
  const pane = t.show(0);
  const [plus] = pane.all(".zest-annot-pick");
  const said = () => pane.all(".zest-annot-action-status")[0].textContent;
  plus.click();
  assert.equal(said(), "");
  plus.click();
  syntheses.trouble = "synthesis-file-unread";
  plus.click();
  assert.equal(said(), "anno-pick-unsaved");
  assert.equal(
    pane.all(".zest-annot-action-status")[0].title,
    "synthesis-file-unread",
  );
});

test("all main windows share one list, until one looks at another synthesis", () => {
  const t = setup({ papers: [{ marks: [{ text: "a" }, { text: "b" }] }] });
  const { picksOf } = t.harness.load("src/annots/picks.ts");
  const { syntheses } = t.harness.load("src/synthesis/store.ts");
  const second = t.openMain();
  const [first, next] = t.marks(0).map(({ key }) => `1/${key}`);
  const lists = () => [t.main, second.win].map((win) => [...picksOf(win).ids]);
  assert.equal(picksOf(t.main).toggle(first), true);
  assert.deepEqual(lists(), [[first], [first]]);
  // one window's page is open; the other one only draws its item pane
  syntheses.stay(t.main);
  syntheses.add(second.win, "Another");
  picksOf(second.win).toggle(next);
  assert.deepEqual(lists(), [[first], [next]]);
  assert.equal(picksOf(second.win).toggle(next), false);
  assert.deepEqual(lists(), [[first], []]);
});

test("what is saved is the same on every computer, and one that a question has stays there", () => {
  const t = setup({
    papers: [
      {
        author: "Ames",
        year: 2018,
        marks: [{ text: "a".repeat(300), page: 4 }],
      },
      {
        title: "In the group",
        libraryID: 2,
        author: "",
        year: "",
        marks: [{ comment: "c" }],
      },
    ],
  });
  const { picksOf } = t.harness.load("src/annots/picks.ts");
  const { syntheses } = t.harness.load("src/synthesis/store.ts");
  const { addQuestion, place } = t.harness.load("src/synthesis/model.ts");
  const picks = picksOf(t.main);
  const [mine] = t.marks(0);
  const [theirs] = t.marks(1);
  picks.set([`1/${mine.key}`, `2/${theirs.key}`]);
  const { id, loose } = syntheses.of(t.main);
  assert.deepEqual(
    [...loose].map((one) => ({ ...one })),
    [
      {
        ref: `user/${mine.key}`,
        was: `synthesis-colon[Ames 2018 · synthesis-page[4], ${"a".repeat(200)}]`,
      },
      {
        ref: `group-99/${theirs.key}`,
        was: "synthesis-colon[In the group · synthesis-page[1], c]",
      },
    ],
  );
  assert.deepEqual([...picks.ids], [`1/${mine.key}`, `2/${theirs.key}`]);

  syntheses.change(id, (one) =>
    place(addQuestion(one, "q1", "Well?"), "q1", loose[0], "for"),
  );
  assert.deepEqual([...picks.ids], [`2/${theirs.key}`]);
  assert.equal(picks.has(`1/${mine.key}`), true);
  assert.equal(picks.toggle(`1/${mine.key}`), true, "not let go");
  assert.equal(picks.where(`1/${mine.key}`)[0].id, "q1");
  assert.deepEqual([...picks.ids], [`2/${theirs.key}`]);
  // a group that isn't on this computer
  syntheses.change(id, (one) => ({
    ...one,
    loose: [{ ref: "group-7/AAAA", was: "x" }],
  }));
  assert.deepEqual([...picks.ids], ["group-7/AAAA"]);
  assert.equal(picks.has("group-7/AAAA"), true);
  assert.equal(picks.toggle("group-7/AAAA"), false);
});

test("a mark opens in the tab that has the file; a file that is lost says so", async () => {
  const t = setup({ papers: [{ marks: [{ text: "a" }] }] });
  const pane = t.show();
  const went = [];
  t.Zotero.Reader._readers = [
    {
      itemID: t.fileOf().id,
      tabID: "tab-3",
      _window: t.main,
      navigate: async (location) => went.push(location.annotationID),
    },
  ];
  t.main.Zotero_Tabs.select = (id) => went.push(id);
  const page = pane.find(".zest-annot-page");
  page.click();
  await t.pass(0);
  assert.deepEqual(went, [t.marks()[0].key, "tab-3"]);
  assert.equal(t.did.opened.length, 0, "no second tab");

  t.Zotero.Reader._readers = [];
  t.Zotero.FileHandlers.open = async () => {
    throw new Error("file missing");
  };
  page.click();
  await t.pass(0);
  assert.deepEqual(t.notices(), ["matrix-open-failed"]);
});

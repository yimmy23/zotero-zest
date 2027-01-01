const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const PAPERS = [
  { title: "A", tags: ["#Method/Cohort", "#Topic/Lung"], collections: [11] },
  { title: "B", tags: ["#Method/Trial"], collections: [11] },
  { title: "C", tags: ["Use/Method", "plain"] },
  { title: "D", tags: ["用途/方法", "#Topic/Lung"] },
  { title: "E" },
];

/* ------------------------------------------------------------------ */
/* one colour for one branch, everywhere                               */

const MEANINGFUL = ["teal", "blue", "violet", "red", "gray"];

function hues(options) {
  const host = zoteroHost(options);
  const harness = createHarness(host.options);
  const { tagHue } = harness.load("src/tags/hue.ts");
  return {
    ...host,
    harness,
    hue: (path, native) => tagHue(path, "/", native),
  };
}

test("branches are told apart by their colour, and what is below one shares it", () => {
  const { hue } = hues();
  const branches = ["Method", "Topic", "Sample", "Status", "Data", "Place"];
  const given = branches.map((name) => hue(`${name}/one`));
  assert.equal(new Set(given).size, branches.length, given.join());
  for (const one of given)
    assert.ok(!MEANINGFUL.includes(one), `${one} already says something`);
  branches.forEach((name, i) => {
    assert.equal(hue(name), given[i]);
    assert.equal(hue(`${name}/two/three`), given[i]);
  });
  // when there are more branches than colours, two of them share one
  assert.ok(given.includes(hue("A seventh")));
});

test("a branch keeps its colour when others come and go, and after a restart", () => {
  const first = hues();
  const given = ["Topic", "Method", "Sample"].map((name) => first.hue(name));
  const saved = first.pref("tags.hues");
  const later = hues({ prefs: { "tags.hues": saved } });
  // asked in another order, and with a newcomer in front
  later.hue("Newcomer");
  assert.deepEqual(
    ["Topic", "Method", "Sample"].map((name) => later.hue(name)),
    given,
  );
});

test("what was saved can be broken or full; every tag still has its colour", () => {
  for (const saved of ["{", "[]", '{"Topic":"pink"}', ""]) {
    const { harness, hue, pref } = hues({ prefs: { "tags.hues": saved } });
    const one = hue("Topic");
    assert.ok(harness.load("src/ui/hues.ts").HUES.includes(one), one);
    assert.equal(JSON.parse(pref("tags.hues")).Topic, one, saved);
  }
  const full = JSON.stringify(
    Object.fromEntries(
      Array.from({ length: 200 }, (_, i) => [`Branch number ${i}`, "green"]),
    ),
  );
  assert.ok(full.length > 3500);
  const { hue, pref } = hues({ prefs: { "tags.hues": full } });
  assert.equal(hue("One more"), hue("One more"));
  assert.equal(pref("tags.hues"), full, "the preference doesn't grow for ever");
});

test("a colour of the reader's comes first, then what a paper is used for", () => {
  const { harness, hue } = hues();
  const { setTagRule } = harness.load("src/tags/rules.ts");
  const automatic = hue("Topic/Lung");
  setTagRule("Topic", { color: "#5FB236" });
  assert.equal(hue("Topic/Lung"), "green");
  assert.equal(hue("Topical"), hue("Topical"));
  assert.equal(hue("Topic/Lung", "#FF6666"), "red", "Zotero's own colour");
  setTagRule("Topic", { color: undefined });
  assert.equal(hue("Topic/Lung"), automatic, "and back");

  const uses = { Background: "teal", Method: "blue", Comparison: "violet" };
  for (const [use, expected] of Object.entries(uses))
    assert.equal(hue(`Use/${use}`), expected);
  assert.equal(hue("用途/反驳"), "red");
  assert.equal(hue("用途"), "gray", "their branch is neutral");
  assert.equal(hue("Use/Something else"), hue("Use/Another"));
});

/* ------------------------------------------------------------------ */
/* labels in the item list                                             */

/** The column of labels over an item list that is really filtered. */
function list({ papers = PAPERS, prefs } = {}) {
  const time = clock();
  const host = zoteroHost({
    time,
    papers,
    prefs,
    collections: [{ id: 11, name: "Immunotherapy" }],
  });
  const harness = createHarness(host.options);
  const column = harness.load("src/columns/textTags.ts").textTagsColumn();
  const { document } = host.main;
  const pane = document.getElementById("zotero-items-pane");
  const { itemsView } = host.main.ZoteroPane;
  const papersIn = () => itemsView.getSortedItems();
  itemsView.getRow = (index) => ({ ref: papersIn()[index] });
  /** what reached the row, which is Zotero's */
  const reached = [];

  /** Zotero draws its rows again whenever one is selected. */
  function draw() {
    pane.replaceChildren();
    const chosen = itemsView.getSelectedItems(true);
    papersIn().forEach((item, index) => {
      const row = document.createElement("div");
      row.className = `row${chosen.includes(item.id) ? " selected" : ""}`;
      row.append(
        column.renderCell(
          index,
          column.dataProvider(item),
          {},
          false,
          document,
        ),
      );
      row.addEventListener("mousedown", (event) => {
        reached.push("mousedown");
        if (event.shiftKey || event.metaKey) return;
        host.select(item);
        draw();
      });
      row.addEventListener("mouseup", () => reached.push("mouseup"));
      pane.append(row);
    });
  }
  draw();

  const row = (title) =>
    pane.children[
      papersIn().findIndex((item) => item.getField("title") === title)
    ];
  const labels = (title) => row(title).querySelectorAll(".zest-badge");
  const label = (title, text) =>
    labels(title).find((node) => node.textContent === text);
  /** down and up at the same place, whatever is drawn there by then */
  function press(title, text, more = {}) {
    label(title, text).dispatch("mousedown", more);
    label(title, text)?.dispatch("mouseup", more);
  }
  return {
    ...host,
    harness,
    time,
    draw,
    row,
    label,
    reached,
    press,
    says: (title) => labels(title).map((node) => node.textContent),
    listed: () =>
      papersIn()
        .map((item) => item.getField("title"))
        .join(""),
    async click(title, text, more) {
      press(title, text, more);
      await time.pass(400);
    },
  };
}

test("a label says the last part of its tag and has the whole of it in its tooltip", () => {
  const t = list();
  assert.deepEqual(t.says("A"), ["Cohort", "Lung"]);
  assert.equal(t.label("A", "Lung").title, "Topic/Lung");
  // the use comes first, and a tag the rule doesn't pick isn't a label
  assert.deepEqual(t.says("C"), ["Method"]);
  assert.deepEqual(t.says("D"), ["方法", "Lung"]);
  // every label of one branch looks the same, whichever paper it is on
  const hueOf = (node) => [...node.classList].at(-1);
  assert.equal(hueOf(t.label("A", "Lung")), hueOf(t.label("D", "Lung")));
  assert.equal(hueOf(t.label("A", "Cohort")), hueOf(t.label("B", "Trial")));
  assert.equal(hueOf(t.label("C", "Method")), "zest-hue-blue");
  // a paper without any has an empty cell
  assert.equal(t.row("E").textContent, "");
});

test("Zotero's coloured tags come first, in Zotero's order", () => {
  const host = zoteroHost({
    tagColors: { "#z": "#FF6666", "#y": "#5FB236" },
    papers: [{ tags: ["#a", "#y", "Use/Comparison", "#z", "#b"] }],
  });
  const { labelsOf } = createHarness(host.options).load("src/tags/labels.ts");
  const [paper] = host.library;
  assert.deepEqual(
    [
      ...labelsOf(
        1,
        paper.getTags().map(({ tag }) => tag),
      ),
    ]
      .map(({ leaf, hue }) => `${leaf} ${hue}`)
      .slice(0, 3),
    ["Comparison violet", "z red", "y green"],
  );
});

test("the first click on a row only selects it; the next one on a label filters", async () => {
  const t = list();
  await t.click("A", "Lung");
  assert.equal(t.listed(), "ABCDE");
  assert.ok(t.row("A").classList.contains("selected"));
  assert.deepEqual(t.notices(), []);

  t.reached.length = 0;
  await t.click("A", "Lung");
  assert.equal(t.listed(), "AD");
  assert.deepEqual(t.notices(), ["label-filter-active[Topic / Lung, 2]"]);
  assert.deepEqual(t.reached, [], "Zotero would draw the row in between");

  // the same label again brings everything back
  t.draw();
  await t.click("A", "Lung");
  assert.equal(t.listed(), "ABCDE");
  assert.deepEqual(t.notices(), []);

  // with A chosen, the first click on another row is a first click as well
  t.draw();
  await t.click("B", "Trial");
  assert.equal(t.listed(), "ABCDE");
  assert.ok(t.row("B").classList.contains("selected"));
});

test("a double click opens the paper and filters nothing", async () => {
  const t = list();
  await t.click("A", "Lung");
  t.press("A", "Lung", { detail: 1 });
  await t.time.pass(120);
  t.press("A", "Lung", { detail: 2 });
  await t.time.pass(2000);
  assert.equal(t.listed(), "ABCDE");
  assert.deepEqual(t.notices(), []);
});

test("clicks that select several papers stay Zotero's", async () => {
  const t = list();
  await t.click("A", "Lung");
  for (const more of [
    { shiftKey: true },
    { metaKey: true },
    { ctrlKey: true },
    { altKey: true },
    { button: 2 },
  ]) {
    t.reached.length = 0;
    await t.click("A", "Lung", more);
    assert.deepEqual(t.reached.slice(0, 1), ["mousedown"]);
    assert.equal(t.listed(), "ABCDE", JSON.stringify(more));
    t.select(t.library[0]);
    t.draw();
  }
  // with several papers selected a click means "only this one"
  t.select([t.library[0], t.library[1]]);
  t.draw();
  await t.click("A", "Lung");
  assert.equal(t.listed(), "ABCDE");
});

test("a use has two spellings and one meaning", async () => {
  const t = list();
  await t.click("C", "Method");
  await t.click("C", "Method");
  assert.equal(t.listed(), "CD");
});

test("another label takes the place of the first; its button and leaving clear it", async () => {
  const t = list();
  t.select(t.library[0]);
  t.draw();
  await t.click("A", "Lung");
  assert.equal(t.listed(), "AD");
  t.draw();
  await t.click("A", "Cohort");
  assert.equal(t.listed(), "A");
  assert.deepEqual(t.notices(), ["label-filter-active[Method / Cohort, 1]"]);
  t.main.document.querySelector(".zest-notice-action").click();
  await t.time.pass(10);
  assert.equal(t.listed(), "ABCDE");
  assert.deepEqual(t.notices(), []);

  t.draw();
  await t.click("A", "Lung");
  assert.equal(t.listed(), "AD");
  await t.browse(11);
  await t.time.pass(10);
  assert.equal(t.listed(), "AB", "another collection starts unfiltered");
  assert.deepEqual(t.notices(), []);
});

test("the plugin leaves neither a filter nor a line behind", async () => {
  const t = list();
  const { getItems } = t.Zotero.CollectionTreeRow.prototype;
  t.select(t.library[0]);
  t.draw();
  await t.click("A", "Lung");
  assert.notEqual(t.Zotero.CollectionTreeRow.prototype.getItems, getItems);
  t.harness.load("src/tags/labelFilter.ts").clearAllLabelFilters();
  await t.time.pass(10);
  assert.equal(t.Zotero.CollectionTreeRow.prototype.getItems, getItems);
  assert.equal(t.listed(), "ABCDE");
  assert.deepEqual(t.notices(), []);
});

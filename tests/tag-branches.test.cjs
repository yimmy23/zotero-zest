const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");
const { zoteroHost } = require("./zotero-fixture.cjs");

function selection(branches, linkSymbol = "/", matchRule = "#") {
  return {
    branches: Object.entries(branches).map(([path, names]) => ({
      path,
      names,
    })),
    linkSymbol,
    matchRule,
  };
}

const compile = (selected) =>
  createHarness().load("src/tags/branchFilter.ts").compileTagBranches(selected);

test("a single selected branch accepts any descendant but rejects similarly spelled neighbors", () => {
  const matches = compile(selection({ Method: ["#Method/A", "#Method/B"] }));
  assert.equal(matches(["#Method/A"]), true);
  assert.equal(matches(["#Method/B"]), true);
  assert.equal(
    matches(["#Method/New/Leaf"]),
    true,
    "virtual parent includes new descendants",
  );
  assert.equal(matches(["#Methodology"]), false);
  assert.equal(matches(["#Methodology/A"]), false);
  assert.equal(matches(["#Methodological"]), false);
  assert.equal(matches([]), false);
  assert.equal(compile(selection({}))([]), true);
});

test("separate branches compose with AND while each branch retains OR", () => {
  const matches = compile(
    selection({
      Method: ["#Method/A", "#Method/B"],
      Topic: ["#Topic/Lung", "#Topic/Breast"],
    }),
  );
  assert.equal(matches(["#Method/A", "#Topic/Breast"]), true);
  assert.equal(matches(["#Method/B", "#Topic/Lung"]), true);
  assert.equal(matches(["#Method/A", "#Method/B"]), false);
  assert.equal(matches(["#Topic/Lung"]), false);
});

test("every supported separator has a literal boundary rather than a regex or slash assumption", () => {
  for (const separator of ["/", "\\", ".", "-", "_", ":", ">", "+", "~", "<"]) {
    const matches = compile(selection({ Method: ["#Method"] }, separator));
    assert.equal(matches(["#Method"]), true, separator);
    assert.equal(matches([`#Method${separator}Leaf`]), true, separator);
    assert.equal(matches(["#Methodology"]), false, separator);
    const other = separator === "/" ? ":" : "/";
    assert.equal(matches([`#Method${other}Leaf`]), false, separator);
  }
});

test("regex display mappings group raw spellings and new descendants without guessing raw prefixes", () => {
  const matches = compile(
    selection(
      { Method: ["[Method/A] one", "[Method/B] two"] },
      "/",
      "/^\\[([^\\]]+)\\]/",
    ),
  );
  for (const tag of ["[Method/A] one", "[Method/B] two", "[Method/C] new"]) {
    assert.equal(matches([tag]), true, tag);
  }
  assert.equal(matches(["[Methodology/A] neighbor"]), false);
  assert.equal(matches(["[Topic] other/[Method/A] one"]), false);
});

test("path normalization matches the tree when raw tags contain empty segments", () => {
  const matches = compile(selection({ "Method/A": ["#Method//A"] }));
  assert.equal(matches(["#Method/A//Child/"]), true);
  assert.equal(matches(["#Method/AB"]), false);
});

/** The cards of one paper in two windows, each with its own choice of tags. */
function cardFixture(marks) {
  const host = zoteroHost({
    papers: [{ marks: marks.map(([text, tags]) => ({ text, tags })) }],
    mocks: {
      "src/tags/nestedTree.ts": {
        selectedTagBranches: (win) => chosen.get(win) ?? selection({}),
        onTagSelectionChange: () => () => {},
      },
    },
  });
  const other = windowFixture();
  const chosen = new Map();
  createHarness(host.options)
    .load("src/panes/annotSection.ts")
    .registerAnnotSection();
  const [section] = host.sections;
  const textsOf = (win, selector) =>
    win.document.querySelectorAll(selector).map((el) => el.textContent);
  return {
    win: host.main,
    other,
    chosen,
    render(win) {
      section.onRender({
        body: win.document.body,
        doc: win.document,
        item: host.library[0],
        tabType: "library",
        setSectionButtonStatus() {},
      });
      assert.deepEqual(host.did.logged, []);
      // the page number stands at the end of the text
      return textsOf(win, ".zest-annot-text").map((t) => t.split(" ")[0]);
    },
    labels: (win) => textsOf(win, ".zest-annot-filters .zest-badge"),
  };
}

test("annotation cards preserve branch groups, name each branch once, and stay per window", () => {
  const f = cardFixture([
    ["A", ["#Method/A"]],
    ["B", ["#Method/B"]],
    ["neighbor", ["#Methodology"]],
    ["both", ["#Method/A", "#Topic/Lung"]],
  ]);
  f.chosen.set(f.win, selection({ Method: ["#Method/A", "#Method/B"] }));
  assert.deepEqual(f.render(f.win), ["A", "B", "both"]);
  assert.deepEqual(f.render(f.other), ["A", "B", "neighbor", "both"]);
  assert.deepEqual(f.labels(f.other), []);
  f.chosen.set(
    f.win,
    selection({ Method: ["#Method/A", "#Method/B"], Topic: ["#Topic/Lung"] }),
  );
  assert.deepEqual(f.render(f.win), ["both"]);
  assert.deepEqual(f.labels(f.win), ["Method", "Topic"]);
});

test("annotation cards honor custom separators and regex display mapping", () => {
  const f = cardFixture([
    ["a", ["[Method:A] first"]],
    ["b", ["[Method:B] second"]],
    ["new", ["[Method:C] unseen"]],
    ["neighbor", ["[Methodology:A] adjacent"]],
  ]);
  f.chosen.set(
    f.win,
    selection(
      { Method: ["[Method:A] first", "[Method:B] second"] },
      ":",
      "/^\\[([^\\]]+)\\]/",
    ),
  );
  assert.deepEqual(f.render(f.win), ["a", "b", "new"]);
});

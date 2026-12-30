const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { settle, zoteroHost } = require("./zotero-fixture.cjs");

/** The section 标注 for one paper, in an item pane. */
function setup({ marks, tagged } = {}) {
  const host = zoteroHost({
    papers: [
      {
        marks: marks ?? [
          {
            text: "A <b>literal</b> highlight",
            comment: "Full comment",
            page: "iii",
          },
        ],
      },
      {},
    ],
    mocks: {
      "src/tags/nestedTree.ts": {
        selectedTagBranches: () => tagged,
        onTagSelectionChange: () => () => {},
      },
    },
  });
  const { document } = host.main;
  const body = document.createElement("div");
  document.body.append(body);
  const api = createHarness(host.options).load("src/panes/annotSection.ts");
  api.registerAnnotSection();
  const [section] = host.sections;
  const buttons = new Map();
  const props = {
    body,
    doc: document,
    item: host.library[0],
    tabType: "library",
    setSectionButtonStatus: (type, status) => buttons.set(type, status),
    refresh: () => section.onRender(props),
  };
  section.onInit(props);
  section.onRender(props);
  const [file] = host.Zotero.Items.get(host.library[0].getAttachments());
  return { ...host, file, api, section, props, body, buttons };
}

test("a card shows the mark as text, with buttons that say what they do", async () => {
  const { body, did, file } = setup();
  const [mark] = file.getAnnotations();
  const card = body.querySelector(".zest-annot-card");
  const copy = card.querySelector(".zest-annot-copy");
  const open = card.querySelector(".zest-annot-open");
  for (const button of [copy, open, card.querySelector(".zest-annot-pick")]) {
    assert.equal(button.type, "button");
    assert.ok(button.getAttribute("aria-label"));
    assert.equal(button.title, button.getAttribute("aria-label"));
  }
  assert.match(card.textContent, /A <b>literal<\/b> highlight/);
  assert.match(card.textContent, /Full comment/);
  copy.click();
  assert.deepEqual(did.copied, ["A <b>literal</b> highlight\n\nFull comment"]);
  open.click();
  card.querySelector(".zest-annot-page").click();
  await settle();
  assert.deepEqual(
    did.opened.map(([id, { location }]) => [id, location.annotationID]),
    [
      [file.id, mark.key],
      [file.id, mark.key],
    ],
  );
  card.querySelector(".zest-annot-text").dispatch("dblclick");
  assert.equal(did.opened.length, 2, "selecting prose does not navigate");
});

test("a repaint, another paper and teardown make the old buttons dead", () => {
  const { api, body, did, library, props, section } = setup();
  const copy = () => body.querySelector(".zest-annot-copy");
  const old = copy();
  props.refresh();
  old.click();
  const current = copy();
  props.item = library[1];
  section.onItemChange(props);
  current.click();
  props.item = library[0];
  section.onItemChange(props);
  props.refresh();
  const last = copy();
  api.unregisterAnnotSection();
  last.click();
  assert.deepEqual(did.copied, []);
});

test("told of the same paper once more, Zotero draws nothing: the buttons still work", () => {
  const { body, did, props, section } = setup();
  section.onItemChange(props);
  body.querySelector(".zest-annot-copy").click();
  assert.equal(did.copied.length, 1);
});

test("colours narrow the cards, and a colour that has gone stops doing so", () => {
  const { body, buttons, file, items, props } = setup({
    marks: [
      { text: "one", color: "#ffd400" },
      { text: "two", color: "#ff6666" },
      { text: "three", color: "#ffd400" },
    ],
  });
  const cards = () => body.querySelectorAll(".zest-annot-card").length;
  const label = (n) => body.querySelectorAll(".zest-annot-filters button")[n];
  assert.equal(cards(), 3);
  assert.equal(label(1).getAttribute("aria-pressed"), "false");
  label(1).click();
  assert.equal(label(1).getAttribute("aria-pressed"), "true");
  assert.equal(cards(), 1);
  items.delete(file.getAnnotations()[1].id);
  props.refresh();
  assert.equal(cards(), 2, "the red mark was deleted");
  assert.equal(buttons.get("zest-copy").hidden, false);
});

test("a tag chosen in the tree narrows the marks only when some carry it", () => {
  const tagged = {
    branches: [{ path: "疾病/肺癌", names: ["#疾病/肺癌"], color: "#ff6666" }],
    linkSymbol: "/",
    matchRule: "#",
  };
  const marks = [{ text: "one", tags: ["#疾病/肺癌"] }, { text: "two" }];
  const some = setup({ marks, tagged });
  assert.equal(some.body.querySelectorAll(".zest-annot-card").length, 1);
  const chip = some.body.querySelector(".zest-annot-filters .zest-badge");
  assert.equal(chip.textContent, "肺癌");
  assert.ok(chip.classList.contains("zest-hue-red"), "in the tag's own colour");
  const none = setup({ marks: [marks[1]], tagged });
  assert.equal(none.body.querySelectorAll(".zest-annot-card").length, 1);
  assert.equal(none.body.querySelector(".zest-annot-filters"), null);
});

test("without marks the section says why, and offers nothing to copy", () => {
  const { body, buttons } = setup({ marks: [] });
  assert.match(body.textContent, /anno-empty-no-annotation/);
  assert.equal(buttons.get("zest-copy").hidden, true);
});

test("matrix and cards share copy formatting and textless source fallback", () => {
  const { annotationCopyText } = createHarness({
    mocks: { "src/utils/locale.ts": {}, "src/ui/icons.ts": {} },
  }).load("src/annots/actions.ts");
  assert.equal(
    annotationCopyText({
      text: " ",
      comment: "",
      sourceURL: "zotero://open-pdf/library/items/ABC?annotation=DEF",
    }),
    "zotero://open-pdf/library/items/ABC?annotation=DEF",
  );
  assert.equal(
    annotationCopyText({ text: "text", comment: "comment" }),
    "text\n\ncomment",
  );
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { zoteroHost } = require("./zotero-fixture.cjs");

/** The cells of one column of ours, drawn for any item of a small library. */
function list(file, make, { papers = [{}], prefs } = {}) {
  const host = zoteroHost({ papers, prefs });
  const { main, library } = host;
  const rows = [...library];
  main.ZoteroPane.itemsView.getRow = (index) => ({ ref: rows[index] });
  const harness = createHarness(host.options);
  const spec = harness.load(file)[make]();
  return {
    ...host,
    harness,
    draw(item, data = spec.dataProvider(item)) {
      rows[0] = item;
      return spec.renderCell(0, data, {}, false, main.document);
    },
  };
}

test("only a paper is offered a status and stars; a note or a file has neither", () => {
  const papers = [{ marks: [{}] }];
  for (const [file, make, mark] of [
    ["src/columns/status.ts", "statusColumn", ".zest-status-dot"],
    ["src/columns/rating.ts", "ratingColumn", ".zest-star"],
  ]) {
    const { draw, library, Item, Zotero } = list(file, make, { papers });
    assert.ok(draw(library[0]).querySelector(mark), file);
    const [pdf] = library[0].getAttachments().map(Zotero.Items.get);
    const others = [pdf, new Item("note")];
    for (const item of others) {
      const cell = draw(item, "");
      assert.equal(cell.querySelector(mark), null, `${file}, ${item.kind}`);
      assert.match(cell.className, /^cell .*zest-cell/);
    }
  }
});

test("a paper that can't be changed shows the stars it has and takes no more", () => {
  const { draw, library } = list("src/columns/rating.ts", "ratingColumn", {
    papers: [{ extra: "rate: 3" }, { extra: "rate: 3", readOnly: true }],
  });
  const boxes = library.map((item) => draw(item).querySelector(".zest-stars"));
  for (const box of boxes)
    assert.equal(box.querySelectorAll(".on").length, 3, box.className);
  assert.equal(boxes[0].title, "rating-tip");
  assert.ok(!boxes[0].classList.contains("zest-stars-fixed"));
  assert.equal(boxes[1].title, "");
  assert.ok(boxes[1].classList.contains("zest-stars-fixed"));
});

test("annotations are drawn over the pages of the paper, the way reading is", async () => {
  const { draw, library, harness, main } = list(
    "src/columns/annotations.ts",
    "annotationsColumn",
    {
      papers: [
        {
          marks: [1, 1, 1, 6, 10].map((page) => ({ page })),
          reading: { pages: 10, seconds: [60] },
        },
      ],
    },
  );
  const { readingStore } = harness.load("src/reading/store.ts");
  await readingStore.load();
  const { computeSummary } = harness.load("src/annots/density.ts");
  const summary = computeSummary(library[0]);
  assert.deepEqual([...summary.histogram], [3, 0, 0, 0, 0, 1, 0, 0, 0, 1]);
  const { annotationBars, pageBars } = harness.load("src/ui/marks.ts");
  const bars = annotationBars(main.document, summary.histogram);
  const path = (name) => bars.querySelector(`.zest-bars-${name}`);
  const steps = (name) => path(name).getAttribute("d").match(/M/g).length;
  assert.equal(steps("read"), 3);
  assert.equal(steps("rest"), 7);
  const read = pageBars(main.document, readingStore.getForItem(library[0]));
  assert.equal(bars.getAttribute("viewBox"), read.getAttribute("viewBox"));
  // three on one page stand higher than one, and one alone is not a full bar
  const heights = path("read")
    .getAttribute("d")
    .match(/M\d+ [\d.]+/g)
    .map((at) => 14 - Number(at.split(" ")[1]));
  assert.ok(heights[0] > heights[1] && heights[1] === heights[2]);
  assert.ok(heights[1] < 7);
  assert.equal(annotationBars(main.document, []), null);
  assert.equal(draw(library[0], "").querySelector(".zest-bars"), null);
});

test("on the selected row nothing keeps a gray, a gold or an accent of its own", () => {
  const harness = createHarness(zoteroHost().options);
  const { listCSS } = harness.load("src/ui/listStyles.ts");
  const { MARKS_CSS } = harness.load("src/ui/marks.ts");
  const rules = [
    ...`${MARKS_CSS}${listCSS("#list")}`
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/([^{}]+)\{([^{}]*)\}/g),
  ].map(([, selector, body]) => ({ selector, body }));
  const selected = rules
    .filter(({ selector }) => selector.includes(".row.selected"))
    .map(({ selector }) => selector)
    .join();
  const own = rules.filter(
    ({ selector, body }) =>
      !selector.includes(".row.selected") &&
      !body.includes("background-color") &&
      /(^|[\s;])(color|fill|--zest-star-\w+): [^;]*var\(--(fill|zest-gold|zest-accent)/.test(
        body,
      ),
  );
  assert.ok(own.length >= 5, "the rules are still written this way");
  for (const { selector } of own) {
    const name = selector.match(/\.zest-[\w-]+/g).at(-1);
    assert.ok(selected.includes(name), `${name} on a selected row`);
  }
});

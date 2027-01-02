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
  const { annotationCells, pageHeat } = harness.load("src/ui/marks.ts");
  const cells = annotationCells(main.document, summary.histogram);
  const drawn = (level) =>
    cells.querySelector(`.zest-level-${level}`)?.getAttribute("d").match(/M/g)
      .length;
  // three on one page are darker than one, and one alone is not a full square
  assert.deepEqual([0, 1, 2, 3, 4].map(drawn), [7, 2, undefined, 1, undefined]);
  const read = pageHeat(
    main.document,
    readingStore.getForItem(library[0]),
    "row",
  );
  assert.equal(cells.getAttribute("viewBox"), read.getAttribute("viewBox"));
  assert.equal(annotationCells(main.document, []), null);
  assert.equal(draw(library[0], "").querySelector(".zest-heatmap"), null);
});

test("the Reading column shows the time, the heat map or both, as it is set", async () => {
  const f = list("src/columns/reading.ts", "readingColumn", {
    papers: [{ reading: { pages: 12, seconds: [60, 60, 0, 30] } }],
  });
  const { readingStore } = f.harness.load("src/reading/store.ts");
  await readingStore.load();
  const look = (value) => {
    f.setPref("reading.look", value);
    const cell = f.draw(f.library[0]);
    const text = cell.querySelector(".cell-text");
    assert.equal(text.textContent, "stats-minutes-short[3]", "always read out");
    assert.match(cell.title, /\nreading-cell-pages\[1–2, 4\]$/);
    return [
      !text.classList.contains("zest-visually-hidden"),
      cell.querySelector(".zest-heatmap")?.getAttribute("viewBox"),
    ];
  };
  assert.deepEqual(look("grid"), [true, "0 0 41 11"]);
  assert.deepEqual(look("row"), [false, "0 0 73.5 6"]);
  assert.deepEqual(look("curve"), [false, "0 0 74 14"]);
  assert.deepEqual(look("time"), [true, undefined]);
  assert.deepEqual(look("something newer"), look("grid"));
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

test("a status dot on the selected row is drawn in the colour of its text, on no ground of its own", () => {
  const harness = createHarness(zoteroHost().options);
  const { listCSS } = harness.load("src/ui/listStyles.ts");
  const rules = [...listCSS("#list").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
    ([, selector]) =>
      /\.row\.selected .*\.zest-status-(dot|none)/.test(selector),
  );
  const bodies = rules.map(([, , body]) => body).join();
  assert.match(bodies, /--zest-mark: currentColor/);
  assert.doesNotMatch(bodies, /outline|background/);
});

test("on the selected row the colours of tags and annotations stay, with a line around them", () => {
  const harness = createHarness(zoteroHost().options);
  const { listCSS } = harness.load("src/ui/listStyles.ts");
  const { MARKS_CSS } = harness.load("src/ui/marks.ts");
  const rules = [
    ...`${MARKS_CSS}${listCSS("#list")}`
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/([^{}]+)\{([^{}]*)\}/g),
  ].map(([, selector, body]) => ({ selector, body }));
  const selected = rules.filter(({ selector }) =>
    selector.includes(".row.selected"),
  );
  // Drawn in a hue as a plain patch, with no words on it
  for (const name of [".zest-dot", ".zest-annot-stack"]) {
    const own = selected.filter(({ selector }) =>
      new RegExp(`\\${name}(?![\\w-])`).test(selector),
    );
    const bodies = own.map(({ body }) => body).join();
    assert.match(bodies, /box-shadow: 0 0 0 1px currentColor/, name);
    assert.doesNotMatch(bodies, /--zest-mark|background/, name);
    // Without the focus the row is gray, and a dark line would be too much.
    for (const { selector } of own) assert.match(selector, /:focus-within/);
  }
  // Cells with dots and no words leave room for the line above and below.
  for (const cell of [".zest-status", ".zest-tags"])
    assert.ok(
      rules.some(
        ({ selector, body }) =>
          selector.trim().endsWith(`.cell${cell}`) &&
          body.includes("min-height: 17px"),
      ),
      cell,
    );
});

test("without a count, a paper that can be looked up says how that is done", () => {
  const { draw, library, Item } = list(
    "src/columns/citations.ts",
    "citationsColumn",
    {
      papers: [
        { doi: "10.1234/a" },
        {},
        { doi: "10.1234/b", readOnly: true },
        { doi: "10.1234/c", extra: "Citations: 1234 (Crossref) [2026-08-18]" },
      ],
    },
  );
  const [open, nameless, fixed, counted] = library.map((item) => draw(item));
  assert.equal(open.title, "citations-empty-tip");
  assert.equal(open.getAttribute("aria-label"), "citations-empty-tip");
  for (const cell of [nameless, fixed, draw(new Item("note"), "")])
    assert.ok(!cell.title);
  assert.match(counted.title, /^citations-cell-tip/);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { settle, zoteroHost } = require("./zotero-fixture.cjs");

/** The list of a small library, with one row and one column drawn at a time. */
function list({ papers = [{}], prefs } = {}) {
  const host = zoteroHost({ papers, prefs });
  const { main, library } = host;
  const view = main.ZoteroPane.itemsView;
  view.getRow = (index) => ({ ref: library[index] });
  const h = createHarness(host.options);
  const spec = h.load("src/columns/rating.ts").ratingColumn();
  return {
    ...host,
    h,
    view,
    spec,
    draw(index = 0) {
      const cell = spec.renderCell(
        index,
        spec.dataProvider(library[index]),
        {},
        false,
        main.document,
      );
      main.document.body.append(cell);
      return cell;
    },
  };
}
const given = (cell) => cell.querySelectorAll(".zest-star.on").length;

test("legacy star parser accepts only complete one-to-five star tags", () => {
  const { parseStarRatingTag } = createHarness().load("src/rating/starTags.ts");
  assert.equal(parseStarRatingTag("⭐⭐⭐"), 3);
  assert.equal(parseStarRatingTag("★\uFE0F★\uFE0F"), 2);
  assert.equal(parseStarRatingTag("⭐精读"), undefined);
  assert.equal(parseStarRatingTag(" ⭐"), undefined);
  assert.equal(parseStarRatingTag("⭐⭐⭐⭐⭐⭐"), undefined);
});

test("only a whole number from one to five is a rating", () => {
  const f = list();
  const { getRating, ratingDisplayMode } = f.h.load("src/columns/rating.ts");
  for (const [text, stars] of [
    ["3", 3],
    [" 5 ", 5],
    ["3.5", 0],
    ["3 notes", 0],
    ["0", 0],
    ["6", 0],
    ["-1", 0],
    ["not-a-rating", 0],
  ]) {
    f.library[0].fields.extra = `rate: ${text}`;
    assert.equal(getRating(f.library[0]), stars, text);
  }
  f.setPref("rating.display", "something older");
  assert.equal(ratingDisplayMode(), "column");
});

test("a click on a star gives it, a click on the last one takes the rating away", async () => {
  const f = list({ papers: [{ extra: "mine\nRating: 3\n" }] });
  const [paper] = f.library;
  let cell = f.draw();
  assert.equal(given(cell), 3);
  cell.querySelectorAll(".zest-star")[3].click();
  await settle();
  assert.equal(paper.fields.extra, "mine\nRating: 4\n");
  cell = f.draw();
  assert.equal(given(cell), 4);
  cell.querySelectorAll(".zest-star")[3].click();
  await settle();
  assert.equal(paper.fields.extra, "mine\n");
  assert.equal(given(f.draw()), 0);
});

test("a click that selects rows, and a paper that can't be changed, keep their stars", async () => {
  const f = list({ papers: [{ extra: "rate: 2" }, { readOnly: true }] });
  const stars = f.draw().querySelectorAll(".zest-star");
  const heard = [];
  for (const type of ["mousedown", "mouseup", "click"])
    f.main.document.body.addEventListener(type, () => heard.push(type));
  for (const how of [
    { shiftKey: true },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { button: 2 },
  ])
    for (const type of ["mousedown", "mouseup", "click"])
      stars[4].dispatch(type, how);
  assert.equal(heard.length, 15, "Zotero sees every one of them");
  stars[4].dispatch("mousedown");
  assert.equal(heard.length, 15, "a plain press on a star is not a selection");
  f.draw(1).querySelectorAll(".zest-star")[0].click();
  await settle();
  assert.deepEqual(f.did.saved, []);
});

/** A Title cell as Zotero draws it: the swatches of its tags, then its text. */
function titleList(options) {
  const f = list(options);
  const { document } = f.main;
  const cell = document.createElement("span");
  cell.className = "cell primary";
  const swatches = [0, 1].map(() => {
    const swatch = document.createElement("span");
    swatch.className = "tag-swatch emoji";
    cell.append(swatch);
    return swatch;
  });
  const text = document.createElement("span");
  text.className = "cell-text";
  cell.append(text);
  class View {
    getRow() {
      return { ref: f.library[0] };
    }
    _renderCell(_index, _data, _column) {
      void [_index, _data, _column];
      return cell;
    }
  }
  const native = View.prototype._renderCell;
  f.main.ZoteroPane.itemsView = new View();
  f.Zotero.Utilities.Internal.containsEmoji = (tag) => tag.includes("⭐");
  const decor = f.h.load("src/columns/titleDecor.ts");
  decor.installTitleDecor(f.main);
  return {
    ...f,
    ...decor,
    cell,
    swatches,
    native,
    View,
    tags(...names) {
      f.library[0].getItemsListTags = () => names;
    },
    render: () =>
      f.main.ZoteroPane.itemsView._renderCell(0, "", { primary: true }),
  };
}
const HIDDEN = "zest-title-rating-duplicate";

test("stars in the title show what Extra says and hide only the tag that says the same", () => {
  const f = titleList({
    papers: [{ extra: "rate: 3" }],
    prefs: { "rating.display": "title" },
  });
  const { cell, swatches } = f;
  const hidden = () => swatches.map((one) => one.classList.contains(HIDDEN));
  f.tags({ tag: "⭐⭐⭐" }, { tag: "⭐精读" });
  f.render();
  const stars = cell.querySelector(".zest-title-rating");
  assert.equal(stars.children.length, 3);
  assert.equal(stars.title, "rating-title-tip[3]");
  assert.equal(stars.nextSibling.className, "cell-text");
  assert.deepEqual(hidden(), [true, false]);
  assert.deepEqual(f.did.saved, [], "they are drawn, never written");

  // Zotero draws a swatch for this tag too, so the two lists don't pair up
  f.tags({ tag: "A\uFE0F", color: "#f00" }, { tag: "⭐⭐⭐" });
  f.render();
  assert.deepEqual(hidden(), [false, false]);

  f.tags({ tag: "⭐⭐⭐" }, { tag: "⭐精读" });
  f.setPref("rating.display", "column");
  f.render();
  assert.equal(cell.querySelector(".zest-title-rating"), null);
  assert.deepEqual(hidden(), [true, false]);
  f.setPref("column.rating.enable", false);
  f.render();
  assert.deepEqual(hidden(), [false, false]);
});

test("switched off, the title cell is Zotero's again", () => {
  const f = titleList({
    papers: [{ extra: "rate: 3" }],
    prefs: { "rating.display": "both" },
  });
  f.tags({ tag: "⭐⭐⭐" }, { tag: "⭐精读" });
  const before = f.cell.childNodes.slice();
  f.render();
  assert.notDeepEqual(f.cell.childNodes, before);
  f.uninstallTitleDecor(f.main);
  assert.deepEqual(f.cell.childNodes, before);
  assert.equal(f.cell.className, "cell primary");
  assert.deepEqual(
    f.swatches.map((one) => one.className),
    ["tag-swatch emoji", "tag-swatch emoji"],
  );
  assert.equal(f.View.prototype._renderCell, f.native);
});

test("page heat stands once after the title, and leaves no trace when it goes", () => {
  const f = titleList({
    papers: [{}],
    prefs: { "titleDecor.heat": true, "column.reading.enable": false },
  });
  f.tags();
  const { cell } = f;
  const heat = () => cell.querySelectorAll(".zest-title-heat");
  const before = cell.childNodes.slice();
  f.render();
  assert.equal(heat().length, 0, "nothing read, nothing drawn");

  const store = f.h.load("src/reading/store.ts").readingStore;
  const record = {
    total: 120,
    pages: 3,
    page: new Map([
      [0, 90],
      [2, 30],
    ]),
  };
  store.getForItem = () => record;
  f.render();
  f.render();
  assert.equal(heat().length, 1, "a cell that is drawn again keeps one");
  const [box] = heat();
  assert.equal(box.previousSibling.className, "cell-text");
  assert.ok(box.querySelector(".zest-bars"));
  assert.match(box.title, /^reading-cell-tip/);
  assert.equal(
    cell.style.getPropertyValue("background-image"),
    "",
    "no line runs under the title",
  );

  f.setPref("titleDecor.heat", false);
  f.render();
  assert.deepEqual(cell.childNodes, before);
  f.setPref("titleDecor.heat", true);
  f.render();
  f.uninstallTitleDecor(f.main);
  assert.deepEqual(cell.childNodes, before);
});

test("rating display mode registers only the column surface and never writes saved column layouts", () => {
  const observers = new Map();
  const registered = new Set();
  const events = [];
  let display = "title";
  const h = createHarness({
    globals: {
      Zotero: {
        Prefs: {
          registerObserver: (name, fn) => {
            observers.set(name, fn);
            return Symbol(name);
          },
          unregisterObserver() {},
        },
        Notifier: {
          registerObserver: () => "notifier",
          unregisterObserver() {},
        },
        getMainWindows: () => [],
        Items: {},
      },
    },
    mocks: {
      "src/utils/prefs.ts": {
        getPref: (name) =>
          ({ "rating.display": display, "column.rating.enable": true })[name],
      },
      "src/reading/store.ts": {
        readingStore: { onChange: () => () => {} },
        splitKey: () => [],
      },
      "src/columns/reading.ts": { readingColumn: () => ({ key: "reading" }) },
      "src/columns/status.ts": { statusColumn: () => ({ key: "status" }) },
      "src/columns/rating.ts": {
        ratingColumn: () => ({ key: "rating" }),
        ratingDisplayMode: () => display,
        ratingListDisplayEnabled: () => true,
      },
      "src/columns/tags.ts": { tagsColumn: () => ({ key: "tags" }) },
      "src/columns/textTags.ts": {
        textTagsColumn: () => ({ key: "textTags" }),
      },
      "src/columns/annotations.ts": {
        annotationsColumn: () => ({ key: "annots" }),
      },
      "src/columns/citations.ts": {
        citationsColumn: () => ({ key: "citations" }),
      },
      "src/columns/remark.ts": { remarkColumn: () => ({ key: "remark" }) },
      "src/columns/authors.ts": {
        authorsColumn: () => ({ key: "authors" }),
        firstAuthorColumn: () => ({ key: "first" }),
        lastAuthorColumn: () => ({ key: "last" }),
        bumpAuthorsVersion() {},
      },
      "src/columns/pubTags.ts": {
        publicationTagsColumn: () => ({ key: "pub" }),
        impactFactorColumn: () => ({ key: "if" }),
        venueColumn: () => ({ key: "venue" }),
      },
      "src/rank/index.ts": { startRankService() {}, stopRankService() {} },
      "src/rank/sources/localDataset.ts": { loadDatasets: async () => {} },
      "src/panes/paneState.ts": { refreshInfoSections() {} },
      "src/annots/density.ts": {
        startAnnotationWatch() {},
        stopAnnotationWatch() {},
      },
      "src/columns/registry.ts": {
        registerColumn: (spec) => {
          registered.add(spec.key);
          events.push(`register:${spec.key}`);
        },
        unregisterColumn: (key) => {
          registered.delete(key);
          events.push(`unregister:${key}`);
        },
        unregisterAllColumns() {},
        refreshItems() {},
        refreshAllRows() {},
        redrawAll() {},
        isRegistered: (key) => registered.has(key),
      },
      "src/links/within.ts": { startWithin() {}, stopWithin() {} },
      "src/columns/titleDecor.ts": {
        installTitleDecor() {},
        uninstallTitleDecor() {},
      },
    },
  });
  const columns = h.load("src/columns/index.ts");
  columns.registerAllColumns();
  assert.equal(registered.has("rating"), false);
  display = "both";
  observers.get("extensions.zotero.zest.rating.display")();
  assert.equal(registered.has("rating"), true);
  display = "title";
  observers.get("extensions.zotero.zest.rating.display")();
  assert.equal(registered.has("rating"), false);
  assert.deepEqual(
    events.filter((event) => event.includes("rating")),
    ["register:rating", "unregister:rating"],
  );
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS } = require("./zotero-fixture.cjs");
const { settings } = require("./settings-fixture.cjs");

/** colours, not words: what a hue is saved as */
const SAVED = {
  red: "#FF6666",
  orange: "#FF8C19",
  green: "#5FB236",
  teal: "#009980",
  blue: "#2EA8E5",
  violet: "#A28AE5",
  plum: "#A6507B",
  gray: "#999999",
};
const COLOR_PREFS = Object.keys(DEFAULTS)
  .map((name) => name.split(".zest.")[1])
  .filter((name) => /color$|colors$|\.accent$/i.test(name ?? ""));

const hueIn = (node) =>
  [...node.classList]
    .filter((name) => name.startsWith("zest-hue-"))
    .map((name) => name.slice("zest-hue-".length))
    .join(" ");

/** the settings with the group of colours in front, and its controls */
function setup(options) {
  const s = settings(options);
  s.turnTo("set-group-colors");
  const swatches = s.all("[role=radio]");
  const grades = () => s.all(".zest-badge[aria-haspopup]");
  return {
    ...s,
    swatches,
    chosen: () =>
      swatches
        .filter((node) => node.getAttribute("aria-checked") === "true")
        .map((node) => node.title),
    other: s.control("set-accent-other"),
    grades,
    gradeHues: () => grades().map(hueIn).join(" "),
    repaint(index, hue) {
      grades()[index].click();
      s.menu().choose(`hue-${hue}`);
    },
    reset: s.control("set-colors-reset-button"),
    /** a column of the samples: its cells, without the heading */
    column: (key) =>
      s.all(`.zest-set-preview .cell.zest-${key}`).filter((_, i) => i > 0),
    heads: () => s.texts(".zest-set-heads .cell"),
  };
}

/* ------------------------------------------------------------------ */
/* the accent                                                          */

test("one of six accents is on, and another takes its place everywhere", () => {
  const s = setup();
  assert.deepEqual(s.chosen(), ["set-accent-blue"]);
  assert.equal(s.other.value, "#3b6fd8");
  for (const swatch of s.swatches) {
    swatch.click();
    assert.deepEqual(s.chosen(), [swatch.title]);
    assert.equal(
      s.pref("ui.accent"),
      swatch.style.getPropertyValue("--zest-swatch").toUpperCase(),
    );
    assert.equal(s.other.value, s.pref("ui.accent").toLowerCase());
  }
  s.swatches[0].click();
  assert.equal(
    s.pref("ui.accent"),
    DEFAULTS["extensions.zotero.zest.ui.accent"],
  );
});

test("arrows go along the accents, with one stop for Tab", () => {
  const s = setup();
  const { document } = s.win;
  const stops = () =>
    s.swatches.filter((node) => node.tabIndex === 0).map((node) => node.title);
  assert.deepEqual(stops(), ["set-accent-blue"]);
  s.swatches[0].focus();
  for (const [key, name] of [
    ["ArrowRight", "set-accent-green"],
    ["ArrowLeft", "set-accent-blue"],
    ["ArrowLeft", "set-accent-blue"],
    ["End", "set-accent-gray"],
    ["ArrowRight", "set-accent-gray"],
    ["Home", "set-accent-blue"],
  ]) {
    document.activeElement.dispatch("keydown", { key });
    assert.equal(document.activeElement.title, name, key);
    assert.deepEqual(s.chosen(), [name]);
    assert.deepEqual(stops(), [name]);
  }
});

test("any other colour can be the accent; then none of the six is on", () => {
  const s = setup();
  s.other.value = "#aa3377";
  s.other.dispatch("input");
  assert.equal(s.pref("ui.accent"), "#AA3377");
  // on the root, where links take their share of it from
  const { style } = s.win.document.documentElement;
  assert.equal(style.getPropertyValue("--zest-accent-picked"), "#AA3377");
  assert.deepEqual(s.chosen(), []);
  assert.equal(s.swatches[0].tabIndex, 0, "the row can still be reached");
  // what isn't a colour counts as the shipped one
  s.setPref("ui.accent", "blue-ish");
  assert.deepEqual(s.chosen(), ["set-accent-blue"]);
  assert.equal(s.other.value, "#3b6fd8");
});

/* ------------------------------------------------------------------ */
/* the grades of journals                                              */

test("a grade is shown in its colour, named, and changed on the spot", () => {
  const s = setup();
  assert.equal(s.gradeHues(), "plum violet blue teal gray");
  assert.deepEqual(
    s.grades().map((node) => node.title),
    [
      "set-rank-color[rank-value-zone-short[1], hue-plum]",
      "set-rank-color[rank-value-zone-short[2], hue-violet]",
      "set-rank-color[rank-value-zone-short[3], hue-blue]",
      "set-rank-color[rank-value-zone-short[4], hue-teal]",
      "set-rank-color[set-rank-other, hue-gray]",
    ],
  );
  s.grades()[1].click();
  const lines = s.menu().querySelectorAll("menuitem");
  assert.equal(lines.length, 11);
  assert.deepEqual(
    lines
      .filter((line) => line.getAttribute("checked") === "true")
      .map((line) => line.getAttribute("label")),
    ["hue-violet"],
  );
  for (const line of lines) assert.match(line.getAttribute("image"), /^data:/);
  s.menu().choose("hue-green");
  assert.equal(s.gradeHues(), "plum green blue teal gray");
  assert.match(s.grades()[1].title, /hue-green/);
  assert.equal(
    s.pref("rank.colors"),
    [SAVED.plum, SAVED.green, SAVED.blue, SAVED.teal, SAVED.gray].join(", "),
  );
  assert.equal(s.pref("rank.defaultColor"), "");
});

test("journals without one of the four grades have a colour of their own", () => {
  const s = setup();
  s.repaint(4, "orange");
  assert.equal(s.gradeHues(), "plum violet blue teal orange");
  assert.equal(s.pref("rank.defaultColor"), SAVED.orange);
  const { rankHue } = s.harness.load("src/rank/rank.ts");
  assert.deepEqual(
    [1, 4, 5, 9, undefined].map((rank) => rankHue(rank)),
    ["plum", "teal", "orange", "orange", "orange"],
  );
});

test("the shipped colours put back by hand count as not changed", () => {
  const s = setup();
  s.repaint(0, "red");
  assert.notEqual(s.pref("rank.colors"), "");
  assert.equal(s.reset.disabled, false);
  s.repaint(0, "plum");
  assert.equal(s.pref("rank.colors"), "");
  assert.equal(s.reset.disabled, true);
});

test("a short list from an older release keeps meaning what it did", () => {
  // its last colour stood for every grade below
  const s = setup({ prefs: { "rank.colors": "#ff0000, #00aa00" } });
  assert.equal(s.gradeHues(), "red green green green gray");
  s.repaint(3, "blue");
  assert.equal(s.gradeHues(), "red green green blue gray");
});

/* ------------------------------------------------------------------ */
/* back to one palette                                                 */

test("there is nothing to put back until a colour differs", () => {
  assert.equal(setup().reset.disabled, true);
  for (const pref of COLOR_PREFS) {
    const s = setup({ prefs: { [pref]: "#ff0000" } });
    assert.equal(s.reset.disabled, false, pref);
    s.setPref(pref, DEFAULTS[`extensions.zotero.zest.${pref}`]);
    assert.equal(s.reset.disabled, true, `${pref} again as shipped`);
  }
});

test("what older releases wrote by themselves is no choice of the reader's", () => {
  const s = setup({
    prefs: {
      "ui.accent": "#40C463",
      "heat.color": "#40c463",
      "rating.color": "#3B6FD8",
      "textTags.color": "not a colour",
    },
  });
  assert.equal(s.reset.disabled, false, "the accent is one");
  s.swatches[0].click();
  assert.equal(s.reset.disabled, false, "the old accent is now a colour here");
  s.setPref("heat.color", "#3b6fd8");
  assert.equal(s.reset.disabled, true);
});

test("one press puts the palette back, one more takes that back", async () => {
  const own = {
    "ui.accent": "#CC7A52",
    "heat.color": "#ff0000",
    "textTags.color": "#00aa00",
    "rating.color": "#0000ff",
    "annots.color": "#ff00ff",
    "rank.colors": "#ff0000, #00aa00",
    "rank.defaultColor": "#ff8c19",
  };
  assert.deepEqual(Object.keys(own).sort(), [...COLOR_PREFS].sort());
  const s = setup({ prefs: own });
  const changed = await s.written(() => s.reset.click());
  assert.deepEqual([...changed].sort(), [...COLOR_PREFS].sort());
  for (const pref of COLOR_PREFS)
    assert.equal(s.pref(pref), DEFAULTS[`extensions.zotero.zest.${pref}`]);
  assert.equal(s.reset.disabled, true);
  assert.equal(s.gradeHues(), "plum violet blue teal gray");
  assert.deepEqual(s.chosen(), ["set-accent-blue"]);
  assert.deepEqual(s.said(), ["set-colors-reset-done"]);
  s.find(".zest-notice-action").click();
  await s.pass();
  for (const [pref, value] of Object.entries(own))
    assert.equal(s.pref(pref), value, pref);
  assert.equal(s.gradeHues(), "red green green green orange");
  assert.deepEqual(s.said(), ["notice-undone"]);
  assert.equal(s.reset.disabled, false);
});

/* ------------------------------------------------------------------ */
/* the three papers above the settings                                 */

test("the samples are a picture: nothing there to read out, reach or save", async () => {
  const s = setup();
  const preview = s.find(".zest-set-preview");
  assert.equal(preview.getAttribute("aria-hidden"), "true");
  assert.equal(preview.tabIndex, -1);
  assert.equal(
    preview.querySelectorAll("button, input, select, a, [tabindex=0]").length,
    0,
  );
  assert.equal(preview.querySelectorAll("[title]").length, 0);
  assert.equal(preview.querySelectorAll(".row").length, 4);
  // drawn again and again, they leave no trace in what is kept
  const written = await s.written(() => {
    for (const column of ["texttags", "tags", "annots"])
      s.setPref(
        { texttags: "column.textTags.enable" }[column] ??
          `column.${column}.enable`,
        true,
      );
    s.setPref("textTags.match", "Use/");
  });
  assert.equal(written.has("tags.hues"), false);
  assert.deepEqual(s.did.saved, []);
  assert.deepEqual(s.did.logged, []);
});

test("a column stands in the samples as long as it is on", () => {
  const s = setup();
  for (const [pref, key, label] of [
    ["column.venue.enable", "venue", "column-venue"],
    ["column.lastAuthor.enable", "lastauthor", "column-last-author"],
    ["column.citations.enable", "citations", "column-citations"],
    ["column.remark.enable", "remark", "column-remark"],
  ]) {
    s.setPref(pref, false);
    assert.equal(s.heads().includes(label), false);
    assert.equal(s.column(key).length, 0);
    s.setPref(pref, true);
    assert.equal(s.heads().includes(label), true);
    assert.equal(s.column(key).length, 3);
  }
  // each row has a cell under every heading
  for (const row of s.all(".zest-set-preview .row"))
    assert.equal(row.children.length, s.heads().length);
});

test("only the column that a setting changes is pointed at", () => {
  const s = setup({
    prefs: { "column.pubtags.enable": true, "column.rating.enable": true },
  });
  const tinted = () => [
    ...new Set(
      s
        .all(".zest-set-preview .zest-set-changed")
        .map((cell) => /\bzest-(?!cell|set-)[\w]+/.exec(cell.className)[0]),
    ),
  ];
  const ranks = () =>
    s
      .column("pubtags")
      .map((cell) => cell.querySelectorAll(".zest-badge").map(hueIn).join(" "));
  assert.deepEqual(tinted(), [], "nothing at first");
  assert.deepEqual(ranks(), ["plum plum plum", "violet blue violet", "blue"]);
  s.repaint(0, "red");
  assert.deepEqual(tinted(), ["zest-pubtags"]);
  assert.deepEqual(ranks(), ["red red red", "violet blue violet", "blue"]);
  s.setPref("rating.color", "#00aa00");
  assert.deepEqual(tinted(), ["zest-rating"]);
});

test("a colour set in an older release is drawn as the nearest of the palette", () => {
  const s = setup({
    prefs: {
      "column.textTags.enable": true,
      "column.reading.enable": true,
      "textTags.match": "",
    },
  });
  const labels = () =>
    s.column("texttags").flatMap((cell) => {
      const found = cell.querySelectorAll(".zest-badge");
      return found.map(hueIn);
    });
  const before = labels();
  assert.ok(new Set(before).size > 1, "several colours as it ships");
  s.setPref("textTags.color", "#00aa99");
  assert.deepEqual(new Set(labels()), new Set(["teal"]));
  s.setPref("textTags.color", "");
  assert.deepEqual(labels(), before);
  assert.equal(hueIn(s.column("reading")[0].querySelector("svg")), "");
  s.setPref("heat.color", "#ff0000");
  assert.equal(hueIn(s.column("reading")[0].querySelector("svg")), "red");
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("./helpers.cjs");
const { zoteroHost } = require("./zotero-fixture.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

const root = path.resolve(path.dirname(module.filename), "..");
const harness = () => createHarness(zoteroHost().options);
const load = (name) => harness().load(name);

/* ------------------------------------------------------------------ */
/* colours                                                             */

const channels = (hex) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const luminance = (rgb) => {
  const [r, g, b] = rgb.map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one, other) => {
  const [dark, light] = [luminance(one), luminance(other)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
};
/** what color-mix(in srgb, …) gives */
const mix = (top, share, under) =>
  channels(top).map((c, i) => c * share + channels(under)[i] * (1 - share));

test("every label can be read in both themes, pointed at or not", () => {
  const { HUES, SHADES } = load("src/ui/hues.ts");
  assert.equal(HUES.length, 11);
  for (const hue of HUES)
    for (const theme of ["light", "dark"]) {
      const [wash, ink, mark] = SHADES[hue][theme];
      const name = `${hue}, ${theme}`;
      assert.ok(contrast(channels(ink), channels(wash)) >= 4.5, name);
      assert.ok(
        contrast(channels(ink), mix(mark, 0.22, wash)) >= 4.5,
        `${name}, under the pointer`,
      );
    }
});

test("colours saved in the library keep a hue of their own and their own name", () => {
  const { HUES, SAVED_COLORS, hueOf } = load("src/ui/hues.ts");
  const { ANNOTATION_COLORS } = load("src/annots/colorNames.ts");
  for (const hue of HUES) {
    assert.equal(hueOf(SAVED_COLORS[hue]), hue);
    assert.equal(hueOf(hue), hue, "a hue picked before is saved by its name");
  }
  const own = (colors) => new Set(Array.from(colors, (color) => hueOf(color)));
  // the nine colours Zotero offers for tags, the eight it has for highlights
  const tags =
    "#FF6666 #FF8C19 #999999 #5FB236 #009980 #2EA8E5 #576DD9 #A28AE5 #A6507B".split(
      " ",
    );
  assert.equal(own(tags).size, 9);
  assert.equal(ANNOTATION_COLORS.length, 8);
  assert.equal(own(ANNOTATION_COLORS).size, 8);
  assert.equal(hueOf("#ffffff"), "gray");
  assert.equal(hueOf("#123"), "blue");
  for (const none of ["", null, undefined, "tomato", "#12", "rgb(1,2,3)"])
    assert.equal(hueOf(none), undefined);
});

test("an element has one hue at a time and keeps its other classes", () => {
  const { setHue } = load("src/ui/hues.ts");
  const node = windowFixture().document.createElement("span");
  node.className = "zest-badge zest-hue-red";
  setHue(node, "blue");
  assert.equal(node.className, "zest-badge zest-hue-blue");
  setHue(node, undefined);
  assert.equal(node.className, "zest-badge");
});

test("a picture for a native menu is one safe address with both themes in it", () => {
  const { HUES, SHADES, hueSwatch } = load("src/ui/hues.ts");
  for (const hue of [...HUES, "gold"]) {
    const url = hueSwatch(hue, "ring");
    assert.match(url, /^data:image\/svg\+xml,[\w.~%-]+$/);
    const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
    assert.match(svg, /prefers-color-scheme:dark/);
    if (hue === "gold") continue;
    assert.ok(svg.includes(SHADES[hue].light[2]));
    assert.ok(svg.includes(SHADES[hue].dark[2]));
  }
});

/* ------------------------------------------------------------------ */
/* stylesheets                                                         */

const walk = (dir) =>
  fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? walk(`${dir}/${entry.name}`)
        : entry.name.endsWith(".ts")
          ? [`${dir}/${entry.name}`]
          : [],
    );
const withoutComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

test("colours come from the palette and the theme, not from single files", () => {
  // the palette, the two themes, the shipped accents and Zotero's own colours
  const known = new Set([
    "src/kit/palette.ts",
    "src/kit/accent.ts",
    "src/ui/hues.ts",
    "src/ui/dialogTheme.ts",
    "src/ui/accent.ts",
    "src/settings/colors.ts",
    "src/annots/colorNames.ts",
    // the marks in the sample, and what a script gets for a mark without one
    "src/settings/preview.ts",
    "src/api.ts",
    // pictures in native menus, which take no variables
    "src/ui/icons.ts",
  ]);
  for (const file of walk("src")) {
    if (known.has(file)) continue;
    const found = withoutComments(
      fs.readFileSync(path.join(root, file), "utf8"),
    )
      // black and white: what a variable falls back to, or is mixed with
      .replace(/#(000|fff)\b/g, "")
      .match(/#[0-9a-f]{3,8}\b(?=["'`;,)\s])/gi);
    assert.deepEqual(found ?? [], [], file);
  }
});

/** what each kind of window is given */
function sheets() {
  const h = harness();
  const main = zoteroHost().main;
  h.load("src/ui/styles.ts").registerStyles(main);
  const workbench = h.load("src/workbench/styles.ts");
  return {
    "main window": main.document.querySelector("style").textContent,
    workbench: workbench.workbenchCSS(),
    page: workbench.pageCSS(),
    settings: h.load("src/settings/styles.ts").settingsCSS(),
  };
}

test("stylesheets are whole, define what they use and show the keyboard's place", () => {
  // set on the element itself by the code that draws it
  const drawn = walk("src").flatMap(
    (file) =>
      fs
        .readFileSync(path.join(root, file), "utf8")
        .match(/(?<=setProperty\(\s*["`])--zest-[\w-]+/g) ?? [],
  );
  drawn.push(
    ...Array.from(
      load("src/ui/accent.ts").accentProperties("#3b6fd8"),
      ([name]) => name,
    ),
  );
  for (const [name, css] of Object.entries(sheets())) {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(plain, /undefined|NaN|\[object|\$\{/, name);
    let depth = 0;
    for (const char of plain) {
      if (char === "{") depth++;
      if (char === "}") depth--;
      assert.ok(depth >= 0, name);
    }
    assert.equal(depth, 0, `${name}: every rule is closed`);

    const set = new Set(plain.match(/--zest-[\w-]+(?=\s*:)/g));
    for (const [, used, rest] of plain.matchAll(
      /var\(\s*(--zest-[\w-]+)\s*(,)?/g,
    ))
      assert.ok(
        rest || set.has(used) || drawn.some((name) => used.startsWith(name)),
        `${name}: ${used}`,
      );

    // --material-border-* is a whole border, not a colour
    assert.doesNotMatch(
      plain,
      /(solid|border-color:)\s*var\(--material-border/,
    );
    for (const [, , rule] of plain.matchAll(
      /([^{}]*:focus-visible[^{}]*)\{([^}]*)\}/g,
    )) {
      const outline = /outline:([^;]*)/.exec(rule)?.[1].trim();
      if (outline && outline !== "none")
        assert.match(outline, /var\(--color-focus-border/, name);
    }
  }
});

test("the accent is drawn the same way in every window, lighter in the dark", () => {
  const { ACCENT_CSS } = load("src/ui/accent.ts");
  for (const [name, css] of Object.entries(sheets())) {
    assert.equal(css.split(ACCENT_CSS).length, 2, name);
    assert.equal(css.match(/--zest-accent:/g).length, 1, name);
    assert.deepEqual(
      css.match(/--zest-accent-share: \d+%/g),
      ["--zest-accent-share: 100%", "--zest-accent-share: 62%"],
      name,
    );
  }
  // what a bar of six tenths of it looks like on either surface
  const share = (accent, part, surface) =>
    mix(accent, part, "#ffffff").map(
      (c, i) => c * 0.6 + channels(surface)[i] * 0.4,
    );
  const { ACCENT_FALLBACK } = load("src/ui/accent.ts");
  const bar = share(ACCENT_FALLBACK, 0.62, "#1e1e1e");
  assert.ok(contrast(bar, channels("#1e1e1e")) >= 3);
});

test("words in the accent can be read, whatever accent was picked", () => {
  const { accentProperties } = load("src/ui/accent.ts");
  for (const accent of [
    "#3b6fd8",
    "#ffb300",
    "#ffff00",
    "#000000",
    "#ffffff",
  ]) {
    const set = Object.fromEntries(
      Array.from(accentProperties(accent), ([name, value]) => [name, value]),
    );
    for (const [theme, text, ground] of [
      ["light", "#222222", "#e6e6e6"],
      ["dark", "#d8d8d8", "#3a3a3a"],
    ]) {
      const part = parseInt(set[`--zest-word-${theme}`], 10) / 100;
      assert.ok(
        contrast(mix(accent, part, text), channels(ground)) >= 4.5,
        `${accent}, ${theme}`,
      );
    }
  }
});

/** each rule with its selectors, whatever block it is in */
function rulesOf(css) {
  const plain = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    // the steps of an animation are no selectors
    .replace(/@keyframes [\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, head, body]) => [
    // commas inside :is() and :not() separate nothing
    head.split(/,(?![^(]*\))/).map((one) => one.trim()),
    body.trim(),
  ]);
}

test("in Zotero's own windows no rule reaches past what is Zest's", () => {
  const { "main window": main, settings } = sheets();
  let count = 0;
  for (const css of [main, settings])
    for (const [selectors, body] of rulesOf(css))
      for (const selector of selectors) {
        count++;
        // colours by name, for whoever asks for them
        if (selector === ":root")
          assert.match(body, /^(--zest-[\w-]+:[^;]*;?\s*)+$/, body);
        // Zotero's own tag selector, while the tree stands in its place
        else if (selector === NATIVE_TAGS)
          assert.match(body, /^display: none[^;]*;?$/);
        else assert.match(selector, /[.#]zest-|data-pane\^?="zest/, selector);
      }
  assert.ok(count > 200);
});
const NATIVE_TAGS = ":is(#zotero-tag-selector, .zotero-tag-selector)[hidden]";

test("a pane that is closed keeps its width and loses only its height", () => {
  const { PANE_CSS } = load("src/ui/paneStyles.ts");
  const closed = PANE_CSS.match(
    /collapsible-section:not\(\[open\]\)[^{]*\{([^}]*)\}/g,
  );
  assert.equal(closed.length, 1);
  assert.match(closed[0], /\[data-type="body"\]\.zest-info\s*\{/);
  assert.match(closed[0], /\{ padding-block: 0; \}$/);
});

test("small print is dark enough, and the side pane follows Zotero's density", () => {
  const { PANE_CSS } = load("src/ui/paneStyles.ts");
  assert.doesNotMatch(
    PANE_CSS,
    /(?<![-\w])color: var\(--fill-secondary\)/,
    "Zotero's second grey is too light on a row under the pointer",
  );
  for (const [, size] of PANE_CSS.matchAll(/--zest-text\) \* (\.\d+)/g))
    assert.ok(Number(size) >= 0.885, size);
  const { NOTE } = load("src/kit/palette.ts");
  const share = NOTE.match(/--fill-primary, CanvasText\) (\d+)%/)[1] / 100;
  for (const [text, ground] of [
    ["#222222", "#e6e6e6"],
    ["#d8d8d8", "#3a3a3a"],
  ])
    assert.ok(contrast(mix(text, share, ground), channels(ground)) >= 4.5);
  assert.match(PANE_CSS, /:root\[zoteroUIDensity="compact"\] \.zest-info \{/);
});

test("which theme it is stays the stylesheet's business", () => {
  for (const file of walk("src"))
    assert.doesNotMatch(
      withoutComments(fs.readFileSync(path.join(root, file), "utf8")),
      // whether anything may move is asked there, which theme it is isn't
      /matchMedia(?!\?\.\("\(prefers-reduced-motion)/,
      file,
    );
});

/* ------------------------------------------------------------------ */
/* labels in a row                                                     */

test("labels that don't fit are counted, never cut", () => {
  const { fitting } = load("src/ui/marks.ts");
  const widths = [60, 40, 50];
  assert.equal(fitting(widths, 158), 3, "60 + 40 + 50 and two gaps");
  assert.equal(fitting(widths, 157), 2);
  assert.equal(fitting(widths, 132), 2, "with room for the count");
  assert.equal(fitting(widths, 131), 1);
  assert.equal(fitting(widths, 10), 1, "one is always there");
});

test("a row of labels follows its width and stops being watched with its window", () => {
  const win = windowFixture();
  const doc = win.document;
  let watcher;
  win.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.nodes = new Set();
      watcher = this;
    }
    observe(node) {
      this.nodes.add(node);
    }
    unobserve(node) {
      this.nodes.delete(node);
    }
    disconnect() {
      this.nodes.clear();
    }
  };
  const { badge, badgeRow, releaseBadgeRows } = load("src/ui/marks.ts");
  const labels = [60, 40, 50].map((width, i) => {
    const label = badge(doc, `tag ${i + 1}`, "blue");
    label.offsetWidth = width;
    return label;
  });
  const row = badgeRow(doc, labels);
  doc.body.append(row);
  const resize = (width) =>
    watcher.callback([{ target: row, contentRect: { width } }]);
  const more = () => row.querySelector(".zest-badges-more");
  resize(200);
  assert.equal(more(), null);
  resize(100);
  assert.deepEqual(
    labels.map((label) => !!label.hidden),
    [false, true, true],
  );
  assert.equal(more().textContent, "+2");
  assert.equal(more().title, "tag 2, tag 3");
  resize(0);
  assert.equal(more().textContent, "+2", "a hidden column measures nothing");
  resize(200);
  assert.equal(more(), null);
  assert.ok(labels.every((label) => !label.hidden));
  releaseBadgeRows(win);
  assert.equal(watcher.nodes.size, 0);
  assert.equal(badgeRow(doc, [labels[0]]).childNodes.length, 1);
});

test("the cards of 标注 have every measure they use in the workbench, too", () => {
  const css = sheets().page.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const used = new Set();
  const set = new Set();
  for (const [, selector, body] of rules) {
    if (/\.zest-annot-/.test(selector))
      for (const [, name] of body.matchAll(/var\((--zest-[a-z-]+)\)/g))
        used.add(name);
    if (/(^|,)\s*(:root|\.zest-pool)\s*(,|$)/.test(selector))
      for (const [, name] of body.matchAll(/(--zest-[a-z-]+):/g)) set.add(name);
  }
  assert.ok(used.has("--zest-pad"));
  // One that is missing voids the whole rule: no room beside the dot.
  assert.deepEqual(
    [...used].filter((name) => !set.has(name)),
    [],
  );
});

test("the buttons of 未归类 stand at the very bottom: no line of text shows below them", () => {
  const css = sheets().page.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const of = (selector) =>
    rules
      .filter(([, all]) =>
        all.split(/,(?![^(]*\))/).some((one) => one.trim() === selector),
      )
      .map(([, , body]) => body)
      .join("");
  // only the list scrolls, and the buttons are beside it, not over it
  assert.match(of(".zest-pool"), /flex-direction: column/);
  assert.match(of(".zest-pool"), /[\s;]padding: 0;.*overflow: hidden/);
  assert.match(of(".zest-pool-body"), /flex: 1;.*overflow-y: auto/);
  assert.match(of(".zest-pool-foot"), /flex: none/);
  assert.doesNotMatch(of(".zest-pool-foot"), /margin|position/);
});

test("a passage has its colour in the words of its source, in no bar, dot or disc", () => {
  const css = sheets().page.replace(/\/\*[\s\S]*?\*\//g, "");
  const marks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
    ([, selector, body]) =>
      /\.zest-(annot-card|passage)\S*::before/.test(selector) &&
      /background-color/.test(body),
  );
  assert.ok(marks.length >= 1);
  for (const [, selector, body] of marks)
    assert.match(body, /height: 1px;.*var\(--zest-line\)/, selector);
  assert.match(css, /\.zest-annot-source[^{]*\{[^}]*var\(--zest-ink/);
});

test("each section's icon has a colour of its own, clear of Zotero's", () => {
  const { SECTION_HUES, SHADES, sectionIconsCSS } = load("src/kit/palette.ts");
  const hues = Object.values(SECTION_HUES);
  assert.equal(new Set(hues).size, hues.length);
  // near Zotero's own: notes, tags, attachments, libraries, abstract
  for (const taken of ["yellow", "orange", "red", "green", "teal", "blue"])
    assert.ok(!hues.includes(taken), taken);
  const panes = ["reading", "info", "annots"];
  const [light, dark] = sectionIconsCSS("zest", panes).split("@media");
  for (const pane of panes) {
    const ours = `[data-pane^="zest"][data-pane$="-${pane}"]`;
    for (const [css, theme] of [
      [light, "light"],
      [dark, "dark"],
    ]) {
      const rule = css.split("\n").find((line) => line.includes(ours));
      const mark = SHADES[SECTION_HUES[pane]][theme][2];
      assert.ok(rule.includes(`fill: ${mark}; stroke: ${mark};`), pane);
      assert.match(rule, /item-pane-sidenav .*collapsible-section/);
    }
  }
});

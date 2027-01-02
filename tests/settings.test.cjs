const test = require("node:test");
const assert = require("node:assert/strict");
const { refsPlugin } = require("./refs-fixture.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { config } = require("../package.json");
const { DEFAULTS } = require("./zotero-fixture.cjs");
const { nameOf, settings } = require("./settings-fixture.cjs");

const GROUPS = ["list", "side", "workbench", "colors", "data", "ai"];
const tab = (group) => `set-group-${group}`;

/* ------------------------------------------------------------------ */
/* the window                                                          */

test("the file Zotero loads has a box for every group and calls what fills them", () => {
  const s = settings();
  const boxes = s.all("[data-group]");
  assert.deepEqual(
    boxes.map((node) => node.dataset.group),
    GROUPS,
  );
  assert.deepEqual(s.tabs(), GROUPS.map(tab));
  for (const box of boxes) {
    assert.equal(box.getAttribute("role"), "tabpanel");
    assert.ok(box.querySelector(".zest-set-row"), box.dataset.group);
  }
  const [, hook] =
    /^Zotero\.__addonInstance__\.hooks\.(\w+)\(window\)$/.exec(
      s.root.getAttribute("onload"),
    ) ?? [];
  const hooks = fs.readFileSync(
    path.resolve(path.dirname(module.filename), "../src/hooks.ts"),
    "utf8",
  );
  assert.match(
    hooks.slice(hooks.indexOf("export default")),
    new RegExp(`\\b${hook}\\b`),
  );
  assert.deepEqual(s.did.logged, []);
});

test("in both languages everything there is to press or fill in has a name", async () => {
  for (const language of ["zh-CN", "en-US"]) {
    const s = settings({ language });
    await s.pass();
    const ids = s.win.document
      .querySelectorAll("[id]")
      .map((node) => node.getAttribute("id"));
    assert.equal(new Set(ids).size, ids.length, "ids are given once");
    for (const node of s.all("input, select, button"))
      assert.ok(nameOf(node).trim(), `${node.localName} ${node.className}`);
    for (const name of ["aria-describedby", "aria-controls", "for"])
      for (const node of s.all(`[${name}]`)) {
        const there = s.win.document.getElementById(node.getAttribute(name));
        assert.ok(there, `${name} of ${nameOf(node) || node.textContent}`);
        if (name === "aria-describedby") assert.ok(there.textContent);
      }
    assert.deepEqual(s.did.logged, []);
  }
});

test("one group shows at a time; click and arrows change it, and it is there next time", () => {
  const s = settings();
  const shown = (one = s) =>
    one
      .all("[data-group]")
      .filter((box) => box.classList.contains("zest-set-open"))
      .map((box) => box.dataset.group);
  const stops = () =>
    s.all("[role=tab]").filter((node) => node.tabIndex === 0).length;
  assert.deepEqual(shown(), ["list"]);
  s.turnTo(tab("data"));
  assert.deepEqual(shown(), ["data"]);
  assert.equal(s.front(), tab("data"));
  assert.equal(stops(), 1);
  const { document } = s.win;
  s.find("[role=tab][aria-selected=true]").focus();
  for (const [key, group] of [
    ["ArrowRight", "ai"],
    ["ArrowLeft", "data"],
    ["ArrowLeft", "colors"],
    ["Home", "list"],
    ["End", "ai"],
  ]) {
    document.activeElement.dispatch("keydown", { key });
    assert.deepEqual(shown(), [group], key);
    assert.equal(document.activeElement.textContent, tab(group));
    assert.equal(stops(), 1);
  }
  s.close();
  assert.deepEqual(shown(s.open()), ["ai"]);
});

test("the sample papers stand above what changes them", () => {
  const s = settings();
  assert.deepEqual(
    GROUPS.filter((group) => {
      s.turnTo(tab(group));
      return !s.find(".zest-set-preview").hidden;
    }),
    ["list", "colors"],
  );
});

/** What is left while Zotero's search is on; * is shown unfolded. */
const found = (s) =>
  Object.fromEntries(
    s
      .all("[data-group]")
      .filter((box) => !box.classList.contains("zest-set-lost"))
      .map((box) => [
        box.dataset.group,
        box
          .querySelector(".zest-set-list")
          .children.filter((node) => !node.classList.contains("zest-set-lost"))
          .map(
            (node) =>
              (node.querySelector(".zest-set-name") ?? node).textContent +
              (node.classList.contains("zest-set-within") ? "*" : ""),
          ),
      ]),
  );

test("Zotero's search leaves the lines with the word, and unfolds those that have it inside", () => {
  const s = settings({ language: "zh-CN" });
  s.search("百分位");
  assert.deepEqual(found(s), { list: ["影响因子"] });
  // only a choice in a list
  s.search("  deepseek ");
  assert.deepEqual(Object.keys(found(s)), ["ai"]);
  assert.deepEqual(
    found(s).ai.map((name) => name.replace("*", "")),
    ["服务"],
  );
  // behind an arrow
  s.search("层级之间");
  assert.deepEqual(found(s), { list: ["标签树*"] });
  const more = s.row("标签树").querySelector(".zest-set-more");
  assert.equal(more.getAttribute("aria-expanded"), "false");
  // the name of a group, and a word that stands above some lines
  s.search("Zest · 侧栏");
  assert.deepEqual(Object.keys(found(s)), ["side"]);
  assert.equal(
    found(s).side.length,
    s.find("[data-group=side] .zest-set-list").children.length,
  );
  s.search("期刊和被引");
  const [above, ...lines] = found(s).data;
  assert.equal(above, "期刊和被引数据");
  assert.ok(lines.includes("OpenAlex") && lines.includes("期刊分区表"));
  assert.ok(!lines.includes("阅读记录"));
  // a line keeps what stands above it
  s.search("ShowJCR");
  assert.deepEqual(found(s).data.slice(0, 2), [
    "期刊和被引数据",
    "期刊分区表*",
  ]);
  assert.deepEqual(s.did.logged, []);
});

test("a search for something else, or for nothing, takes no line away", () => {
  const s = settings({ language: "zh-CN" });
  const all = found(s);
  assert.deepEqual(Object.keys(all), GROUPS);
  for (const word of ["同步文件", "", "   "]) {
    s.search("百分位");
    s.search(word);
    assert.deepEqual(found(s), all, word);
  }
});

test("opened while a search is on, the pane is narrowed from the start", () => {
  const first = settings({ language: "zh-CN" });
  const s = first.open("百分位");
  assert.deepEqual(found(s), { list: ["影响因子"] });
  s.close();
  s.search("ShowJCR");
  assert.deepEqual(first.did.logged, []);
});

test("a search never looks at what was typed into a field", () => {
  const s = settings({ language: "zh-CN" });
  const field = s.row("标签").querySelector(".zest-field");
  field.enter("sk-secret");
  s.search("sk-secret");
  assert.deepEqual(Object.keys(found(s)), GROUPS);
});

test("a link elsewhere in Zest opens the settings at the group it means", () => {
  const s = settings();
  const { setPrefPaneID } = s.harness.load("src/settings/open.ts");
  setPrefPaneID("zest-pane");
  s.openZestPreferences("ai");
  assert.equal(s.front(), tab("ai"), "in the window that is open");
  s.close();
  s.openZestPreferences("colors");
  assert.equal(s.open().front(), tab("colors"));
  s.openZestPreferences();
  assert.equal(s.open().front(), tab("colors"), "no group named: as it was");
  assert.deepEqual(s.did.opened.at(-1), ["settings", "zest-pane"]);
});

test("a group that can't be built says so and takes no other with it", () => {
  const s = settings({
    mocks: {
      "src/settings/data.ts": {
        dataRows() {
          throw new Error("no such thing");
        },
      },
    },
  });
  for (const box of s.all("[data-group]"))
    assert.equal(
      box.textContent.includes("set-group-failed"),
      box.dataset.group === "data",
    );
  assert.equal(s.did.logged.length, 1);
});

test("what is closed listens to nothing and is empty", () => {
  const s = settings();
  const before = s.observers.size;
  assert.ok(s.prefObservers.size > 100);
  s.close();
  assert.equal(s.prefObservers.size, 0);
  assert.equal(s.observers.size, before);
  assert.deepEqual(
    s.root.children.map((node) => node.childNodes.length),
    GROUPS.map(() => 0),
  );
  const again = s.open();
  assert.ok(again.find(".zest-set-row"));
  s.disposeSettings();
  assert.equal(s.prefObservers.size, 0);
  assert.equal(again.find(".zest-set-row"), null, "Zest was switched off");
  assert.deepEqual(s.did.logged, []);
});

test("the pane is built afresh when its window is loaded again", () => {
  const s = settings();
  const count = s.prefObservers.size;
  s.openSettings(s.win);
  assert.equal(s.prefObservers.size, count);
  assert.equal(s.all("[role=tablist]").length, 1);
  assert.equal(s.all(".zest-set-name-of-group").length, GROUPS.length);
});

/* ------------------------------------------------------------------ */
/* controls and preferences                                            */

/** Set by something other than the settings, or only by hand. */
const ELSEWHERE = [
  // once, by Zest itself
  "layout.seeded",
  "migrated",
  // answered where it is asked, above the list
  "rank.offerTables",
  // where they are used: the tag pane, the tag tree, the notes page
  "nestedTags.tab",
  "tags.hues",
  "matrix.layout",
  // chosen in older releases; here is only the way back
  "heat.color",
  "textTags.color",
  "rating.color",
  "annots.color",
  // there while Refs is, see the next test
  "column.within.enable",
  // in Zotero's config editor
  "authors.initialsDot",
  "authors.lastMark",
  "network.cacheTTLHours",
  "network.email",
  "tracker.flushSeconds",
  "tracker.sampleSeconds",
];

/** What can be done with a control, one thing after another. */
function usesOf(node, s) {
  if (node.type === "checkbox") return [() => node.click(), () => node.click()];
  if (node.localName === "select")
    return node.options
      .map(({ value }) => value)
      .filter(Boolean)
      .map((value) => () => {
        node.value = value;
        node.dispatch("change");
      });
  if (node.type === "number")
    return [node.min, node.max].map((value) => () => node.enter(value));
  if (node.type === "color")
    return [
      () => {
        node.value = "#123456";
        node.dispatch("input");
      },
    ];
  if (node.localName === "input") return [() => node.enter("typed")];
  if (node.getAttribute("role") === "radio") return [() => node.click()];
  // the samples have labels as well; those are pictures
  if (node.getAttribute("aria-haspopup") === "menu")
    return [
      () => {
        node.click();
        s.menu().choose("hue-teal");
      },
    ];
  return [];
}

const CONTROLS = "input, select, .zest-badge[aria-haspopup], [role=radio]";

/** What the controls of a window say. */
const stateOf = (s) =>
  s.all(CONTROLS).map((node) => ({
    name: nameOf(node),
    value: node.type === "checkbox" ? node.checked : node.value,
    options: node.options.map((option) => option.textContent),
    on: node.getAttribute("aria-checked"),
    disabled: node.disabled,
    there: node.shown,
  }));

test("the column that Refs counts for is offered while Refs is there", async () => {
  const s = settings();
  const names = (win) =>
    win.all(".zest-set-name").map((node) => node.textContent);
  await s.pass();
  assert.ok(!names(s).includes("column-within"));
  s.Zotero.Refs = { api: refsPlugin({ citing: {} }).api };
  const next = s.open();
  await s.pass();
  assert.ok(names(next).includes("column-within"));
  assert.match(next.find(".zest-set-preview").textContent, /column-within/);
});

test("every shipped preference can be set here, or is known to be set elsewhere", async () => {
  const s = settings();
  const other = s.open();
  await s.pass();
  for (const one of [s, other])
    for (const more of one.all(".zest-set-more")) more.click();
  const keys = s
    .all("input")
    .filter((node) => nameOf(node) === "set-key")
    .concat(
      s.all("input").filter((node) => nameOf(node) === "set-layouts-name"),
    );
  const done = new Set(keys);
  /** a choice can bring other controls into sight */
  function work() {
    for (;;) {
      const node = s
        .all(CONTROLS)
        .find((one) => !done.has(one) && one.shown && !one.disabled);
      if (!node) return;
      done.add(node);
      for (const use of usesOf(node, s)) {
        use();
        assert.deepEqual(
          stateOf(other),
          stateOf(s),
          `another window doesn't show what ${nameOf(node)} was set to`,
        );
        work();
      }
    }
  }
  const names = await s.written(work);
  const shipped = Object.keys(DEFAULTS).map((name) =>
    name.replace(`${config.prefsPrefix}.`, ""),
  );
  assert.deepEqual(
    shipped.filter((name) => !names.has(name)).sort(),
    [...ELSEWHERE].sort(),
  );
  assert.deepEqual(
    [...names].filter((name) => !shipped.includes(name)),
    [],
    "every control stands for a preference that ships",
  );
  // and a new window shows what was set, not what ships
  const fresh = s.open();
  await s.pass();
  for (const more of fresh.all(".zest-set-more")) more.click();
  assert.deepEqual(stateOf(fresh), stateOf(s));
  assert.deepEqual(s.did.logged, []);
});

test("a control that only matters with another one waits for it", () => {
  const s = settings();
  for (const [name, pref] of [
    ["set-authors-which", "column.authors.enable"],
    ["set-annots-style", "column.annots.enable"],
    ["set-tree-sort", "nestedTags.show"],
    ["set-tracker-pause", "tracker.enable"],
    ["set-rating-place", "column.rating.enable"],
    ["set-status-write-empty", "statusAuto.enable"],
  ]) {
    for (const on of [false, true]) {
      s.setPref(pref, on);
      assert.equal(s.control(name).disabled, !on, name);
    }
  }
});

test("the arrow of a line unfolds the rest of it", () => {
  const s = settings();
  const row = s.row("column-status");
  const more = row.querySelector(".zest-set-more");
  const rest = row.querySelector(".zest-set-details");
  assert.equal(more.getAttribute("aria-label"), "set-more[column-status]");
  assert.equal(more.getAttribute("aria-controls"), rest.id);
  for (const open of [false, true, false]) {
    assert.equal(more.getAttribute("aria-expanded"), String(open));
    assert.equal(!rest.hidden, open);
    more.click();
  }
});

/* ------------------------------------------------------------------ */
/* typing                                                              */

test("what is typed counts after a pause, or when the field is left or the window closed", async () => {
  const s = settings({ prefs: { "authors.selfNames": "Li" } });
  const field = s.control("set-authors-self");
  assert.equal(field.value, "Li");
  field.enter("Li; Wa", { leave: false });
  assert.equal(s.pref("authors.selfNames"), "Li");
  await s.pass(200);
  field.enter("Li; Wang", { leave: false });
  await s.pass(299);
  assert.equal(s.pref("authors.selfNames"), "Li", "still typing");
  await s.pass(1);
  assert.equal(s.pref("authors.selfNames"), "Li; Wang");
  field.enter("Li; Wang, X");
  assert.equal(s.pref("authors.selfNames"), "Li; Wang, X");
  field.enter("Li; Wang, Xu", { leave: false });
  s.close();
  assert.equal(s.pref("authors.selfNames"), "Li; Wang, Xu");
});

test("a name being spelled out in an input method isn't saved in pieces", async () => {
  const s = settings();
  const field = s.control("set-authors-self");
  field.value = "wang";
  field.dispatch("input", { isComposing: true });
  await s.pass(1000);
  assert.equal(s.pref("authors.selfNames"), "");
  field.enter("王", { leave: false });
  await s.pass(300);
  assert.equal(s.pref("authors.selfNames"), "王");
});

test("a change from outside doesn't overwrite what is being typed", async () => {
  const s = settings();
  const field = s.control("set-authors-separator");
  field.enter("; ", { leave: false });
  s.setPref("authors.separator", " / ");
  assert.equal(field.value, "; ");
  await s.pass(300);
  assert.equal(s.pref("authors.separator"), "; ");
  s.setPref("authors.separator", " / ");
  assert.equal(field.value, " / ");
});

test("a number out of range is corrected when the field is left, not while typing", async () => {
  const s = settings();
  const field = s.control("set-status-pages");
  const type = async (text, options) => {
    field.enter(text, options);
    await s.pass(300);
    return s.pref("statusAuto.readThreshold");
  };
  assert.equal(field.value, "90");
  assert.equal(await type("8", { leave: false }), 90, "on the way to 85");
  assert.equal(await type("85", { leave: false }), 85);
  assert.equal(await type("850", { leave: false }), 85);
  assert.equal(field.value, "850");
  assert.equal(await type("850"), 100);
  assert.equal(field.value, "100");
  assert.equal(await type("2"), 10);
  assert.equal(await type("66.6"), 67);
  assert.equal(await type("", { leave: false }), 67, "nothing to save yet");
  assert.equal(await type(""), 67);
  assert.equal(field.value, "67", "the field says what holds");
});

/* ------------------------------------------------------------------ */
/* choices                                                             */

const choose = (node, value) => {
  node.value = value;
  node.dispatch("change");
};
const linesOf = (node) =>
  node.options.map((option) => [option.value, option.textContent]);

test("a rule of one's own is written in the field the choice leads to", () => {
  const s = settings();
  for (const [name, field, pref, own] of [
    ["set-tags-which", "set-tags-rule", "textTags.match", "/^Topic\\//"],
    ["set-ranks-which", "set-ranks-fields", "rank.fields", "sci, utd24"],
    ["set-metric-which", "set-metric-field", "if.field", "swufe"],
  ]) {
    const select = s.control(name);
    const before = s.pref(pref);
    assert.ok(select.value);
    const more = select
      .closest(".zest-set-row")
      .querySelector(".zest-set-more");
    assert.equal(more.getAttribute("aria-expanded"), "false");
    choose(select, "");
    assert.equal(more.getAttribute("aria-expanded"), "true");
    assert.equal(s.win.document.activeElement, s.control(field));
    assert.equal(s.pref(pref), before, "nothing is changed by going there");
    assert.ok(select.value, "so the choice stands as it did");
    s.control(field).enter(own);
    assert.equal(s.pref(pref), own);
    assert.equal(select.value, "");
    assert.deepEqual(linesOf(select).at(-1), ["", "set-custom"]);
  }
});

test("a value that is on no list is shown as it is, and can only be left", () => {
  const s = settings({
    prefs: {
      "column.annots.enable": true,
      "annots.style": "wave",
      "stats.dailyGoalMinutes": 40,
      "nestedTags.linkSymbol": "→",
    },
  });
  const style = s.control("set-annots-style");
  assert.deepEqual(linesOf(style).at(-1), ["", "wave"]);
  assert.equal(style.value, "");
  choose(style, "stack");
  assert.equal(s.pref("annots.style"), "stack");
  assert.equal(style.options.length, 3);
  assert.equal(s.control("set-tree-link").value, "");
  const goal = s.control("set-goal-daily");
  assert.equal(goal.value, "40");
  assert.deepEqual(
    linesOf(goal).map(([value]) => value),
    ["15", "30", "40", "45", "60"],
    "a number stands in its place",
  );
});

test("every separator the tag tree knows can be chosen", () => {
  const s = settings();
  const { LINK_SYMBOLS } = s.harness.load("src/tags/tree.ts");
  const select = s.control("set-tree-link");
  assert.deepEqual(
    linesOf(select).map(([value]) => value),
    [...LINK_SYMBOLS],
  );
  for (const symbol of LINK_SYMBOLS) {
    choose(select, symbol);
    assert.equal(s.pref("nestedTags.linkSymbol"), symbol);
  }
});

test("choices that stand for several preferences set each of them", () => {
  const s = settings({ prefs: { "column.authors.enable": true } });
  const prefs = (...names) => names.map(s.pref);
  const bold = s.control("set-title-bold");
  const boldPrefs = ["titleDecor.unreadBold", "titleDecor.unreadIncludesEmpty"];
  assert.equal(bold.value, "unread");
  choose(bold, "empty");
  assert.deepEqual(prefs(...boldPrefs), [true, true]);
  choose(bold, "no");
  assert.equal(s.pref("titleDecor.unreadBold"), false);
  choose(bold, "unread");
  assert.deepEqual(prefs(...boldPrefs), [true, false]);

  const metric = s.control("set-metric-which");
  choose(metric, "jif");
  assert.deepEqual(prefs("if.standardOnly", "if.field"), [true, "sciif"]);
  choose(metric, "oa2yr");
  assert.deepEqual(prefs("if.standardOnly", "if.field"), [false, "oa2yr"]);

  const sources = [
    "cite.useCrossref",
    "cite.useOpenAlex",
    "cite.useSemanticScholar",
  ];
  const cited = s.control("set-cited-from");
  assert.deepEqual(linesOf(cited)[0], ["oc", "OpenAlex + Crossref"]);
  assert.equal(cited.value, "oc");
  choose(cited, "s");
  assert.deepEqual(prefs(...sources), [false, false, true]);
  choose(cited, "ocs");
  assert.deepEqual(prefs(...sources), [true, true, true]);
  s.setPref("cite.useCrossref", false);
  assert.deepEqual(linesOf(cited).at(-1), ["", "OpenAlex + Semantic Scholar"]);
  for (const name of sources) s.setPref(name, false);
  assert.deepEqual(linesOf(cited).at(-1), ["", "set-cited-none"]);

  const authors = s.control("set-authors-which");
  s.setPref("authors.count", 5);
  assert.deepEqual(linesOf(authors)[1], ["first3", "set-authors-first-few[5]"]);
});

test("Better Authors' choices are offered to those who had it", async () => {
  assert.equal(settings().control("set-authors-import"), undefined);
  const s = settings();
  s.close();
  const old = "extensions.zotero.betterauthors.";
  for (const [name, value] of [
    ["include-firstauthors-in-list", true],
    ["include-lastauthor-in-list", true],
    ["first_n_authors", 2],
    ["namestyle", "familyname-firstname"],
  ])
    s.Zotero.Prefs.set(old + name, value, true);
  const again = s.open();
  again.control("set-authors-import").click();
  assert.deepEqual(
    ["preset", "count", "order"].map((name) => s.pref(`authors.${name}`)),
    ["first-last", 2, "family-given"],
  );
  assert.equal(again.said().length, 1);
  assert.match(again.said()[0], /^authors-import-done\[/);
  await s.pass(8000);
  assert.deepEqual(again.said(), []);
});

/* ------------------------------------------------------------------ */
/* what else is on the pages                                           */

test("own column layouts can be renamed and removed", async () => {
  const s = settings();
  const { zestConfig } = s.harness.load("src/core/config.ts");
  const text = () =>
    s.row("menu-layout").querySelector(".zest-set-details").textContent;
  assert.match(text(), /^views-layout-triageset-layouts-original/);
  assert.match(text(), /set-layouts-places-none$/);
  zestConfig.update((draft) => {
    draft.viewGroups = ["Screening", "Writing"].map((name, i) => ({
      id: `vg${i}`,
      name,
      columns: [
        { dataKey: "title", ordinal: 0 },
        { dataKey: "year", ordinal: 1 },
        { dataKey: "extra", ordinal: 2, hidden: true },
      ],
    }));
  });
  const fields = () =>
    s.all("input").filter((node) => nameOf(node) === "set-layouts-name");
  assert.deepEqual(
    fields().map((node) => node.value),
    ["Screening", "Writing"],
  );
  assert.match(
    s.row("menu-layout").textContent,
    /set-layouts-columns\[2\]/,
    "the hidden one doesn't count",
  );
  const [first] = fields();
  first.focus();
  first.enter("  First look ");
  assert.equal(zestConfig.get().viewGroups[0].name, "First look");
  assert.equal(first.value, "First look");
  assert.equal(fields()[0], first, "the field still has the keyboard");
  first.enter("  ");
  assert.equal(first.value, "First look", "a layout needs a name");
  s.control("set-layouts-remove[Writing]").click();
  await s.pass();
  assert.deepEqual(
    [...zestConfig.get().viewGroups].map(({ name }) => name),
    ["First look"],
  );
  assert.deepEqual(
    fields().map((node) => node.value),
    ["First look"],
  );
});

test("the settings reset a changed layout and take one away from a collection", async () => {
  const s = settings();
  const { zestConfig } = s.harness.load("src/core/config.ts");
  const text = () =>
    s.row("menu-layout").querySelector(".zest-set-details").textContent;
  zestConfig.update((draft) => {
    draft.viewGroups = [
      {
        id: "zest-reading",
        name: "Reading",
        columns: [{ dataKey: "title", ordinal: 0 }],
      },
    ];
    draft.collectionLayouts = [
      { place: "group-77/ABCD2345", layout: "zest-reading" },
    ];
  });
  assert.match(
    text(),
    /views-layout-readingset-layouts-changed\[set-layouts-columns\[1\]\]/,
  );
  // its group isn't on this computer, but it can still be taken out
  assert.match(text(), /set-layouts-place-missingviews-layout-reading$/);
  s.control("set-layouts-reset[views-layout-reading]").click();
  await s.pass();
  assert.equal(zestConfig.get().viewGroups.length, 0);
  assert.equal(zestConfig.get().collectionLayouts.length, 1);
  s.control("set-layouts-place-remove[set-layouts-place-missing]").click();
  await s.pass();
  assert.equal(zestConfig.get().collectionLayouts.length, 0);
  assert.match(text(), /set-layouts-places-none$/);
});

test("star tags are only looked at, for the papers that are selected", async () => {
  const s = settings({
    papers: [
      { title: "One", tags: ["⭐⭐⭐"] },
      { title: "Two", tags: ["⭐"] },
      { title: "Three", tags: ["⭐⭐"] },
    ],
  });
  const opened = [];
  s.main.openDialog = (...args) => {
    const { windowFixture } = require("./dialog-fixture.cjs");
    const win = windowFixture({ time: s.time });
    opened.push({ win, args });
    return win;
  };
  s.select([s.library[0], s.library[2]]);
  s.control("set-rating-import").click();
  await s.pass();
  assert.equal(opened.length, 1);
  const rows = opened[0].win.document.querySelectorAll("tbody > tr");
  assert.deepEqual(
    rows.map((row) => row.children[0].textContent),
    ["One", "Three"],
  );
  assert.deepEqual(s.did.saved, []);
});

test("the colours of the notes can be given names, and get theirs back", () => {
  const s = settings();
  const field = s.control("set-color-name[hue-yellow]");
  assert.equal(field.value, "");
  assert.equal(field.placeholder, "hue-yellow");
  field.enter(" Finding ");
  assert.deepEqual(JSON.parse(s.pref("matrix.colorNames")), {
    "#ffd400": "Finding",
  });
  assert.equal(field.value, "Finding");
  field.enter("");
  assert.equal(s.pref("matrix.colorNames"), "{}");
});

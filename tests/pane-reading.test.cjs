const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes } = require("./pane-fixture.cjs");

const NOW = "2026-12-30T10:00:00Z";
const DAY = 86_400_000;
const daysAgo = (days) => new Date(Date.parse(NOW) - days * DAY).toISOString();

/** 阅读 for one or more papers. */
async function setup({ papers = [{}], show, ...options } = {}) {
  const host = itemPanes({ papers, at: NOW, ...options });
  await host.load();
  const pane = host.show("reading", host.library[0], show);
  const click = async (label) => {
    pane.button(label).click();
    await host.pass();
  };
  return {
    ...host,
    pane,
    click,
    extra: () => host.library[0].fields.extra,
    field: (name) => pane.find(`textarea.zest-info-${name}`),
    said: (name) => pane.text(`.zest-info-${name}-feedback`),
    stars: () => pane.all(".zest-info-star"),
    /** the notes are unfolded */
    open: () => !!pane.find(".zest-info-notes.open"),
    async star(n) {
      pane.all(".zest-info-star")[n - 1].click();
      await host.pass();
    },
  };
}

/* ------------------------------------------------------------------ */
/* where the paper stands                                              */

const READ = {
  pages: 6,
  seconds: [100, 0, 400, 0, 0, 25],
  days: { "2026-12-29": 525 },
};

test("heat, then status, progress and stars on one line, then what is kept", async () => {
  const s = await setup({ papers: [{ extra: "rate: 3", reading: READ }] });
  assert.deepEqual(
    s.pane.body.children.map((node) => node.className.split(" ")[0]),
    [
      "zest-info-heat",
      "zest-info-state",
      "zest-info-feedback",
      "zest-info-kept",
    ],
  );
  const [status, progress, stars] = s.pane.find(".zest-info-state").children;
  assert.match(status.className, /zest-info-status/);
  assert.equal(
    progress.textContent,
    "info-reading-value[stats-minutes[9], 3, 6]",
  );
  assert.equal(stars.children.length, 5);
  assert.equal(
    s.pane.summary,
    "status-in-progress · info-reading-value[stats-minutes[9], 3, 6]",
  );
  assert.deepEqual(s.pane.texts(".zest-info-kept .zest-info-key"), [
    "reading-question",
    "notes-finding",
  ]);
});

test("a paper nobody has read says so, without bars", async () => {
  const s = await setup();
  assert.equal(s.pane.find(".zest-info-heat"), null);
  assert.equal(
    s.pane.text(".zest-info-state .zest-info-value"),
    "info-reading-none",
  );
  assert.equal(s.pane.summary, "status-new");
});

test("each bar is a button that names its pages and opens them in the file they were read in", async () => {
  const s = await setup({ papers: [{ reading: READ, lastPage: 2 }] });
  const bars = s.pane.all(".zest-info-heat > button");
  const read = (name) =>
    bars.map((node) => node.classList.contains(`zest-heat-${name}`));
  assert.equal(bars.length, 6);
  assert.ok(bars.every((node) => node.type === "button"));
  assert.equal(
    bars[0].getAttribute("aria-label"),
    "info-heat-page[1] · stats-minutes[2]",
  );
  assert.equal(
    bars[1].getAttribute("aria-label"),
    "info-heat-page[2] · info-heat-unread",
  );
  assert.equal(
    bars[2].getAttribute("aria-label"),
    "info-heat-page[3] · stats-minutes[7] · info-heat-last",
  );
  assert.equal(bars[2].title, bars[2].getAttribute("aria-label"));
  assert.deepEqual(read("read"), [true, false, true, false, false, true]);
  assert.deepEqual(read("last"), [false, false, true, false, false, false]);
  bars[5].click();
  await s.pass();
  const [file] = s.library[0].getAttachments();
  assert.equal(s.did.opened[0][0], file);
  assert.equal(s.did.opened[0][1].location.pageIndex, 5);
});

test("a long document has bars of several pages", async () => {
  const s = await setup({
    papers: [{ reading: { pages: 200, seconds: [0, 60, 60] } }],
  });
  const bars = s.pane.all(".zest-info-heat > button");
  assert.equal(bars.length, 40);
  assert.equal(bars[0].title, "info-heat-pages[1, 5] · stats-minutes[2]");
});

test("the bars are one stop for the Tab key: the page the reader left, then the arrows", async () => {
  const s = await setup({ papers: [{ reading: READ, lastPage: 2 }] });
  const bars = s.pane.all(".zest-info-heat > button");
  const { document } = s.main;
  const stop = () =>
    bars.flatMap((node, i) => (node.tabIndex === 0 ? [i] : []));
  const press = (key) =>
    document.activeElement.dispatch("keydown", { key }).defaultPrevented;
  assert.deepEqual(stop(), [2]);
  bars[2].focus();
  for (const [key, at, taken] of [
    ["ArrowRight", 3, true],
    ["End", 5, true],
    ["ArrowRight", 5, false],
    ["ArrowLeft", 4, true],
    ["Home", 0, true],
    ["ArrowLeft", 0, false],
    ["Tab", 0, false],
  ]) {
    assert.equal(press(key), taken, key);
    assert.equal(document.activeElement, bars[at], key);
    assert.deepEqual(stop(), [at]);
  }
});

test("the status opens the picker and takes what is picked there", async () => {
  const s = await setup();
  const button = () => s.pane.find(".zest-info-status");
  assert.ok(button().classList.contains("zest-status-auto-text"));
  assert.equal(button().title, "status-auto-tip[status-new]");
  assert.equal(button().getAttribute("aria-haspopup"), "menu");
  assert.ok(button().querySelector(".zest-status-dot"));
  button().click();
  const menu = s.menu();
  assert.equal(menu.openedAt.anchor, button());
  menu.choose("status-to-read");
  await s.pass();
  assert.match(s.extra(), /^Read_Status: To Read$/m);
  assert.equal(button().textContent, "status-to-read");
  assert.equal(button().title, "status-set-tip");
  assert.equal(button().classList.contains("zest-status-auto-text"), false);
});

test("stars say which one is given; a click gives another, a click on that one takes it back", async () => {
  const s = await setup({ papers: [{ extra: "rate: 3" }] });
  const on = () =>
    s.stars().filter((node) => node.classList.contains("on")).length;
  const pressed = () =>
    s.stars().map((node) => node.getAttribute("aria-pressed") === "true");
  assert.ok(s.stars().every((node) => node.type === "button"));
  assert.deepEqual(pressed(), [false, false, true, false, false]);
  assert.deepEqual(
    s.stars().map((node) => node.getAttribute("aria-label")),
    [
      "info-rating-set[1]",
      "info-rating-set[2]",
      "info-rating-clear",
      "info-rating-set[4]",
      "info-rating-set[5]",
    ],
  );
  await s.star(5);
  assert.equal(s.extra(), "rate: 5");
  assert.equal(on(), 5);
  await s.star(5);
  assert.equal(s.extra(), "");
  assert.equal(on(), 0);
  assert.deepEqual(s.did.logged, []);
});

test("a rating that can't be saved is said, and the same star can be tried again", async () => {
  const s = await setup({ papers: [{ extra: "rate: 2" }] });
  s.library[0].saveFails = true;
  await s.star(4);
  assert.equal(s.said("rating"), "info-rating-save-failed");
  assert.equal(
    s.pane.find(".zest-info-rating-feedback").getAttribute("role"),
    "status",
  );
  assert.equal(s.stars()[1].getAttribute("aria-pressed"), "true");
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.said("rating"), "info-rating-save-failed");
  s.library[0].saveFails = false;
  await s.star(4);
  assert.equal(s.said("rating"), "");
  assert.equal(s.extra(), "rate: 4");
  assert.deepEqual(
    s.did.logged.map(([what]) => what),
    ["[info] rating save failed"],
  );
});

test("a paper that can't be changed shows everything and takes nothing", async () => {
  for (const more of [
    { papers: [{ extra: "rate: 3\nRemark: Kept", readOnly: true }] },
    {
      papers: [{ extra: "rate: 3\nRemark: Kept" }],
      show: { editable: false },
    },
  ]) {
    const s = await setup(more);
    assert.equal(s.pane.find(".zest-info-status").disabled, true);
    assert.ok(s.stars().every((node) => node.disabled));
    assert.equal(s.stars()[2].getAttribute("aria-pressed"), "true");
    assert.equal(s.field("remark").value, "Kept");
    assert.equal(s.field("remark").disabled, true);
    assert.equal(s.field("question").disabled, true);
    assert.equal(s.pane.buttons.get("zest-notes").hidden, true);
    assert.equal(s.pane.buttons.get("zest-resume").hidden, false);
  }
});

/* ------------------------------------------------------------------ */
/* the buttons in the header                                           */

test("the header offers what can be done with this paper, and nothing else", async () => {
  const s = await setup({
    papers: [{ reading: READ }, { file: false }],
  });
  const hidden = (pane = s.pane) =>
    Object.fromEntries(
      [...pane.buttons].map(([type, status]) => [type, status.hidden]),
    );
  assert.deepEqual(hidden(), {
    "zest-resume": false,
    "zest-locate": true,
    "zest-notes": false,
  });
  s.pane.action("resume");
  await s.pass();
  assert.deepEqual(s.did.opened[0], [
    s.library[0].getAttachments()[0],
    undefined,
  ]);
  s.pane.to(s.library[1]);
  assert.equal(hidden()["zest-resume"], true, "it has no file");
  const beside = s.show("reading", s.library[0], { tabType: "reader" });
  assert.equal(hidden(beside)["zest-resume"], true, "it is open already");
});

/* ------------------------------------------------------------------ */
/* one line of Extra each                                              */

test("what is typed over several lines is one line of Extra and can't start another field", async () => {
  const s = await setup({
    papers: [
      {
        extra:
          "rate: 2\r\nRemark: old note\r\nCustom_Field: leave unchanged\r\n",
      },
    ],
  });
  assert.equal(s.field("remark").value, "old note");
  s.field("remark").enter(
    "Methods: first line\r\nRating: 5\rPMID: 999999\nRead_Status: read",
  );
  await s.pass();
  const line = "Methods: first line Rating: 5 PMID: 999999 Read_Status: read";
  assert.equal(s.field("remark").value, line);
  assert.equal(
    s.extra(),
    `rate: 2\r\nRemark: ${line}\r\nCustom_Field: leave unchanged\r\n`,
  );
  assert.equal(s.did.saved.length, 1);
  assert.deepEqual(s.did.logged, []);
});

test("a long line keeps its text and its place, and isn't saved twice", async () => {
  const note =
    "KEYNOTE-671: a hazard ratio of 0.58, and a comparison: treatment versus control. "
      .repeat(6)
      .trim();
  const s = await setup({
    papers: [{ extra: "UserNote: preserve this\nRemark: original\nrate: 3" }],
  });
  s.field("remark").enter(note);
  await s.pass();
  assert.equal(s.extra(), `UserNote: preserve this\nRemark: ${note}\nrate: 3`);
  s.field("remark").leave();
  await s.pass();
  assert.equal(s.did.saved.length, 1);
});

test("the research question is a line of its own, in the words the paper already has it", async () => {
  const s = await setup({
    papers: [{ extra: "研究问题: old\nRemark: kept" }],
  });
  assert.equal(s.field("question").value, "old");
  s.field("question").enter("Does it work\nin older patients?");
  await s.pass();
  assert.equal(
    s.extra(),
    "研究问题: Does it work in older patients?\nRemark: kept",
  );
  s.field("question").enter("");
  await s.pass();
  assert.equal(s.extra(), "Remark: kept", "an emptied field leaves no line");
});

test("typing is saved when the field is left, whatever was drawn in between", async () => {
  const s = await setup({ papers: [{ extra: "Remark: saved note" }] });
  const old = s.field("remark");
  old.enter("A draft still being edited", { leave: false });
  s.refreshInfoSections(s.library[0].id);
  assert.ok(s.field("remark") !== old);
  assert.equal(s.field("remark").value, "A draft still being edited");
  await s.pass();
  assert.deepEqual(s.did.saved, []);
  // nothing more is typed, so the browser has no change to report
  s.field("remark").focus();
  s.field("remark").blur();
  await s.pass();
  assert.equal(s.extra(), "Remark: A draft still being edited");
});

test("a field that goes away with the caret in it is saved, and for its own paper", async () => {
  const s = await setup({
    papers: [{ extra: "Remark: first" }, { extra: "Remark: second" }],
  });
  s.field("remark").enter("First, changed", { leave: false });
  s.pane.to(s.library[1]);
  assert.equal(s.field("remark").value, "second");
  await s.pass();
  assert.deepEqual(
    s.library.map((item) => item.fields.extra),
    ["Remark: First, changed", "Remark: second"],
  );
  // the tab beside which it was typed is closed on the keyboard
  s.field("remark").enter("Second, changed", { leave: false });
  s.pane.close();
  await s.pass();
  assert.equal(s.library[1].fields.extra, "Remark: Second, changed");
  assert.deepEqual(s.did.logged, []);
});

test("a repaint gives the caret back to the field it was in, and only then", async () => {
  const s = await setup({ papers: [{ extra: "Remark: saved note" }] });
  const { document } = s.main;
  const field = s.field("remark");
  assert.equal(field.getAttribute("aria-label"), "notes-finding");
  field.focus();
  field.enter("The draft is still being edited.", { leave: false });
  field.setSelectionRange(4, 9, "backward");
  s.refreshInfoSections(s.library[0].id);
  const next = s.field("remark");
  assert.notEqual(next, field);
  assert.equal(document.activeElement, next);
  assert.deepEqual(
    [next.selectionStart, next.selectionEnd, next.selectionDirection],
    [4, 9, "backward"],
  );
  s.pane.find(".zest-info-status").focus();
  s.refreshInfoSections(s.library[0].id);
  assert.notEqual(document.activeElement, s.field("remark"));
});

test("a line that can't be saved keeps its text, says so, and can be tried again", async () => {
  const extra = "rate: 2\nRemark: saved note\nCustom_Field: unchanged";
  const s = await setup({ papers: [{ extra }] });
  const text = "Revised reading note: preserve this draft.";
  s.library[0].saveFails = true;
  s.field("remark").enter(text);
  await s.pass();
  const failed = () => {
    assert.equal(s.extra(), extra);
    assert.equal(s.field("remark").value, text);
    assert.equal(
      s.said("remark"),
      "line-not-saved[notes-finding] notice-retry",
    );
  };
  failed();
  assert.equal(
    s.pane.find(".zest-info-remark-feedback").getAttribute("role"),
    "status",
  );
  s.refreshInfoSections(s.library[0].id);
  failed();
  await s.click("notice-retry");
  failed();
  s.library[0].saveFails = false;
  await s.click("notice-retry");
  assert.equal(s.extra(), `rate: 2\nRemark: ${text}\nCustom_Field: unchanged`);
  assert.equal(s.said("remark"), "");
  assert.deepEqual(
    s.did.logged.map(([what]) => what),
    ["[info] remark save failed", "[info] remark save failed"],
  );
});

test("a button pressed right after typing takes that press; the save waits with its repaint", async () => {
  const s = await setup({ papers: [{ extra: "Remark: old" }] });
  const field = s.field("remark");
  field.focus();
  field.enter("new", { leave: false });
  const star = s.stars()[3];
  star.dispatch("mousedown", { button: 0 });
  field.leave();
  await s.pass(80);
  assert.equal(s.extra(), "Remark: new");
  assert.ok(star.isConnected, "still there when the button comes up");
  s.main.document.dispatch("mouseup", { button: 0 });
  star.click();
  await s.pass(10);
  assert.equal(s.extra(), "Remark: new\nrate: 4");
  assert.equal(star.isConnected, false);
  assert.equal(s.stars()[3].getAttribute("aria-pressed"), "true");
});

test("no repaint cuts off a character that is being composed", async () => {
  const s = await setup();
  const field = s.field("question");
  field.focus();
  field.dispatch("compositionstart");
  field.enter("yanjiu", { leave: false });
  s.refreshInfoSections(s.library[0].id);
  await s.pass(5000);
  assert.ok(s.field("question") === field);
  field.enter("研究", { leave: false });
  field.dispatch("compositionend");
  await s.pass(10);
  assert.ok(s.field("question") !== field);
  assert.equal(s.field("question").value, "研究");
  assert.ok(s.main.document.activeElement === s.field("question"));

  // the pane went on to another paper in the middle of a word
  s.field("question").dispatch("compositionstart");
  s.pane.to(s.library[0]);
  const { repaints } = s.pane;
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.pane.repaints, repaints + 1);
});

test("what was pressed on the keyboard keeps the keyboard", async () => {
  const s = await setup({ papers: [{}] });
  const { document } = s.main;
  s.stars()[2].focus();
  await s.star(3);
  assert.equal(s.extra(), "rate: 3");
  assert.ok(document.activeElement === s.stars()[2]);
  s.pane.action("notes");
  s.pane.button("notes-use-comparison").focus();
  await s.click("notes-use-comparison");
  assert.ok(document.activeElement === s.pane.button("notes-use-comparison"));
  // the button that folds the form goes with it: the line that is left takes over
  s.pane.button("notes-done").focus();
  s.pane.button("notes-done").click({ detail: 0 });
  await s.pass();
  assert.equal(s.open(), false);
  assert.ok(document.activeElement === s.field("remark"));
  s.pane.action("notes");
  s.pane.button("notes-done").focus();
  await s.click("notes-done");
  assert.equal(document.activeElement, document.body, "not after a click");
});

/* ------------------------------------------------------------------ */
/* 研读札记                                                             */

const setStatus = (item, status, date = NOW) => {
  item.fields.extra = `Read_Status: ${status}\nRead_Status_Date: ${date}`;
};

test("the notes unfold once, in place, when a paper has just been read", async () => {
  const s = await setup({ papers: [{}, {}] });
  const [first, second] = s.library;
  setStatus(first, "In Progress");
  s.refreshInfoSections(first.id);
  assert.equal(s.open(), false);
  setStatus(first, "Read");
  s.refreshInfoSections(first.id);
  assert.equal(s.open(), true);
  assert.equal(
    s.main.document.activeElement,
    s.main.document.body,
    "nobody asked for the caret",
  );
  // an empty form is still there after a look at another paper
  s.pane.to(second);
  assert.equal(s.open(), false);
  s.pane.to(first);
  assert.equal(s.open(), true);
  await s.click("notes-later");
  assert.equal(s.open(), false);
  s.refreshInfoSections(first.id);
  assert.equal(s.open(), false, "later means later");
  assert.deepEqual(s.did.saved, []);
  s.pane.action("notes");
  assert.equal(s.open(), true);
  assert.ok(s.main.document.activeElement === s.field("remark"));
  assert.equal(s.pane.buttons.get("zest-notes").hidden, true);
});

test("papers read long ago, noted already or not to be changed don't unfold by themselves", async () => {
  const read = (date) => `Read_Status: Read\nRead_Status_Date: ${date}`;
  for (const [paper, open] of [
    [{ extra: "Read_Status: Read" }, false],
    [{ extra: read(daysAgo(3)) }, false],
    [{ extra: read(daysAgo(0)) }, true],
    [{ extra: `${read(daysAgo(0))}\nRemark: noted` }, false],
    [{ extra: `${read(daysAgo(0))}\nResearch_Value: noted` }, false],
    [{ extra: read(daysAgo(0)), tags: ["用途/背景"] }, false],
    [{ extra: read(daysAgo(0)), readOnly: true }, false],
  ])
    assert.equal(
      (await setup({ papers: [paper] })).open(),
      open,
      JSON.stringify(paper),
    );
});

test("in the notes a field is saved when it is left, a use when it is chosen", async () => {
  const s = await setup({
    papers: [{ extra: "rate: 4\nOther: keep", tags: ["Topic", "用途/背景"] }],
  });
  const tags = () => s.library[0].getTags().map(({ tag }) => tag);
  const pressed = () =>
    s.pane
      .all(".zest-info-notes-uses > [aria-pressed='true']")
      .map((chip) => chip.textContent);
  s.pane.action("notes");
  assert.deepEqual(
    pressed(),
    ["notes-use-background"],
    "a tag written in the other language is the same use",
  );
  s.field("remark").enter("Median PFS\ndoubled");
  await s.pass();
  assert.equal(s.extra(), "rate: 4\nOther: keep\nRemark: Median PFS doubled");
  assert.equal(s.open(), true, "there is more to write");
  // left by choosing a use: both are saved, one after the other
  s.field("value").enter("Supports the endpoint we chose");
  s.pane.button("notes-use-method").click();
  assert.deepEqual(pressed(), ["notes-use-method"]);
  await s.pass();
  assert.equal(
    s.extra(),
    "rate: 4\nOther: keep\nRemark: Median PFS doubled\nResearch_Value: Supports the endpoint we chose",
  );
  assert.deepEqual(tags(), ["Topic", "Use/Method"]);
  assert.deepEqual(pressed(), ["notes-use-method"]);
  assert.equal(s.did.saved.length, 3);

  await s.click("notes-done");
  assert.equal(s.open(), false);
  assert.equal(s.did.saved.length, 3, "nothing was left to save");
  assert.equal(s.field("value").value, "Supports the endpoint we chose");
  assert.equal(
    s.pane.find(".zest-info-notes .zest-badge").textContent,
    "notes-use-method",
  );
  s.field("value").enter("");
  await s.pass();
  assert.equal(s.field("value"), null, "folded, an empty line takes no room");
  // taking the use away is a change too
  s.pane.action("notes");
  await s.click("notes-use-method");
  assert.deepEqual(tags(), ["Topic"]);
  assert.deepEqual(pressed(), []);
  assert.deepEqual(s.did.logged, []);
});

test("the way out of the notes is 以后再写 only while nothing is written", async () => {
  const s = await setup({ papers: [{}, {}] });
  const way = () =>
    s.pane.find(".zest-info-notes-actions > button").textContent;
  s.pane.action("notes");
  assert.equal(way(), "notes-later");
  s.field("remark").enter("One", { leave: false });
  assert.equal(way(), "notes-done");
  s.field("remark").enter(" ", { leave: false });
  assert.equal(way(), "notes-later");
  await s.click("notes-use-unused");
  assert.equal(way(), "notes-done", "to have no use for it is a note as well");
  // moved on without a word: what is written is there to be read
  s.pane.to(s.library[1]);
  s.pane.to(s.library[0]);
  assert.equal(s.open(), false);
});

test("notes that can't be saved stay open with their text; the paper stays as it was", async () => {
  const s = await setup({
    papers: [{ extra: "rate: 4", tags: ["用途/背景"] }],
  });
  s.library[0].saveFails = true;
  s.pane.action("notes");
  s.field("remark").enter("Keep me");
  await s.click("notes-use-counterpoint");
  assert.match(
    s.pane.text(".zest-info-notes"),
    /line-not-saved\[notes-finding\].*notes-use-not-saved/,
  );
  const [first, , , fourth] = s.pane.all(".zest-info-notes-uses > button");
  assert.deepEqual(
    [first, fourth].map((chip) => chip.getAttribute("aria-pressed")),
    ["true", "false"],
  );
  await s.click("notes-done");
  assert.equal(s.open(), true);
  assert.equal(s.field("remark").value, "Keep me");
  assert.equal(s.extra(), "rate: 4");
  assert.deepEqual(s.library[0].getTags(), [{ tag: "用途/背景" }]);
  s.library[0].saveFails = false;
  await s.click("notes-done");
  assert.equal(s.open(), false);
  assert.equal(s.extra(), "rate: 4\nRemark: Keep me");
});

test("a line that was being typed goes into the form instead of getting lost", async () => {
  const s = await setup({ papers: [{ extra: "Remark: saved" }] });
  s.field("remark").enter("typed, not left yet", { leave: false });
  s.pane.action("notes");
  assert.equal(s.open(), true);
  assert.equal(s.field("remark").value, "typed, not left yet");
});

test("the menu's 写札记 opens a pane that is shut and puts the caret into the notes of that paper", async () => {
  const s = await setup({ papers: [{}, {}] });
  const { openNotesFor } = s.harness.load("src/panes/notesForm.ts");
  const { itemPane } = s.main.ZoteroPane;
  itemPane.collapsed = true;
  // the pane still shows the paper from before
  openNotesFor(s.main, s.library[1]);
  assert.equal(itemPane.collapsed, false);
  assert.deepEqual(itemPane.shown, ["zest-reading"]);
  assert.equal(s.open(), false);
  s.pane.to(s.library[1]);
  assert.equal(s.open(), true);
  assert.ok(s.main.document.activeElement === s.field("remark"));
  s.pane.to(s.library[0]);
  s.pane.to(s.library[1]);
  assert.ok(
    s.main.document.activeElement !== s.field("remark"),
    "asked for once",
  );
});

test("the use of a paper narrows the list to that use, but not from beside an open PDF", async () => {
  const s = await setup({
    papers: [{ tags: ["用途/方法"] }, { tags: ["Use/Method"] }, {}],
  });
  const label = (pane) => pane.find(".zest-info-notes .zest-badge");
  const listed = () => s.main.ZoteroPane.itemsView.getSortedItems().length;
  assert.equal(label(s.pane).textContent, "notes-use-method");
  assert.ok(label(s.pane).classList.contains("zest-hue-blue"));
  assert.equal(listed(), 3);
  label(s.pane).click();
  await s.pass(500);
  assert.equal(listed(), 2, "whichever language it was written in");
  label(s.pane).click();
  await s.pass(500);
  assert.equal(listed(), 3);
  const beside = s.show("reading", s.library[0], { tabType: "reader" });
  assert.equal(label(beside).localName, "span");
});

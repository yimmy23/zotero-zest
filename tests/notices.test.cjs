const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const KINDS = ["filter", "busy", "done", "info", "error"];

/** Everything that can say something, over a main window with an item list. */
function setup() {
  const time = clock();
  /** Zotero's own small window in the corner, as ztoolkit makes it */
  const small = [];
  class ProgressWindow {
    constructor(title, options) {
      Object.assign(this, { title, options, lines: [], closed: false });
      this.win = { close: () => (this.closed = true) };
      small.push(this);
    }
    createLine(line) {
      this.lines.push(line);
      return this;
    }
    changeLine(line) {
      this.lines.push(line);
    }
    show() {
      this.shown = true;
    }
    startCloseTimer(ms) {
      this.closesIn = ms;
    }
    close() {
      this.win.close();
    }
  }
  const host = zoteroHost({
    time,
    papers: [{}],
    globals: { ztoolkit: { log() {}, ProgressWindow } },
  });
  const harness = createHarness(host.options);
  const { document } = host.main;
  return {
    ...host,
    ...harness.load("src/ui/notices.ts"),
    ...harness.load("src/ui/say.ts"),
    harness,
    small,
    time,
    pass: time.pass,
    document,
    lines: () => document.querySelectorAll(".zest-notice"),
    /** a window of ours with one page in it */
    ownWindow() {
      const win = windowFixture({ time });
      const page = win.document.createElement("section");
      const node = win.document.createElement("div");
      page.append(node);
      win.document.body.append(page);
      const stack = new (harness.load("src/ui/notices.ts").NoticeStack)(node);
      const said = () =>
        win.document
          .querySelectorAll(".zest-notice-text")
          .map((line) => line.textContent);
      return { win, page, stack, said };
    },
  };
}

/* ------------------------------------------------------------------ */
/* the lines themselves                                                */

test("each kind of line is told apart, and no part of a line passes for a kind", () => {
  const t = setup();
  for (const kind of KINDS)
    t.showNotice(t.main, kind, {
      kind,
      text: `${kind} text`,
      strong: "text",
      progress: 0.5,
      action: { label: "Do it", icon: "undo", run() {} },
    });
  for (const kind of KINDS) {
    const [line, ...more] = t.document.querySelectorAll(`.zest-notice-${kind}`);
    assert.equal(more.length, 0, `one element is a "${kind}" line`);
    assert.ok(line.classList.contains("zest-notice"));
    // its own, the button's, and a cross where it would otherwise stay
    assert.equal(
      line.querySelectorAll(".zest-icon").length,
      kind === "error" ? 3 : 2,
    );
    const text = line.querySelector(".zest-notice-text");
    assert.equal(text.textContent, `${kind} text`);
    assert.equal(text.title, `${kind} text`, "what is cut can be read");
    assert.equal(text.querySelector("strong").textContent, "text");
    // read out at once only when something went wrong
    assert.equal(
      text.getAttribute("role"),
      kind === "error" ? "alert" : "status",
    );
  }
});

test("a line replaces the one of the same name in its place", () => {
  const t = setup();
  const say = (name, text) =>
    t.showNotice(t.main, name, { kind: "info", text });
  say("a", "first");
  say("b", "second");
  say("a", "first, later");
  assert.deepEqual(t.notices(), ["first, later", "second"]);
  t.hideNotice(t.main, "a");
  t.hideNotice(t.main, "not there");
  assert.deepEqual(t.notices(), ["second"]);
  const stack = t.document.querySelector(".zest-notices");
  assert.equal(stack.hidden, false);
  t.hideNotice(t.main, "b");
  assert.equal(stack.hidden, true, "an empty stack takes no room");
});

test("a line leaves by itself only if it was given a time, counted from the last word", async () => {
  const t = setup();
  t.showNotice(t.main, "stays", { kind: "filter", text: "stays" });
  t.showNotice(t.main, "goes", { kind: "done", text: "goes", timeout: 4000 });
  await t.pass(3000);
  t.showNotice(t.main, "goes", { kind: "done", text: "again", timeout: 4000 });
  await t.pass(3000);
  assert.deepEqual(t.notices(), ["stays", "again"]);
  await t.pass(1500);
  assert.deepEqual(t.notices(), ["stays"]);
  // one without a time isn't taken away by the timer of the one before it
  t.showNotice(t.main, "goes", { kind: "done", text: "soon", timeout: 1000 });
  t.showNotice(t.main, "goes", { kind: "error", text: "failed" });
  await t.pass(60_000);
  assert.deepEqual(t.notices(), ["stays", "failed"]);
});

test("a bar never leaves its track", () => {
  const t = setup();
  for (const [progress, percent] of [
    [-1, "0"],
    [0, "0"],
    [1 / 3, "33"],
    [7, "100"],
  ]) {
    t.showNotice(t.main, "bar", { kind: "busy", text: "…", progress });
    const track = t.document.querySelector(".zest-notice-track");
    assert.equal(track.getAttribute("aria-valuenow"), percent);
    assert.equal(
      t.document.querySelector(".zest-notice-fill").style.width,
      `${percent}%`,
    );
  }
  t.showNotice(t.main, "bar", { kind: "info", text: "no bar" });
  assert.equal(t.document.querySelector(".zest-notice-track"), null);
});

test("the keyboard isn't lost with the button it was on", () => {
  const t = setup();
  let listed = 0;
  t.main.ZoteroPane.itemsView.focus = () => listed++;
  const action = { label: "Undo", run: () => t.hideNotice(t.main, "a") };
  const button = () => t.document.querySelector(".zest-notice-action");
  t.showNotice(t.main, "a", { kind: "done", text: "one", action });
  button().focus();
  // the text changes while the button has the keyboard
  t.showNotice(t.main, "a", { kind: "done", text: "two", action });
  assert.equal(t.document.activeElement, button());
  button().click();
  assert.deepEqual(t.notices(), []);
  assert.equal(listed, 1, "back to the list it stood above");
  // with the mouse nothing had the keyboard, and nothing takes it
  t.showNotice(t.main, "a", { kind: "done", text: "one", action });
  button().click();
  assert.equal(listed, 1);
});

test("what went wrong can be sent away; a line that leaves by itself has no cross", () => {
  const t = setup();
  let listed = 0;
  t.main.ZoteroPane.itemsView.focus = () => listed++;
  const cross = () => t.document.querySelector(".zest-notice-close");
  for (const kind of KINDS) {
    t.showNotice(t.main, "a", { kind, text: kind, timeout: 4000 });
    assert.equal(cross(), null, kind);
  }
  for (const kind of ["filter", "busy"]) {
    t.showNotice(t.main, "a", { kind, text: kind });
    assert.equal(cross(), null, kind);
  }
  t.showNotice(t.main, "a", { kind: "error", text: "failed" });
  assert.equal(cross().getAttribute("aria-label"), "notice-close");
  cross().focus();
  cross().click();
  assert.deepEqual(t.notices(), []);
  assert.equal(listed, 1, "the keyboard goes back to the list");
});

test("a button that fails says so in the log and leaves the line alone", () => {
  const t = setup();
  t.showNotice(t.main, "a", {
    kind: "error",
    text: "one",
    action: {
      label: "Try again",
      run() {
        throw new Error("no");
      },
    },
  });
  t.document.querySelector(".zest-notice-action").click();
  assert.deepEqual(t.notices(), ["one"]);
});

test("lines go with their list, and what another copy left there is replaced", () => {
  const t = setup();
  const old = t.document.createElement("div");
  old.id = "zest-notices";
  t.document.getElementById("zotero-items-pane").before(old);
  t.showNotice(t.main, "a", { kind: "done", text: "one", timeout: 100 });
  assert.equal(old.isConnected, false);
  assert.equal(t.document.querySelectorAll("#zest-notices").length, 1);
  t.removeAllNotices();
  assert.equal(t.document.getElementById("zest-notices"), null);
  assert.equal(t.time.waiting.size, 0);
});

/* ------------------------------------------------------------------ */
/* where they appear                                                   */

test("a task keeps its place above the list when the reader opens a PDF", () => {
  const t = setup();
  const line = t.noticeLine("task");
  line.show({ kind: "busy", text: "1 of 3" });
  t.main.Zotero_Tabs.selectedType = "reader";
  line.show({ kind: "done", text: "3 of 3" });
  assert.deepEqual(t.notices(), ["3 of 3"]);
  assert.equal(t.small.length, 0);
  line.hide();
  assert.deepEqual(t.notices(), []);
});

test("with a PDF in front Zotero's small window says it, in one window to the end", () => {
  const t = setup();
  t.main.Zotero_Tabs.selectedType = "reader";
  const line = t.noticeLine("task");
  let stopped = 0;
  line.show({
    kind: "busy",
    text: "1 of 3",
    progress: 1 / 3,
    action: { label: "Stop", run: () => stopped++ },
  });
  const [window] = t.small;
  assert.equal(t.small.length, 1);
  assert.equal(window.shown, true);
  assert.equal(window.closesIn, undefined, "it stays while the task runs");
  assert.equal(Math.round(window.lines[0].progress), 33);
  // the reader comes back to the list: still the same window
  t.main.Zotero_Tabs.selectedType = "library";
  const undo = { label: "Undo", run: () => stopped++ };
  line.show({ kind: "done", text: "3 of 3", timeout: 4000, action: undo });
  assert.equal(t.small.length, 1);
  assert.equal(window.lines.at(-1).text, "3 of 3");
  assert.equal(window.lines.at(-1).type, "success");
  assert.equal(window.closesIn, 4000);
  assert.deepEqual(t.notices(), []);
  // a click on a finished one only closes it, and takes nothing back
  window.win.close();
  assert.equal(stopped, 0);

  t.main.Zotero_Tabs.selectedType = "reader";
  t.say("next", {
    kind: "busy",
    text: "…",
    action: { label: "Stop", run: () => stopped++ },
  });
  t.small[1].win.close();
  t.small[1].win.close();
  assert.equal(stopped, 1, "a click on a running one stops the task, once");
});

test("what is started on a page of ours is said there, and in the library once it is closed", () => {
  const t = setup();
  const own = t.ownWindow();
  t.setNoticePage(own.win, own.stack);
  t.Services.focus.activeWindow = own.win;
  assert.equal(t.pageInFront(), true);
  t.say("a", { kind: "info", text: "without a window" });
  t.say("b", { kind: "info", text: "from there" }, own.win);
  assert.deepEqual(own.said(), ["without a window", "from there"]);

  // a page behind another one has nobody to tell
  own.page.hidden = true;
  assert.equal(t.pageInFront(), false);
  t.say("c", { kind: "info", text: "behind" });
  assert.equal(own.said().length, 2);
  assert.deepEqual(t.notices(), ["behind"]);
  own.page.hidden = false;

  const task = t.noticeLine("task", own.win);
  task.show({ kind: "busy", text: "1 of 2" });
  assert.equal(own.said().at(-1), "1 of 2");
  own.stack.dispose();
  t.setNoticePage(own.win, undefined);
  own.win.close();
  t.Services.focus.activeWindow = t.main;
  task.show({ kind: "done", text: "2 of 2" });
  assert.deepEqual(t.notices(), ["behind", "2 of 2"]);
});

test("after the plugin has gone nothing is said", () => {
  const t = setup();
  const line = t.noticeLine("task");
  t.options.globals.addon.data.alive = false;
  line.show({ kind: "done", text: "too late" });
  assert.deepEqual(t.notices(), []);
  assert.equal(t.small.length, 0);
});

test("a task counts what it has done; one step has nothing to count", () => {
  const t = setup();
  const { progressNotice } = t;
  assert.equal(
    progressNotice("Updating", 3, 12).text,
    "batch-progress[Updating, 3, 12]",
  );
  assert.equal(progressNotice("Updating", 3, 12).progress, 0.25);
  assert.equal(progressNotice("Updating", 0, 1).text, "Updating");
  assert.equal(progressNotice("Updating", 0, 0).progress, 0);
});

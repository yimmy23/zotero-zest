const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes } = require("./pane-fixture.cjs");

/* What holds for one section of the item pane holds for all of them. */

test("in every section, content that comes late moves nothing below it, for as long as it is there", () => {
  const app = itemPanes({ papers: [{ marks: [{ text: "one" }] }] });
  const watchers = new Map();
  const win = app.main;
  win.ResizeObserver = class {
    constructor(run) {
      this.run = run;
    }
    observe(node) {
      const all = watchers.get(node) ?? new Set();
      watchers.set(node, all.add(this));
    }
    disconnect() {
      for (const all of watchers.values()) all.delete(this);
    }
  };
  win.requestAnimationFrame ??= () => 0;
  win.cancelAnimationFrame ??= () => {};
  const names = app.names();
  assert.ok(names.length >= 3, names.join());
  for (const name of names) {
    const pane = app.show(name);
    const section = pane.body.parentElement;
    const scroller = section.parentElement;
    let height = 100;
    Object.assign(scroller, {
      clientHeight: 700,
      scrollHeight: 5000,
      scrollTop: 550,
      getBoundingClientRect: () => ({ top: 0, bottom: 700, height: 700 }),
      scrollBy: ({ top }) => (scroller.scrollTop += top),
    });
    section.getBoundingClientRect = () => ({
      top: 500 - scroller.scrollTop,
      bottom: 500 + height - scroller.scrollTop,
      height,
    });
    const grow = (to) => {
      height = to;
      for (const { run } of [...(watchers.get(section) ?? [])]) run();
    };
    grow(100);
    grow(900);
    assert.equal(scroller.scrollTop, 550 + 800, `what is below ${name} stays`);
    pane.close();
    grow(1500);
    assert.equal(scroller.scrollTop, 550 + 800, `${name} is gone`);
  }
});

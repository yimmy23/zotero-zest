const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes } = require("./pane-fixture.cjs");

/* What holds for one section of the item pane holds for all of them. */

const PAPER = {
  title: "A paper",
  author: ["Smith, Ann", "Lee, Bo"],
  venue: "Nature",
  issn: "0028-0836",
  doi: "10.1000/a",
  abstract: "An abstract.",
  tags: ["#Method"],
  extra: "rate: 3\nremark: hm",
  marks: [{ text: "one" }],
  reading: { pages: 10, seconds: [60] },
};

/** As the plugin registers them, which is all of them. */
function registered(app) {
  const { features } = app.harness.load("src/features.ts");
  const feature = features.find(({ id }) => id === "item pane");
  feature.registered();
  feature.start();
  return app;
}

test("in every section, content that comes late moves nothing below it, for as long as it is there", () => {
  const app = itemPanes({ papers: [PAPER] });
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
  const names = registered(app).names();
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

test("every setting that a section reads draws it again", () => {
  const app = registered(itemPanes({ papers: [PAPER] }));
  const watched = new Set(
    [...app.prefObservers.values()].map(({ name }) => name),
  );
  const { Prefs } = app.Zotero;
  const { get } = Prefs;
  const asked = new Set();
  Prefs.get = (name, global) => {
    if (global) asked.add(name);
    return get(name, global);
  };
  app.cache.set("rank", "issn:0028-0836", {
    key: "issn:0028-0836",
    lookupVersion: 99,
    name: "Nature",
    issns: ["0028-0836"],
    values: [{ field: "sci", value: "Q1", source: "easyscholar" }],
    updated: Date.now(),
  });
  /** nothing in the pane is another for them */
  const QUIET = [
    // only tells an older colour from the one that is the accent
    "ui.accent",
    // what a branch of tags got is written down for the next time
    "tags.hues",
    // when a journal is looked up again, not what is known about it
    "rank.ttlDays",
  ];
  for (const name of app.names()) app.show(name);
  assert.ok(asked.size >= 10);
  assert.deepEqual(
    [...asked].filter(
      (name) =>
        !watched.has(name) && !QUIET.some((one) => name.endsWith(`.${one}`)),
    ),
    [],
    "read while drawing and watched by nobody: see PANE_PREFS in features.ts",
  );
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");
const { clock } = require("./zotero-fixture.cjs");

/* Snow and a snowman in winter (src/kit/snow.ts), in both plugins at once. */

const [ZEST, REFS] = [
  "extensions.zotero.zest.snow",
  "extensions.zotero.refs.snow",
];

function setup(at = "2027-01-01T12:00:00", saved = {}) {
  const time = clock(at);
  const prefs = new Map([[ZEST, true], [REFS, true], ...Object.entries(saved)]);
  const observers = new Map();
  let serial = 0;
  let tabs = [];
  const Zotero = {
    Prefs: {
      get: (name) => prefs.get(name),
      set(name, value) {
        if (prefs.get(name) === value) return;
        prefs.set(name, value);
        for (const one of [...observers.values()])
          if (one[0] === name) one[1]();
      },
      registerObserver(name, run) {
        observers.set(++serial, [name, run]);
        return serial;
      },
      unregisterObserver: (id) => observers.delete(id),
    },
    Notifier: {
      registerObserver(one) {
        tabs.push(one);
        return one;
      },
      unregisterObserver(one) {
        tabs = tabs.filter((each) => each !== one);
      },
    },
  };
  const win = windowFixture({ time });
  win.Zotero_Tabs = { selectedType: "library" };
  const menus = [];
  /** each plugin has a copy of its own */
  const plugin = (name) => {
    const { winter } = createHarness({
      globals: { Zotero, Date: time.Date },
    }).load("src/kit/snow.ts");
    const feature = winter({
      wish: () => `wish of ${name}`,
      menu: (_win, _event, off) => menus.push(off),
    });
    const end = feature.start();
    const leave = feature.window(win);
    return () => {
      leave();
      end();
    };
  };
  return {
    time,
    prefs,
    say: Zotero.Prefs.set,
    menus,
    observers,
    plugin,
    tab(type) {
      win.Zotero_Tabs.selectedType = type;
      for (const { notify } of tabs) notify("select", "tab", [], {});
    },
    tabs: () => tabs,
    shown: () => win.document.querySelectorAll("#kit-winter"),
  };
}

test("it comes to a window in winter, and only then", async () => {
  for (const [day, there] of [
    ["2026-12-19", 0],
    ["2026-12-20", 1],
    ["2027-01-31", 1],
    ["2027-02-01", 0],
    ["2027-07-01", 0],
  ]) {
    const app = setup(`${day}T12:00:00`);
    app.plugin("Zest");
    assert.equal(app.shown().length, 0, "a window that opens is left alone");
    await app.time.pass(3000);
    assert.equal(app.shown().length, there, day);
  }
});

test("two plugins bring one snowman, and leave nothing behind", async () => {
  const app = setup();
  const ends = [app.plugin("Zest"), app.plugin("Refs")];
  await app.time.pass(3000);
  assert.equal(app.shown().length, 1);
  assert.equal(app.shown()[0].querySelector("button").title, "wish of Zest");
  for (const end of ends) end();
  assert.equal(app.shown().length, 0);
  assert.equal(app.observers.size, 0);
  assert.equal(app.tabs().length, 0);
});

test("one switch speaks for both plugins, and so does the snowman's menu", async () => {
  const app = setup();
  app.plugin("Zest");
  app.plugin("Refs");
  await app.time.pass(3000);
  app.shown()[0].querySelector("button").dispatch("contextmenu");
  app.menus[0]();
  assert.deepEqual([app.prefs.get(ZEST), app.prefs.get(REFS)], [false, false]);
  assert.equal(app.shown().length, 0);
  app.say(REFS, true);
  assert.equal(app.prefs.get(ZEST), true);
  await app.time.pass(100);
  assert.equal(app.shown().length, 1);
});

test("one that is installed later keeps to what was said before", async () => {
  const app = setup(undefined, { [ZEST]: false });
  app.plugin("Refs");
  await app.time.pass(3000);
  assert.equal(app.prefs.get(REFS), false);
  assert.equal(app.shown().length, 0);
});

test("while something is read it is out of sight", async () => {
  const app = setup();
  app.plugin("Zest");
  await app.time.pass(3000);
  for (const [type, hidden] of [
    ["reader", true],
    ["reader-unloaded", true],
    ["note", true],
    ["library", false],
  ]) {
    app.tab(type);
    assert.equal(app.shown()[0].hidden, hidden, type);
  }
});

test("the pointer sweeps the snow aside, and the rest stays", () => {
  const { Bank } = createHarness({}).load("src/kit/snow.ts");
  const bank = new Bank(1000);
  const lying = () => bank.heights.filter((height) => height > 1).length;
  assert.equal(bank.sweep(0, 1000), false, "nothing there yet");
  for (let i = 0; i < 60; i++) bank.grow(1 / 50);
  const all = bank.heights.length;
  assert.equal(lying(), all);
  const high = Math.max(...bank.heights);
  assert.ok(high < 16, "less than a line of the list");
  const edge = bank.heights[190];
  assert.equal(bank.sweep(200, 300), true);
  assert.equal(bank.heights[50], 0);
  assert.equal(bank.heights[190], edge);
  assert.ok(Math.max(...bank.heights) > high, "a heap before the broom");
  bank.sweep(0, 1000);
  assert.equal(lying(), 0);
  bank.grow(1);
  assert.equal(lying(), all, "the next snowfall covers it again");
});

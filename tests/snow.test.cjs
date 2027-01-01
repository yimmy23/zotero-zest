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

const CAME = "extensions.zotero.kit.winterCame";

/**
 * Zotero from one start to the next: `restart` keeps what Gecko would have
 * saved, which is never a value that is the default.
 */
function setup(at = "2027-01-01T12:00:00", user = {}) {
  const time = clock(at);
  const saved = new Map(Object.entries(user));
  const defaults = new Map();
  const observers = new Map();
  let serial = 0;
  let tabs = [];
  const value = (name) => saved.get(name) ?? defaults.get(name);
  const tell = (name) => {
    for (const one of [...observers.values()]) if (one[0] === name) one[1]();
  };
  const Zotero = {
    Prefs: {
      get: value,
      set(name, next) {
        const before = value(name);
        if (next === defaults.get(name)) saved.delete(name);
        else saved.set(name, next);
        if (before !== next) tell(name);
      },
      prefHasUserValue: (name) => saved.has(name),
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
  const open = () => {
    const win = windowFixture({ time });
    win.Zotero_Tabs = { selectedType: "library" };
    return win;
  };
  const win = open();
  const menus = [];
  /** Zotero reads the defaults of a plugin right before it starts it. */
  const arrive = (pref) => {
    defaults.set(pref, true);
    tell(pref);
  };
  /** each plugin has a copy of its own */
  const feature = (name) => {
    arrive(name === "Zest" ? ZEST : REFS);
    const { winter } = createHarness({
      globals: { Zotero, Date: time.Date },
    }).load("src/kit/snow.ts");
    return winter({
      wish: () => `wish of ${name}`,
      hint: () => `hint of ${name}`,
      menu: (_win, _event, off) => menus.push(off),
    });
  };
  const plugin = (name) => {
    const one = feature(name);
    const end = one.start();
    const leave = one.window(win);
    return Object.assign(
      () => {
        leave();
        end();
      },
      { window: (more) => one.window(more) },
    );
  };
  /** what 2.0.0 and 2.0.1 do with the switch, and with the window */
  const older = (name) => {
    arrive(name === "Zest" ? ZEST : REFS);
    const wanted = () => [ZEST, REFS].every((pref) => value(pref) !== false);
    const say = (on) => {
      for (const pref of [ZEST, REFS])
        if (value(pref) !== on) Zotero.Prefs.set(pref, on);
    };
    let mine;
    const arrange = (wait) => {
      if (!wanted()) {
        mine?.remove();
        mine = undefined;
      } else if (!mine)
        win.setTimeout(() => {
          if (!wanted() || win.document.getElementById("kit-winter")) return;
          mine = win.document.createElement("div");
          mine.id = "kit-winter";
          mine.className = "older";
          win.document.documentElement.append(mine);
        }, wait);
    };
    if (!wanted()) say(false);
    for (const pref of [ZEST, REFS])
      Zotero.Prefs.registerObserver(pref, () => {
        say(value(pref) !== false);
        arrange(0);
      });
    arrange(2000);
  };
  return {
    time,
    win,
    open,
    say: Zotero.Prefs.set,
    /** what the settings of both show */
    switches: () => [value(ZEST), value(REFS)].map((on) => on !== false),
    came: () => value(CAME) === true,
    menus,
    observers,
    feature,
    plugin,
    older,
    restart: (day = at) => setup(day, Object.fromEntries(saved)),
    tab(type) {
      win.Zotero_Tabs.selectedType = type;
      for (const { notify } of tabs) notify("select", "tab", [], {});
    },
    see(seen) {
      win.document.hidden = !seen;
      win.document.dispatch("visibilitychange");
    },
    tabs: () => tabs,
    shown: (where = win) => where.document.querySelectorAll("#kit-winter"),
    button: () => win.document.querySelector("#kit-winter button"),
    hint: () => win.document.querySelector("#kit-winter-hint"),
  };
}

const ON = { [CAME]: true };

test("switched on, it comes to a window in winter, and only then", async () => {
  for (const [day, there] of [
    ["2026-12-19", 0],
    ["2026-12-20", 1],
    ["2027-01-31", 1],
    ["2027-02-01", 0],
    ["2027-07-01", 0],
  ]) {
    const app = setup(`${day}T12:00:00`, ON);
    app.plugin("Zest");
    await app.time.pass(1900);
    assert.equal(app.shown().length, 0, "a window that opens is left alone");
    await app.time.pass(1100);
    assert.equal(app.shown().length, there, day);
    assert.deepEqual(app.switches(), [true, true]);
  }
});

test("it comes by itself once, and never again", async () => {
  for (const names of [["Zest"], ["Zest", "Refs"], ["Refs", "Zest"]]) {
    let app = setup();
    for (const name of names) app.plugin(name);
    await app.time.pass(3000);
    assert.equal(app.shown().length, 1);
    assert.equal(app.button().title, `wish of ${names[0]}`);
    assert.deepEqual(app.switches(), [false, false], "off from now on");

    // also in the window that is opened next, and while tabs change
    app.tab("reader");
    app.tab("library");
    assert.equal(app.shown()[0].hidden, false);

    for (const day of ["2027-01-02", "2027-12-24"]) {
      app = app.restart(`${day}T12:00:00`);
      // the other plugin may come only now, and before or after this one
      for (const name of [...names].reverse()) app.plugin(name);
      app.plugin(names[0] === "Zest" ? "Refs" : "Zest");
      await app.time.pass(3000);
      assert.equal(app.shown().length, 0, `${names} ${day}`);
      assert.deepEqual(app.switches(), [false, false]);
    }
  }
});

test("its first visit is to every window, and ends after a day", async () => {
  const app = setup();
  const zest = app.plugin("Zest");
  await app.time.pass(3000);
  const more = app.open();
  zest.window(more);
  await app.time.pass(3000);
  assert.equal(app.shown(more).length, 1);
  await app.time.pass(86_400_000);
  app.tab("library");
  assert.equal(app.shown().length, 0);
});

test("a window that is there before the plugin has started waits for it", async () => {
  const app = setup();
  const feature = app.feature("Zest");
  feature.window(app.win);
  await app.time.pass(5000);
  assert.equal(app.shown().length, 0);
  assert.equal(app.came(), false);
  feature.start();
  await app.time.pass(100);
  assert.equal(app.hint().textContent, "hint of Zest");
  await app.time.pass(5000);
  app.tab("library");
  assert.equal(app.shown().length, 1);
});

test("a click on him or on what he says brings snow and fireworks", () => {
  for (const part of ["button", "span"]) {
    const win = windowFixture({ time: clock("2027-01-01T12:00:00") });
    Object.assign(win, { setInterval: () => 1, clearInterval() {} });
    const { createElement, createElementNS } = win.document;
    const moving = (node) =>
      Object.assign(node, {
        animate: () => ({
          cancel() {
            this.oncancel?.();
          },
        }),
      });
    win.document.createElement = (...of) =>
      moving(createElement.apply(win.document, of));
    win.document.createElementNS = (...of) =>
      moving(createElementNS.apply(win.document, of));
    const fired = [];
    const { bringWinter } = createHarness({
      globals: { Zotero: { Prefs: { get: () => undefined } } },
      mocks: {
        "src/kit/fireworks.ts": {
          fireworks: (...given) => {
            fired.push(given);
            return () => {};
          },
        },
      },
    }).load("src/kit/snow.ts");
    const winter = bringWinter(win, { wish: "wish", hint: "hint" });
    const root = win.document.getElementById("kit-winter");
    const flakes = () => root.querySelectorAll("i").length;
    assert.ok(flakes() > 50);
    winter.show(false);
    winter.show(true);
    assert.equal(flakes(), 0);
    assert.equal(fired.length, 0);
    root.querySelector(part).dispatch("click");
    assert.ok(flakes() > 50, part);
    assert.equal(fired.length, 1, part);
    winter.end();
  }
});

test("the first visit is kept until there is somebody to see it", async () => {
  // not in summer
  let app = setup("2027-07-01T12:00:00");
  app.plugin("Zest");
  await app.time.pass(3000);
  assert.equal(app.came(), false);
  // not behind a paper, nor in a window that is out of sight
  app = app.restart("2027-12-24T12:00:00");
  app.win.Zotero_Tabs.selectedType = "reader";
  app.win.document.hidden = true;
  const end = app.plugin("Zest");
  await app.time.pass(3000);
  app.tab("library");
  await app.time.pass(100);
  app.tab("reader");
  app.see(true);
  await app.time.pass(100);
  assert.equal(app.came(), false);
  assert.equal(app.shown().length, 0);
  // not in a window that is closed at once
  end();
  app = app.restart();
  app.plugin("Zest")();
  await app.time.pass(3000);
  assert.equal(app.came(), false);
  app = app.restart();
  app.plugin("Zest");
  await app.time.pass(3000);
  assert.equal(app.came(), true);
  assert.equal(app.shown().length, 1);
});

test("loaded again after the first visit, it does not come back", async () => {
  const app = setup();
  app.plugin("Zest")();
  const end = app.plugin("Zest");
  await app.time.pass(3000);
  assert.equal(app.shown().length, 1);
  end();
  app.plugin("Zest");
  await app.time.pass(3000);
  assert.equal(app.shown().length, 0);
});

test("switched on it stays on, whoever was told and whenever", async () => {
  for (const pref of [ZEST, REFS])
    for (const during of [true, false]) {
      let app = setup();
      app.plugin("Zest");
      app.plugin("Refs");
      await app.time.pass(3000);
      if (!during) {
        app = app.restart();
        app.plugin("Refs");
        app.plugin("Zest");
        await app.time.pass(3000);
      }
      app.say(pref, true);
      await app.time.pass(100);
      assert.equal(app.shown().length, 1);
      assert.deepEqual(app.switches(), [true, true]);
      app = app.restart("2028-01-05T12:00:00");
      app.plugin("Zest");
      app.plugin("Refs");
      await app.time.pass(3000);
      assert.equal(app.shown().length, 1);
      assert.deepEqual(app.switches(), [true, true]);
      app.say(pref, false);
      assert.equal(app.shown().length, 0);
      app = app.restart();
      app.plugin("Zest");
      app.plugin("Refs");
      await app.time.pass(3000);
      assert.equal(app.shown().length, 0);
    }
});

test("who had switched it off in 2.0.0 is left alone", async () => {
  for (const pref of [ZEST, REFS]) {
    const app = setup(undefined, { [pref]: false });
    app.plugin("Zest");
    app.plugin("Refs");
    await app.time.pass(3000);
    assert.equal(app.shown().length, 0);
    assert.deepEqual(app.switches(), [false, false]);
  }
});

test("beside a 2.0.0 that is not updated yet it comes once too", async () => {
  for (const first of ["older", "newer"]) {
    let app = setup();
    if (first === "older") app.older("Refs");
    app.plugin("Zest");
    if (first === "newer") app.older("Refs");
    await app.time.pass(3000);
    assert.equal(app.shown().length, 1, first);
    assert.ok(app.button(), "the new one, which asks for a click");
    for (let i = 0; i < 2; i++) {
      app = app.restart();
      app.older("Refs");
      app.plugin("Zest");
      await app.time.pass(3000);
      assert.equal(app.shown().length, 0);
    }
    app = app.restart();
    app.plugin("Refs");
    app.plugin("Zest");
    await app.time.pass(3000);
    assert.equal(app.shown().length, 0, "nor when that one is updated");
  }
});

test("two plugins bring one snowman, and leave nothing behind", async () => {
  const app = setup(undefined, ON);
  const ends = [app.plugin("Zest"), app.plugin("Refs")];
  await app.time.pass(3000);
  assert.equal(app.shown().length, 1);
  for (const end of ends) end();
  assert.equal(app.shown().length, 0);
  assert.equal(app.observers.size, 0);
  assert.equal(app.tabs().length, 0);
});

test("his menu sends him away for good, also on the first visit", async () => {
  for (const user of [{}, ON]) {
    let app = setup(undefined, user);
    app.plugin("Zest");
    app.plugin("Refs");
    await app.time.pass(3000);
    app.hint().dispatch("contextmenu");
    app.menus[0]();
    await app.time.pass(3000);
    assert.equal(app.shown().length, 0);
    assert.deepEqual(app.switches(), [false, false]);
    app = app.restart();
    app.plugin("Zest");
    await app.time.pass(3000);
    assert.equal(app.shown().length, 0);
  }
});

test("he asks for a click until he gets one, on him or on what he says", async () => {
  for (const part of ["button", "hint"]) {
    const app = setup();
    app.plugin("Zest");
    await app.time.pass(60_000);
    assert.equal(app.hint().textContent, "hint of Zest");
    assert.equal(
      app.button().getAttribute("aria-describedby"),
      "kit-winter-hint",
    );
    app[part]().dispatch("click");
    assert.ok(app.hint(), "takes the second of two clicks");
    await app.time.pass(700);
    assert.equal(app.hint(), null);
    assert.equal(app.button().getAttribute("aria-describedby"), null);
    app.tab("reader");
    app.tab("library");
    assert.equal(app.hint(), null);
  }
});

test("while something is read it is out of sight", async () => {
  const app = setup(undefined, ON);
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
  app.see(false);
  assert.equal(app.shown()[0].hidden, true);
  app.see(true);
  assert.equal(app.shown()[0].hidden, false);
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

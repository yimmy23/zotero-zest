const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("./helpers.cjs");

const NOW = new Date("2026-09-07T12:00:00").getTime();

test("bundled achievement artwork stays local and below a 50 KiB asset budget", () => {
  const dir = path.join(
    path.dirname(module.filename),
    "../addon/content/images/achievements",
  );
  const files = fs.readdirSync(dir).sort();
  assert.deepEqual(files, [
    "reading-library.webp",
    "reading-streak.webp",
    "reading-time.webp",
  ]);
  let size = 0;
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(dir, file));
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
    assert.equal(bytes.subarray(8, 12).toString(), "WEBP");
    size += bytes.length;
  }
  assert.ok(size < 50 * 1024, `${size} bytes`);
});
class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [NOW]));
  }
  static now() {
    return NOW;
  }
}

const { windowFixture } = require("./dialog-fixture.cjs");

function record(seconds = 600, day = "2026-09-07") {
  return {
    total: seconds,
    days: new Map([[day, seconds]]),
    page: new Map([[0, seconds]]),
  };
}

function setup({
  entries = [["1/READ0001", record()]],
  papers,
  windows,
  loaded = true,
  dateClass = FixedDate,
} = {}) {
  const records = new Map(entries);
  const source = JSON.stringify(
    [...records].map(([key, rec]) => [
      key,
      rec.total,
      [...rec.days],
      [...rec.page],
    ]),
  );
  const allWindows = windows || [windowFixture()];
  let opens = 0;
  let reads = 0;
  const lookups = [];
  const logs = [];
  const localeCalls = [];
  const prefWrites = [];
  const prefs = new Map([
    ["stats.dailyGoalMinutes", 30],
    ["stats.weeklyGoalDays", 5],
  ]);
  const allowedPrefs = new Set(prefs.keys());
  const openCalls = [];
  const listeners = new Set();
  const unexpected = () => {
    throw new Error("statistics must not write, subscribe or schedule work");
  };
  const store = {
    loaded,
    getForItem: (item) => records.get(`${item.libraryID}/${item.key}`),
    entries: () => {
      reads++;
      return records.entries();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    addSample: unexpected,
    mergeRecord: unexpected,
    flush: unexpected,
    clearItem: unexpected,
    clearAll: unexpected,
  };
  const host = {
    ZoteroPane: { selectItem: unexpected },
    open: () => {
      throw new Error("Zotero chrome windows must use openDialog");
    },
    openDialog: (...args) => {
      openCalls.push(args);
      return allWindows[opens++];
    },
  };
  const h = createHarness({
    globals: {
      Date: dateClass,
      setTimeout: unexpected,
      setInterval: unexpected,
      ztoolkit: { log: (...args) => logs.push(args) },
      Services: { wm: { getEnumerator: () => allWindows } },
      Zotero: {
        getMainWindow: () => host,
        logError: (error) => logs.push(error),
        Libraries: { get: (id) => (id === 1 ? { archived: false } : false) },
        Items: {
          getByLibraryAndKey(libraryID, key) {
            lookups.push([libraryID, key]);
            if (papers) return papers.get(`${libraryID}/${key}`) || false;
            return { getField: () => `Title ${key}` };
          },
        },
      },
    },
    mocks: {
      "src/reading/store.ts": {
        readingStore: store,
        pagesSeen: (rec) => rec.page.size,
        splitKey: (key) => [Number(key.split("/")[0]), key.split("/")[1]],
      },
      "src/utils/locale.ts": {
        getString: (key, options) => {
          const args = options?.args;
          localeCalls.push({ key, args });
          if (key === "stats-hours") return `${args.value} h`;
          if (key === "stats-minutes") return `${args.value} min`;
          if (key === "stats-seconds") return `${args.value} s`;
          if (key === "stats-goal-remaining") return `remaining ${args.value}`;
          return key;
        },
      },
      "src/utils/prefs.ts": {
        getPref: (key) => prefs.get(key),
        getNumPref: (key, fallback) => prefs.get(key) ?? fallback,
        setPref: (key, value) => {
          assert.ok(
            allowedPrefs.has(key),
            `unexpected preference write: ${key}`,
          );
          prefs.set(key, value);
          prefWrites.push([key, value]);
        },
      },
      "src/ui/icons.ts": {
        icon: (doc) => doc.createElement("span"),
        ICON_CSS: "",
      },
      "src/ui/styles.ts": {
        accentColor: () => {
          throw new Error("statistics must use its dedicated chart palette");
        },
      },
    },
  });
  const page = h.load("src/panes/statsDialog.ts");
  // The workbench owns the window; these tests drive the page inside it.
  const mounts = new Map();
  const openStatsDialog = (owner) => {
    const open = mounts.get(owner);
    if (open) return open.refresh();
    mounts.set(owner, page.mountStats(owner.openDialog()));
  };
  const closeStatsDialog = () => {
    for (const mount of mounts.values()) mount.dispose();
    mounts.clear();
  };
  return {
    ...page,
    openStatsDialog,
    closeStatsDialog,
    host,
    store,
    records,
    lookups,
    logs,
    localeCalls,
    prefs,
    prefWrites,
    openCalls,
    win: allWindows[0],
    windows: allWindows,
    opens: () => opens,
    reads: () => reads,
    emitChange() {
      for (const listener of [...listeners]) listener([]);
    },
    listenerCount: () => listeners.size,
    assertUnchanged(expectedPrefWrites = []) {
      assert.equal(
        JSON.stringify(
          [...records].map(([key, rec]) => [
            key,
            rec.total,
            [...rec.days],
            [...rec.page],
          ]),
        ),
        source,
      );
      assert.deepEqual(
        logs,
        [],
        "guard must not silently hide a rendering error",
      );
      assert.deepEqual(prefWrites, expectedPrefWrites);
    },
  };
}

test("only the twelve highest-time titles are resolved in a large reading index", () => {
  const entries = Array.from({ length: 2000 }, (_, index) => [
    `1/READ${String(index).padStart(4, "0")}`,
    record(index + 1),
  ]);
  const app = setup({ entries });
  const stats = app.collectStats(new FixedDate());
  assert.equal(app.reads(), 1);
  assert.equal(stats.itemCount, 2000);
  assert.equal(stats.topItems.length, 12);
  assert.equal(app.lookups.length, 12);
  assert.equal(stats.topItems[0].title, "Title READ1999");
  assert.equal(stats.topItems.at(-1).title, "Title READ1988");
  app.assertUnchanged();
});

test("the real light and dark chart palettes have three distinct colours with surface contrast", () => {
  const { READING_STATS_PALETTE: palette } =
    createHarness().load("src/ui/palette.ts");
  const app = setup();
  app.openStatsDialog(app.host);
  const css = app.win.document.querySelector("style").textContent;
  const surfaces = [
    ...css.matchAll(/--zest-surface:\s*(#[0-9a-f]{3,6})\s*;/gi),
  ].map((match) => match[1]);
  assert.equal(surfaces.length, 2, "both theme surfaces must be declared");
  const textColours = ["fg", "muted"].map((token) =>
    [...css.matchAll(new RegExp(`--zest-${token}:\\s*([^;]+)\\s*;`, "gi"))].map(
      (match) => match[1],
    ),
  );
  const channels = (colour, background = "#ffffff") => {
    if (colour.startsWith("rgb")) {
      const values = colour.match(/[\d.]+/g).map(Number);
      assert.ok(values.length === 3 || values.length === 4);
      const alpha = values[3] ?? 1;
      const base = channels(background);
      return values
        .slice(0, 3)
        .map((v, i) => v * alpha + base[i] * (1 - alpha));
    }
    assert.match(colour, /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i);
    const rgb =
      colour.length === 4
        ? colour
            .slice(1)
            .split("")
            .map((digit) => digit + digit)
            .join("")
        : colour.slice(1);
    return [0, 1, 2].map((i) => parseInt(rgb.slice(i * 2, i * 2 + 2), 16));
  };
  const luminance = (colour, background) => {
    const rgb = channels(colour, background);
    return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
      const channel = rgb[index] / 255;
      const linear =
        channel <= 0.04045
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4;
      return sum + weight * linear;
    }, 0);
  };
  for (const [index, theme] of ["light", "dark"].entries()) {
    assert.deepEqual(Object.keys(palette[theme]).sort(), [
      "blue",
      "bronze",
      "violet",
    ]);
    const colours = Object.values(palette[theme]);
    assert.equal(new Set(colours.map((value) => value.toLowerCase())).size, 3);
    for (const colour of colours) {
      assert.match(colour, /^#[0-9a-f]{6}$/i);
      const a = luminance(colour);
      const b = luminance(surfaces[index]);
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(
        contrast >= 3,
        `${theme} ${colour} contrast ${contrast.toFixed(2)} must be at least 3:1`,
      );
    }
    for (const values of textColours) {
      assert.equal(values.length, 2);
      const a = luminance(values[index], surfaces[index]);
      const b = luminance(surfaces[index]);
      assert.ok(
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5,
        `${theme} normal and secondary text must be readable on panel surfaces`,
      );
    }
  }
  app.assertUnchanged();
});

test("rendered colour tokens map each ring and achievement to its semantic family", () => {
  const { READING_STATS_PALETTE: palette } =
    createHarness().load("src/ui/palette.ts");
  const app = setup();
  app.openStatsDialog(app.host);
  const doc = app.win.document;
  const css = doc.querySelector("style").textContent;
  ["blue", "violet", "bronze"].forEach((colour, index) => {
    for (const theme of ["light", "dark"]) {
      assert.match(
        css,
        new RegExp(`--zest-stats-${colour}:\\s*${palette[theme][colour]}`, "i"),
      );
    }
    assert.match(
      css,
      new RegExp(
        `\\.zest-ring-${index}\\s*\\{[^}]*--ring-color:\\s*var\\(--zest-stats-${colour}\\)`,
      ),
    );
  });
  assert.deepEqual(
    doc
      .querySelectorAll(".zest-achievement")
      .map((card) => card.getAttribute("data-metric")),
    [
      "seconds",
      "seconds",
      "seconds",
      "seconds",
      "items",
      "items",
      "days",
      "days",
      "days",
    ],
  );
  assert.match(
    css,
    /\.zest-achievement\s*\{[^}]*--achievement-color:\s*var\(--zest-stats-blue\)/,
  );
  assert.match(
    css,
    /\.zest-achievement\[data-metric=items\]\s*\{[^}]*--achievement-color:\s*var\(--zest-stats-violet\)/,
  );
  assert.match(
    css,
    /\.zest-achievement\[data-metric=days\]\s*\{[^}]*--achievement-color:\s*var\(--zest-stats-bronze\)/,
  );
  app.assertUnchanged();
});

test("range and refresh preserve expanded details, focus and scroll without subscriptions", () => {
  const app = setup();
  app.openStatsDialog(app.host);
  const doc = app.win.document;
  assert.equal(doc.querySelectorAll(".zest-stats-card").length, 6);
  assert.equal(doc.querySelectorAll(".zest-achievement progress").length, 9);
  assert.equal(doc.querySelectorAll(".zest-medal img").length, 9);
  assert.equal(
    new Set(doc.querySelectorAll(".zest-medal img").map((image) => image.src))
      .size,
    3,
  );
  for (const image of doc.querySelectorAll(".zest-medal img")) {
    assert.match(
      image.src,
      /^chrome:\/\/zest\/content\/images\/achievements\/reading-(time|library|streak)\.webp$/,
    );
    assert.equal(image.loading, "lazy");
    assert.equal(image.alt, "");
  }
  assert.ok(doc.querySelector("svg.zest-stats-trend"));
  assert.equal(doc.querySelector(".zest-stats-weekdays").children.length, 7);
  assert.equal(
    doc.querySelector('[data-range="30"]').getAttribute("aria-pressed"),
    "true",
  );
  doc.querySelector(".zest-stats-data").open = true;
  app.win.scrollY = 280;
  const range = doc.querySelector('[data-range="7"]');
  range.focus();
  range.click();
  assert.equal(app.reads(), 1, "range changes reuse the current snapshot");
  assert.ok(doc.querySelector('[data-period-days="7"]'));
  assert.equal(
    doc.querySelectorAll(".zest-stats-daily-table tbody tr").length,
    7,
  );
  assert.equal(doc.querySelector(".zest-stats-data").open, true);
  assert.equal(doc.activeElement.getAttribute("data-focus"), "range-7");
  assert.equal(app.win.scrollY, 280);
  const refresh = doc.querySelector(".zest-stats-refresh");
  refresh.focus();
  refresh.click();
  assert.equal(app.reads(), 2);
  assert.ok(doc.querySelector('[data-period-days="7"]'));
  assert.equal(doc.querySelector(".zest-stats-data").open, true);
  assert.equal(doc.querySelectorAll(".zest-stats").length, 1);
  assert.equal(doc.activeElement.getAttribute("data-focus"), "refresh");
  assert.equal(app.win.scrollY, 280);
  app.assertUnchanged();
});

test("reading changes remain a snapshot until an explicit refresh", () => {
  const app = setup();
  app.openStatsDialog(app.host);
  const doc = app.win.document;
  const original = doc.querySelector(".zest-stats-summary").textContent;
  const writes = doc.writes;
  app.records.set("1/READ0002", record(900));
  app.emitChange();
  assert.equal(app.reads(), 1);
  assert.equal(doc.writes, writes);
  assert.equal(doc.querySelector(".zest-stats-summary").textContent, original);
  doc.querySelector('[data-range="90"]').click();
  assert.equal(app.reads(), 1, "changing range must not reload source records");
  assert.equal(doc.querySelector(".zest-stats-summary").textContent, original);
  doc.querySelector(".zest-stats-refresh").click();
  assert.equal(app.reads(), 2);
  assert.notEqual(
    doc.querySelector(".zest-stats-summary").textContent,
    original,
  );
  assert.deepEqual(app.logs, []);
});

test("goal rings expose matching native progress and retain the default targets without writing them", () => {
  const app = setup({ entries: [["1/READ0001", record(1800)]] });
  app.openStatsDialog(app.host);
  const doc = app.win.document;
  assert.equal(doc.querySelectorAll(".zest-ring-progress").length, 3);
  assert.equal(doc.querySelectorAll(".zest-ring-track").length, 3);
  assert.equal(doc.querySelectorAll(".zest-goal-day").length, 7);
  assert.equal(doc.querySelectorAll(".zest-goal-day.is-achieved").length, 1);
  assert.equal(
    doc.querySelector('[data-focus="stats-dailyGoalMinutes"]').value,
    "30",
  );
  assert.equal(
    doc.querySelector('[data-focus="stats-weeklyGoalDays"]').value,
    "5",
  );
  const progress = doc.querySelectorAll(".zest-goal-metric progress");
  assert.deepEqual(
    progress.map((node) => [node.value, node.max]),
    [
      [1800, 1800],
      [1800, 9000],
      [1, 5],
    ],
  );
  const arcs = doc.querySelectorAll(".zest-ring-progress");
  for (let i = 0; i < arcs.length; i++) {
    const perimeter = Number(arcs[i].getAttribute("stroke-dasharray"));
    const offset = Number(arcs[i].getAttribute("stroke-dashoffset"));
    assert.ok(
      Math.abs(1 - offset / perimeter - progress[i].value / progress[i].max) <
        1e-10,
    );
  }
  app.assertUnchanged();
});

test("every weekly target preset is displayed exactly, matching the native progress maximum", () => {
  const expected = [
    ["45 min", "1 h 15 min", "1 h 45 min"],
    ["1 h 30 min", "2 h 30 min", "3 h 30 min"],
    ["2 h 15 min", "3 h 45 min", "5 h 15 min"],
    ["3 h", "5 h", "7 h"],
  ];
  for (const [i, minutes] of [15, 30, 45, 60].entries()) {
    for (const [j, days] of [3, 5, 7].entries()) {
      const app = setup();
      app.prefs.set("stats.dailyGoalMinutes", minutes);
      app.prefs.set("stats.weeklyGoalDays", days);
      app.openStatsDialog(app.host);
      const row = app.win.document.querySelector(
        ".zest-goal-metric.zest-ring-1",
      );
      assert.equal(
        row.querySelector(".zest-goal-target").textContent,
        ` / ${expected[i][j]}`,
      );
      assert.equal(row.querySelector("progress").max, minutes * days * 60);
      app.assertUnchanged();
    }
  }
});

test("changing goals updates only the two target preferences and never rewrites source data or achievements", () => {
  const app = setup({ entries: [["1/READ0001", record(1800)]] });
  app.openStatsDialog(app.host);
  const doc = app.win.document;
  const achievements = doc
    .querySelectorAll(".zest-achievement")
    .map((node) => node.textContent);
  doc.querySelector('[data-range="7"]').click();
  doc.querySelector(".zest-stats-data").open = true;
  const daily = doc.querySelector('[data-focus="stats-dailyGoalMinutes"]');
  daily.value = "45";
  daily.focus();
  daily.dispatch("change");
  assert.equal(app.reads(), 1);
  assert.equal(
    doc.querySelector('[data-focus="stats-dailyGoalMinutes"]').value,
    "45",
  );
  assert.equal(
    doc.activeElement.getAttribute("data-focus"),
    "stats-dailyGoalMinutes",
  );
  assert.equal(doc.querySelector(".zest-stats-data").open, true);
  assert.ok(doc.querySelector('[data-period-days="7"]'));
  assert.equal(doc.querySelectorAll(".zest-goal-day.is-achieved").length, 0);
  let progress = doc.querySelectorAll(".zest-goal-metric progress");
  assert.deepEqual(
    progress.map((node) => [node.value, node.max]),
    [
      [1800, 2700],
      [1800, 13500],
      [0, 5],
    ],
  );
  const weekly = doc.querySelector('[data-focus="stats-weeklyGoalDays"]');
  weekly.value = "3";
  weekly.dispatch("change");
  assert.equal(app.reads(), 1);
  progress = doc.querySelectorAll(".zest-goal-metric progress");
  assert.deepEqual(
    progress.map((node) => [node.value, node.max]),
    [
      [1800, 2700],
      [1800, 8100],
      [0, 3],
    ],
  );
  assert.deepEqual(
    doc.querySelectorAll(".zest-achievement").map((node) => node.textContent),
    achievements,
  );
  doc.querySelector(".zest-stats-refresh").click();
  assert.equal(app.reads(), 2);
  assert.equal(
    doc.querySelector('[data-focus="stats-dailyGoalMinutes"]').value,
    "45",
  );
  assert.equal(
    doc.querySelector('[data-focus="stats-weeklyGoalDays"]').value,
    "3",
  );
  app.assertUnchanged([
    ["stats.dailyGoalMinutes", 45],
    ["stats.weeklyGoalDays", 3],
  ]);
});

test("invalid goal selections neither persist preferences nor trigger a new snapshot", () => {
  const app = setup();
  app.openStatsDialog(app.host);
  for (const key of ["stats-dailyGoalMinutes", "stats-weeklyGoalDays"]) {
    const select = app.win.document.querySelector(`[data-focus="${key}"]`);
    select.value = "999";
    select.dispatch("change");
  }
  assert.equal(app.reads(), 1);
  app.assertUnchanged();
});

test("sub-target durations show exact seconds instead of rounding goals or achievements up", () => {
  const goals = setup({ entries: [["1/READ0001", record(1799)]] });
  goals.openStatsDialog(goals.host);
  const row = goals.win.document.querySelector(".zest-goal-metric.zest-ring-0");
  assert.equal(row.querySelector("strong").textContent, "29 min 59 s / 30 min");
  assert.equal(
    row.querySelector(".zest-goal-amount").textContent,
    "29 min 59 s",
  );
  assert.equal(row.querySelector(".zest-goal-target").textContent, " / 30 min");
  assert.equal(
    row.querySelector(".zest-goal-detail").textContent,
    "remaining 1 s",
  );
  assert.equal(row.querySelector("progress").value, 1799);
  assert.equal(row.querySelector("progress").max, 1800);
  assert.ok(
    goals.localeCalls.some(
      ({ key, args }) => key === "stats-goal-remaining" && args.value === "1 s",
    ),
  );
  goals.assertUnchanged();

  const awards = setup({ entries: [["1/READ0001", record(299)]] });
  awards.openStatsDialog(awards.host);
  const first = awards.win.document
    .querySelectorAll(".zest-achievement")
    .find(
      (card) =>
        card.querySelector("h3").textContent ===
        "stats-achievement-first-reading",
    );
  assert.equal(
    first.querySelector(".zest-achievement-current").textContent,
    "4 min 59 s / 5 min",
  );
  assert.equal(first.classList.contains("is-unlocked"), false);
  assert.ok(
    first.querySelector("progress").value < first.querySelector("progress").max,
  );
  assert.ok(
    awards.localeCalls.some(
      ({ key, args }) => key === "stats-seconds" && args.value === 59,
    ),
  );
  awards.assertUnchanged();
});

test("unloaded and empty stores render explicit states without fetching or writing data", () => {
  for (const loaded of [false, true]) {
    const app = setup({ entries: [], loaded });
    app.openStatsDialog(app.host);
    const text =
      app.win.document.querySelector(".zest-stats-notice").textContent;
    assert.equal(text, loaded ? "stats-empty" : "stats-not-ready");
    assert.equal(app.lookups.length, 0);
    assert.equal(
      app.win.document.querySelectorAll(".zest-achievement progress").length,
      9,
    );
    app.assertUnchanged();
  }
});

test("inactive statistics defer refresh work and collect one fresh snapshot on every reshow", () => {
  const app = setup();
  const mount = app.mountStats(app.win);
  const doc = app.win.document;
  const before = doc.querySelector(".zest-rings-centre").textContent;
  mount.setActive(false);
  const writes = doc.writes;
  mount.setActive(false);
  mount.refresh();
  mount.refresh();
  app.renderStats(app.win);
  assert.equal(app.reads(), 1);
  assert.equal(
    doc.writes,
    writes,
    "hidden refresh requests do no rendering work",
  );
  app.records.set("1/READ0002", record(900));
  mount.setActive(true);
  assert.equal(
    app.reads(),
    2,
    "all pending requests coalesce into one snapshot",
  );
  assert.notEqual(doc.querySelector(".zest-rings-centre").textContent, before);
  const resumedWrites = doc.writes;
  mount.setActive(true);
  assert.equal(
    app.reads(),
    2,
    "repeated active notifications do not recollect",
  );
  assert.equal(doc.writes, resumedWrites);
  const previousToday = doc.querySelector(".zest-rings-centre").textContent;
  mount.setActive(false);
  app.records.set("1/READ0003", record(1200));
  app.emitChange();
  assert.equal(app.reads(), 2, "reading data changes do no work while hidden");
  assert.equal(doc.writes, resumedWrites);
  mount.setActive(true);
  assert.equal(
    app.reads(),
    3,
    "reshow collects once even without an explicit refresh request",
  );
  assert.notEqual(
    doc.querySelector(".zest-rings-centre").textContent,
    previousToday,
    "reading changes made while hidden appear on reshow",
  );
  const latestWrites = doc.writes;
  mount.setActive(true);
  assert.equal(app.reads(), 3);
  assert.equal(doc.writes, latestWrites);
  assert.deepEqual(app.logs, []);
  assert.deepEqual(app.prefWrites, []);
});

test("compact reshow with no changes preserves the DOM and performs zero reads", () => {
  const app = setup();
  const mount = app.mountStats(app.win);
  const root = app.win.document.querySelector(".zest-stats");
  assert.equal(app.reads(), 1);
  mount.setActive(false);
  mount.setActive(true);
  assert.equal(app.reads(), 1);
  assert.strictEqual(
    app.win.document.querySelector(".zest-stats"),
    root,
    "unchanged compact content is kept in place",
  );
  mount.dispose();
});

test("compact reshow refreshes after a calendar day boundary without polling", () => {
  class MovingDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [MovingDate.current]));
    }
    static now() {
      return MovingDate.current;
    }
  }
  MovingDate.current = new Date("2026-09-07T12:00:00").getTime();
  const app = setup({ dateClass: MovingDate });
  const mount = app.mountStats(app.win);
  const root = app.win.document.querySelector(".zest-stats");
  MovingDate.current = new Date("2026-09-08T00:01:00").getTime();
  mount.setActive(false);
  mount.setActive(true);
  assert.equal(app.reads(), 2);
  assert.notStrictEqual(app.win.document.querySelector(".zest-stats"), root);
  mount.dispose();
});

test("compact reshow refreshes for a changed goal preference", () => {
  const app = setup();
  const mount = app.mountStats(app.win);
  const root = app.win.document.querySelector(".zest-stats");
  app.prefs.set("stats.dailyGoalMinutes", 45);
  mount.setActive(false);
  mount.setActive(true);
  assert.equal(app.reads(), 2);
  assert.notStrictEqual(app.win.document.querySelector(".zest-stats"), root);
  assert.match(
    app.win.document.querySelector(".zest-goals").textContent,
    /45 min/,
  );
  mount.dispose();
});

test("active store changes only dirty the compact panel until resume", () => {
  const app = setup();
  const mount = app.mountStats(app.win);
  const root = app.win.document.querySelector(".zest-stats");
  app.records.set("1/READ0002", record(900));
  app.emitChange();
  assert.equal(app.reads(), 1);
  assert.strictEqual(app.win.document.querySelector(".zest-stats"), root);
  mount.setActive(false);
  mount.setActive(true);
  assert.equal(app.reads(), 2);
  assert.notStrictEqual(app.win.document.querySelector(".zest-stats"), root);
  mount.dispose();
});

test("disposing an embedded instance clears only its owned content and rejects stale controls", () => {
  const app = setup();
  const doc = app.win.document;
  const head = doc.createElement("head");
  head.textContent = "native host stylesheet";
  doc.documentElement.append(head);
  const mount = app.mountStats(app.win);
  const oldButton = doc.querySelector(".zest-stats-refresh");
  const unowned = doc.createElement("aside");
  unowned.textContent = "host-owned node";
  doc.body.append(unowned);
  mount.dispose();
  assert.equal(app.listenerCount(), 0, "dispose removes the store listener");
  assert.equal(app.win.closed, false);
  assert.equal(app.win.closeCount, 0);
  assert.equal(doc.querySelector(".zest-stats"), null);
  assert.equal(doc.querySelector("style"), null);
  assert.equal(doc.querySelector("head"), head);
  assert.equal(doc.querySelector("aside"), unowned);
  const writes = doc.writes;
  oldButton.click();
  mount.setActive(false);
  mount.refresh();
  mount.setActive(true);
  mount.dispose();
  assert.equal(app.reads(), 1);
  assert.equal(doc.writes, writes);
  const next = app.mountStats(app.win);
  assert.equal(app.listenerCount(), 1);
  assert.equal(app.reads(), 2, "remount does not keep the disposed snapshot");
  assert.ok(doc.querySelector(".zest-stats-refresh"));
  mount.dispose();
  mount.refresh();
  assert.ok(doc.querySelector(".zest-stats"));
  assert.equal(
    app.reads(),
    2,
    "a disposed handle cannot repaint the new instance",
  );
  next.dispose();
  assert.equal(app.listenerCount(), 0);
  app.assertUnchanged();
});

test("a disposed compact listener cannot dirty or repaint a replacement mount", () => {
  const app = setup();
  const first = app.mountStats(app.win);
  first.dispose();
  const second = app.mountStats(app.win);
  const reads = app.reads();
  assert.equal(app.listenerCount(), 1);
  app.emitChange();
  assert.equal(
    app.reads(),
    reads,
    "change notification alone does not repaint",
  );
  second.setActive(false);
  second.setActive(true);
  assert.equal(
    app.reads(),
    reads + 1,
    "only the replacement listener refreshes on resume",
  );
  second.dispose();
  assert.equal(app.listenerCount(), 0);
});

test("repainted controls cannot change goals or overwrite the current range", () => {
  const app = setup();
  app.openStatsDialog(app.host);
  const doc = app.win.document;
  const staleRefresh = doc.querySelector(".zest-stats-refresh");
  const staleRange = doc.querySelector('[data-range="90"]');
  const staleGoal = doc.querySelector('[data-focus="stats-dailyGoalMinutes"]');
  doc.querySelector('[data-range="7"]').click();
  const writes = doc.writes;
  staleRefresh.click();
  staleRange.click();
  staleGoal.value = "60";
  staleGoal.dispatch("change");
  assert.equal(app.reads(), 1);
  assert.equal(doc.writes, writes);
  assert.ok(doc.querySelector('[data-period-days="7"]'));
  app.assertUnchanged();
});

test("the year view never prints two month names within three weeks", () => {
  const app = setup();
  // 364 days before the week of any day of the year, i.e. every possible start
  for (let offset = 0; offset < 53; offset++) {
    const start = new Date(2025, 0, 5 + offset * 7);
    const weeks = [...app.calendarMonthWeeks(start)];
    assert.ok(weeks.length >= 12);
    weeks
      .slice(1)
      .forEach((week, i) =>
        assert.ok(week - weeks[i] >= 3, `${start.toISOString()} ${weeks}`),
      );
  }
});

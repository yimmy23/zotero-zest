const test = require("node:test");
const assert = require("node:assert/strict");
const { workbench } = require("./workbench-fixture.cjs");

const NOW = "2026-09-09T12:00:00"; // a Wednesday
const time = (day) => new Date(`2026-${day}T10:00:00`).getTime();
/** read so many minutes on each of these days */
const read = (days, more = {}) => {
  const entries = Object.entries(days);
  const minutes = entries.reduce((sum, [, value]) => sum + value, 0);
  return {
    seconds: [minutes * 60],
    pages: 10,
    days: Object.fromEntries(
      entries.map(([day, value]) => [`2026-${day}`, value * 60]),
    ),
    last: time(entries.at(-1)?.[0] ?? "09-01"),
    ...more,
  };
};
const PAPERS = [
  {
    title: "Alpha",
    author: "Ames",
    collections: [11],
    reading: read({ "08-05": 100, "09-07": 40, "09-09": 20 }),
  },
  {
    title: "Beta",
    author: "Boone",
    collections: [11],
    reading: read({ "09-08": 30, "09-09": 18 }),
  },
  { title: "Gamma", author: "Cole", reading: read({ "09-09": 5 }) },
  { title: "Never read", collections: [12] },
];

function setup({ papers = PAPERS, exported = [], ...options } = {}) {
  const app = workbench({
    at: NOW,
    papers,
    collections: [
      { id: 11, name: "Immunotherapy" },
      { id: 12, name: "Later" },
    ],
    mocks: {
      "src/reading/exportImport.ts": {
        exportReadingDataUI: (format) => exported.push(format),
      },
    },
    ...options,
  });
  const part = (name) => app.find(`.zest-stats-${name}`);
  const line = (name) => part(name).querySelector(".zest-page-note");
  const bars = () => app.all(".zest-stats-trend .zest-plot-bar");
  const bar = (day) =>
    bars().find((node) => node.dataset.day === `2026-${day}`);
  const button = (label) =>
    app
      .all("button")
      .find(
        (node) =>
          node.isConnected &&
          (node.textContent === label ||
            node.getAttribute("aria-label") === label),
      );
  return {
    ...app,
    exported,
    part,
    bars,
    bar,
    button,
    line: (name) => line(name).textContent,
    goals: () =>
      app
        .all(".zest-goal")
        .map((node) => [
          node.textContent,
          node
            .querySelector(".zest-track")
            .style.getPropertyValue("--zest-bar"),
        ]),
    goal: (id) => app.find(`[data-focus="goal-${id}"]`),
    totals: () => app.texts(".zest-stats-totals > *"),
    papers: () => app.texts(".zest-table-row > :nth-child(2)"),
    row: (title) =>
      app
        .all(".zest-table-row")
        .find((node) => node.textContent.includes(title)),
    cell: (day) =>
      app
        .all(".zest-cal > .zest-cal-day")
        .find((node) => node.dataset.day === `2026-${day}`),
    heading: (name) => part(name).querySelector("h2").textContent,
    said: () => app.texts(".zest-notice-text"),
    explained: () => {
      const node = app.find(".zest-page-empty");
      return node.hidden ? "" : node.textContent;
    },
    popup: () => app.find("popupset").lastChild,
    scope: (name) =>
      app.bench().document.querySelector(`[data-scope="${name}"]`).click(),
    show: () => app.open("stats", "library"),
  };
}

test("goals look at all reading, everything else at the papers in scope", async () => {
  const t = setup();
  await t.show();
  assert.deepEqual(t.goals(), [
    ["stats-goal-today[stats-of-minutes[43, 30]]", "100%"],
    // 113 of 150 minutes: said in hours, and never rounded up
    ["stats-goal-week[stats-of-hours[1.8, 2.5]]", `${(113 / 150) * 100}%`],
    ["stats-goal-days[stats-of-days[3, 5]]", "60%"],
  ]);
  assert.deepEqual(t.totals(), [
    "stats-total[stats-hours[3.5]]",
    "stats-papers[3]",
    "stats-streak[3]",
    "stats-pages[3]",
  ]);
  t.scope("collection-11");
  await t.pass(200);
  assert.equal(t.goals()[0][0], "stats-goal-today[stats-of-minutes[43, 30]]");
  assert.equal(t.totals()[1], "stats-papers[2]");
  assert.deepEqual(t.papers(), ["Alpha", "Beta"]);
  assert.deepEqual(t.did.logged, []);
});

test("a goal is changed from its own menu; only the two preferences are written", async () => {
  const t = setup();
  await t.show();
  t.goal("today").focus();
  await t.click(t.goal("today"));
  const lines = t
    .popup()
    .childNodes.filter((node) => node.getAttribute("label"));
  assert.deepEqual(
    lines
      .filter((node) => node.getAttribute("checked"))
      .map((node) => node.getAttribute("label")),
    ["stats-goal-daily[30]", "stats-goal-weekly[5]"],
  );
  assert.equal(lines.length, 7);
  t.popup().choose("stats-goal-daily[45]");
  await t.pass(10);
  assert.equal(t.pref("stats.dailyGoalMinutes"), 45);
  assert.equal(t.goals()[0][0], "stats-goal-today[stats-of-minutes[43, 45]]");
  assert.equal(
    t.page().activeElement,
    t.goal("today"),
    "focus stays on the figure that was changed",
  );
  await t.click(t.goal("days"));
  t.popup().choose("stats-goal-weekly[3]");
  await t.pass(10);
  assert.equal(t.pref("stats.weeklyGoalDays"), 3);
  assert.equal(t.goals()[2][0], "stats-goal-days[stats-of-days[0, 3]]");
  assert.deepEqual(t.did.saved, [], "nothing is written to a paper");
});

test("a goal that isn't reached never reads as if it were", async () => {
  const almost = setup({
    prefs: { "stats.dailyGoalMinutes": 60, "stats.weeklyGoalDays": 5 },
    papers: [
      {
        reading: {
          seconds: [17999],
          pages: 1,
          days: { "2026-09-07": 14400, "2026-09-09": 3599 },
          last: time("09-09"),
        },
      },
    ],
  });
  await almost.show();
  assert.equal(
    almost.goals()[0][0],
    "stats-goal-today[stats-of-hours[0.9, 1]]",
  );
  assert.equal(almost.goals()[1][0], "stats-goal-week[stats-of-hours[4.9, 5]]");
  assert.equal(almost.goals()[2][0], "stats-goal-days[stats-of-days[1, 5]]");
});

test("the period is drawn day by day, with a date below every so many", async () => {
  const t = setup();
  await t.show();
  const labels = () => t.texts(".zest-stats-trend .zest-plot-axis > span");
  assert.equal(t.bars().length, 30);
  assert.deepEqual(labels(), ["08-12", "08-19", "08-26", "09-02", "day-today"]);
  const height = (day) => t.bar(day).style.getPropertyValue("--zest-bar");
  // 43 minutes are the most, so the chart ends at an hour
  assert.equal(height("09-09"), `${(43 / 60) * 100}%`);
  assert.equal(height("09-08"), "50%");
  assert.ok(t.bar("09-01").classList.contains("zest-none"));
  assert.deepEqual(t.texts(".zest-plot-rule"), [
    "stats-minutes[30]",
    "stats-hours[1]",
  ]);
  assert.equal(t.bar("09-09").getAttribute("aria-current"), "date");

  const range = (days) => t.button(`stats-days[${days}]`);
  assert.equal(range(30).getAttribute("aria-pressed"), "true");
  range(7).focus();
  await t.click(range(7));
  assert.equal(t.bars().length, 7);
  assert.equal(labels().length, 7, "a week has room for every date");
  assert.equal(range(7).getAttribute("aria-pressed"), "true");
  assert.equal(t.page().activeElement, range(7));
  await t.click(range(90));
  assert.equal(t.bars().length, 90);
  assert.equal(labels().length, 7);
  assert.equal(labels().at(-1), "day-today");
});

test("the sentence compares with the days before only when there is something to compare", async () => {
  const sentence = async (days, range = 7) => {
    const t = setup({ papers: [{ reading: read(days) }] });
    await t.show();
    await t.click(t.button(`stats-days[${range}]`));
    return t.line("trend");
  };
  const args = "stats-hours[1.4], stats-minutes[12]";
  assert.equal(
    await sentence({ "09-08": 84 }),
    `stats-period-sum[7, ${args}]`,
    "nothing before",
  );
  assert.equal(
    await sentence({ "09-01": 60, "09-08": 84 }),
    `stats-period-more[7, ${args}, 40]`,
  );
  assert.equal(
    await sentence({ "09-01": 168, "09-08": 84 }),
    `stats-period-less[7, ${args}, 50]`,
  );
  assert.equal(
    await sentence({ "09-01": 30, "09-08": 84 }),
    `stats-period-times[7, ${args}, 2.8]`,
    "from twice as much on, percent say nothing",
  );
  assert.equal(await sentence({ "08-01": 84 }), "stats-period-none");
});

test("the day that is pointed at, or walked to, is read out beside the heading", async () => {
  const t = setup();
  await t.show();
  const sentence = t.line("trend");
  t.bar("09-08").dispatch("mouseover");
  assert.match(t.line("trend"), /^09-08 Tue · .*30/);
  t.bar("09-01").dispatch("mouseover");
  assert.equal(t.line("trend"), "09-01 Tue · stats-nothing");
  t.part("trend").querySelector(".zest-plot-area").dispatch("mouseleave");
  assert.equal(t.line("trend"), sentence);

  // arrow keys: one way in, day by day
  const stops = () =>
    t
      .bars()
      .filter((node) => node.tabIndex === 0)
      .map(({ dataset }) => dataset.day);
  assert.deepEqual(stops(), ["2026-09-09"]);
  t.bar("09-09").focus();
  await t.press("ArrowLeft");
  assert.equal(t.page().activeElement, t.bar("09-08"));
  assert.deepEqual(stops(), ["2026-09-08"]);
  assert.match(t.line("trend"), /^09-08 Tue/);
  await t.press("Home");
  assert.equal(t.page().activeElement, t.bars()[0]);
  const before = t.page().activeElement;
  await t.press("ArrowLeft");
  assert.equal(t.page().activeElement, before, "the first day is the first");

  // in the year a week is a column
  t.cell("09-09").focus();
  await t.press("ArrowLeft");
  assert.equal(t.page().activeElement, t.cell("09-02"));
  await t.press("ArrowUp");
  assert.equal(t.page().activeElement, t.cell("09-01"));
  const kept = await t.press("ArrowUp", t.cell("09-01"), { metaKey: true });
  assert.equal(kept.defaultPrevented, false, "Cmd+Up is not ours");
});

test("a click on a day lists what was read on it; the same day again goes back", async () => {
  const t = setup();
  await t.show();
  assert.equal(t.heading("most"), "stats-most");
  assert.deepEqual(t.papers(), ["Alpha", "Beta", "Gamma"]);
  assert.equal(t.button("stats-see[30]").hidden, true);

  await t.click(t.bar("09-08"));
  assert.equal(t.heading("most"), "09-08 Tue");
  assert.match(t.line("most"), /^stats-day\[1, .*30/);
  assert.deepEqual(t.papers(), ["Beta"]);
  assert.equal(t.bar("09-08").getAttribute("aria-pressed"), "true");
  assert.equal(
    t.cell("09-08").getAttribute("aria-pressed"),
    "true",
    "it is the same day in the year",
  );
  await t.click(t.cell("09-08"));
  assert.equal(t.heading("most"), "stats-most");

  await t.click(t.cell("08-05"));
  assert.deepEqual(t.papers(), ["Alpha"], "also a day before the period");
  await t.click(t.button("stats-see[30]"));
  assert.equal(t.papers().length, 3);

  await t.click(t.bar("09-01"));
  assert.equal(t.heading("most"), "stats-most", "an empty day is no choice");
  assert.equal(t.bar("09-01").hasAttribute("aria-pressed"), false);

  // Escape goes one step back at a time
  await t.click(t.bar("09-08"));
  await t.press("Escape", t.page().body);
  assert.equal(t.heading("most"), "stats-most");
  await t.press("Escape", t.page().body);
  assert.ok(t.find(".zest-page-reading"), "back to the page it came from");
  assert.equal(t.bench().closed, false);
});

test("a period lists the twelve papers read most, a single day all of them", async () => {
  const t = setup({
    papers: Array.from({ length: 20 }, (_, i) => ({
      title: `Paper ${i + 1}`,
      reading: read({ "09-08": 20 - i }),
    })),
  });
  let asked = 0;
  const get = t.Zotero.Items.getByLibraryAndKey;
  await t.show();
  assert.equal(t.papers().length, 12);
  assert.equal(t.papers()[0], "Paper 1");
  t.Zotero.Items.getByLibraryAndKey = (...args) => {
    asked++;
    return get(...args);
  };
  await t.click(t.button("stats-days[7]"));
  assert.ok(asked <= 24, `${asked} papers looked up for twelve lines`);
  await t.click(t.bar("09-08"));
  assert.equal(t.papers().length, 20);
});

test("the list works like every other list, and a paper that is gone keeps its time", async () => {
  const t = setup();
  t.library[1].deleted = true;
  t.items.delete(t.library[2].id);
  await t.show();
  assert.deepEqual(t.papers(), ["Alpha", "Beta", "stats-gone"]);
  assert.equal(
    t.row("Alpha").querySelector(".zest-table-end").textContent,
    "stats-hours[1]",
  );

  t.row("Alpha").focus();
  await t.press("Enter");
  assert.equal(t.did.opened.length, 1, "Enter goes on reading");
  await t.click(t.row("Beta"));
  t.row("Alpha").dispatch("contextmenu", { button: 2 });
  assert.equal(
    t.row("Alpha").getAttribute("aria-selected"),
    "true",
    "a right click is about the paper under it",
  );
  assert.deepEqual(
    t
      .popup()
      .childNodes.map((node) => node.getAttribute("label"))
      .filter(Boolean)
      .slice(0, 5),
    ["resume", "notes", "reveal", "status", "rating"].map(
      (name) => `menu-${name}.label`,
    ),
    "Zest's own menu, the same as in the library",
  );
  const before = t.did.opened.length;
  t.row("stats-gone").dispatch("dblclick");
  await t.pass(10);
  assert.equal(t.did.opened.length, before, "there is nothing to open");
  assert.deepEqual(t.did.logged, []);
});

test("milestones: the next of each kind, and those behind", async () => {
  const t = setup();
  await t.show();
  // 3.6 hours in all, 3 papers of five minutes, 3 days in a row
  assert.equal(t.line("milestones"), "stats-milestones-count[3, 9]");
  assert.deepEqual(t.texts(".zest-milestone > :first-child"), [
    "stats-achievement-time-10h",
    "stats-achievement-items-10",
    "stats-achievement-streak-7",
  ]);
  assert.deepEqual(t.texts(".zest-milestone > .zest-page-note"), [
    "stats-of-hours[3.5, 10]",
    "stats-of-papers[3, 10]",
    "stats-of-days[3, 7]",
  ]);
  assert.deepEqual(t.texts(".zest-milestones-done > li"), [
    "stats-achievement-first-reading",
    "stats-achievement-time-1h",
    "stats-achievement-streak-3",
  ]);
});

test("time without a date is in the total, and that is said below the charts", async () => {
  const notes = (t) => t.find(".zest-stats-notes");
  const t = setup({
    papers: [
      { reading: read({ "09-08": 20 }, { seconds: [3600] }) },
      // an import whose days know more than its pages
      { reading: read({ "09-07": 20 }, { seconds: [60] }) },
    ],
  });
  await t.show();
  assert.equal(notes(t).textContent, "stats-undated[stats-minutes[40]]");
  assert.equal(t.totals()[0], "stats-total[stats-hours[1.3]]");
  const dated = setup();
  await dated.show();
  assert.equal(notes(dated).hidden, true);
});

test("an empty page says why it is empty and what can be done", async () => {
  const nothing = setup({ papers: [{ title: "Never read" }] });
  await nothing.show();
  assert.equal(nothing.explained(), "stats-emptystats-empty-how");
  assert.equal(nothing.find(".zest-stats").hidden, true);

  const off = setup({ papers: [], prefs: { "tracker.enable": false } });
  await off.show();
  assert.match(off.explained(), /^stats-tracker-offstats-tracker-off-how/);
  await off.click(off.button("stats-tracker-start"));
  assert.equal(off.pref("tracker.enable"), true);
  assert.equal(off.explained(), "stats-emptystats-empty-how");

  const t = setup();
  await t.show();
  t.scope("collection-12");
  await t.pass(200);
  assert.match(t.explained(), /^stats-empty-scope/);
  await t.click(t.button("workbench-whole-library"));
  await t.pass(200);
  assert.equal(t.explained(), "");
  assert.equal(t.papers().length, 3);
});

test("while reading isn't recorded a line above says so and turns it on", async () => {
  const t = setup({ prefs: { "tracker.enable": false } });
  await t.show();
  assert.deepEqual(t.said(), ["stats-tracker-off"]);
  await t.click(t.button("stats-tracker-start"));
  assert.equal(t.pref("tracker.enable"), true);
  assert.deepEqual(t.said(), []);
});

test("both formats are saved from one button", async () => {
  const t = setup();
  await t.show();
  await t.click(t.button("stats-export"));
  t.popup().choose("stats-export-json");
  await t.click(t.button("stats-export"));
  t.popup().choose("stats-export-csv");
  assert.deepEqual(t.exported, ["json", "csv"]);
});

/** counts how often the records are walked */
function counted(t) {
  const { readingStore } = t.harness.load("src/reading/store.ts");
  const entries = readingStore.entries.bind(readingStore);
  const seen = { walks: 0 };
  readingStore.entries = () => {
    seen.walks++;
    return entries();
  };
  return seen;
}
const tell = (t) => {
  const { readingStore } = t.harness.load("src/reading/store.ts");
  readingStore.emit?.();
};

test("the page rests while another one is in front, and reads again only for a reason", async () => {
  const t = setup();
  await t.show();
  const seen = counted(t);
  await t.click(t.button("stats-back"));
  await t.pass(100);
  await t.notify("modify", "item", [t.library[0].id]);
  await t.pass(2000);
  const { walks } = seen;
  t.openWorkbench(t.main, "stats");
  await t.pass(500);
  assert.ok(seen.walks > walks, "what changed meanwhile is caught up with");
  await t.click(t.button("stats-back"));
  const settled = seen.walks;
  t.openWorkbench(t.main, "stats");
  await t.pass(500);
  assert.equal(seen.walks, settled, "nothing has changed: nothing is read");
  assert.equal(t.papers().length, 3);
});

test("after midnight it is another day", async () => {
  const t = setup();
  await t.show();
  assert.equal(t.bar("09-09").getAttribute("aria-current"), "date");
  await t.click(t.button("stats-back"));
  await t.pass(13 * 3600_000);
  t.openWorkbench(t.main, "stats");
  await t.pass(500);
  assert.equal(t.bar("09-10").getAttribute("aria-current"), "date");
  assert.equal(t.goals()[0][0], "stats-goal-today[stats-of-minutes[0, 30]]");
});

test("a failure keeps the page alive and offers another try", async () => {
  const t = setup();
  const { readingStore } = t.harness.load("src/reading/store.ts");
  const entries = readingStore.entries.bind(readingStore);
  readingStore.entries = () => {
    throw new Error("the index is broken");
  };
  await t.show();
  assert.match(t.explained(), /^workbench-load-failed/);
  readingStore.entries = entries;
  await t.click(t.button("workbench-retry"));
  assert.equal(t.explained(), "");
  assert.equal(t.papers().length, 3);
  assert.equal(t.did.logged.length, 1);
});

test("closing the window ends everything it had started", async () => {
  const t = setup();
  const before = t.observers.size;
  await t.show();
  assert.ok(t.observers.size > before);
  t.bench().close();
  await t.pass(100);
  assert.equal(t.observers.size, before);
  const seen = counted(t);
  tell(t);
  await t.pass(120_000);
  assert.equal(seen.walks, 0);
  assert.deepEqual(t.did.logged, []);
});

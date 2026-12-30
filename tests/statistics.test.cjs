const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const process = require("node:process");
const { execFileSync } = require("node:child_process");
const { createHarness } = require("./helpers.cjs");

const {
  aggregateReadingStats,
  readingPeriod,
  readingGoals,
  readingYear,
  readBetween,
  calendarMonthWeeks,
  isoDay,
  addDays,
  DAILY_GOALS,
  WEEKLY_GOALS,
} = createHarness().load("src/reading/statistics.ts");
const NOW = new Date("2026-09-07T12:00:00");
const plain = (value) => JSON.parse(JSON.stringify(value));
const record = (total = 0, days = [], page = []) => ({
  libraryID: 1,
  itemKey: "READ0001",
  atts: new Map(),
  total,
  days: new Map(days),
  page: new Map(page),
  pages: 0,
  primaryAtt: "",
  firstRead: 0,
  lastRead: 0,
});
const statsOf = (...records) =>
  aggregateReadingStats(
    records.map((value, index) => [`1/ITEM${index}`, value]),
    NOW,
  );
const achievement = (stats, id) => stats.achievements.find((a) => a.id === id);

test("empty and zero records have no activity or achievements", () => {
  for (const stats of [statsOf(), statsOf(record(0, [["2026-09-07", 0]]))]) {
    assert.equal(stats.today, "2026-09-07");
    assert.equal(stats.totalSeconds, 0);
    assert.equal(stats.datedSeconds, 0);
    assert.equal(stats.undatedSeconds, 0);
    assert.equal(stats.itemCount, 0);
    assert.equal(stats.pages, 0);
    assert.equal(readingYear(stats).best, null);
    assert.equal(stats.streak, 0);
    assert.equal(stats.longestStreak, 0);
    assert.equal(stats.achievements.length, 9);
    assert.ok(stats.achievements.every((a) => !a.unlocked && a.progress === 0));
  }
});

test("legacy totals and dated imports retain separate accounting", () => {
  const legacy = record(200);
  delete legacy.days;
  const stats = statsOf(
    legacy,
    record(100, [
      ["2026-09-06", 100],
      ["2026-09-07", 100],
    ]),
    record(200, [["2026-09-07", 100]]),
  );
  assert.equal(stats.totalSeconds, 500);
  assert.equal(stats.datedSeconds, 300);
  assert.equal(stats.undatedSeconds, 300);
  assert.equal(stats.itemCount, 3);
  assert.deepEqual(plain([...stats.byDay]), [
    ["2026-09-06", 100],
    ["2026-09-07", 200],
  ]);
});

test("reject malformed, impossible, future and non-positive calendar data", () => {
  const stats = statsOf(
    record(500, [
      ["2026-02-31", 100],
      ["2026-02-29", 100],
      ["2026-04-31", 100],
      ["2026-13-01", 100],
      ["2026-00-01", 100],
      ["2026-09-00", 100],
      ["2026-9-07", 100],
      ["2026-09-07T12:00:00Z", 100],
      ["2026-09-08", 100],
      ["2026-09-01", NaN],
      ["2026-09-02", Infinity],
      ["2026-09-03", -10],
      ["2026-09-04", 0],
      ["2026-09-05", 60],
      ["2026-09-07", 40],
    ]),
  );
  assert.deepEqual(plain([...stats.byDay]), [
    ["2026-09-05", 60],
    ["2026-09-07", 40],
  ]);
  assert.equal(stats.totalSeconds, 500);
  assert.equal(stats.datedSeconds, 100);
  assert.equal(stats.undatedSeconds, 400);
  assert.equal(readingYear(stats).activeDays, 2);
  assert.equal(stats.longestStreak, 1);
  assert.equal(stats.streak, 1);
});

test("Gregorian leap-day validation includes century exceptions", () => {
  const stats = statsOf(
    record(50, [
      ["1900-02-29", 10],
      ["2000-02-29", 20],
      ["2024-02-29", 30],
      ["2025-02-29", 40],
    ]),
  );
  assert.deepEqual(plain([...stats.byDay]), [
    ["2000-02-29", 20],
    ["2024-02-29", 30],
  ]);
});

test("repeated date keys reuse only accepted dates and retain per-record validation", () => {
  const stats = statsOf(
    record(100, [
      ["2026-09-07", 100],
      ["2026-02-31", 100],
      ["2026-09-08", 100],
    ]),
    record(200, [
      ["2026-09-07", 200],
      ["2026-02-31", 200],
      ["2026-09-08", 200],
    ]),
    record(50, [
      ["2026-09-07", NaN],
      ["2026-09-06", 0],
    ]),
    record(50, [
      ["2026-09-07", -100],
      ["2026-09-06", 50],
    ]),
  );
  assert.deepEqual(plain([...stats.byDay]), [
    ["2026-09-07", 300],
    ["2026-09-06", 50],
  ]);
  assert.equal(stats.totalSeconds, 400);
  assert.equal(stats.datedSeconds, 350);
  assert.equal(stats.undatedSeconds, 50);
  assert.equal(stats.streak, 2);
});

test("invalid totals do not create counted items", () => {
  const stats = statsOf(record(NaN), record(Infinity), record(-20), record(30));
  assert.equal(stats.totalSeconds, 30);
  assert.equal(stats.itemCount, 1);
});

test("pages are counted once from the primary map, not across attachments", () => {
  const input = record(
    100,
    [],
    [
      [-1, 100],
      [0, 4.99],
      [1, 5],
      [2, 6],
      [3, Infinity],
      [4, NaN],
      [0.5, 50],
    ],
  );
  input.atts.set("A", {
    page: new Map([
      [1, 5],
      [2, 6],
    ]),
    total: 11,
    pages: 3,
  });
  input.atts.set("B", {
    page: new Map([
      [1, 20],
      [2, 50],
    ]),
    total: 70,
    pages: 3,
  });
  assert.equal(statsOf(input).pages, 2);
});

test("current streak can continue from yesterday but not an older day", () => {
  const input = record(60, [
    ["2026-09-03", 10],
    ["2026-09-04", 10],
    ["2026-09-05", 10],
    ["2026-09-06", 10],
  ]);
  assert.equal(statsOf(input).streak, 4);
  input.days.delete("2026-09-06");
  assert.equal(statsOf(input).streak, 0);
  input.days.set("2026-09-07", 10);
  assert.equal(statsOf(input).streak, 1);
  assert.equal(statsOf(input).longestStreak, 3);
});

test("longest and best day are independent of entry order and current streak", () => {
  const stats = statsOf(
    record(1000, [
      ["2026-09-07", 300],
      ["2026-08-30", 300],
      ["2026-09-01", 10],
      ["2026-08-31", 10],
      ["2026-09-02", 10],
      ["2026-09-04", 10],
    ]),
  );
  assert.equal(stats.longestStreak, 4);
  assert.equal(stats.streak, 1);
  assert.deepEqual(plain(readingYear(stats).best), {
    day: "2026-09-07",
    seconds: 300,
  });
});

test("periods include zero days, Monday-first weekdays and an adjacent prior window", () => {
  const stats = statsOf(
    record(1000, [
      ["2026-08-24", 999], // Before the prior window.
      ["2026-08-25", 10],
      ["2026-08-31", 20], // Prior 7 days.
      ["2026-09-01", 30],
      ["2026-09-06", 40],
      ["2026-09-07", 50],
    ]),
  );
  const period = readingPeriod(stats, 7);
  assert.equal(period.days.length, 7);
  assert.equal(period.days[0].day, "2026-09-01");
  assert.equal(period.days[6].day, "2026-09-07");
  assert.equal(period.days[1].seconds, 0);
  assert.equal(period.totalSeconds, 120);
  assert.equal(period.previousSeconds, 30);
  assert.equal(period.activeDays, 3);
  assert.equal(period.averageSeconds, 120 / 7);
  assert.deepEqual(plain(period.weekdays), [50, 30, 0, 0, 0, 0, 40]);
  assert.equal(readingPeriod(stats, 30).days.length, 30);
  assert.equal(readingPeriod(stats, 90).days.length, 90);
});

test("achievements use cumulative time, five-minute items and five-minute daily streaks", () => {
  const days = Array.from({ length: 30 }, (_, index) => [
    isoDay(addDays(NOW, index - 29)),
    300,
  ]);
  const stats = statsOf(
    record(180000, days),
    ...Array.from({ length: 49 }, () => record(300)),
    record(299),
  );
  assert.ok(stats.achievements.every((a) => a.unlocked && a.progress === 1));
  assert.equal(achievement(stats, "items-50").value, 50);
  assert.equal(achievement(stats, "streak-30").value, 30);
  assert.equal(achievement(stats, "time-50h").value, 194999);

  const short = statsOf(record(299, [["2026-09-07", 299]]));
  assert.equal(achievement(short, "first-reading").progress, 299 / 300);
  assert.equal(achievement(short, "first-reading").unlocked, false);
  assert.equal(achievement(short, "items-10").value, 0);
  assert.equal(achievement(short, "streak-3").value, 0);
});

test("daily achievements combine items but an under-five-minute day breaks the run", () => {
  const stats = statsOf(
    record(1200, [
      ["2026-09-01", 300],
      ["2026-09-02", 299],
      ["2026-09-03", 150],
      ["2026-09-04", 300],
      ["2026-09-05", 300],
    ]),
    record(150, [["2026-09-03", 150]]),
  );
  assert.equal(stats.longestStreak, 5);
  assert.equal(achievement(stats, "streak-3").value, 3);
  assert.equal(achievement(stats, "streak-3").unlocked, true);
  assert.equal(achievement(stats, "streak-7").unlocked, false);
  assert.equal(achievement(stats, "streak-7").progress, 3 / 7);
});

test("what was read between two days is ranked by the time of those days alone", () => {
  const entries = [
    // most of it was read before, so its total says nothing about this week
    [
      "1/OLD",
      record(9000, [
        ["2026-08-31", 8940],
        ["2026-09-01", 60],
      ]),
    ],
    [
      "1/NEW",
      record(700, [
        ["2026-09-01", 300],
        ["2026-09-07", 400],
      ]),
    ],
    ["1/TIE-B", record(60, [["2026-09-03", 60]])],
    ["1/TIE-A", record(60, [["2026-09-03", 60]])],
    ["1/LATER", record(500, [["2026-09-08", 500]])],
    ["1/UNDATED", record(5000)],
    [
      "1/BAD",
      record(5000, [
        ["2026-09-31", 900],
        ["2026-09-02", NaN],
        ["2026-09-03", -5],
      ]),
    ],
  ];
  const legacy = record(100);
  delete legacy.days;
  entries.push(["1/LEGACY", legacy]);
  assert.deepEqual(plain(readBetween(entries, "2026-09-01", "2026-09-07")), [
    { key: "1/NEW", seconds: 700 },
    { key: "1/OLD", seconds: 60 },
    { key: "1/TIE-A", seconds: 60 },
    { key: "1/TIE-B", seconds: 60 },
  ]);
  assert.deepEqual(plain(readBetween(entries, "2026-09-08", "2026-09-08")), [
    { key: "1/LATER", seconds: 500 },
  ]);
  assert.equal(readBetween(entries, "2026-09-07", "2026-09-01").length, 0);
});

test("records are read once, however many there are", () => {
  let consumed = 0;
  function* entries() {
    for (let index = 0; index < 10_000; index++) {
      consumed++;
      yield [`1/${index}`, record(index + 1)];
    }
  }
  assert.equal(aggregateReadingStats(entries(), NOW).itemCount, 10_000);
  assert.equal(consumed, 10_000);
});

test("the year begins on the Monday 52 weeks ago and ends today", () => {
  for (const [today, first, length] of [
    ["2026-09-07", "2025-09-08", 365], // a Monday: its week has one day
    ["2026-09-13", "2025-09-08", 371], // a Sunday: all 53 weeks are whole
    ["2024-03-01", "2023-02-27", 369], // over a leap day
  ]) {
    const { days } = readingYear({ today, byDay: new Map() });
    assert.equal(days[0].day, first);
    assert.equal(new Date(`${first}T12:00:00`).getDay(), 1);
    assert.equal(days.at(-1).day, today);
    assert.equal(days.length, length);
    assert.equal(new Set(days.map(({ day }) => day)).size, length);
  }
});

test("the year counts and praises only its own days", () => {
  const { activeDays, best } = readingYear({
    today: "2026-09-07",
    byDay: new Map([
      ["2025-09-07", 9000], // the day before the first week
      ["2025-09-08", 600],
      ["2026-01-05", 1200],
      ["2026-05-05", 1200],
    ]),
  });
  assert.equal(activeDays, 3);
  assert.deepEqual(plain(best), { day: "2026-05-05", seconds: 1200 });
});

test("month names stand over the week that begins them and never collide", () => {
  for (let offset = 0; offset < 371; offset += 7) {
    const start = addDays(new Date("2025-09-08T12:00:00"), offset);
    const weeks = [...calendarMonthWeeks(start)];
    assert.ok(weeks.length >= 12 && weeks.length <= 13, isoDay(start));
    weeks.forEach((week, index) => {
      if (index) assert.ok(week - weeks[index - 1] >= 3, isoDay(start));
    });
  }
  // the last days of August leave no room for its name before September's
  const tail = calendarMonthWeeks(new Date("2026-08-31T12:00:00"));
  assert.equal(tail.has(0), false);
  assert.equal(tail.has(1), true);
});

test("aggregation and calendar helpers never mutate source records or the supplied date", () => {
  const input = record(300, [["2026-09-07", 300]], [[0, 300]]);
  const originalDays = [...input.days];
  const originalPages = [...input.page];
  Object.freeze(input);
  statsOf(input).byDay.set("2026-09-07", 999);
  readBetween([["1/A", input]], "2026-09-07", "2026-09-07")[0].seconds = 999;
  assert.equal(input.total, 300);
  assert.deepEqual([...input.days], originalDays);
  assert.deepEqual([...input.page], originalPages);
  const before = NOW.getTime();
  assert.equal(isoDay(addDays(NOW, -7)), "2026-08-31");
  assert.equal(NOW.getTime(), before);
});

test("local periods and streaks cross both DST transitions without repeating or skipping dates", () => {
  const script = `
    const assert = require("node:assert/strict");
    const { createHarness } = require("./tests/helpers.cjs");
    const { aggregateReadingStats, readingPeriod, readingYear, isoDay, addDays } = createHarness().load("src/reading/statistics.ts");
    for (const end of ["2026-03-10", "2026-11-03"]) {
      const now = new Date(end + "T00:15:00");
      const days = Array.from({length: 7}, (_, i) => [isoDay(addDays(now, i - 6)), 300]);
      const stats = aggregateReadingStats([["1/A", {total: 2100, days: new Map(days), page: new Map()}]], now);
      assert.equal(stats.today, end);
      assert.equal(stats.streak, 7);
      assert.equal(stats.longestStreak, 7);
      const period = readingPeriod(stats, 7);
      assert.equal(new Set(period.days.map(d => d.day)).size, 7);
      assert.equal(period.totalSeconds, 2100);
      assert.equal(period.activeDays, 7);
      assert.equal(period.previousSeconds, 0);
      const year = readingYear(stats).days.map(({ day }) => day);
      assert.equal(new Set(year).size, year.length);
      assert.equal(year.at(-1), end);
      assert.equal(readingYear(stats).activeDays, 7);
    }
  `;
  execFileSync(process.execPath, ["-e", script], {
    cwd: path.resolve(path.dirname(module.filename), ".."),
    env: { ...process.env, TZ: "America/New_York" },
    encoding: "utf8",
  });
});

const goalsOf = (record, now = NOW, ...targets) =>
  readingGoals(aggregateReadingStats([["1/A", record]], now), ...targets);

test("goals start empty, with 30 minutes a day on 5 days a week", () => {
  assert.deepEqual(plain(readingGoals(statsOf())), {
    dailyMinutes: 30,
    weeklyDays: 5,
    todaySeconds: 0,
    weekSeconds: 0,
    goalDays: 0,
  });
});

test("a day counts from exactly its goal on, by its own time and not the total", () => {
  const met = goalsOf(record(180000, [["2026-09-07", 1800]]));
  assert.equal(met.todaySeconds, 1800);
  assert.equal(met.weekSeconds, 1800);
  assert.equal(met.goalDays, 1);
  const missed = goalsOf(record(180000, [["2026-09-07", 1799]]));
  assert.equal(missed.goalDays, 0);
  assert.equal(missed.todaySeconds, 1799);
});

test("the week begins on Monday rather than seven days ago", () => {
  const input = record(9000, [
    ["2026-08-30", 1800], // the Sunday before is never this week's reading
    ["2026-08-31", 1800],
    ["2026-09-05", 1800],
    ["2026-09-06", 1800],
    ["2026-09-07", 1800],
  ]);
  const sunday = goalsOf(input, new Date("2026-09-06T23:59:00"));
  assert.equal(sunday.weekSeconds, 5400);
  assert.equal(sunday.goalDays, 3);
  const monday = goalsOf(input, new Date("2026-09-07T00:01:00"));
  assert.equal(monday.weekSeconds, 1800);
  assert.equal(monday.goalDays, 1);
});

test("the week goes on over New Year", () => {
  const goals = goalsOf(
    record(5400, [
      ["2026-12-27", 1800],
      ["2026-12-28", 1800],
      ["2027-01-01", 1800],
    ]),
    new Date("2027-01-01T12:00:00"),
  );
  assert.equal(goals.weekSeconds, 3600);
  assert.equal(goals.goalDays, 2);
});

test("only the goals that are offered are taken, each judged by itself", () => {
  const stats = statsOf();
  for (const daily of DAILY_GOALS)
    for (const weekly of WEEKLY_GOALS) {
      const goals = readingGoals(stats, daily, weekly);
      assert.equal(goals.dailyMinutes, daily);
      assert.equal(goals.weeklyDays, weekly);
    }
  for (const invalid of [0, -1, 20, 15.5, NaN, Infinity, null, "15"]) {
    assert.equal(readingGoals(stats, invalid, 3).dailyMinutes, 30);
    assert.equal(readingGoals(stats, invalid, 3).weeklyDays, 3);
  }
  for (const invalid of [0, -1, 4, 3.5, NaN, Infinity, null, "3"]) {
    assert.equal(readingGoals(stats, 15, invalid).weeklyDays, 5);
    assert.equal(readingGoals(stats, 15, invalid).dailyMinutes, 15);
  }
});

test("goals ignore days to come and leave the milestones as they are", () => {
  const stats = statsOf(
    record(5400, [
      ["2026-09-05", 1800],
      ["2026-09-06", 1800],
      ["2026-09-07", 1800],
    ]),
  );
  stats.byDay.set("2026-09-08", 7200);
  const awards = plain(stats.achievements);
  const goals = readingGoals(stats, 60, 7);
  assert.equal(goals.goalDays, 0);
  assert.equal(goals.weekSeconds, 1800);
  assert.equal(achievement(stats, "streak-3").unlocked, true);
  assert.deepEqual(plain(stats.achievements), awards);
  assert.equal(stats.byDay.get("2026-09-08"), 7200);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { clock, shippedWords, zoteroHost } = require("./zotero-fixture.cjs");

/* ------------------------------------------------------------------ */
/* the list every page of the workbench is made of                     */

const ROWS = [
  { id: "a", title: "Beta", year: 2018, cited: 12, group: "new" },
  { id: "b", title: "alpha", year: 2021, cited: 300, group: "new" },
  { id: "c", title: "Gamma", year: 2018, cited: 12, group: "old" },
  { id: "d", title: "delta", year: 2009, cited: 4, group: "old" },
];

function table(options = {}) {
  const time = clock();
  const host = zoteroHost({ time });
  const harness = createHarness(host.options);
  const { createTable } = harness.load("src/workbench/table.ts");
  const { document } = host.main;
  const told = [];
  const opened = [];
  const text = (name) => (row, node) => {
    node.textContent = String(row[name]);
  };
  const list = createTable(document, {
    label: "Papers",
    columns: [
      { id: "mark", title: "", width: "20px", cell() {} },
      {
        id: "title",
        title: "Title",
        width: "minmax(0, 1fr)",
        sort: (row) => row.title,
        cell(row, node) {
          const star = document.createElement("button");
          node.append(row.title, star);
        },
      },
      {
        id: "year",
        title: "Year",
        width: "40px",
        largest: true,
        yields: 1,
        sort: (row) => row.year,
        cell: text("year"),
      },
      {
        id: "cited",
        title: "Cited",
        width: "60px",
        end: true,
        yields: 2,
        tip: "Citations",
        sort: (row) => row.cited,
        cell: text("cited"),
      },
    ],
    key: (row) => row.id,
    sort: { id: "cited", descending: true },
    selected: (row, chosen) => told.push([row?.id, chosen]),
    open: (row) => opened.push(row.id),
    ...options,
  });
  document.body.append(list.node);
  const find = (selector) => list.node.querySelector(selector);
  const all = (selector) => list.node.querySelectorAll(selector);
  const lines = () => all(".zest-table-row");
  return {
    ...host,
    document,
    list,
    told,
    opened,
    find,
    all,
    lines,
    pass: time.pass,
    titles: () =>
      lines()
        .map((line) => line.children[1].textContent)
        .join(" "),
    chosen: () =>
      lines()
        .filter((line) => line.getAttribute("aria-selected") === "true")
        .map((line) => line.children[1].textContent)
        .join(),
    head: (title) =>
      all(".zest-table-sort").find((node) => node.textContent === title),
    order: () =>
      all("[aria-sort]").map((cell) => cell.getAttribute("aria-sort")),
  };
}

test("numbers are looked at from the largest, names from the first; again turns it round", () => {
  const t = table();
  t.list.set([{ id: "all", rows: ROWS }]);
  assert.equal(t.titles(), "alpha Beta Gamma delta", "most cited first");
  assert.deepEqual(t.order(), ["none", "none", "descending"]);
  t.head("Cited").click();
  assert.equal(t.titles(), "delta Beta Gamma alpha", "equals keep their order");
  assert.deepEqual(t.order(), ["none", "none", "ascending"]);
  t.head("Title").click();
  assert.equal(t.titles(), "alpha Beta delta Gamma", "whatever the case");
  assert.deepEqual(t.order(), ["ascending", "none", "none"]);
  t.head("Year").click();
  assert.equal(t.titles(), "alpha Beta Gamma delta", "the newest first");
  // the keyboard stays on the heading it pressed
  assert.ok(t.document.activeElement === t.head("Year"));
  // a column without a heading can't be sorted by
  assert.equal(t.all(".zest-table-head button").length, 3);
});

test("in a narrow list columns give way to the title, one by one", () => {
  const t = table();
  t.list.set([{ id: "all", rows: ROWS }]);
  const track = (step) =>
    t.list.node.style.getPropertyValue(`--zest-columns-${step}`);
  assert.equal(track(0), "20px minmax(0, 1fr) 40px 60px");
  assert.equal(track(1), "20px minmax(0, 1fr) 60px");
  assert.equal(track(2), "20px minmax(0, 1fr)");
  // heading and cells go together
  for (const step of [1, 2])
    assert.equal(t.all(`.zest-table-yields-${step}`).length, 1 + ROWS.length);
  assert.equal(t.find(".zest-table-yields-2").title, "Citations");
});

test("new rows keep the chosen one; when it is gone the first is", () => {
  const t = table();
  t.list.set([{ id: "all", rows: ROWS }]);
  assert.equal(t.chosen(), "alpha");
  assert.deepEqual(t.told.at(-1), ["b", false], "nobody chose it");
  t.lines()[2].dispatch("mousedown");
  assert.deepEqual(t.told.at(-1), ["c", true]);
  t.lines()[2].dispatch("mouseup");
  t.list.node.scrollTop = 40;
  t.lines()[2].focus();
  t.list.set([{ id: "all", rows: [...ROWS].reverse() }]);
  assert.equal(t.chosen(), "Gamma");
  assert.equal(t.list.node.scrollTop, 40, "the list stays where it was");
  assert.equal(
    t.document.activeElement.getAttribute("aria-selected"),
    "true",
    "and so does the keyboard",
  );
  t.list.set([{ id: "all", rows: ROWS.filter((row) => row.id !== "c") }]);
  assert.equal(t.chosen(), "alpha");
  t.list.set([]);
  assert.equal(t.list.selected, undefined);
  assert.deepEqual(t.told.at(-1), [undefined, false]);
});

test("what another window chose is shown and not told back", () => {
  const t = table();
  t.list.set([{ id: "all", rows: ROWS }]);
  t.list.select("d");
  assert.equal(t.chosen(), "delta");
  assert.deepEqual(t.told.at(-1), ["d", false]);
  assert.equal(t.lines()[3].scrolledTo, 1);
  const before = t.told.length;
  t.list.select("d");
  t.list.select("not here");
  assert.equal(t.chosen(), "delta");
  assert.equal(t.told.length, before);
});

test("a group folds, counts what is in it, and is left out when it is empty", () => {
  const t = table();
  const of = (name) => ROWS.filter((row) => row.group === name);
  t.list.set([
    { id: "new", title: "New", rows: of("new") },
    { id: "none", title: "None", rows: [] },
    { id: "old", title: "Old", rows: of("old") },
  ]);
  const heads = () =>
    t
      .all(".zest-table-group")
      .map((node) => [node.textContent, node.getAttribute("aria-expanded")]);
  assert.deepEqual(heads(), [
    ["New2", "true"],
    ["Old2", "true"],
  ]);
  assert.equal(t.titles(), "alpha Beta Gamma delta", "sorted within a group");
  t.find(".zest-table-group").click();
  assert.deepEqual(heads()[0], ["New2", "false"]);
  assert.equal(t.titles(), "Gamma delta");
  // the chosen paper is folded away; Tab still finds a way into the list
  assert.equal(t.list.selected.id, "b");
  assert.deepEqual(
    t.lines().map((line) => line.tabIndex),
    [0, -1],
  );
  // what comes first is what can be seen
  t.list.set([
    { id: "new", title: "New", rows: [{ ...ROWS[0], id: "e" }] },
    { id: "old", title: "Old", rows: of("old") },
  ]);
  assert.equal(t.chosen(), "Gamma");
  t.find(".zest-table-group").click();
  assert.equal(t.titles(), "Beta Gamma delta");
  assert.equal(t.chosen(), "Gamma", "opening a group chooses nothing");
});

test("Enter and a double click open; a mark in the row has clicks of its own", () => {
  const t = table();
  t.list.set([{ id: "all", rows: ROWS }]);
  t.list.focus();
  const key = (key, more) =>
    t.document.activeElement.dispatch("keydown", { key, ...more });
  key("ArrowDown");
  assert.equal(t.chosen(), "Beta");
  assert.deepEqual(t.told.at(-1), ["a", true]);
  key("End");
  assert.equal(t.chosen(), "delta");
  key("ArrowDown");
  assert.equal(t.chosen(), "delta", "there is no way out below");
  key("Home");
  key("Enter", { metaKey: true });
  assert.deepEqual(t.opened, [], "that is another command");
  assert.equal(key("Enter").defaultPrevented, true);
  assert.deepEqual(t.opened, ["b"]);
  t.lines()[1].children[2].dispatch("dblclick");
  assert.deepEqual(t.opened, ["b", "a"]);
  t.lines()[1].querySelector("button").dispatch("dblclick");
  assert.deepEqual(t.opened, ["b", "a"]);
});

test("a right click chooses the row, then its menu opens; without one it is the window's", () => {
  const menus = [];
  const t = table({
    menu: (row, event) => menus.push([row.id, event.button]),
  });
  t.list.set([{ id: "all", rows: ROWS }]);
  t.lines()[3].dispatch("mousedown", { button: 2 });
  assert.equal(t.chosen(), "alpha", "not before the menu is there");
  const event = t.lines()[3].dispatch("contextmenu", { button: 2 });
  assert.equal(event.defaultPrevented, true);
  assert.equal(t.chosen(), "delta");
  assert.deepEqual(menus, [["d", 2]]);
  const bare = table();
  bare.list.set([{ id: "all", rows: ROWS }]);
  assert.equal(
    bare.lines()[0].dispatch("contextmenu", { button: 2 }).defaultPrevented,
    false,
  );
});

/* ------------------------------------------------------------------ */
/* what has changed in the library                                     */

test("changes come a burst at a time, each file and mark standing for its paper", async () => {
  const time = clock();
  const host = zoteroHost({
    time,
    papers: [{ marks: [{ text: "x" }] }, {}],
  });
  const { watchPapers } = createHarness(host.options).load(
    "src/workbench/watch.ts",
  );
  const told = [];
  const stop = watchPapers("page", (ids, list) => {
    told.push([[...ids].sort((a, b) => a - b), list]);
  });
  const [one, two] = host.library;
  const file = host.items.get(one.kids[0]);
  const [mark] = file.getAnnotations();
  await host.notify("modify", "item", [mark.id]);
  await host.notify("modify", "item", [mark.id]);
  await time.pass(100);
  assert.deepEqual(told, [], "it waits for the burst to end");
  await time.pass(100);
  assert.deepEqual(told.splice(0), [[[one.id, mark.id].sort(), false]]);

  // Zotero writes these as two numbers, in two different orders
  await host.notify("add", "item-tag", [`${two.id}-77`]);
  await time.pass(200);
  assert.deepEqual(told.splice(0), [[[two.id], false]]);
  await host.notify("add", "collection-item", [`11-${two.id}`]);
  await time.pass(200);
  assert.deepEqual(told, [], "papers come and go many at a time");
  await time.pass(1000);
  assert.deepEqual(told.splice(0), [[[two.id], true]]);

  // of no concern to a list of papers
  await host.notify("redraw", "item", [one.id]);
  await time.pass(2000);
  assert.deepEqual(told, []);

  await host.notify("trash", "item", [one.id]);
  stop();
  await time.pass(5000);
  assert.deepEqual(told, [], "a closed page is told nothing");
  assert.equal(host.observers.size, 0);
});

/* ------------------------------------------------------------------ */
/* short words for people, days and hours                              */

test("a name is as short as it can be and still say who", () => {
  const host = zoteroHost();
  const { authorYear, familyName } = createHarness(host.options).load(
    "src/workbench/cells.ts",
  );
  for (const [name, expected] of [
    ["Roy S. Herbst", "Herbst"],
    ["Herbst, Roy S.", "Herbst"],
    ["van der Waals, Johannes", "van der Waals"],
    ["王伟", "王伟"],
    ["李 雷", "李 雷"],
    ["김민수", "김민수"],
    ["WHO", "WHO"],
    ["F. Stephen Hodi Jr", "Hodi"],
    ["F. Stephen Hodi, Jr.", "Hodi"],
    ["Hodi, F. Stephen, Jr.", "Hodi"],
    ["Hodi FS Jr.", "Hodi"],
    ["John Smith III", "Smith"],
    ["Molina JR", "Molina"],
    ["  ", ""],
  ])
    assert.equal(familyName(name), expected, name);

  const of = (author, year = "2018") =>
    authorYear(host.paper({ author, year }));
  assert.equal(of("Gandhi, Leena"), "Gandhi 2018");
  assert.equal(of("王, 伟"), "王伟 2018");
  assert.equal(of("", "2018"), "2018");
  assert.equal(of("Gandhi", ""), "Gandhi");
  // Zotero's first author may be an editor listed before the author
  const book = host.paper({ year: 2020 });
  book.creators = [
    { firstName: "E.", lastName: "Editor", creatorTypeID: 3 },
    { firstName: "A.", lastName: "Author", creatorTypeID: 1 },
  ];
  assert.equal(authorYear(book), "Author 2020");
});

test("one work that everybody cites leaves the other bars their length", () => {
  const { fullBar } = createHarness(zoteroHost().options).load(
    "src/workbench/cells.ts",
  );
  const usual = Array.from({ length: 29 }, (_, i) => 100 + i * 10);
  assert.ok(fullBar([22100, ...usual]) <= 380);
  assert.equal(fullBar([3, 40]), 40, "a few are measured against the largest");
  assert.equal(fullBar([0, 0]), 1);
  assert.equal(fullBar([]), 1);
});

test("a day is named no longer than it needs to be", () => {
  const host = zoteroHost();
  const { dayText } = createHarness(host.options).load(
    "src/workbench/cells.ts",
  );
  const now = new Date(2026, 0, 2, 9);
  const at = (...parts) => new Date(...parts).getTime() / 1000;
  assert.equal(dayText(at(2026, 0, 2, 0, 1), now), "day-today");
  assert.equal(dayText(at(2026, 0, 1, 23, 59), now), "day-yesterday");
  // January must not push every date of last year into a narrow column
  assert.equal(dayText(at(2025, 11, 31), now), "12-31");
  assert.equal(dayText(at(2025, 2, 1), now), "03-01");
  assert.equal(dayText(at(2025, 0, 20), now), "2025-01-20");
  assert.equal(dayText(at(2024, 11, 31), now), "2024-12-31");
  assert.equal(dayText(at(2026, 0, 1), new Date(2026, 5, 1)), "01-01");
  assert.equal(dayText(0, now), "");
  assert.equal(dayText(NaN, now), "");
});

test("a time is rounded to what matters and never to nothing", () => {
  const spoken = (locale) => {
    const host = zoteroHost();
    return createHarness({
      ...host.options,
      mocks: {
        ...host.options.mocks,
        "src/utils/locale.ts": shippedWords(locale),
      },
    }).load("src/reading/duration.ts");
  };
  const zh = spoken("zh-CN");
  const en = spoken("en-US");
  const hour = 3600;
  for (const [seconds, chinese, english] of [
    [0, "", ""],
    [NaN, "", ""],
    [0.2, "1 秒", "1 s"],
    [59, "59 秒", "59 s"],
    [60, "1 分", "1 min"],
    [48.4 * 60, "48 分", "48 min"],
    [hour, "1 小时", "1 h"],
    [1.5 * hour, "1.5 小时", "1.5 h"],
    [9.9 * hour, "9.9 小时", "9.9 h"],
    [12.4 * hour, "12 小时", "12 h"],
    [1234 * hour, "1234 小时", "1234 h"],
  ]) {
    assert.equal(zh.durationText(seconds), chinese);
    assert.equal(en.durationText(seconds), english);
  }
  for (const [seconds, chinese, english] of [
    [-3, "0 秒", "0 s"],
    [0, "0 秒", "0 s"],
    [5.9, "5 秒", "5 s"],
    [120, "2 分", "2 min"],
    [hour + 12 * 60 + 5, "1 小时 12 分 5 秒", "1 h 12 min 5 s"],
    [2 * hour + 7, "2 小时 7 秒", "2 h 7 s"],
  ]) {
    assert.equal(zh.exactDuration(seconds), chinese);
    assert.equal(en.exactDuration(seconds), english);
  }
});

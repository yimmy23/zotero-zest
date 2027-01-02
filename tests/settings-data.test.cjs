const test = require("node:test");
const assert = require("node:assert/strict");
const { bugs, config, homepage } = require("../package.json");
const { DEFAULTS } = require("./zotero-fixture.cjs");
const { settings } = require("./settings-fixture.cjs");

const TODAY = "2026-12-30T10:00:00";
const SHOWJCR = "showjcr-jcr";

/** the settings with the data group in front */
function setup(options) {
  const s = settings({ at: TODAY, ...options });
  s.turnTo("set-group-data");
  return {
    ...s,
    button: (label, line) => s.control(label, line && s.row(line)),
    /** press it and let everything it starts come to an end */
    async press(label, line) {
      const node = s.control(label, line && s.row(line));
      assert.ok(node, label);
      node.click();
      await s.pass();
    },
    asked: () => s.did.asked.map(({ title, button }) => [title, button]),
    datasets: () =>
      s.harness.load("src/core/config.ts").zestConfig.get().datasets,
  };
}

const READ = [
  {
    title: "One, two",
    reading: {
      pages: 4,
      seconds: [60, 120, 0, 30],
      days: { "2026-12-29": 150, "2026-12-30": 60 },
    },
  },
  { title: "Never read" },
  { title: "Two", libraryID: 2, reading: { pages: 2, seconds: [45, 45] } },
];

/** the record of every paper, as numbers that can be compared */
const recordOf = (s) =>
  s.library.map((item) => {
    const { readingStore } = s.harness.load("src/reading/store.ts");
    const record = readingStore.getForItem(item);
    return record
      ? {
          total: record.total,
          pages: record.pages,
          page: [...record.page].map(([at, seconds]) => [at, seconds]),
          days: [...record.days].map(([day, seconds]) => [day, seconds]),
        }
      : undefined;
  });

/* ------------------------------------------------------------------ */
/* the reading record                                                  */

for (const format of ["json", "csv"])
  test(`the reading record goes into a ${format} file and comes back whole`, async () => {
    const s = setup({ papers: READ });
    s.answers.file = `/desk/record.${format}`;
    await s.press("set-export", "set-record");
    s.menu().choose(`set-export-${format}`);
    await s.pass();
    assert.deepEqual(s.did.picked.at(-1), {
      title: "export-title",
      mode: "save",
      filters: [[format.toUpperCase(), `*.${format}`]],
      name: `zest-reading-2026-12-30.${format}`,
    });
    assert.deepEqual(s.said(), ["export-done[2]"]);

    const other = setup({
      papers: READ.map((paper) => ({ ...paper, reading: undefined })),
    });
    other.files.set(s.answers.file, s.files.get(s.answers.file));
    other.answers.file = s.answers.file;
    await other.press("set-import", "set-record");
    assert.deepEqual(other.did.asked, [
      {
        title: "import-title",
        text: "import-mode-question[2]",
        button: "import-mode-max",
      },
    ]);
    // 210 and 90 seconds are 0.1 hours
    assert.deepEqual(other.said(), ["import-result[2, 0.1, 0, 0]"]);
    assert.deepEqual(recordOf(other), recordOf(s));
    assert.equal(recordOf(other)[0].total, 210);
    assert.equal(recordOf(other)[1], undefined);
  });

test("two records of one paper: the larger, the sum, or neither", async () => {
  const run = async (answer) => {
    const s = setup({ papers: READ });
    s.answers.file = "/desk/record.json";
    await s.press("set-export", "set-record");
    s.menu().choose("set-export-json");
    await s.pass();
    s.answers.confirm = answer;
    await s.press("set-import", "set-record");
    return [recordOf(s)[0].total, ...s.said()];
  };
  assert.deepEqual(await run(0), [210, "import-result[2, 0.1, 0, 0]"]);
  assert.deepEqual(await run(1), [420, "import-result[2, 0.1, 0, 0]"]);
  // Cancel: the line of the export is still there, nothing was added to it
  assert.deepEqual(await run(2), [210, "export-done[2]"]);
});

test("every way it can go wrong has words, and leaves the record alone", async () => {
  const s = setup({ papers: READ });
  const before = () => recordOf(s);
  const file = (text) => {
    s.answers.file = "/desk/file.json";
    s.files.set(s.answers.file, text);
  };
  file("{");
  await s.press("set-import", "set-record");
  assert.match(s.said().join(), /^import-parse-failed\[SyntaxError/);
  file("[]");
  await s.press("set-import", "set-record");
  assert.deepEqual(s.said(), ["import-nothing"]);
  assert.deepEqual(s.did.asked, []);

  const { zestDB } = s.harness.load("src/core/db.ts");
  const write = zestDB.writeBatch;
  zestDB.writeBatch = async () => {
    throw new Error("disk is full");
  };
  const { readingStore } = s.harness.load("src/reading/store.ts");
  await readingStore.load();
  const known = before();
  file(
    JSON.stringify([
      { libraryID: 1, itemKey: s.library[1].key, pages: 3, page: { 0: 99 } },
    ]),
  );
  await s.press("set-import", "set-record");
  assert.deepEqual(s.said(), ["import-write-failed[Error: disk is full]"]);
  assert.equal(s.find("progress"), null, "no bar is left standing");
  assert.deepEqual(before(), known);
  zestDB.writeBatch = write;

  s.Zotero.File.putContentsAsync = async () => {
    throw new Error("read-only");
  };
  await s.press("set-export", "set-record");
  s.menu().choose("set-export-csv");
  await s.pass();
  assert.deepEqual(s.said(), ["export-failed"]);
});

test("without a record there is no file to choose; without a file nothing is said", async () => {
  const s = setup({ papers: [{}] });
  await s.press("set-export", "set-record");
  s.menu().choose("set-export-json");
  await s.pass();
  assert.deepEqual(s.said(), ["export-nothing"]);
  assert.deepEqual(s.did.picked, []);
  const other = setup({ papers: READ });
  for (const [label, line] of [
    ["set-import", "set-record"],
    ["set-import", "set-config"],
    ["set-export-file", "set-config"],
    ["set-import", "set-table"],
  ])
    await other.press(label, line);
  assert.equal(other.did.picked.length, 4);
  assert.deepEqual(other.said(), []);
  assert.deepEqual(other.did.logged, []);
});

test("where the record is kept, and what Zotero Style left, are behind the arrow", async () => {
  const s = setup();
  const line = s.row("set-record");
  assert.match(line.textContent, /set-record-place\[\/data\/zest\.sqlite\]/);
  assert.equal(s.button("set-record-migrate").shown, false);
  line.querySelector(".zest-set-more").click();
  assert.equal(s.button("set-record-migrate").shown, true);
  await s.press("set-record-migrate");
  assert.deepEqual(s.said(), ["migrate-nothing[0, 0]"]);
});

/* ------------------------------------------------------------------ */
/* all settings                                                        */

/** settings that differ from the shipped ones, with two layouts and a rule */
const CHANGED = {
  "ui.accent": "#8A7BE0",
  "cite.staleDays": 30,
  "column.venue.enable": true,
  "secret.easyscholar": "a key from an old release",
};

async function changed() {
  const s = setup({ prefs: CHANGED });
  s.Services.logins.all.push({
    origin: `chrome://${config.addonRef}`,
    httpRealm: "openai",
    username: "openai",
    password: "sk-very-secret",
  });
  const { zestConfig } = s.harness.load("src/core/config.ts");
  zestConfig.update((draft) => {
    draft.viewGroups.push(
      { id: "a", name: "Skim", columns: [{ dataKey: "title" }] },
      { id: "b", name: "Cite", columns: [{ dataKey: "year" }] },
    );
    draft.tagRules.push({ prefix: "Method/", color: "#ff0000" });
  });
  s.answers.file = "/desk/zest-config.json";
  await s.press("set-export-file", "set-config");
  return s;
}

test("all settings go into one file, without a single key", async () => {
  const s = await changed();
  assert.deepEqual(s.did.picked, [
    {
      title: "set-config-export-title",
      mode: "save",
      filters: [["JSON", "*.json"]],
      name: "zest-config.json",
    },
  ]);
  assert.deepEqual(s.said(), ["set-config-exported[2, 1]"]);
  const text = s.files.get("/desk/zest-config.json");
  assert.doesNotMatch(text, /secret|a key from/i);
  const { prefs } = JSON.parse(text);
  for (const [name, value] of Object.entries(CHANGED))
    assert.equal(prefs[name], name.startsWith("secret.") ? undefined : value);
});

test("the file brings them to another computer, and the controls show it", async () => {
  const from = await changed();
  const s = setup();
  const { zestConfig } = s.harness.load("src/core/config.ts");
  zestConfig.update((draft) => {
    draft.viewGroups.push({
      id: "mine",
      name: "Skim",
      columns: [{ dataKey: "firstCreator" }],
    });
  });
  const bundle = JSON.parse(from.files.get("/desk/zest-config.json"));
  // what this version doesn't know, and what isn't what it says
  bundle.prefs["graph.enable"] = true;
  bundle.prefs["secret.openai"] = "smuggled";
  bundle.prefs["rank.ttlDays"] = "a week";
  s.answers.file = "/desk/zest-config.json";
  s.files.set(s.answers.file, JSON.stringify(bundle));
  await s.press("set-import", "set-config");
  assert.match(s.said().join(), /^set-config-imported\[\d+, 3, 2, 1\]$/);
  assert.equal(s.pref("ui.accent"), "#8A7BE0");
  assert.equal(s.pref("cite.staleDays"), 30);
  assert.equal(s.pref("graph.enable"), undefined);
  assert.equal(s.pref("secret.openai"), undefined);
  assert.equal(
    s.pref("rank.ttlDays"),
    DEFAULTS["extensions.zotero.zest.rank.ttlDays"],
  );
  assert.equal(
    s
      .all("[role=radio]")
      .find((node) => node.getAttribute("aria-checked") === "true").title,
    "set-accent-violet",
  );
  // a layout of the same name is the reader's own and stays
  assert.deepEqual(
    [...zestConfig.get().viewGroups].map(({ id, name }) => [id, name]),
    [
      ["mine", "Skim"],
      ["b", "Cite"],
    ],
  );
});

test("what comes once by itself isn't switched on by a file that only held the default", async () => {
  const s = setup();
  const { importBundle } = s.harness.load("src/core/config.ts");
  for (const name of ["snow", "rank.offerTables"])
    for (const [now, held, then] of [
      [false, true, false],
      [true, false, false],
      [true, true, true],
    ]) {
      s.Zotero.Prefs.set(`${config.prefsPrefix}.${name}`, now, true);
      importBundle({ kind: "zest-config", prefs: { [name]: held } }, false);
      assert.equal(
        s.Zotero.Prefs.get(`${config.prefsPrefix}.${name}`, true),
        then,
      );
    }
});

test("a file of another kind changes nothing and is named as such", async () => {
  const s = setup();
  s.answers.file = "/desk/file.json";
  for (const text of ["{", '{"kind":"other"}', "null"]) {
    s.files.set(s.answers.file, text);
    const written = await s.written(() => s.press("set-import", "set-config"));
    assert.deepEqual(s.said(), ["set-config-import-failed"]);
    assert.equal(written.size, 0);
  }
  s.Zotero.File.putContentsAsync = async () => {
    throw new Error("read-only");
  };
  await s.press("set-export-file", "set-config");
  assert.deepEqual(s.said(), ["export-failed"]);
});

/* ------------------------------------------------------------------ */
/* journals on this computer                                           */

/** ShowJCR's three tables, small; every request is answered by the test */
function withDownload(options) {
  const asked = [];
  const rows = { xr: 1234, cas: 5, jcr: 6 };
  const sheet = (head, line, count) =>
    [head, ...Array.from({ length: count }, (_, i) => line(i))].join("\n");
  const files = {
    xr: sheet(
      "Journal,年份,ISSN,EISSN,大类中文名,大类新锐分区,Top,小类1中文名,小类1新锐分区",
      (i) => `Journal ${i},2026,,,医学,2 区,Top,肿瘤学,1 区`,
      rows.xr,
    ),
    cas: sheet(
      "Journal,年份,ISSN/EISSN,大类,大类分区,Top,小类1,小类1分区",
      (i) => `Journal ${i},2025,,医学,3 [1/2],否, ONCOLOGY 肿瘤学,3 [1/2]`,
      rows.cas,
    ),
    jcr: sheet(
      "Journal,ISSN,EISSN,IF(2025),Category_1,IF Quartile(2025)_1,IF Rank(2025)_1",
      (i) => `Journal ${i},,,5.2,ONCOLOGY,Q1,1/100`,
      rows.jcr,
    ),
  };
  const s = setup({
    ...options,
    mocks: {
      "src/core/http.ts": (real) => {
        real.http.requestResult = (_method, url) =>
          new Promise((resolve) => asked.push({ url, resolve }));
        return real;
      },
    },
  });
  const source = s.harness.load("src/rank/sources/showjcrDownload.ts");
  for (const table of Object.keys(rows))
    source.SHOWJCR_SOURCES[table].rows = rows[table];
  const { lookupDataset } = s.harness.load("src/rank/sources/localDataset.ts");
  const tableOf = (url) =>
    Object.keys(rows).find((table) => url === source.showJCRURL(table));
  return {
    ...s,
    asked,
    lookupDataset,
    page: source.SHOWJCR_PAGE,
    line: () => s.row("set-tables"),
    /** answer the request that is waiting; its table */
    async arrive(answer) {
      const { url, resolve } = asked.shift();
      const table = tableOf(url);
      resolve(answer ?? { kind: "ok", status: 200, value: files[table] });
      await s.pass();
      return table;
    },
    about: () =>
      s.row("set-tables").querySelector(".zest-set-about").textContent,
    trash: () => s.control("set-table-remove", s.row("set-tables")),
  };
}
const ALL =
  "set-tables-one[set-tables-xr, 2026, 1,234] & set-tables-one[set-tables-cas, 2025, 5] & set-tables-one[set-tables-jcr, 2025, 6]";
const DOWN = { kind: "unreachable", status: 0, value: null };

test("one press brings three tables, one after the other, each of use at once", async () => {
  const s = withDownload();
  assert.equal(s.about(), "set-tables-about[2026, 2025, 2025]");
  assert.equal(s.trash().hidden, true);
  assert.deepEqual(s.asked, []);
  await s.press("set-tables-get");
  assert.equal(s.asked.length, 1);
  assert.deepEqual(s.said(), ["set-tables-busy[set-tables-xr, 1, 3]"]);
  assert.equal(await s.arrive(), "xr");
  assert.equal(s.lookupDataset("journal 2")[0].value, "医学2区");
  assert.deepEqual(s.said(), ["set-tables-busy[set-tables-jcr, 2, 3]"]);
  assert.equal(
    s.about(),
    "set-tables-partly[set-tables-one[set-tables-xr, 2026, 1,234], set-tables-cas & set-tables-jcr]",
  );
  assert.equal(await s.arrive(), "jcr");
  assert.equal(await s.arrive(), "cas");
  assert.deepEqual(s.said(), [`set-tables-done[${ALL}]`]);
  assert.equal(s.about(), `set-tables-here[${ALL}]`);
  // the same bytes again are of no use
  assert.equal(s.control("set-tables-update", s.line()).hidden, true);
  // they have a line of their own and aren't listed with the reader's tables
  assert.equal(s.row("set-table").querySelector(".zest-set-entry"), null);

  assert.equal(s.pref("rank.offerTables"), true);
  s.answers.confirm = true;
  s.trash().click();
  await s.pass();
  assert.deepEqual(s.did.asked, [
    {
      title: "set-table-remove-title[set-tables]",
      text: "set-table-remove-text",
      button: "set-table-remove-button",
    },
  ]);
  assert.equal(s.about(), "set-tables-about[2026, 2025, 2025]");
  assert.equal(s.trash().hidden, true);
  assert.equal(s.pref("rank.offerTables"), false, "not offered again");
  assert.equal(s.lookupDataset("journal 2").length, 0);
  assert.equal(s.files.has(`/data/zest-datasets/${SHOWJCR}.json`), false);
  assert.deepEqual(s.did.logged, []);
});

test("the host gone after one table: that one stays, the rest isn't tried, and a retry brings only the rest", async () => {
  const s = withDownload();
  await s.press("set-tables-get");
  await s.arrive();
  assert.equal(await s.arrive(DOWN), "jcr");
  assert.deepEqual(s.asked, []);
  assert.deepEqual(s.said(), [
    "set-tables-unreachable[set-tables-jcr & set-tables-cas]",
  ]);
  assert.equal(s.lookupDataset("journal 2").length, 3);
  await s.press("set-tables-browser");
  assert.deepEqual(s.did.launched, [s.page]);
  await s.press("notice-retry");
  assert.deepEqual(s.said(), ["set-tables-busy[set-tables-jcr, 1, 2]"]);
  // anything else that goes wrong is that table's own
  assert.equal(
    await s.arrive({ kind: "ok", status: 200, value: "<html>" }),
    "jcr",
  );
  assert.equal(await s.arrive(), "cas");
  assert.deepEqual(s.said(), ["set-tables-failed[set-tables-jcr]"]);
  await s.press("notice-retry");
  assert.equal(await s.arrive(), "jcr");
  assert.deepEqual(s.said(), [`set-tables-done[${ALL}]`]);
});

test("who has an older year is offered an update of that table alone", async () => {
  const s = withDownload();
  await s.press("set-tables-get");
  for (let i = 0; i < 3; i++) await s.arrive();
  s.answers.file = "/desk/XR.csv";
  s.files.set(
    s.answers.file,
    "Journal,年份,ISSN,EISSN,大类中文名,大类新锐分区,Top\nJournal 2,2025,,,化学,4 区,—",
  );
  await s.press("set-import", "set-table");
  assert.equal(s.lookupDataset("journal 2")[0].value, "化学4区");
  assert.equal(s.row("set-table").querySelector(".zest-set-entry"), null);
  await s.press("set-tables-update");
  assert.equal(await s.arrive(), "xr");
  assert.deepEqual(s.asked, []);
  assert.equal(s.lookupDataset("journal 2")[0].value, "医学2区");
});

test("a table whose file is gone or damaged counts as missing and can be had again", async () => {
  const s = withDownload();
  await s.press("set-tables-get");
  for (let i = 0; i < 3; i++) await s.arrive();
  s.files.set(`/data/zest-datasets/${SHOWJCR}.json`, '{"v":2,"rows":[[');
  const again = s.harness
    .load("src/rank/sources/localDataset.ts")
    .loadDatasets();
  await s.pass();
  await again;
  await s.press("set-tables-complete");
  assert.equal(await s.arrive(), "jcr");
  assert.equal(s.about(), `set-tables-here[${ALL}]`);
});

test("what was started here goes on after the settings are closed, and is said in the library", async () => {
  const s = withDownload();
  await s.press("set-tables-get");
  s.close();
  s.Services.focus.activeWindow = s.main;
  for (let i = 0; i < 3; i++) await s.arrive();
  assert.deepEqual(s.notices(), [`set-tables-done[${ALL}]`]);
  assert.equal(
    s.open().row("set-tables").querySelector(".zest-set-about").textContent,
    `set-tables-here[${ALL}]`,
  );
  assert.deepEqual(s.did.logged, []);
});

test("a table of one's own is read, listed with its size, and used", async () => {
  const s = setup();
  s.answers.file = "/desk/Our list.csv";
  s.files.set(
    s.answers.file,
    "name,issn,grade\nJournal A,0028-0836,1区\nJournal B,,2区\n",
  );
  assert.equal(s.row("set-table").querySelector(".zest-set-entry"), null);
  await s.press("set-import", "set-table");
  assert.deepEqual(s.said(), ["set-table-done[Our list, 2]"]);
  const entry = s.row("set-table").querySelector(".zest-set-entry");
  assert.match(entry.textContent, /^Our list\s*set-table-size\[2, grade\]/);
  const { lookupDataset } = s.harness.load("src/rank/sources/localDataset.ts");
  assert.equal(lookupDataset("", "0028-0836")[0].value, "1区");

  s.answers.confirm = false;
  entry.querySelector("button").click();
  await s.pass();
  assert.equal(s.datasets().length, 1);
  s.answers.confirm = true;
  entry.querySelector("button").click();
  await s.pass();
  assert.deepEqual(s.asked(), [
    ["set-table-remove-title[Our list]", "set-table-remove-button"],
    ["set-table-remove-title[Our list]", "set-table-remove-button"],
  ]);
  assert.equal(s.datasets().length, 0);
  assert.equal(s.row("set-table").querySelector(".zest-set-entry"), null);
  assert.equal(lookupDataset("", "0028-0836").length, 0);
});

test("a table without journals, or one that can't be read or kept, is refused in words", async () => {
  const s = setup();
  s.answers.file = "/desk/list.csv";
  s.files.set(s.answers.file, "colour,size\nred,3\n");
  await s.press("set-import", "set-table");
  assert.deepEqual(s.said(), ["set-table-empty"]);
  s.answers.file = "/desk/list.json";
  s.files.set(s.answers.file, "[{");
  await s.press("set-import", "set-table");
  assert.match(s.said().join(), /^set-table-failed\[SyntaxError/);
  assert.deepEqual([...s.datasets()], []);
});

test("a table that is newly there or gone leaves what was looked up online before", async () => {
  const s = setup();
  const { cache } = s.harness.load("src/core/storage.ts");
  const kept = () => cache.get("rank", "issn:0028-0836", (data) => data);
  const look = () => cache.set("rank", "issn:0028-0836", { values: [] });
  s.answers.file = "/desk/list.csv";
  s.files.set(s.answers.file, "name,grade\nJournal A,1区\n");
  look();
  await s.press("set-import", "set-table");
  assert.ok(kept());
  s.row("set-table").querySelector(".zest-set-entry button").click();
  await s.pass();
  assert.ok(kept());
  s.row("set-lookup").querySelector(".zest-set-more").click();
  await s.press("set-lookup-clear");
  assert.equal(kept(), undefined);
  assert.deepEqual(s.said(), ["set-lookup-cleared"]);
});

/* ------------------------------------------------------------------ */

test("the syntheses say where they are kept, and that they don't go elsewhere by themselves", () => {
  const s = setup();
  const text = s.row("matrix-title").textContent;
  assert.match(text, /set-synthesis-about/);
  assert.match(text, /set-record-place\[[^\]]*zest-synthesis\.json\]/);
  assert.match(text, /set-synthesis-move/);
});

test("the guide and the place for problems are the ones this copy came with", async () => {
  const s = setup();
  await s.press("set-about-guide");
  await s.press("set-about-report");
  assert.deepEqual(s.did.launched, [homepage, bugs.url]);
});

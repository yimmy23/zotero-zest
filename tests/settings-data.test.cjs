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

/** ShowJCR's download, answered by the test */
function withDownload(options) {
  const asked = [];
  const s = setup({
    ...options,
    mocks: {
      "src/rank/sources/showjcrDownload.ts": {
        SHOWJCR_YEAR: 2025,
        downloadShowJCR: () =>
          new Promise((resolve, reject) => asked.push({ resolve, reject })),
      },
    },
  });
  const { lookupDataset, saveShowJCRDataset } = s.harness.load(
    "src/rank/sources/localDataset.ts",
  );
  return {
    ...s,
    asked,
    lookupDataset,
    async arrive() {
      asked.shift().resolve(
        await saveShowJCRDataset({
          name: "ShowJCR 2025",
          fields: ["sciif", "sci"],
          rows: Array.from({ length: 1234 }, (_, i) => ({
            name: `Journal ${i}`,
            fields: { sciif: "5.2", sci: "Q1" },
          })),
        }),
      );
      await s.pass();
    },
    about: () => s.row("ShowJCR").querySelector(".zest-set-about").textContent,
    trash: () => s.control("set-table-remove", s.row("ShowJCR")),
  };
}

test("ShowJCR is downloaded once asked for, and says what is there", async () => {
  const s = withDownload();
  assert.equal(s.about(), "set-showjcr-about[2025]");
  assert.equal(s.trash().hidden, true);
  assert.deepEqual(s.asked, []);
  await s.press("set-showjcr-get");
  assert.equal(s.asked.length, 1);
  assert.deepEqual(s.said(), ["set-showjcr-busy"]);
  await s.arrive();
  assert.deepEqual(s.said(), ["set-showjcr-done[1,234]"]);
  assert.equal(s.about(), "set-showjcr-here[1,234]");
  assert.ok(s.button("set-showjcr-again"));
  assert.equal(s.lookupDataset("journal 7")[0].value, "5.2");
  // it has a line of its own and isn't listed with the reader's tables
  assert.equal(s.row("set-table").textContent.includes("ShowJCR"), false);

  s.answers.confirm = false;
  s.trash().click();
  await s.pass();
  assert.deepEqual(s.asked, []);
  assert.deepEqual(s.did.asked, [
    {
      title: "set-table-remove-title[ShowJCR]",
      text: "set-table-remove-text",
      button: "set-table-remove-button",
    },
  ]);
  assert.equal(s.about(), "set-showjcr-here[1,234]");
  s.answers.confirm = true;
  s.trash().click();
  await s.pass();
  assert.equal(s.about(), "set-showjcr-about[2025]");
  assert.equal(s.trash().hidden, true);
  assert.equal(s.lookupDataset("journal 7").length, 0);
  assert.equal(s.files.has(`/data/zest-datasets/${SHOWJCR}.json`), false);
});

test("a download that fails keeps what was there and can be tried again", async () => {
  const s = withDownload();
  await s.press("set-showjcr-get");
  await s.arrive();
  await s.press("set-showjcr-again");
  s.asked.shift().reject(new Error("no network"));
  await s.pass();
  assert.deepEqual(s.said(), ["set-showjcr-failed"]);
  assert.equal(s.about(), "set-showjcr-here[1,234]");
  assert.equal(s.lookupDataset("journal 7").length, 2);
  await s.press("notice-retry");
  assert.deepEqual(s.said(), ["set-showjcr-busy"]);
  await s.arrive();
  assert.deepEqual(s.said(), ["set-showjcr-done[1,234]"]);
});

test("what was started here goes on after the settings are closed, and is said in the library", async () => {
  const s = withDownload();
  await s.press("set-showjcr-get");
  s.close();
  s.Services.focus.activeWindow = s.main;
  await s.arrive();
  assert.deepEqual(s.notices(), ["set-showjcr-done[1,234]"]);
  assert.equal(
    s.open().row("ShowJCR").querySelector(".zest-set-about").textContent,
    "set-showjcr-here[1,234]",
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

test("a table that is newly there or gone makes what was looked up before out of date", async () => {
  const s = setup();
  const { cache } = s.harness.load("src/core/storage.ts");
  const kept = () => cache.get("rank", "issn:0028-0836", (data) => data);
  const look = () => cache.set("rank", "issn:0028-0836", { values: [] });
  s.answers.file = "/desk/list.csv";
  s.files.set(s.answers.file, "name,grade\nJournal A,1区\n");
  look();
  await s.press("set-import", "set-table");
  assert.equal(kept(), undefined);
  look();
  s.row("set-table").querySelector(".zest-set-entry button").click();
  await s.pass();
  assert.equal(kept(), undefined);
  look();
  s.row("set-lookup").querySelector(".zest-set-more").click();
  await s.press("set-lookup-clear");
  assert.equal(kept(), undefined);
  assert.deepEqual(s.said(), ["set-lookup-cleared"]);
});

/* ------------------------------------------------------------------ */

test("the guide and the place for problems are the ones this copy came with", async () => {
  const s = setup();
  await s.press("set-about-guide");
  await s.press("set-about-report");
  assert.deepEqual(s.did.launched, [homepage, bugs.url]);
});

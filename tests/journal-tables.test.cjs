const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers");
const { createHarness } = require("./helpers.cjs");

/**
 * The downloaded tables, the cache and the two sources together: what a paper
 * shows, and who was asked for it. Everything but the network, the disk and
 * the preferences is the real thing.
 */

const XR = (name, issns, zone, more = {}) => ({
  name,
  ...(issns ? { issn: issns } : {}),
  fields: { xr: zone, ...more },
});
const CAS = (name, issns, zone, more = {}) => ({
  name,
  ...(issns ? { issn: issns } : {}),
  fields: { sciUp: zone, ...more },
});
/** categories: "ONCOLOGY Q1 2/200" */
const JCR = (name, issns, sciif, ...categories) => {
  const fields = { sciif };
  const quartiles = [];
  categories.forEach((text, i) => {
    const [, subject, quartile, rank] = /^(.*) (Q\d|N\/A) (\S+)$/.exec(text);
    fields[`Category_${i + 1}`] = subject;
    fields[`IF Quartile(2025)_${i + 1}`] = quartile;
    fields[`IF Rank(2025)_${i + 1}`] = rank;
    if (quartile !== "N/A") quartiles.push(quartile);
  });
  if (quartiles.length) fields.sci = quartiles.join(" / ");
  return { name, ...(issns ? { issn: issns } : {}), fields };
};
const NAMES = {
  xr: "ShowJCR XR 2026",
  cas: "ShowJCR CAS 2025",
  jcr: "ShowJCR 2025",
};

const es = (values) => ({
  values: Object.entries(values).map(([field, value]) => ({
    field,
    value,
    source: "easyscholar",
  })),
});
const oa = (name, issns, oa2yr) => ({
  name,
  issn: issns[0],
  issns,
  values: oa2yr ? [{ field: "oa2yr", value: oa2yr, source: "openalex" }] : [],
});

async function fixture({
  tables = {},
  own,
  prefs = {},
  easyscholar = () => es({}),
  openalex = () => null,
  records = {},
  files,
  age = 0,
} = {}) {
  const entries = new Map(Object.entries(records));
  const asked = [];
  const down = new Set();
  const jobs = [];
  const settings = {
    "rank.useEasyScholar": true,
    "rank.useOpenAlex": true,
    ...prefs,
  };
  const disk = new Map(files);
  let config = { datasets: [] };
  let count = 0;
  const h = createHarness({
    mocks: {
      "src/utils/prefs.ts": {
        getPref: (key) => settings[key],
        getNumPref: () => 30,
      },
      "src/utils/timers.ts": {
        setTimeout: (run) => jobs.push(run),
        clearTimeout() {},
      },
      "src/core/config.ts": {
        zestConfig: {
          get: () => config,
          update(change) {
            config = JSON.parse(JSON.stringify(config));
            change(config);
          },
          async flush() {},
        },
        ConfigStore: { LIMITS: { datasets: 20 } },
        newId: () => `own-${++count}`,
      },
      "src/core/storage.ts": {
        cache: {
          configure() {},
          get(_ns, key, sanitize) {
            const data = sanitize(entries.get(key));
            return data ? { data, age } : undefined;
          },
          set: (_ns, key, value) =>
            entries.set(key, JSON.parse(JSON.stringify(value))),
          clear: () => entries.clear(),
          remove: (_ns, key) => entries.delete(key),
        },
      },
      "src/core/http.ts": {
        http: {
          recentlyUnreachable: (url) =>
            [...down].some((host) => url.includes(host)),
          throttledFor: () => 0,
        },
      },
      "src/rank/sources/easyscholar.ts": {
        easyScholarBlocked: () => false,
        async fetchEasyScholar(title) {
          asked.push(`easyScholar ${title}`);
          return easyscholar(title, down);
        },
      },
      "src/rank/sources/openalex.ts": {
        async fetchOpenAlexByISSN(id) {
          asked.push(`OpenAlex ${id}`);
          return openalex(id, down);
        },
        async fetchOpenAlexByDOI() {
          return null;
        },
        async fetchOpenAlexByName(title) {
          asked.push(`OpenAlex ${title}`);
          return openalex(title, down);
        },
      },
    },
    globals: {
      PathUtils: { join: (...parts) => parts.join("/") },
      IOUtils: {
        exists: async (path) => disk.has(path),
        read: async (path) => disk.get(path),
        async makeDirectory() {},
        async writeUTF8(path, text) {
          if (disk.full) throw new Error("disk is full");
          disk.set(path, text);
        },
        remove: async (path) => disk.delete(path),
      },
      Zotero: {
        locale: "en-US",
        DataDirectory: { dir: "" },
        File: {
          getContentsAsync: async (path) => disk.get(path),
          putContentsAsync: async (path, text) => disk.set(path, text),
        },
        Promise: { delay: async () => {} },
        Items: { get: (id) => papers.get(id) },
      },
    },
  });
  const logged = [];
  h.context.ztoolkit = { log: (...args) => logged.push(args) };
  const papers = new Map();
  const dataset = h.load("src/rank/sources/localDataset.ts");
  const rank = h.load("src/rank/index.ts");
  const put = (table, rows) =>
    dataset.saveShowJCRDataset({
      table,
      name: NAMES[table],
      rows,
      fields: [],
    });
  for (const [table, rows] of Object.entries(tables)) await put(table, rows);
  if (own) await dataset.saveDataset("own", own);
  const paper = (publicationTitle, ISSN = "") => {
    const item = {
      id: papers.size + 1,
      getField: (field) => ({ publicationTitle, ISSN })[field] || "",
    };
    papers.set(item.id, item);
    return item;
  };
  const values = (record) =>
    Object.fromEntries(
      (record?.values ?? []).map(({ field, value }) => [field, value]),
    );
  return {
    ...h,
    rank,
    dataset,
    put,
    paper,
    settings,
    entries,
    down,
    disk,
    jobs,
    logged,
    config: () => config,
    /** who was asked since the last time this was read */
    asked: () => asked.splice(0),
    shown: (item) => values(rank.getJournalRecord(item)),
    lookUp: async (item, force) =>
      values(await rank.lookupJournal(item, force)),
  };
}

const A = "0340-7004";
const B = "1432-0851";
const C = "0028-4793";
const D = "1533-4406";

/* ------------------------------------------------------------------ */
/* nobody is asked for what is here                                    */

test("a journal the tables have asks nobody: not on an update, not while browsing, not in a batch", async () => {
  const h = await fixture({
    prefs: { "rank.autoFetch": true },
    tables: {
      xr: [XR("Journal A", `${A}, ${B}`, "医学2区")],
      cas: [CAS("Journal A", `${A}, ${B}`, "医学3区")],
      jcr: [JCR("Journal A", `${A}, ${B}`, "5.2", "ONCOLOGY Q1 2/200")],
    },
  });
  const a = h.paper("Journal A", A);
  const all = { xr: "医学2区", sciUp: "医学3区", sci: "Q1", sciif: "5.2" };
  assert.deepEqual(await h.lookUp(a), all);
  assert.deepEqual(await h.lookUp(a, true), all);
  assert.equal(h.rank.requestJournalRecord(a).values.length, 4);
  assert.equal(h.rank.journalIsOpen(a), false);
  assert.deepEqual(h.asked(), []);
  assert.equal(h.jobs.length, 0);
  assert.equal(h.entries.size, 0);
});

test("a table without the journal has said there is no zone; one that isn't here has said nothing", async () => {
  const jcr = [JCR("Journal A", A, "5.2", "ONCOLOGY Q1 2/200")];
  const only = await fixture({ tables: { jcr } });
  await only.lookUp(only.paper("Journal A", A));
  assert.deepEqual(only.asked(), ["easyScholar Journal A"]);

  const h = await fixture({
    tables: {
      jcr,
      xr: [XR("Another", C, "医学2区")],
      cas: [CAS("Another", C, "医学2区")],
    },
  });
  await h.lookUp(h.paper("Journal A", A), true);
  assert.deepEqual(h.asked(), []);
  // nor is there a quartile to be had where JCR gives none
  await h.put("jcr", [JCR("Journal A", A, "0.4", "HISTORY N/A N/A")]);
  assert.deepEqual(await h.lookUp(h.paper("Journal A", A)), { sciif: "0.4" });
  assert.deepEqual(h.asked(), []);
});

test("a missing CAS zone is nobody's business unless CAS is shown", async () => {
  const tables = {
    xr: [XR("Journal A", A, "医学2区")],
    jcr: [JCR("Journal A", A, "5.2", "ONCOLOGY Q1 2/200"), JCR("B", B, "1.0")],
  };
  for (const fields of ["xr, sci, sciif", "sciUp, sci, sciif"]) {
    const h = await fixture({ tables, prefs: { "rank.fields": fields } });
    // neither where XinRui has the journal nor where it doesn't
    await h.lookUp(h.paper("Journal A", A), true);
    await h.lookUp(h.paper("B", B), true);
    assert.deepEqual(h.asked(), [], fields);
  }
  const both = await fixture({
    tables,
    prefs: { "rank.fields": "xr, xrWarn, sciUp, sci, sciif" },
  });
  await both.lookUp(both.paper("Journal A", A));
  assert.deepEqual(both.asked(), ["easyScholar Journal A"]);
});

test("a field the tables don't have is asked for once, and only from who can have it", async () => {
  const h = await fixture({
    prefs: { "rank.fields": "xr, pku" },
    tables: {
      xr: [XR("Journal A", A, "医学2区")],
      jcr: [JCR("Journal A", A, "5.2", "ONCOLOGY Q1 2/200")],
    },
    easyscholar: () => es({ pku: "核心", xr: "医学4区", xrTop: "医学TOP" }),
  });
  const a = h.paper("Journal A", A);
  // the zone of one edition and the Top mark of another don't belong together
  assert.deepEqual(await h.lookUp(a), {
    xr: "医学2区",
    sci: "Q1",
    sciif: "5.2",
    pku: "核心",
  });
  assert.deepEqual(h.asked(), ["easyScholar Journal A"]);
  await h.lookUp(a);
  assert.deepEqual(h.asked(), []);
  await h.lookUp(a, true);
  assert.deepEqual(h.asked(), ["easyScholar Journal A"]);
  // without the table, what easyScholar said of it counts again
  await h.dataset.removeDataset("showjcr-xr");
  assert.equal(h.shown(a).xr, "医学4区");
  assert.equal(h.shown(a).xrTop, "医学TOP");
});

test("OpenAlex's metric and a column of one's own are not easyScholar's to know", async () => {
  const tables = {
    xr: [XR("Journal A", A, "医学2区")],
    jcr: [JCR("Journal A", A, "5.2", "ONCOLOGY Q1 2/200")],
  };
  const metric = await fixture({
    tables,
    prefs: { "if.field": "oa2yr" },
    openalex: () => oa("Journal A", [A], "3.1"),
  });
  assert.equal(
    (await metric.lookUp(metric.paper("Journal A", A))).oa2yr,
    "3.1",
  );
  assert.deepEqual(metric.asked(), [`OpenAlex ${A}`]);

  const own = await fixture({
    tables,
    prefs: { "rank.fields": "grade, xr" },
    own: {
      name: "own",
      fields: ["grade"],
      rows: [{ name: "Elsewhere", fields: { grade: "A" } }],
    },
  });
  await own.lookUp(own.paper("Journal A", A), true);
  assert.deepEqual(own.asked(), []);
});

test("without a figure in JCR its stand-in is asked for, unless only the standard one counts", async () => {
  const tables = {
    xr: [XR("Journal A", A, "医学2区"), XR("Journal B", C, "医学4区")],
    jcr: [JCR("Journal A", A, "N/A"), JCR("Journal B", C, "<0.1")],
  };
  for (const [standardOnly, expected] of [
    [false, [`OpenAlex ${A}`]],
    [true, []],
  ]) {
    const h = await fixture({
      tables,
      prefs: { "if.standardOnly": standardOnly },
      openalex: () => oa("Journal A", [A], "0.3"),
    });
    await h.lookUp(h.paper("Journal A", A));
    assert.deepEqual(h.asked(), expected);
    await h.lookUp(h.paper("Journal B", C));
    assert.deepEqual(h.asked(), [], "<0.1 is a figure");
  }
});

/* ------------------------------------------------------------------ */
/* a journal that no table has                                         */

test("unknown here: OpenAlex confirms an identifier, the tables are read again, and easyScholar is spared", async () => {
  const h = await fixture({
    tables: {
      xr: [XR("Journal A", A, "医学2区")],
      jcr: [JCR("Journal A", A, "5.2", "ONCOLOGY Q1 2/200")],
    },
    openalex: () => oa("Journal A", [A, B], "3.1"),
  });
  const a = h.paper("J. A.", B);
  assert.equal((await h.lookUp(a)).xr, "医学2区");
  assert.deepEqual(h.asked(), [`OpenAlex ${B}`]);
  assert.equal(h.shown(a).xr, "医学2区");
});

test("each source pauses by itself", async () => {
  const sources = {
    easyscholar: () => es({ xr: "医学1区" }),
    openalex: () => oa("Journal A", [A], "3.1"),
  };
  const noOA = await fixture(sources);
  noOA.down.add("openalex");
  assert.deepEqual(await noOA.lookUp(noOA.paper("Journal A", A)), {
    xr: "医学1区",
  });
  assert.deepEqual(noOA.asked(), ["easyScholar Journal A"]);
  const noES = await fixture(sources);
  noES.down.add("easyscholar");
  assert.deepEqual(await noES.lookUp(noES.paper("Journal A", A)), {
    oa2yr: "3.1",
  });
  assert.deepEqual(noES.asked(), [`OpenAlex ${A}`]);
  for (const h of [noOA, noES])
    assert.equal(
      [...h.entries.values()].every(({ partial }) => partial),
      true,
      "the one that was left out is asked again later",
    );
});

test("an update that gets no answer keeps what was there", async () => {
  let works = true;
  const h = await fixture({
    easyscholar: () =>
      works ? es({ pku: "核心" }) : { values: [], error: "network" },
    openalex: () => oa("Journal A", [A], "3.1"),
  });
  const a = h.paper("Journal A", A);
  await h.lookUp(a);
  works = false;
  assert.equal((await h.lookUp(a, true)).pku, "核心");
  assert.equal(h.shown(a).pku, "核心");
});

test("a Chinese journal is asked for by the title on the paper, whatever OpenAlex calls it", async () => {
  const title = "中华医学杂志";
  const issn = "0376-2491";
  for (const other of ["Zhonghua yixue zazhi", "National Medical Journal"]) {
    const h = await fixture({
      prefs: { "rank.fields": "xr, pku" },
      easyscholar: (name) => es(name === title ? { pku: "核心" } : {}),
      openalex: () => oa(other, [issn], "0.60"),
    });
    const a = h.paper(title, issn);
    assert.equal((await h.lookUp(a)).pku, "核心");
    assert.deepEqual(h.asked(), [`OpenAlex ${issn}`, `easyScholar ${title}`]);
    assert.equal(h.shown(a).pku, "核心");
    await h.lookUp(a);
    assert.deepEqual(h.asked(), []);
    // another title with this ISSN has nothing of it, and changes nothing here
    const b = h.paper(other, issn);
    assert.equal(h.shown(b).pku, undefined);
    assert.equal((await h.lookUp(b)).pku, undefined);
    assert.equal(h.shown(a).pku, "核心");
  }
});

test("a Chinese title isn't content with what the English one came to", async () => {
  const issn = "0376-2491";
  const h = await fixture({
    prefs: { "rank.fields": "pku" },
    easyscholar: (name) => es(name === "中华医学杂志" ? { pku: "核心" } : {}),
    openalex: () => oa("Zhonghua yixue zazhi", [issn], "0.60"),
  });
  await h.lookUp(h.paper("Zhonghua yixue zazhi", issn));
  h.asked();
  assert.equal((await h.lookUp(h.paper("中华医学杂志", issn))).pku, "核心");
});

/* ------------------------------------------------------------------ */
/* the cache                                                           */

test("tables come and go without taking along what was looked up", async () => {
  const h = await fixture({
    prefs: { "rank.fields": "xr, pku" },
    easyscholar: () => es({ xr: "医学4区", sci: "Q4", pku: "核心" }),
    openalex: () => oa("Journal A", [A], "3.1"),
  });
  const a = h.paper("Journal A", A);
  await h.lookUp(a);
  h.asked();
  await h.put("xr", [XR("Journal A", A, "医学2区")]);
  await h.put("jcr", [JCR("Journal A", A, "5.2", "ONCOLOGY N/A N/A")]);
  const { oa2yr, ...rest } = h.shown(a);
  assert.equal(oa2yr, "3.1");
  assert.deepEqual(rest, { xr: "医学2区", sciif: "5.2", pku: "核心" });
  await h.lookUp(a);
  assert.deepEqual(h.asked(), []);
  for (const { values } of h.entries.values())
    assert.ok(values.every(({ source }) => source !== "dataset"));
});

test("a field added to the list later is asked for when it comes up, by nobody who has answered", async () => {
  const h = await fixture({
    prefs: { "rank.autoFetch": true },
    tables: {
      xr: [XR("Journal A", A, "医学2区")],
      jcr: [JCR("Journal A", A, "5.2", "ONCOLOGY Q1 2/200")],
    },
    easyscholar: () => es({ pku: "核心" }),
  });
  const a = h.paper("Journal A", A);
  h.rank.startRankService(() => {});
  h.rank.requestJournalRecord(a);
  assert.equal(h.jobs.length, 0);
  h.settings["rank.fields"] = "xr, pku";
  h.rank.requestJournalRecord(a);
  assert.equal(h.jobs.length, 1);
  h.jobs.pop()();
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  assert.equal(h.shown(a).pku, "核心");
  // easyScholar has had its say about this journal
  h.settings["rank.fields"] = "xr, pku, cssci";
  h.rank.requestJournalRecord(a);
  assert.equal(h.jobs.length, 0);
  assert.deepEqual(h.asked(), ["easyScholar Journal A"]);
});

/* ------------------------------------------------------------------ */
/* one journal in three tables                                         */

test("a row that lacks an ISSN or spells the title differently is found through the others", async () => {
  const h = await fixture({
    tables: {
      xr: [XR("JACC-Journal of the American College", A, "医学1区")],
      cas: [CAS("Journal of the American College", B, "医学2区")],
      jcr: [
        JCR("Journal of the American College", `${A}, ${B}`, "9", "X Q1 1/9"),
      ],
    },
  });
  const all = { xr: "医学1区", sciUp: "医学2区", sci: "Q1", sciif: "9" };
  const name = "Journal of the American College";
  for (const issn of [`${A}, ${B}`, A, B, ""])
    assert.deepEqual(h.shown(h.paper(name, issn)), all, issn);
  // an ISSN of some other journal among them, known here or not
  assert.deepEqual(h.shown(h.paper(name, `${A}, ${C}`)), {});
  await h.put("xr", [XR("Journal", A, "医学1区"), XR("Other", C, "医学4区")]);
  assert.deepEqual(h.shown(h.paper(name, `${A}, ${C}`)), {});
});

test("each table may lack another ISSN of the paper, as long as one journal has them all", async () => {
  const h = await fixture({
    tables: {
      xr: [XR("Journal A", A, "医学1区")],
      cas: [CAS("Journal A", B, "医学2区")],
    },
  });
  assert.deepEqual(h.shown(h.paper("Journal A", `${A}, ${B}`)), {
    xr: "医学1区",
    sciUp: "医学2区",
  });
});

test("the same title with a new ISSN is the same journal only where no other has that title", async () => {
  const h = await fixture({
    tables: {
      xr: [
        XR("IEEE Transactions on Networking", C, "计算机科学2区"),
        XR("HEART RHYTHM", A, "医学2区"),
        XR("Heart Rhythm", B, "医学4区"),
      ],
      jcr: [
        JCR("IEEE Transactions on Networking", D, "3.6", "X Q2 3/9"),
        JCR("Heart Rhythm", A, "5.6", "X Q1 1/9"),
      ],
    },
  });
  assert.equal(
    h.shown(h.paper("IEEE Transactions on Networking", D)).xr,
    "计算机科学2区",
  );
  assert.equal(h.shown(h.paper("Heart Rhythm", A)).xr, "医学2区");
  assert.deepEqual(h.shown(h.paper("Heart Rhythm", B)), { xr: "医学4区" });
  // the title alone: JCR has one journal of that name, and its ISSN decides
  assert.equal(h.shown(h.paper("Heart Rhythm")).xr, "医学2区");
});

test("one's own table answers first, field by field, and links nothing", async () => {
  const h = await fixture({
    own: {
      name: "own",
      fields: ["xr"],
      rows: [{ name: "Journal A", issn: `${A}, ${C}`, fields: { xr: "A" } }],
    },
    tables: {
      xr: [XR("Journal A", A, "医学2区", { xrSmall: "肿瘤学1区" })],
      cas: [CAS("Journal C", C, "化学1区")],
    },
  });
  assert.deepEqual(h.shown(h.paper("Journal A", A)), {
    xr: "A",
    xrSmall: "肿瘤学1区",
  });
});

/* ------------------------------------------------------------------ */
/* the files                                                           */

const OLD_FILE = "/zest-datasets/showjcr-jcr.json";
const old = {
  v: 1,
  name: "ShowJCR 2025",
  rows: [
    {
      ...JCR("Journal A", `${A}, ${B}`, "5.8", "X Q2 50/183", "Y Q1 1/9"),
      jcr: {
        year: 2025,
        impactFactor: 5.8,
        source: "dataset",
        provider: "showjcr",
        percentileMethod: "rank",
        categories: [
          { name: "X", rank: "50/183", quartile: "Q2", percentile: 1 },
          { name: "Y", rank: "1/9", quartile: "Q1", percentile: 1 },
        ],
      },
    },
  ],
};
async function upgraded(contents, full) {
  const h = await fixture({ files: [[OLD_FILE, contents]] });
  h.disk.full = full;
  h.config().datasets.push({
    id: "showjcr-jcr",
    name: "ShowJCR 2025",
    rows: 1,
    fields: ["sciif", "Category_1"],
    updated: 1,
  });
  await h.dataset.loadDatasets();
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  return h;
}

test("the file of 2.0.0 is read and written anew once; when that fails it stays and works", async () => {
  const before = JSON.stringify(old);
  for (const full of [false, true]) {
    const h = await upgraded(before, full);
    const a = h.paper("Journal A", A);
    assert.deepEqual(h.shown(a), { sci: "Q1 / Q2", sciif: "5.8" });
    const { jcr } = h.rank.getJournalRecord(a);
    assert.deepEqual(
      Array.from(jcr.categories, ({ name, rank }) => [name, rank]),
      [
        ["X", "50/183"],
        ["Y", "1/9"],
      ],
    );
    assert.equal(h.logged.length, full ? 1 : 0);
    const after = h.disk.get(OLD_FILE);
    if (full) assert.equal(after, before);
    else {
      assert.deepEqual(JSON.parse(after), {
        v: 2,
        name: "ShowJCR 2025",
        keys: 3,
        rows: [
          [
            "Journal A",
            0,
            `${A} ${B}`,
            "Q1 / Q2",
            "5.8",
            "X|Q2|50/183;Y|Q1|1/9",
            1,
          ],
        ],
      });
      // and is not touched at the next start
      h.disk.full = true;
      await h.dataset.loadDatasets();
      assert.equal(h.logged.length, 0);
      assert.equal(h.shown(a).sciif, "5.8");
    }
  }
});

test("a damaged file is no table, and is left as it is", async () => {
  for (const contents of ["{", '{"v":2,"rows":[]}', '{"v":1,"rows":[]}']) {
    const h = await upgraded(contents);
    const { tableInfo } = h.load("src/rank/sources/journalTables.ts");
    assert.equal(tableInfo("jcr"), undefined, contents);
    assert.equal(h.disk.get(OLD_FILE), contents);
    assert.equal(h.logged.length, 1);
  }
});

test("keys made by older rules are made again", async () => {
  const h = await upgraded(
    JSON.stringify({
      v: 2,
      name: "ShowJCR 2025",
      keys: 1,
      rows: [["The Journal & A", "something else", "", "Q1", "5.8"]],
    }),
  );
  assert.equal(h.shown(h.paper("Journal and A")).sciif, "5.8");
  const { keys, rows } = JSON.parse(h.disk.get(OLD_FILE));
  assert.deepEqual([keys, rows[0][1]], [3, "journal and a"]);
});

/* ------------------------------------------------------------------ */
/* a title the tables confirm                                          */

const ONCOLOGY = "1068-9265";
const FULL = "Annals of Surgical Oncology";
const SURGICAL = {
  xr: [XR("ANNALS OF SURGICAL ONCOLOGY", ONCOLOGY, "医学2区")],
  jcr: [
    JCR("ANNALS OF SURGICAL ONCOLOGY", ONCOLOGY, "3.5", "ONCOLOGY Q2 90/322"),
  ],
};

test("one's own list by title only is still found for an abbreviated paper once the tables are here", async () => {
  const own = {
    name: "own",
    rows: [{ name: FULL, fields: { school: "A" } }],
    fields: ["school"],
  };
  const h = await fixture({
    own,
    prefs: { "rank.fields": "school, xr" },
    openalex: () => oa(FULL, [ONCOLOGY], "3.0"),
  });
  const a = h.paper("Ann Surg Oncol", ONCOLOGY);
  await h.lookUp(a, true);
  assert.equal(h.shown(a).school, "A");
  // downloading the tables must not take it away
  for (const [table, rows] of Object.entries(SURGICAL))
    await h.put(table, rows);
  assert.deepEqual([h.shown(a).school, h.shown(a).xr], ["A", "医学2区"]);
  // nor does it take a request to find it
  const fresh = await fixture({
    own,
    tables: SURGICAL,
    prefs: { "rank.fields": "school, xr" },
  });
  const b = fresh.paper("Ann Surg Oncol", ONCOLOGY);
  assert.equal(fresh.shown(b).school, "A");
  assert.deepEqual(fresh.asked(), []);
});

test("one's own list by title goes with the journal the ISSN stands for, and with OpenAlex's spelling", async () => {
  const own = {
    name: "own",
    fields: ["school"],
    rows: [
      { name: "Nature", fields: { school: "A" } },
      { name: "Nature Medicine", fields: { school: "B" } },
      { name: "Journal of the American College", fields: { school: "C" } },
    ],
  };
  const h = await fixture({
    own,
    prefs: { "rank.fields": "school, xr" },
    openalex: () => oa("Journal of the American College", [A], "3.0"),
  });
  const abbreviated = h.paper("J Am Coll", A);
  await h.lookUp(abbreviated, true);
  assert.equal(h.shown(abbreviated).school, "C");
  await h.put("xr", [
    XR("NATURE MEDICINE", "1078-8956", "医学1区"),
    XR("JACC-Journal of the American College", A, "医学2区"),
  ]);
  const { school, xr } = h.shown(abbreviated);
  assert.deepEqual([school, xr], ["C", "医学2区"]);
  assert.equal(h.shown(h.paper("Nature", "1078-8956")).school, "B");
});

test("easyScholar is asked for a journal's confirmed title, also when the tables know it", async () => {
  const h = await fixture({
    tables: SURGICAL,
    prefs: { "rank.fields": "xr, sciif5" },
    easyscholar: (name) =>
      es(name.toLowerCase() === FULL.toLowerCase() ? { sciif5: "4.1" } : {}),
    openalex: () => oa(FULL, [ONCOLOGY], "3.0"),
  });
  const a = h.paper("Ann Surg Oncol", ONCOLOGY);
  await h.lookUp(a);
  assert.equal(h.shown(a).sciif5, "4.1");
  assert.ok(h.asked().length <= 2);
});

test("a mistyped ISSN never mixes the values of two journals", async () => {
  const h = await fixture({
    tables: { xr: [XR("NATURE MEDICINE", "1078-8956", "医学1区")] },
    prefs: { "rank.fields": "xr, sciif5" },
    easyscholar: (name) =>
      es(
        /^nature medicine$/i.test(name)
          ? { sciif5: "66.0" }
          : name === "Nature"
            ? { sciif5: "55.0" }
            : {},
      ),
    openalex: () => oa("Nature Medicine", ["1078-8956"], "40"),
  });
  const a = h.paper("Nature", "1078-8956");
  await h.lookUp(a);
  assert.equal(h.shown(a).xr, "医学1区");
  assert.notEqual(h.shown(a).sciif5, "55.0");
});

test("what 2.0.0 lost of a Chinese journal is asked for again, once; other old answers stand", async () => {
  const kept = (name, issn) => ({
    lookupVersion: 2,
    requestedISSNs: [issn],
    key: `issn:${issn}`,
    name,
    issn,
    issns: [issn],
    values: [{ field: "oa2yr", value: "0.60", source: "openalex" }],
    updated: 1,
    misses: ["easyscholar"],
  });
  const h = await fixture({
    prefs: { "rank.autoFetch": true, "rank.fields": "xr, pku" },
    records: {
      "issn:0376-2491": kept("中华医学杂志", "0376-2491"),
      [`issn:${A}`]: kept("Journal A", A),
    },
    age: 3600 * 1000,
    easyscholar: (name) => es(name === "中华医学杂志" ? { pku: "核心" } : {}),
    openalex: () => oa("Zhonghua yixue zazhi", ["0376-2491"], "0.60"),
  });
  h.rank.startRankService(() => {});
  h.rank.requestJournalRecord(h.paper("Journal A", A));
  assert.equal(h.jobs.length, 0);
  const a = h.paper("中华医学杂志", "0376-2491");
  h.rank.requestJournalRecord(a);
  assert.equal(h.jobs.length, 1);
  h.jobs.pop()();
  for (let i = 0; i < 8; i++) await new Promise(setImmediate);
  assert.equal(h.shown(a).pku, "核心");
  h.asked();
  h.rank.requestJournalRecord(a);
  assert.equal(h.jobs.length, 0);
});

/* ------------------------------------------------------------------ */
/* the originals                                                       */

test("the two tables of zones are read into the words easyScholar uses", async () => {
  const h = await fixture();
  const read = (text) => {
    const { parseShowJCRTable } = h.load("src/rank/sources/showjcr.ts");
    return JSON.parse(
      JSON.stringify(parseShowJCRTable(h.dataset.parseCsvRows(text))),
    );
  };
  const xr = read(
    [
      "\uFEFFJournal,年份,预警标记,ISSN,EISSN,大类中文名,大类新锐分区,Top,大类2中文名,大类2新锐分区,大类2Top,小类1中文名,小类1新锐分区,小类2中文名,小类2新锐分区",
      `Soft,2026,Under Review,${A},${B},工程技术,2 区,Top,材料科学,2 区,—,肿瘤学,1 区,外科,3 区`,
      `"One, two",2026,,-,${C},医学,4 区,—,,,,,,,`,
      `No zone,2026,,${D},,医学,暂无,—,,,,,,,`,
    ].join("\n"),
  );
  assert.equal(xr.table, "xr");
  assert.equal(xr.name, "ShowJCR XR 2026");
  assert.deepEqual(xr.rows, [
    {
      name: "Soft",
      issn: `${A}, ${B}`,
      fields: {
        xr: "工程技术2区 / 材料科学2区",
        xrSmall: "肿瘤学1区 / 外科3区",
        xrTop: "工程技术TOP",
        xrWarn: "Under Review",
      },
    },
    { name: "One, two", issn: C, fields: { xr: "医学4区" } },
  ]);
  for (const [issn, zone] of [
    ["ISSN/EISSN", "1 [2/778]"],
    ["ISSN", "1"],
  ]) {
    const cas = read(
      [
        `Journal,年份,${issn},大类,大类分区,Top,小类1,小类1分区`,
        `A,2025,${A},医学,${zone},是,"  MATERIALS SCIENCE, MULTIDISCIPLINARY 材料科学：综合",${zone}`,
      ].join("\n"),
    );
    assert.equal(cas.name, "ShowJCR CAS 2025");
    assert.deepEqual(cas.rows[0].fields, {
      sciUp: "医学1区",
      sciUpSmall: "材料科学：综合1区",
      sciUpTop: "医学TOP",
    });
  }
  // two years in one file are no edition
  assert.equal(
    read(
      "Journal,年份,ISSN,大类,大类分区,Top\nA,2025,,医学,1,是\nB,2023,,医学,1,是",
    ),
    null,
  );
});

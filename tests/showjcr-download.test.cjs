const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers");
const { createHarness } = require("./helpers.cjs");

const SHEETS = {
  xr: "Journal,年份,ISSN,EISSN,大类中文名,大类新锐分区,Top\nA,2026,0340-7004,1432-0851,医学,2 区,Top",
  cas: "Journal,年份,ISSN/EISSN,大类,大类分区,Top\nA,2025,0340-7004/1432-0851,医学,3 [9/20],否",
  jcr: "Journal,ISSN,eISSN,IF(2025),Category_1,IF Quartile(2025)_1,IF Rank(2025)_1\nA,0340-7004,1432-0851,5.8,IMMUNOLOGY,Q1,40/183",
};
const turn = () => new Promise(setImmediate);

/** The downloader with the network and the disk answered by the test. */
function fixture({ answer, save, years = {} } = {}) {
  const requests = [];
  const saves = [];
  const logged = [];
  const h = createHarness({
    mocks: {
      "src/core/config.ts": {},
      "src/core/http.ts": {
        http: {
          async requestResult(method, url, options) {
            requests.push({ method, url, options });
            return (
              (await answer?.(tableOf(url), options)) ?? {
                kind: "ok",
                status: 200,
                value: SHEETS[tableOf(url)],
              }
            );
          },
        },
      },
      "src/rank/sources/journalTables.ts": (real) => ({
        ...real,
        tableInfo: (table) =>
          years[table] ? { year: years[table], rows: 1 } : undefined,
      }),
      "src/rank/sources/localDataset.ts": (real) => ({
        ...real,
        async saveShowJCRDataset(parsed) {
          await save?.(parsed);
          saves.push(parsed);
          years[parsed.table] = Number(parsed.name.slice(-4));
        },
      }),
    },
  });
  h.context.ztoolkit = { log: (...args) => logged.push(args) };
  const downloader = h.load("src/rank/sources/showjcrDownload.ts");
  const expected = Object.fromEntries(
    Object.entries(downloader.SHOWJCR_SOURCES).map(([table, { rows }]) => [
      table,
      rows,
    ]),
  );
  for (const source of Object.values(downloader.SHOWJCR_SOURCES))
    source.rows = 1;
  const tableOf = (url) =>
    Object.keys(SHEETS).find((table) => url === downloader.showJCRURL(table));
  return {
    ...h,
    downloader,
    expected,
    requests,
    saves,
    logged,
    asked: () => requests.map(({ url }) => tableOf(url)),
    saved: () => saves.map(({ table }) => table),
  };
}
const report = (value) => JSON.parse(JSON.stringify(value));

test("nothing is fetched before it is asked for; then the three tables of one revision, in turn", async () => {
  const h = fixture();
  await turn();
  assert.equal(h.requests.length, 0);
  assert.match(h.downloader.SHOWJCR_REVISION, /^[a-f0-9]{40}$/);
  assert.deepEqual(h.expected, { xr: 22299, cas: 21772, jcr: 22643 });
  const steps = [];
  const result = await h.downloader.downloadShowJCR((...step) =>
    steps.push([...step, h.saves.length]),
  );
  assert.deepEqual(report(result), {
    done: ["xr", "jcr", "cas"],
    failed: [],
    unreachable: false,
    cancelled: false,
  });
  assert.deepEqual(steps, [
    ["xr", 1, 3, 0],
    ["jcr", 2, 3, 1],
    ["cas", 3, 3, 2],
  ]);
  for (const { method, url, options } of h.requests) {
    assert.equal(method, "GET");
    assert.ok(url.startsWith("https://raw.githubusercontent.com/"));
    assert.ok(url.includes(h.downloader.SHOWJCR_REVISION));
    assert.equal(options.responseType, "text");
    assert.equal(options.noCache, true);
    assert.equal(options.retries, 0);
    assert.ok(options.timeout > 0 && options.timeout <= 120000);
    assert.equal(options.shouldContinue(), true);
  }
  assert.deepEqual(
    h.saves.map(({ name }) => name),
    ["ShowJCR XR 2026", "ShowJCR 2025", "ShowJCR CAS 2025"],
  );
  // all there: another press has nothing to fetch
  await h.downloader.downloadShowJCR();
  assert.equal(h.requests.length, 3);
});

test("only what is missing or of an older year is fetched", async () => {
  const h = fixture({ years: { jcr: 2025, cas: 2023 } });
  await h.downloader.downloadShowJCR();
  assert.deepEqual(h.asked(), ["xr", "cas"]);
  const newer = fixture({ years: { xr: 2027, jcr: 2026, cas: 2025 } });
  await newer.downloader.downloadShowJCR();
  assert.deepEqual(newer.asked(), []);
});

test("an answer that isn't the whole table is never saved and costs the others nothing", async () => {
  for (const response of [
    { kind: "not-found", status: 404, value: null },
    { kind: "error", status: 500, value: "private upstream message" },
    { kind: "ok", status: 200, value: {} },
    { kind: "ok", status: 200, value: "<html>error page</html>" },
    { kind: "ok", status: 200, value: SHEETS.jcr.split("\n")[0] },
    { kind: "ok", status: 200, value: `${SHEETS.jcr}\nB,,,1.0,X,Q1,1/2` },
    // another table under this name
    { kind: "ok", status: 200, value: SHEETS.xr },
    { kind: "ok", status: 200, value: "x".repeat(16 * 1024 * 1024 + 1) },
  ]) {
    const h = fixture({
      answer: (table) => (table === "jcr" ? response : undefined),
    });
    const result = await h.downloader.downloadShowJCR();
    assert.deepEqual(h.saved(), ["xr", "cas"]);
    assert.deepEqual(report(result.failed), ["jcr"]);
    assert.equal(result.unreachable, false);
    assert.doesNotMatch(String(h.logged), /private upstream message/);
  }
});

test("a host that can't be reached is asked once, not once for every table", async () => {
  for (const kind of ["unreachable", "throttled"]) {
    const h = fixture({
      answer: (table) =>
        table === "jcr" ? { kind, status: 0, value: null } : undefined,
    });
    const result = await h.downloader.downloadShowJCR();
    assert.deepEqual(h.asked(), ["xr", "jcr"]);
    assert.deepEqual(report(result), {
      done: ["xr"],
      failed: ["jcr", "cas"],
      unreachable: true,
      cancelled: false,
    });
  }
});

test("two windows asking at once share one run, and both hear how it goes", async () => {
  const h = fixture();
  const heard = { a: [], b: [] };
  const first = h.downloader.downloadShowJCR((table) => heard.a.push(table));
  const second = h.downloader.downloadShowJCR((table) => heard.b.push(table));
  assert.equal(await first, await second);
  assert.equal(h.requests.length, 3);
  assert.deepEqual(heard.a, ["xr", "jcr", "cas"]);
  assert.deepEqual(heard.b, heard.a);
});

test("switching the plugin off ends the run: nothing more is asked, parsed or saved", async () => {
  let release;
  const h = fixture({
    answer: (table) =>
      table === "jcr"
        ? new Promise((resolve) => {
            release = resolve;
          })
        : undefined,
  });
  const run = h.downloader.downloadShowJCR();
  while (!release) await turn();
  h.context.addon.data.alive = false;
  assert.equal(h.requests[1].options.shouldContinue(), false);
  release();
  const result = await run;
  assert.equal(result.cancelled, true);
  assert.deepEqual(report(result.failed), []);
  assert.deepEqual(h.asked(), ["xr", "jcr"]);
  assert.deepEqual(h.saved(), ["xr"]);
});

test("a table that can't be written is fetched again on the next press", async () => {
  let full = true;
  const h = fixture({
    save: ({ table }) => {
      if (full && table === "cas") throw new Error("disk failure");
    },
  });
  const result = await h.downloader.downloadShowJCR();
  assert.deepEqual(report(result.failed), ["cas"]);
  full = false;
  await h.downloader.downloadShowJCR();
  assert.deepEqual(h.asked(), ["xr", "jcr", "cas", "cas"]);
});

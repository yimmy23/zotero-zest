const test = require("node:test");
const assert = require("node:assert/strict");
const { URL } = require("node:url");
const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const CROSSREF = "https://api.crossref.org/works/";
const OPENALEX = "https://api.openalex.org/works/";
const cited = (count) => ({ message: { "is-referenced-by-count": count } });
const plain = (value) => JSON.parse(JSON.stringify(value));

/** Papers, the commands for them, and a network that answers when told to. */
function library({ prefs = {}, at = "2027-01-02", ...options } = {}) {
  const time = clock(at);
  const host = zoteroHost({
    prefs: {
      "rank.useEasyScholar": false,
      "cite.useOpenAlex": false,
      ...prefs,
    },
    time,
    ...options,
  });
  const asked = [];
  host.Zotero.HTTP = {
    request: (_method, url) =>
      new Promise((resolve) =>
        asked.push({
          url,
          async answer(status, value = null) {
            resolve({ status, response: value, getResponseHeader: () => null });
            // the time between two requests to OpenAlex
            await time.pass(105);
          },
        }),
      ),
  };
  const h = createHarness(host.options);
  return {
    ...host,
    ...h.load("src/modules/bulk.ts"),
    h,
    asked,
    pass: time.pass,
    extras: () => host.library.map((item) => item.fields.extra),
  };
}

const papers = (count, more = {}) =>
  Array.from({ length: count }, (_, n) => ({
    title: `Paper ${n}`,
    doi: `10.5555/batch-${n}`,
    extra: `Private note ${n}\r\n\n  `,
    ...more,
  }));

test("a source that stops answering is asked once; the rest is offered again", async () => {
  const f = library({ papers: papers(3) });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  assert.equal(f.asked.length, 1);
  assert.ok(f.asked[0].url.startsWith(CROSSREF));
  await f.asked[0].answer(429);
  assert.deepEqual(plain(await running), {
    papers: 0,
    journals: 0,
    notFound: 0,
    failed: 0,
    left: 3,
    cancelled: false,
  });
  assert.equal(f.asked.length, 1);
  assert.deepEqual(f.did.saved, []);
  assert.deepEqual(f.notices(), ["refresh-silent[Crossref, 0, 3]"]);

  // The source asked for a pause, and "again" does not end it early.
  f.press("notice-retry");
  await f.pass(0);
  assert.equal(f.asked.length, 1);
  assert.deepEqual(f.notices(), ["refresh-silent[Crossref, 0, 3]"]);
});

test("what was found before the source fell silent stays; only the others are asked again", async () => {
  const f = library({ papers: papers(3) });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  await f.asked[0].answer(200, cited(42));
  // a transport failure is tried three times before the source counts as gone
  for (const n of [1, 2, 3]) {
    await f.asked[n].answer(0);
    await f.pass(5000);
  }
  const result = await running;
  assert.equal(result.papers, 1);
  assert.equal(result.left, 2);
  assert.match(f.library[0].fields.extra, /^Citations: 42 \(Crossref/m);
  assert.ok(f.library[0].fields.extra.includes("Private note 0\r\n"));

  const before = f.asked.length;
  f.press("notice-retry");
  await f.pass(0);
  await f.asked[before].answer(200, cited(7));
  await f.asked[before + 1].answer(200, cited(8));
  assert.deepEqual(
    f.asked.slice(before).map(({ url }) => decodeURIComponent(url)),
    [`${CROSSREF}10.5555/batch-1`, `${CROSSREF}10.5555/batch-2`],
  );
  assert.deepEqual(f.notices(), ["refresh-done[2, 0, 0, 0, 0, false]"]);
});

test("one source falling silent leaves the papers to the other", async () => {
  const f = library({ papers: papers(4), prefs: { "cite.useOpenAlex": true } });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  await answerAll(f, (n) =>
    f.asked[n].url.startsWith(OPENALEX)
      ? [404]
      : n < 3
        ? [429]
        : [200, cited(5)],
  );
  // Crossref asked for a pause at the first paper, and OpenAlex didn't know it
  assert.equal((await running).left, 4);
  assert.deepEqual(
    f.asked.map(({ url }) => new URL(url).host),
    [
      "api.openalex.org",
      "api.crossref.org",
      ...Array(3).fill("api.openalex.org"),
    ],
    "the one that asked for a pause gets it, the other is asked for each",
  );
  assert.deepEqual(f.notices(), ["refresh-silent[Crossref, 0, 4]"]);

  const g = library({ papers: papers(4), prefs: { "cite.useOpenAlex": true } });
  const again = g.refreshDataFor(g.library);
  await g.pass(0);
  await answerAll(g, (n) =>
    g.asked[n].url.startsWith(OPENALEX) ? [429] : [200, cited(5)],
  );
  const result = await again;
  assert.equal(result.papers, 4);
  assert.equal(result.left, 0);
  assert.equal(g.asked.filter(({ url }) => url.startsWith(OPENALEX)).length, 1);
  assert.deepEqual(g.notices(), ["refresh-done[4, 0, 0, 0, 0, false]"]);
});

test("a source that can't be reached is asked again after a minute, in the same run", async () => {
  const f = library({
    papers: papers(3),
    prefs: { "cite.useOpenAlex": true },
  });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  for (const n of [0, 1, 2]) {
    await f.asked[n].answer(0);
    await f.pass(5000);
  }
  await f.asked[3].answer(200, cited(5));
  assert.match(f.asked[4].url, /crossref/, "no wait for the one that is gone");
  await f.pass(61_000);
  await f.asked[4].answer(200, cited(5));
  assert.ok(f.asked[5].url.startsWith(OPENALEX));
  await f.asked[5].answer(200, { cited_by_count: 9 });
  assert.equal((await running).papers, 3);
});

test("with nobody to reach the line names them and can be sent away", async () => {
  const f = library({ papers: papers(2) });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  for (const n of [0, 1, 2]) {
    await f.asked[n].answer(0);
    await f.pass(5000);
  }
  await running;
  assert.equal(f.asked.length, 3);
  assert.deepEqual(f.notices(), ["refresh-unreachable[Crossref, 0, 2]"]);
  f.main.document.querySelector(".zest-notice-close").click();
  assert.deepEqual(f.notices(), []);
});

test("a journal source that recovered from one hiccup does not end the run", async () => {
  const f = library({
    papers: [
      { venue: "Journal Alpha", issn: "1234-5679" },
      { venue: "Journal Beta", issn: "8765-4329" },
    ],
  });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  await f.asked[0].answer(0);
  await f.pass(1000);
  await f.asked[1].answer(200, journal("Journal Alpha", "1234-5679"));
  await f.asked[2].answer(200, journal("Journal Beta", "8765-4329"));
  const result = await running;
  assert.equal(result.journals, 2);
  assert.equal(result.left, 0);
});

test("a journal that a source refused to answer for counts as failed, not as updated", async () => {
  const f = library({
    papers: [
      { venue: "Journal Alpha", issn: "1234-5679" },
      { venue: "Journal Beta", issn: "8765-4329" },
    ],
  });
  const first = f.refreshDataFor(f.library);
  await f.pass(0);
  await answerAll(f, (n) => [
    200,
    n
      ? journal("Journal Beta", "8765-4329")
      : journal("Journal Alpha", "1234-5679"),
  ]);
  assert.equal((await first).journals, 2);

  const before = f.asked.length;
  const again = f.refreshDataFor(f.library);
  await f.pass(0);
  await answerAll(
    f,
    (n) =>
      f.asked[n].url.includes("8765-4329")
        ? [200, journal("Journal Beta", "8765-4329")]
        : [403],
    before,
  );
  const { journals, failed } = await again;
  assert.deepEqual({ journals, failed }, { journals: 1, failed: 1 });
});

for (const [how, end] of [
  ["the stop button", (f) => f.press("batch-stop")],
  ["the plugin going away", (f) => (f.h.context.addon.data.alive = false)],
  ["the window closing", (f) => (f.main.closed = true)],
]) {
  test(`${how} discards the answer that is on its way and says nothing more`, async () => {
    const f = library({ papers: papers(3) });
    const before = f.extras();
    const running = f.refreshDataFor(f.library);
    await f.pass(299);
    assert.deepEqual(f.notices(), [], "a short task shows no line");
    await f.pass(1);
    assert.deepEqual(f.notices(), ["batch-progress[refresh-busy, 0, 3]"]);
    end(f);
    const shown = f.notices();
    await f.asked[0].answer(200, cited(42));
    const result = await running;
    assert.equal(result.cancelled, true);
    assert.equal(result.papers, 0);
    assert.equal(f.asked.length, 1);
    assert.deepEqual(f.did.saved, []);
    assert.deepEqual(f.extras(), before);
    if (how === "the stop button")
      assert.deepEqual(f.notices(), ["refresh-done[0, 0, 0, 0, 0, true]"]);
    else assert.deepEqual(f.notices(), shown);
  });
}

test("the result tells apart found, unknown, failed and not asked for want of an identifier", async () => {
  const f = library({
    papers: [...papers(3), { title: "No identifier" }, { title: "Neither" }],
  });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  await f.asked[0].answer(404);
  await f.asked[1].answer(400);
  await f.asked[2].answer(200, cited(5));
  assert.deepEqual(plain(await running), {
    papers: 1,
    journals: 0,
    notFound: 1,
    failed: 1,
    left: 0,
    cancelled: false,
  });
  assert.deepEqual(f.notices(), ["refresh-done[1, 0, 1, 1, 2, false]"]);
  // the papers that need an identifier are one click away
  f.press("refresh-show-missing[2]");
  assert.deepEqual(
    f.main.ZoteroPane.getSelectedItems().map((item) => item.fields.title),
    ["No identifier", "Neither"],
  );
});

test("papers without a DOI or a journal say so instead of doing nothing", async () => {
  const f = library({ papers: [{ title: "A letter" }] });
  assert.equal(await f.refreshDataFor(f.library), undefined);
  assert.equal(f.asked.length, 0);
  assert.deepEqual(f.notices(), ["refresh-nothing"]);
  await f.pass(8000);
  assert.deepEqual(f.notices(), []);
});

/* journals */

const journal = (name, issn) => ({
  display_name: name,
  issn_l: issn,
  issn: [issn],
  summary_stats: { "2yr_mean_citedness": 3.5 },
});

/** Answer everything that is asked, until nothing is asked any more. */
async function answerAll(f, reply, from = 0) {
  for (let n = from; n < f.asked.length; n++)
    await f.asked[n].answer(...reply(n));
}

test("one request per journal, whatever way its papers write the name and the ISSNs", async () => {
  const f = library({
    papers: [
      {
        venue: "Cancer Immunology, Immunotherapy",
        issn: "0340-7004; 1432-0851",
      },
      {
        venue: "Ｃａｎｃｅｒ Immunology， Immunotherapy： CII",
        issn: "1432-0851; 0340-7004; 1432-0851",
      },
      {},
    ],
  });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  await answerAll(f, () => [
    200,
    {
      ...journal("Cancer Immunology, Immunotherapy", "0340-7004"),
      issn: ["0340-7004", "1432-0851"],
    },
  ]);
  const result = await running;
  assert.equal(result.journals, 1);
  assert.equal(f.asked.length, 1);
});

test("two journals that share an ISSN are two journals", async () => {
  const f = library({
    papers: ["Journal Alpha", "Journal Beta"].map((venue) => ({
      venue,
      issn: "1234-5679; 8765-4329",
    })),
  });
  const { journalRequestKeyOf } = f.h.load("src/rank/index.ts");
  assert.notEqual(...f.library.map(journalRequestKeyOf));
  const running = f.refreshDataFor(f.library);
  await f.pass(400);
  assert.deepEqual(f.notices(), ["batch-progress[refresh-busy, 0, 2]"]);
  f.press("batch-stop");
  await answerAll(f, () => [404]);
  await running;
});

test("a silent citation source does not keep the journals from being asked", async () => {
  const f = library({
    papers: papers(2, { venue: "Journal Alpha", issn: "1234-5679" }),
  });
  const running = f.refreshDataFor(f.library);
  await f.pass(0);
  await answerAll(f, (n) =>
    f.asked[n].url.startsWith(CROSSREF)
      ? [429]
      : [200, journal("Journal Alpha", "1234-5679")],
  );
  const result = await running;
  assert.equal(result.journals, 1);
  assert.equal(result.left, 2);
  assert.deepEqual(
    f.asked.map(({ url }) => new URL(url).host),
    ["api.crossref.org", "api.openalex.org"],
  );
});

test("the toolbar's command takes the selection of its own window at the time of the click", async () => {
  const f = library({ papers: papers(2) });
  const { main } = f;
  const toolbar = main.document.createElement("div");
  toolbar.id = "zotero-items-toolbar";
  main.document.body.append(toolbar);
  f.h.load("src/ui/toolbarMenu.ts").installToolbarMenu(main);
  const popup = toolbar.querySelector("menupopup");
  const command = () => {
    popup.dispatch("popupshowing");
    return popup.querySelector('[label="menu-refresh-selected"]');
  };
  assert.equal(command().getAttribute("disabled"), "true");
  f.select(f.library[0]);
  const refresh = command();
  assert.equal(refresh.getAttribute("disabled"), null);
  assert.equal(f.asked.length, 0, "opening the menu asks nobody");
  f.select(f.library[1]);
  refresh.dispatch("command");
  await f.pass(0);
  assert.deepEqual(
    f.asked.map(({ url }) => decodeURIComponent(url)),
    [`${CROSSREF}10.5555/batch-1`],
  );
  assert.equal(
    f.pref("rank.autoFetch"),
    false,
    "asking once switches on nothing",
  );
});

/* status and rating */

test("a status for several papers says so once and can be taken back to the byte", async () => {
  const f = library({
    papers: [
      { extra: "DOI: 10.1/x\r\nRead_Status: Read\r\n\r\nmine  " },
      { extra: "\n\nonly a note" },
      { extra: "" },
      { extra: "Read_Status: To Read\nread_status_date: 2020-01-01T00:00:00Z" },
    ],
  });
  const before = f.extras();
  await f.setStatusForAll(f.library, "Not Reading");
  for (const extra of f.extras())
    assert.match(extra, /^Read_Status: Not Reading$/im);
  assert.deepEqual(f.notices(), ["bulk-status-done[4, status-not-reading]"]);
  f.press("notice-undo");
  await f.pass(0);
  assert.deepEqual(f.extras(), before);
  assert.deepEqual(f.notices(), ["notice-undone"]);
  await f.pass(4000);
  assert.deepEqual(f.notices(), []);
});

test("undo leaves what somebody wrote in the meantime", async () => {
  const f = library({
    papers: [
      { extra: "Read_Status: Read\nmine" },
      { extra: "no status" },
      { extra: "gone" },
    ],
  });
  await f.setStatusForAll(f.library, "To Read");
  f.library[0].fields.extra += "\nwritten since";
  f.library[1].fields.extra = `Citations: 4\n${f.library[1].fields.extra}`;
  f.library[2].deleted = true;
  const binned = f.library[2].fields.extra;
  f.press("notice-undo");
  await f.pass(0);
  const [one, two, three] = f.extras();
  assert.match(one, /^Read_Status: Read$/m);
  assert.match(one, /^mine$/m);
  assert.match(one, /written since$/);
  assert.doesNotMatch(one, /Status_Date/i);
  assert.equal(two.trimEnd(), "Citations: 4\nno status");
  assert.equal(three, binned, "a paper in the bin is left alone");
});

test("one paper shows the change where it is drawn and gets no line", async () => {
  const f = library({ papers: papers(2) });
  await f.setRatingForAll([f.library[0]], 4);
  assert.match(f.library[0].fields.extra, /^rate: 4$/m);
  assert.deepEqual(f.notices(), []);
  await f.setRatingForAll(f.library, 0);
  assert.doesNotMatch(f.extras().join("\n"), /rate:/);
  assert.deepEqual(f.notices(), ["bulk-rating-cleared[1]"]);
});

test("papers that can't be changed are left out, and what failed is counted", async () => {
  const f = library({ papers: papers(4) });
  f.library[0].readOnly = true;
  f.library[1].saveFails = true;
  await f.setRatingForAll(f.library, 5);
  assert.doesNotMatch(f.library[0].fields.extra, /rate:/);
  assert.deepEqual(f.notices(), ["bulk-failed[1]"]);
  f.press("notice-undo");
  await f.pass(0);
  for (const n of [2, 3])
    assert.equal(f.library[n].fields.extra, `Private note ${n}\r\n\n  `);
});

test("nothing changed, nothing said", async () => {
  const f = library({ papers: papers(3, { extra: "rate: 3" }) });
  await f.setRatingForAll(f.library, 3);
  assert.deepEqual(f.did.saved, []);
  assert.deepEqual(f.notices(), []);
});

/* the reading record */

test("clearing the reading record asks first and only then forgets it", async () => {
  const f = library({
    papers: [
      { reading: { seconds: [60, 60] } },
      { reading: { seconds: [30] } },
      {},
    ],
  });
  const { readingStore } = f.h.load("src/reading/store.ts");
  await readingStore.load();
  const read = () => f.library.map((item) => !!readingStore.getForItem(item));
  assert.deepEqual(read(), [true, true, false]);

  f.answers.confirm = false;
  await f.clearReadingData(f.library.slice(0, 1));
  assert.deepEqual(read(), [true, true, false]);
  assert.deepEqual(plain(f.did.asked), [
    {
      title: "clear-reading-title[1]",
      text: "clear-reading-text",
      button: "clear-reading-button",
    },
  ]);

  f.answers.confirm = true;
  await f.clearReadingData(f.library.slice(0, 1));
  assert.deepEqual(read(), [false, true, false]);
  assert.deepEqual(f.notices(), ["clear-reading-done[1]"]);
});

/* the runner itself */

test("one failure does not end a task; its line counts what was reached", async () => {
  const f = library();
  const { runBatch } = f.h.load("src/ui/batch.ts");
  const visited = [];
  const running = runBatch(
    "numbers",
    [1, 2, 3],
    async (value) => {
      visited.push(value);
      await f.Zotero.Promise.delay(400);
      if (value === 2) throw new Error("one of them");
    },
    { busy: "counting" },
  );
  await f.pass(350);
  assert.deepEqual(f.notices(), ["batch-progress[counting, 0, 3]"]);
  await f.pass(500);
  assert.deepEqual(f.notices(), ["batch-progress[counting, 2, 3]"]);
  await f.pass(400);
  assert.deepEqual(plain(await running), { ok: 2, fail: 1, stopped: 0 });
  assert.deepEqual(visited, [1, 2, 3]);
  assert.deepEqual(f.notices(), [], "with nothing to say the line goes");
});

test("a task whose steps need each other ends with the first that failed", async () => {
  const f = library();
  const { runBatch } = f.h.load("src/ui/batch.ts");
  const visited = [];
  const result = await runBatch(
    "steps",
    [1, 2, 3],
    async (value) => {
      visited.push(value);
      throw new Error("no");
    },
    { busy: "stepping", stopOnError: true },
  );
  assert.deepEqual(visited, [1]);
  assert.deepEqual(plain(result), { ok: 0, fail: 1, stopped: 2 });
});

test("what was written while the window closed still counts as written", async () => {
  const f = library();
  const { runBatch } = f.h.load("src/ui/batch.ts");
  let writes = 0;
  const result = await runBatch(
    "writes",
    [1, 2, 3],
    async () => {
      writes++;
      f.main.closed = true;
    },
    { busy: "writing", done: () => ({ kind: "done", text: "late" }) },
  );
  assert.equal(writes, 1);
  assert.deepEqual(plain(result), {
    ok: 1,
    fail: 0,
    stopped: 2,
    cancelled: true,
  });
  assert.deepEqual(f.notices(), []);
});

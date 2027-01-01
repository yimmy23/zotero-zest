const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { zoteroHost } = require("./zotero-fixture.cjs");

const NOW = new Date("2026-09-07T12:00:00").getTime();
const minutesAgo = (minutes) => NOW - minutes * 60_000;

async function setup(options) {
  const host = zoteroHost(options);
  const harness = createHarness(host.options);
  await harness.load("src/reading/store.ts").readingStore.load();
  const { readingShelf, finishedThisMonth, shelfEntry } = harness.load(
    "src/reading/shelf.ts",
  );
  const title = ({ item }) => item.getDisplayTitle();
  return {
    ...host,
    finishedThisMonth,
    entry: (item) => shelfEntry(item, NOW),
    async shelf(items = host.library, wanted = () => true) {
      const found = await readingShelf(items, wanted);
      return found && Array.from(found, title);
    },
  };
}
const read = (minutes, more = {}) => ({
  seconds: [60, 60],
  pages: 10,
  last: minutesAgo(minutes),
  ...more,
});

test("the shelf holds what is being read or was read, newest first", async () => {
  const { shelf } = await setup({
    papers: [
      { title: "last week", reading: read(7 * 24 * 60) },
      { title: "never opened" },
      { title: "an hour ago", reading: read(60) },
      {
        title: "put away",
        extra: "Read_Status: Not Reading",
        reading: read(5),
      },
      { title: "planned", extra: "Read_Status: To Read" },
      { title: "just now", reading: read(1) },
    ],
  });
  assert.deepEqual(await shelf(), ["just now", "an hour ago", "last week"]);
});

test("a paper marked by hand is dated by its mark, a synced one by Zotero's own stamp", async () => {
  const stamp = (date) =>
    `Read_Status: Read\nRead_Status_Date: ${new Date(date).toISOString()}`;
  const { library, entry, shelf } = await setup({
    papers: [
      { title: "marked", extra: stamp(minutesAgo(30)) },
      { title: "read elsewhere", lastRead: minutesAgo(10) / 1000 },
      { title: "both", extra: stamp(minutesAgo(90)), reading: read(20) },
      { title: "no date", extra: "Read_Status: Read" },
    ],
  });
  assert.deepEqual(await shelf(), [
    "read elsewhere",
    "both",
    "marked",
    "no date",
  ]);
  const [marked, elsewhere, , undated] = library.map(entry);
  assert.equal(marked.status, "Read");
  assert.equal(elsewhere.status, "In Progress");
  assert.equal(undated.at, 0, "a paper without a date is not dated today");
});

test("a time in the future dates nothing, and a paper in the bin is on no shelf", async () => {
  const { library, entry, shelf } = await setup({
    papers: [
      { title: "clock was wrong", reading: read(-600) },
      { title: "binned", reading: read(3) },
    ],
  });
  library[1].deleted = true;
  assert.equal(entry(library[0]).at, 0);
  assert.deepEqual(await shelf(), ["clock was wrong"]);
});

test("a standing file is on the shelf like a paper; its notes and marks are not", async () => {
  const { Item, library, shelf } = await setup({
    papers: [{ title: "paper", reading: read(5), marks: [{ text: "found" }] }],
  });
  const [file] = library[0].getAttachments().map((id) => ({ id }));
  const alone = new Item("file", {
    fields: { title: "alone" },
    lastRead: minutesAgo(1) / 1000,
  });
  const children = [new Item("note"), alone];
  assert.deepEqual(await shelf([...library, ...children]), ["alone", "paper"]);
  assert.ok(file.id, "the paper's own file is reached through the paper");
});

test("a paper whose data isn't loaded is passed over, not fatal", async () => {
  const { library, shelf } = await setup({
    papers: [
      { title: "broken", reading: read(1) },
      { title: "fine", reading: read(2) },
    ],
  });
  Object.defineProperty(library[0], "deleted", {
    get() {
      throw new Error("primaryData not loaded");
    },
  });
  assert.deepEqual(await shelf(), ["fine"]);
});

test("a long list lets other work in and stops once nobody wants it", async () => {
  const { library, shelf } = await setup({
    papers: [{ title: "one", reading: read(1) }],
  });
  const many = Array.from({ length: 1200 }, () => library[0]);
  let asked = 0;
  assert.equal((await shelf(many, () => !!++asked)).length, 1200);
  assert.equal(asked, 2, "every 500 papers");
  assert.equal(await shelf(many, () => false), undefined);
});

test("finished this month counts marks and measured readings once, in every library", async () => {
  const now = new Date(NOW);
  const dated = (day, status = "Read") =>
    `Read_Status: ${status}\nRead_Status_Date: 2026-${day}T10:00:00.000Z`;
  // enough of its pages and minutes for the measure in Settings
  const whole = (last) => ({ seconds: [200, 200], pages: 2, last });
  const { finishedThisMonth, library, Zotero } = await setup({
    papers: [
      { extra: dated("09-02") },
      { extra: dated("08-30") },
      { extra: dated("09-03", "In Progress") },
      { reading: whole(minutesAgo(60)) },
      { reading: whole(new Date("2026-08-20T12:00:00").getTime()) },
      { reading: { seconds: [40], pages: 9, last: minutesAgo(60) } },
      { extra: dated("09-05"), reading: whole(minutesAgo(30)) },
      { extra: dated("09-06"), libraryID: 2 },
      { extra: dated("09-06"), deleted: true },
    ],
  });
  assert.equal(await finishedThisMonth(now), 4);
  library[3].deleted = true;
  assert.equal(await finishedThisMonth(now), 3);
  // Zotero loads a group when it is opened; before that, asking throws.
  let loaded = false;
  const { getByLibraryAndKey } = Zotero.Items;
  Zotero.Items.getByLibraryAndKey = (...args) => {
    if (!loaded) throw new Error("not yet loaded");
    return getByLibraryAndKey(...args);
  };
  Zotero.Libraries.get(1).waitForDataLoad = async () => (loaded = true);
  assert.equal(await finishedThisMonth(now), 3);
});

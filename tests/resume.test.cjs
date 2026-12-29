const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const NOW = new Date("2026-09-07T12:00:00").getTime();

function setup(count, { status = () => "In Progress", loaded = true } = {}) {
  let lookups = 0;
  const entries = Array.from({ length: count }, (_, i) => [
    `1/R${i + 1}`,
    { total: 60 + i, lastRead: NOW / 1000 - (i + 1) * 60, page: new Map() },
  ]).reverse();
  const items = new Map(
    entries.map(([key]) => [
      key,
      {
        id: Number(key.slice(3)),
        libraryID: 1,
        key: key.slice(2),
        getField: () => `Paper ${key.slice(3)}`,
      },
    ]),
  );
  const libraries = new Map([[1, { archived: false }]]);
  const { recentReading } = createHarness({
    globals: {
      Zotero: {
        Libraries: { get: (id) => libraries.get(id) || false },
        Items: {
          getByLibraryAndKey(libraryID, key) {
            lookups++;
            return items.get(`${libraryID}/${key}`) || false;
          },
        },
      },
    },
    mocks: {
      "src/reading/store.ts": {
        readingStore: { loaded, entries: () => entries[Symbol.iterator]() },
        splitKey: (key) => [Number(key.split("/")[0]), key.split("/")[1]],
      },
      "src/reading/status.ts": {
        effectiveStatus: (item) => ({ status: status(item.id) }),
      },
      "src/utils/items.ts": { isTrackedItem: () => true },
    },
  }).load("src/reading/resume.ts");
  return {
    entries,
    items,
    libraries,
    lookups: () => lookups,
    ids: (limit) =>
      Array.from(recentReading(limit, 64, NOW), ({ item }) => item.id),
  };
}

test("papers in progress come most recently read first, however long the history", () => {
  const app = setup(2000, {
    status: (id) =>
      id === 1 ? "Read" : id === 2 ? "Not Reading" : "In Progress",
  });
  assert.deepEqual(app.ids(5), [3, 4, 5, 6, 7]);
  assert.ok(app.lookups() <= 7, "only the newest records are looked up");
});

test("a history of finished papers costs a bounded number of lookups", () => {
  const app = setup(2000, { status: () => "Read" });
  assert.deepEqual(app.ids(20), []);
  assert.equal(app.lookups(), 64);
});

test("deleted, archived, untimed and future records are left out", () => {
  const app = setup(6);
  app.items.get("1/R1").deleted = true;
  app.items.delete("1/R2");
  const record = (key) => app.entries.find(([k]) => k === key)[1];
  record("1/R3").lastRead = 0;
  record("1/R4").lastRead = NOW / 1000 + 60;
  record("1/R5").total = 0;
  assert.deepEqual(app.ids(5), [6]);
  app.libraries.get(1).archived = true;
  assert.deepEqual(app.ids(5), []);
  assert.deepEqual(setup(3, { loaded: false }).ids(5), []);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { refsPlugin, list } = require("./refs-fixture.cjs");

/** The adapter in a Zotero whose Refs can be put in place and taken away. */
function setup(Refs) {
  const Zotero = { Refs };
  const { load } = createHarness({ globals: { Zotero } });
  return { Zotero, ...load("src/links/refs.ts") };
}
const REMARK = { title: "Checkpoint blockade", year: 2015 };
const plain = (value) => JSON.parse(JSON.stringify(value));

test("without Refs, or with one that is too old or still starting, nothing is known", async () => {
  const throwing = Object.defineProperty({}, "api", {
    get() {
      throw new Error("dead object");
    },
  });
  for (const Refs of [
    undefined,
    {},
    { api: {} },
    { api: { version: 0 } },
    { api: { version: 1 } },
    { api: { ...refsPlugin().api, version: 0 } },
    throwing,
  ]) {
    const refs = setup(Refs);
    assert.equal(refs.refsIsThere(), false);
    assert.equal(refs.refsCanRead(), false);
    assert.equal(await refs.savedReferences([1]), undefined);
    assert.equal(await refs.readReferences([1], {}), undefined);
    assert.deepEqual([...refs.namesFromRefs({ doi: "10.1/a" })], []);
  }
});

test("a list is checked entry by entry; what is not known stays unknown", async () => {
  const saved = {
    1: list([], {
      refs: [
        {
          keys: ["doi:10.1/a", "openalex:W1", 7, "nonsense"],
          title: " Checkpoint blockade ",
          authors: ["Martin Reck", "Delvys Rodríguez-Abreu"],
          year: 2016,
          venue: "NEJM",
          citedBy: 0,
          itemID: 7,
        },
        { keys: [], text: "4. Data on file, 2017.", authors: [] },
        null,
        {
          keys: ["doi:10.1/b"],
          text: "[12] 王伟. 肺癌治疗. 中华肿瘤 2015.",
          number: 12,
          moreAuthors: true,
          year: "2015",
          citedBy: -1,
        },
        { keys: ["pmid:12"], text: "2015 ESC guidelines.", authors: ["ESC"] },
      ],
    }),
    2: { complete: false, refs: [] },
    3: { refs: "none" },
  };
  const { savedReferences } = setup(refsPlugin({ saved }));
  const [first, second, third, fourth] = await savedReferences([1, 2, 3, 4]);
  assert.equal(first.complete, true);
  const [reck, wang, esc] = plain(first.references);
  assert.equal(first.references.length, 3);
  assert.deepEqual(reck, {
    names: ["doi:10.1/a", "openalex:W1"],
    title: "Checkpoint blockade",
    author: "Martin Reck",
    others: true,
    year: 2016,
    venue: "NEJM",
    issn: "",
    citedBy: 0,
    itemID: 7,
  });
  assert.equal(wang.title, "王伟. 肺癌治疗. 中华肿瘤 2015.");
  assert.deepEqual(
    [wang.author, wang.others, wang.year, wang.citedBy],
    ["", true, undefined, undefined],
  );
  assert.equal(esc.title, "2015 ESC guidelines.", "a year is not its number");
  assert.deepEqual(plain(second), { complete: false, references: [] });
  assert.equal(third, null);
  assert.equal(fourth, null);
});

test("many papers are asked about in portions, and a stop is heard in between", async () => {
  const Refs = refsPlugin({ saved: { 250: list([REMARK]) } });
  const { savedReferences } = setup(Refs);
  const ids = Array.from({ length: 260 }, (_, i) => i);
  const lists = await savedReferences(ids);
  assert.equal(lists.length, 260);
  assert.equal(lists[250].references.length, 1);
  assert.deepEqual(
    Refs.asked.map((some) => some.length),
    [100, 100, 60],
  );
  Refs.asked.length = 0;
  await savedReferences(ids, () => !Refs.asked.length);
  assert.equal(Refs.asked.length, 1);
});

test("a Refs that fails, goes away or is updated in the middle holds nothing up", async () => {
  const Refs = refsPlugin({ saved: { 1: list([REMARK]) } });
  const { Zotero, savedReferences, readReferences } = setup(Refs);
  const idle = { onProgress() {}, shouldContinue: () => true };
  Refs.api.savedReferences = async () => {
    throw new Error("no database");
  };
  assert.deepEqual([...(await savedReferences([1, 2]))], [null, null]);

  // a plugin that is shut down leaves its promises open
  for (const next of [undefined, refsPlugin()]) {
    Zotero.Refs = refsPlugin({ wait: () => new Promise(() => {}) });
    const reading = readReferences([1], idle);
    Zotero.Refs = next;
    assert.equal(await reading, undefined, "cut off is not the same as none");
  }
});

test("reading lists tells how far it is and can be stopped", async () => {
  const online = { 1: list([REMARK]), 2: list([REMARK]), 3: list([REMARK]) };
  const { readReferences } = setup(refsPlugin({ online }));
  const progress = [];
  let going = true;
  const lists = await readReferences([1, 2, 3], {
    onProgress(done, total) {
      progress.push([done, total]);
      going = done < 2;
    },
    shouldContinue: () => going,
  });
  assert.deepEqual(progress, [
    [1, 3],
    [2, 3],
  ]);
  assert.deepEqual(
    Array.from(lists, (one) => !!one),
    [true, true, false],
  );
});

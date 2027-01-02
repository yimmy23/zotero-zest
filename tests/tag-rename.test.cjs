const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { settle, zoteroHost } = require("./zotero-fixture.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));

/** The branch menu over a library whose tags are `{ name: [paper ids] }`. */
function fixture(
  names,
  {
    rule = "#",
    node = { name: "A", segment: "A", children: [] },
    rename,
    rules = [{ prefix: "A", color: "#2ea8e5" }],
  } = {},
) {
  const tags = new Map(Object.entries(names).map(([k, v]) => [k, new Set(v)]));
  const host = zoteroHost({ prefs: { "textTags.match": rule } });
  const calls = [];
  const removed = [];
  let changed = 0;
  Object.assign(host.Zotero.Tags, {
    getAll: async () => [...tags.keys()].map((tag) => ({ tag })),
    getID: (name) => [...tags.keys()].indexOf(name) + 1 || false,
    async rename(_libraryID, from, to) {
      calls.push([from, to]);
      await rename?.(calls.length);
      tags.set(to, new Set([...(tags.get(to) ?? []), ...tags.get(from)]));
      tags.delete(from);
    },
    async removeFromLibrary(_libraryID, [id]) {
      const name = [...tags.keys()][id - 1];
      removed.push(name);
      tags.set(name, new Set());
    },
  });
  const harness = createHarness(host.options);
  const { zestConfig } = harness.load("src/core/config.ts");
  zestConfig.update((draft) => draft.tagRules.push(...rules));
  const menu = harness.load("src/tags/menu.ts");
  const context = {
    node,
    realNames: [...tags.keys()],
    libraryID: 1,
    linkSymbol: "/",
    screenX: 0,
    screenY: 0,
    onChanged: () => changed++,
  };
  return {
    ...host,
    harness,
    calls,
    removed,
    changed: () => changed,
    rules: () => plain(zestConfig.get().tagRules),
    papers: (name) => [...(tags.get(name) ?? [])],
    rename(target) {
      host.answers.prompt = target;
      return menu.renameBranch(host.main, context);
    },
    open() {
      menu.showTagContextMenu(host.main, context);
      return host.main.document.querySelector("popupset").lastChild;
    },
  };
}

test("tag branch rename moves descendants before merging their former names", async () => {
  const f = fixture({ "#A": [1], "#A/B": [2] });
  await f.rename("A/B");
  assert.deepEqual(f.calls, [
    ["#A/B", "#A/B/B"],
    ["#A", "#A/B"],
  ]);
  assert.deepEqual(f.papers("#A/B"), [1]);
  assert.deepEqual(f.papers("#A/B/B"), [2]);
  assert.deepEqual(f.rules()[1], { prefix: "A/B", color: "#2ea8e5" });
  assert.deepEqual(f.notices(), ["tags-rename-done[2, 0]"]);
  assert.equal(f.changed(), 1);
});

test("a rename into free names can be taken back; a merge is asked first and can't", async () => {
  const free = fixture({ "#A": [1], "#A/B": [2] });
  await free.rename("New");
  assert.deepEqual(free.did.asked.length, 1, "nothing but the new name");
  assert.deepEqual(free.papers("#New/B"), [2]);
  free.press("notice-undo");
  await settle();
  assert.deepEqual(free.papers("#A"), [1]);
  assert.deepEqual(free.papers("#A/B"), [2]);
  assert.deepEqual(free.papers("#New"), []);
  assert.deepEqual(free.notices(), ["notice-undone"]);

  const merged = fixture({ "#A": [1], "#Topic": [2] });
  merged.Zotero.Tags.getAll = async () => [{ tag: "#A" }, { tag: "#Topic" }];
  await merged.rename("Topic");
  assert.equal(merged.did.asked[1].text, "tags-rename-confirm-merge[1]");
  assert.deepEqual(merged.papers("#Topic").sort(), [1, 2]);
  assert.equal(
    merged.main.document.querySelector(".zest-notice-action"),
    null,
    "Zotero can't take a merge apart",
  );
});

test("tag rename plans contraction, external merges, native trimming and cycles", () => {
  const plan = createHarness().load("src/tags/rename.ts").planTagRenames;
  const result = plan(
    [
      [" A/B/B ", " A/B "],
      ["A/B", "A"],
    ],
    new Set(["A/B", "A/B/B", "A"]),
  );
  assert.deepEqual(
    Array.from(result.ordered, (row) => [...row]),
    [
      ["A/B", "A"],
      ["A/B/B", "A/B"],
    ],
  );
  assert.equal(result.merges, 1);
  assert.equal(
    plan(
      [
        ["A", "A/B"],
        ["A/B", "A/B/B"],
      ],
      new Set(["A", "A/B"]),
    ).merges,
    0,
  );
  assert.throws(
    () =>
      plan(
        [
          ["A", "B"],
          ["B", "A"],
        ],
        new Set(),
      ),
    /Cyclic/,
  );
  assert.throws(
    () =>
      plan(
        [
          ["A", "B"],
          [" A ", "C"],
        ],
        new Set(),
      ),
    /Conflicting/,
  );
});

for (const mode of ["failure", "stop", "decline"]) {
  test(`tag rename ${mode} leaves dependent sources untouched`, async () => {
    const f = fixture(
      { "#A": [1], "#A/B": [2], "#Topic": [3] },
      {
        async rename() {
          if (mode === "failure") throw new Error("write failed");
          // the line that counts has appeared by then
          await settle(330);
          f.press("batch-stop");
        },
      },
    );
    // merging "#A/B" into a tag that exists is what has to be confirmed
    f.answers.confirm = mode !== "decline";
    await f.rename(mode === "decline" ? "Topic" : "A/B");
    assert.deepEqual(f.papers("#A"), [1]);
    assert.equal(f.calls.length, mode === "decline" ? 0 : 1);
    assert.equal(f.rules().length, 1, "the style stays with the old name");
    assert.deepEqual(f.papers(mode === "stop" ? "#A/B/B" : "#A/B"), [2]);
    if (mode !== "decline")
      assert.deepEqual(f.notices(), [
        `tags-rename-failed[${mode === "stop" ? 1 : 0}]`,
      ]);
  });
}

test("batch runner reports failed prerequisite and remaining work accurately", async () => {
  const f = fixture({});
  let writes = 0;
  let last;
  const result = await f.harness.load("src/ui/batch.ts").runBatch(
    "test",
    [1, 2, 3],
    async () => {
      if (++writes === 2) throw new Error("failed");
    },
    {
      busy: "busy",
      stopOnError: true,
      done: (ended) => void (last = ended),
    },
  );
  assert.deepEqual(plain(result), { ok: 1, fail: 1, stopped: 1 });
  assert.equal(last, result);
  assert.equal(writes, 2);
  assert.deepEqual(f.notices(), [], "too quick for a line that counts");
});

test("a new branch name containing $ is used literally", async () => {
  const f = fixture({ "#A!": [1] }, { rule: "/^#(.+)!$/" });
  await f.rename("$&-$1");
  assert.deepEqual(f.calls, [["#A!", "#$&-$1!"]]);
});

test("the colour menu names every hue, shows it as a swatch and ticks the one in use", () => {
  const f = fixture({ "#A": [1] });
  const popup = f.open();
  const [colors] = popup.querySelectorAll("menu");
  assert.equal(colors.getAttribute("label"), "tags-menu-color");
  const swatches = colors.querySelectorAll(".menuitem-iconic");
  const { HUES, hueOf } = f.harness.load("src/ui/hues.ts");
  assert.deepEqual(
    swatches.map((item) => item.getAttribute("label")),
    Array.from(HUES, (hue) => `hue-${hue}`),
  );
  for (const item of swatches)
    assert.match(item.getAttribute("image"), /^data:image\/svg\+xml,/);
  assert.deepEqual(
    swatches
      .filter((item) => item.getAttribute("checked") === "true")
      .map((item) => item.getAttribute("label")),
    ["hue-blue"],
  );

  popup.choose("hue-plum");
  assert.equal(hueOf(f.rules()[0].color), "plum");
  const again = f.open();
  again.choose("tags-menu-color-clear");
  assert.deepEqual(f.rules(), []);
  assert.equal(f.changed(), 2);
  assert.equal(
    f
      .open()
      .querySelectorAll("menuitem")
      .find((i) => i.getAttribute("label") === "tags-menu-color-clear")
      .getAttribute("disabled"),
    "true",
  );
});

test("a branch is deleted only after a yes, and clearing the colour keeps its emoji", async () => {
  const f = fixture(
    { "#A": [1], "#A/B": [2] },
    { rules: [{ prefix: "A", color: "#2ea8e5", emoji: "🧪" }] },
  );
  f.answers.confirm = false;
  f.open().choose("tags-menu-delete");
  await settle();
  assert.deepEqual(f.removed, []);
  f.answers.confirm = true;
  f.open().choose("tags-menu-delete");
  await settle();
  assert.deepEqual(f.removed, ["#A", "#A/B"]);
  assert.deepEqual(f.notices(), ["tags-delete-done[2]"]);
  f.open().choose("tags-menu-color-clear");
  assert.deepEqual(f.rules(), [{ prefix: "A", emoji: "🧪" }]);
});

test("the tags of a group that may only be read can't be renamed or deleted", () => {
  const f = fixture({ "#A": [1] });
  const disabled = () =>
    f
      .open()
      .querySelectorAll("menuitem")
      .filter((item) => item.getAttribute("disabled") === "true")
      .map((item) => item.getAttribute("label"));
  assert.deepEqual(disabled(), []);
  const { get } = f.Zotero.Libraries;
  f.Zotero.Libraries.get = (id) => ({ ...get(id), editable: false });
  assert.deepEqual(disabled(), ["tags-menu-rename", "tags-menu-delete"]);
});

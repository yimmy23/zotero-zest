const assert = require("node:assert/strict");
const test = require("node:test");
const { createHarness } = require("./helpers.cjs");

function library() {
  const papers = [];
  const h = createHarness({
    mocks: { "src/core/storage.ts": { cache: { get: () => null } } },
    globals: {
      Zotero: {
        Promise: { delay: () => Promise.resolve() },
        Items: {
          getByLibraryAndKey: (lib, key) =>
            papers.find((p) => p.libraryID === lib && p.key === key),
        },
        Collections: { get: (id) => ({ name: "Folder " + id }) },
      },
    },
  });
  const add = (tags = [], author = "", folders = []) => {
    const id = papers.length + 1;
    const item = {
      id,
      libraryID: 1,
      key: String(id).padStart(8, "0"),
      firstCreator: "Author " + id,
      isRegularItem: () => true,
      getField: (k) => (k === "date" ? "2026" : "Title " + id),
      getTags: () => tags.map((tag) => ({ tag, type: 0 })),
      getCreators: () =>
        author ? [{ lastName: author, firstName: "Janet" }] : [],
      getCollections: () => folders,
      relatedItems: [],
    };
    papers.push(item);
    return item;
  };
  const { buildGraph } = h.load("src/graph/build.ts");
  const build = (mode, opts = {}, list = papers) =>
    buildGraph(list, mode, { maxNodes: 250, minShared: 2, ...opts });
  return { papers, add, build };
}
const ids = (g) => Array.from(g.nodes, (n) => n.id).sort();
const papersOnly = (g) => Array.from(g.nodes, (n) => n.itemID).filter(Boolean);
const signatures = (g) =>
  Array.from(g.edges, (e) => [e.source, e.target, e.extra]).sort();
test("a common hub cannot displace the centre's rare two-hop matches under either display budget", async () => {
  const { add, papers, build } = library();
  for (let i = 1; i <= 400; i++)
    add(i === 1 || i >= 397 ? ["common", "rare"] : ["common"]);
  for (const maxNodes of [120, 250])
    for (const mode of ["tag", "mixed"]) {
      const o = { maxNodes, centerItemID: 1 };
      const a = await build(mode, o),
        b = await build(mode, o, papers.slice().reverse());
      for (const id of [397, 398, 399, 400])
        assert.ok(papersOnly(a).includes(id), mode + " " + id);
      assert.deepEqual(ids(a), ids(b));
      assert.deepEqual(signatures(a), signatures(b));
      assert.ok(a.nodes.length <= maxNodes);
    }
});
test("focus excludes disconnected papers and keeps a complete path before a spare category", async () => {
  const { add, build } = library();
  add(["common", "rare"]);
  add(["common"]);
  add(["unrelated"]);
  add(["unrelated"]);
  add(["common", "rare"]);
  const opts = { focus: true, centerItemID: 1 };
  const g = await build("tag", opts);
  assert.deepEqual(papersOnly(g).sort(), [1, 2, 5]);
  const trimmed = await build("tag", { ...opts, maxNodes: 3 });
  assert.deepEqual(papersOnly(trimmed).sort(), [1, 5]);
  assert.equal(trimmed.edges.length, 2);
  assert.ok(ids(trimmed).includes("t:rare"));
  const lone = await build("tag", { ...opts, minShared: 5 });
  assert.deepEqual(papersOnly(lone), [1]);
});
test("overview includes whole small groups, and focused neighbours win even in a disjoint component", async () => {
  const { add, build } = library();
  for (let i = 0; i < 101; i++) add([i >= 98 ? "small" : "large"]);
  const overview = await build("tag", { maxNodes: 7 });
  assert.equal(overview.nodes.length, 7);
  for (const label of ["small", "large"])
    assert.ok(
      overview.edges.filter((e) => e.target === "t:" + label).length >= 2,
    );
  const g = await build("tag", { maxNodes: 4, centerItemID: 101 });
  assert.deepEqual(papersOnly(g).sort(), [100, 101, 99]);
});
test("mixed focus separates saved links, tags, author matches and supporting collections without writing anything", async () => {
  const { add, build, papers } = library();
  const a = add(["c", "c", "rare"], "Ng", [1]);
  const b = add(["c", "rare"], "Ng", [1]);
  const c = add(["c"], "Jones", [2]);
  const d = add([], "Ng", [3]);
  const e = add([], "Smith", [1]);
  const f = add([], "Olsen");
  const excluded = add();
  excluded.getTags = () => [{ tag: "c", type: 1 }];
  f.relatedItems.push(a.key);
  b.relatedItems.push(a.key);
  a.relatedItems.push(b.key);
  const g = await build("mixed", { focus: true, centerItemID: a.id });
  assert.deepEqual(papersOnly(g).sort(), [a.id, b.id, c.id, d.id, f.id]);
  assert.equal(g.edges.length, 4);
  assert.equal(g.edges[0].evidence.manual, true);
  assert.deepEqual(Array.from(g.edges[0].evidence.tags), ["rare", "c"]);
  assert.equal(g.edges[0].evidence.authors.length, 1);
  assert.deepEqual(Array.from(g.edges[0].evidence.collections), ["Folder 1"]);
  assert.equal(g.edges[1].evidence.manual, true);
  assert.equal(g.edges[3].evidence.tags.length, 0);
  assert.ok(!papersOnly(g).includes(e.id));
  const small = await build("mixed", {
    focus: true,
    centerItemID: a.id,
    maxNodes: 3,
  });
  assert.deepEqual(papersOnly(small).sort(), [a.id, b.id, f.id]);
  assert.deepEqual(a.relatedItems, [b.key]);
  assert.equal(papers.length, 7);
});
test("a mixed backbone preserves real connectivity and saved links, never fabricating a bridge", async () => {
  const { add, build, papers } = library();
  for (let i = 0; i < 20; i++) add([i < 10 ? "a" : "b"]);
  papers[4].relatedItems.push(papers[7].key);
  const g = await build("mixed");
  const core = g.edges.filter((e) => !e.extra);
  assert.ok(core.length < g.edges.length);
  assert.ok(core.some((e) => e.evidence.manual));
  const expand = (start, edges) => {
    const reach = new Set([start]);
    for (let i = 0; i < 20; i++)
      for (const e of edges)
        if (reach.has(e.source) || reach.has(e.target)) {
          reach.add(e.source);
          reach.add(e.target);
        }
    return [...reach].sort();
  };
  for (const id of ids(g)) {
    assert.equal(expand(id, core).length, 10);
    assert.deepEqual(expand(id, core), expand(id, g.edges));
  }
});
test("mixed avoids a quadratic clique for a large tag and cancellation yields no partial results", async () => {
  const { add, build } = library();
  for (let i = 0; i < 1000; i++) add(["large"]);
  const g = await build("mixed", { maxNodes: 1200 });
  assert.equal(g.nodes.length, 1000);
  assert.ok(g.edges.length <= 1000 * 8);
  assert.ok(g.limited);
  let checks = 0;
  const stopped = await build("mixed", {
    maxSteps: 5,
    shouldContinue: () => ++checks < 3000,
  });
  assert.equal(stopped.nodes.length, 0);
  assert.equal(stopped.edges.length, 0);
});

test("focus density preserves every in-scope manual connection and does not invent co-author or folder links", async () => {
  const { add, build } = library();
  const main = add(["all"]);
  for (let i = 0; i < 30; i++) {
    let n = add(["all"]);
    if (i < 11) main.relatedItems.push(n.key);
  }
  const data = await build("mixed", {
    centerItemID: main.id,
    focus: true,
    compact: true,
  });
  assert.equal(data.edges.length, 11);
  assert.ok(data.edges.every((e) => e.evidence.manual));
  assert.ok(data.truncated);
});
test("a compact overview shares the node budget across groups even when the centre belongs to a popular one", async () => {
  const { add, build } = library();
  for (let i = 0; i < 60; i++) add([i < 50 ? "A" : i < 55 ? "B" : "C"]);
  const g = await build("tag", { centerItemID: 1, compact: true });
  assert.equal(papersOnly(g).length, 12);
  for (const group of ["A", "B", "C"])
    assert.ok(g.edges.filter((e) => e.target === "t:" + group).length >= 2);
});

test("overview with a selected paper reserves room for other groups and saved pairs", async () => {
  const { add, build } = library();
  for (let i = 0; i < 100; i++) add(["broad"]);
  const a = add(["other"]),
    b = add(["other"]);
  const x = add(),
    y = add();
  x.relatedItems.push(y.key);
  for (const mode of ["tag", "mixed"]) {
    const data = await build(mode, { centerItemID: 1, maxNodes: 12 });
    const visible = papersOnly(data);
    for (const p of [a, b]) assert.ok(visible.includes(p.id), mode);
    if (mode === "mixed") {
      assert.ok(visible.includes(x.id) && visible.includes(y.id));
      assert.ok(data.edges.some((e) => e.evidence.manual));
    }
    assert.ok(data.nodes.length <= 12);
  }
});

test("a bridge and a ubiquitous tag leave two distinct communities, independent of library order or display density", async () => {
  const { add, build, papers } = library();
  for (let i = 0; i < 48; i++)
    add(["generic", i < 24 ? "optics" : "ecology"], "", [1]);
  papers[0].relatedItems = [papers[24].key];
  const a = await build("mixed"),
    b = await build("mixed", { compact: true }, papers.slice().reverse());
  assert.ok(a.communities?.length >= 2);
  assert.deepEqual(a.communities, b.communities);
  const keys = a.communities.flatMap((g) => g.ids);
  assert.deepEqual(Array.from(keys).sort(), ids(a));
  // The explicitly linked pair may form its own community.
  assert.ok(
    a.communities.some(
      (g) =>
        g.ids.includes("i:1/" + papers[0].key) &&
        g.ids.includes("i:1/" + papers[24].key),
    ),
  );
  for (const [topic, i] of [
    ["optics", 1],
    ["ecology", 47],
  ]) {
    const group = a.communities.find((g) =>
      g.ids.includes("i:1/" + papers[i].key),
    );
    assert.equal(group.kind, "tag");
    assert.equal(group.label, topic);
    assert.ok(group.support >= 22);
    assert.ok(group.ids.length <= 26);
  }
  assert.equal(a.edges.filter((e) => e.evidence.manual).length, 1);
  assert.ok(a.edges.every((e) => !e.evidence.tags.includes("Folder 1")));
  assert.equal(
    (await build("mixed", { focus: true, centerItemID: 1 })).communities,
    undefined,
  );
  assert.equal((await build("author")).communities, undefined);
});
test("sampling many edges from a single attribute does not invent subgroups", async () => {
  const { add, build } = library();
  for (let i = 0; i < 250; i++) add(["shared"]);
  const graph = await build("mixed");
  assert.equal(graph.limited, true);
  assert.equal(graph.communities?.length, 1);
  assert.equal(graph.communities[0].ids.length, 250);
});
test("manual communities keep disconnected papers apart and never borrow labels from a folder", async () => {
  const { add, build, papers } = library();
  for (let i = 0; i < 32; i++) add([], "", [1]);
  for (let i = 0; i < 32; i++)
    if (i % 8) papers[i].relatedItems = [papers[i - (i % 8)].key];
  for (const mode of ["related", "mixed"]) {
    const graph = await build(mode);
    assert.equal(graph.communities?.length, 4);
    assert.ok(
      graph.communities.every(
        (g) =>
          g.ids.length === 8 && g.kind === "item" && g.label.includes("Author"),
      ),
    );
    assert.equal(graph.edges.length, 28);
  }
});

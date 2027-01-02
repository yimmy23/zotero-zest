const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { clock } = require("./zotero-fixture.cjs");

const FILE = "/data/zest-synthesis.json";
const BAK = `${FILE}.bak`;
const BYTES = "no text at all";
const main = {};
const other = {};

/** A disk, and Zest started on it as often as a test likes. */
function disk(contents = {}) {
  const files = new Map(Object.entries(contents));
  const time = clock("2027-01-02T09:00:00");
  /** what fails, by the name of the call */
  const broken = new Set();
  const calls = [];
  let under = 0;
  const call = async (name, ...args) => {
    calls.push([name, ...args]);
    if (broken.has(name)) throw new Error(`${name} failed`);
  };
  const globals = {
    Date: time.Date,
    ChromeUtils: { importESModule: () => time },
    PathUtils: {
      join: (...parts) => parts.join("/"),
      filename: (path) => path.split("/").at(-1),
    },
    IOUtils: {
      exists: async (path) => files.has(path),
      async read(path) {
        await call("read", path);
        return files.get(path);
      },
      async copy(from, to) {
        await call("copy", from, to);
        files.set(to, files.get(from));
      },
      async move(from, to) {
        await call("move", from, to);
        files.set(to, files.get(from));
        files.delete(from);
      },
    },
    Zotero: {
      DataDirectory: { dir: "/data" },
      File: {
        async getContentsAsync(path) {
          await call("read", path);
          // it can be read, and is no text
          if (files.get(path) === BYTES) throw new Error("not UTF-8");
          return files.get(path);
        },
        async putContentsAsync(path, text) {
          assert.equal(under++, 0, "one after the other");
          try {
            await new Promise((resolve) => time.setTimeout(resolve, 100));
            await call("write", path);
            files.set(path, text);
          } finally {
            under--;
          }
        },
      },
    },
  };
  return {
    files,
    time,
    broken,
    calls,
    count: (name) => calls.filter(([one]) => one === name).length,
    names: (path = FILE) =>
      JSON.parse(files.get(path)).list.map(({ name }) => name),
    async start(wait = true) {
      const harness = createHarness({
        globals,
        mocks: { "src/utils/locale.ts": { getString: (id) => id } },
      });
      const { SynthesisStore } = harness.load("src/synthesis/store.ts");
      const store = new SynthesisStore();
      const ready = store.init();
      if (wait) await ready;
      return Object.assign(store, {
        called(name, win = main, step = undefined) {
          const { id } = store.of(win);
          store.change(id, (one) => ({ ...one, name }), step);
        },
        async end() {
          const ended = store.shutdown();
          await time.pass(1000);
          await ended;
        },
      });
    },
  };
}
const saying = (...names) =>
  JSON.stringify({
    version: 1,
    list: names.map((name, i) => ({
      id: `s${i + 1}`,
      name,
      questions: [],
      loose: [],
    })),
  });

test("there is a file from the first change on, and quick changes are one write", async () => {
  const d = disk();
  const store = await d.start();
  assert.equal(store.of(main).name, "matrix-title");
  assert.equal(store.of(main), store.of(other), "the same for all windows");
  await d.time.pass(5000);
  assert.equal(d.files.size, 0);
  store.called("a");
  await d.time.pass(500);
  store.called("b");
  await d.time.pass(500);
  assert.equal(d.files.size, 0);
  await d.time.pass(300);
  assert.deepEqual(d.names(), ["b"]);
  assert.equal(d.count("write"), 1);
  assert.equal(d.files.has(BAK), false, "there was nothing to copy");
  assert.equal(store.news, undefined);
});

test("a change during a slow write is written after it, and quitting waits for both", async () => {
  const d = disk();
  const store = await d.start();
  store.called("a");
  await d.time.pass(650);
  store.called("b");
  const ended = store.shutdown();
  assert.equal(store.shutdown(), ended, "asked twice, done once");
  await d.time.pass(1000);
  await ended;
  assert.deepEqual(d.names(), ["b"]);
  assert.equal(d.count("write"), 2);
  store.called("too late");
  await store.flush();
  await d.time.pass(5000);
  assert.deepEqual(d.names(), ["b"]);
  assert.equal(d.time.waiting.size, 0);
});

test("what can't be written stays, is said, and is written with the next try", async () => {
  const d = disk();
  const store = await d.start();
  const told = [];
  store.onChange((change) => told.push(change));
  d.broken.add("write");
  store.called("a");
  await d.time.pass(1000);
  assert.equal(store.trouble, "synthesis-unsaved");
  store.called("b");
  await d.time.pass(1000);
  assert.deepEqual(told, ["data", "file", "data"], "said once");
  assert.equal(store.of(main).name, "b");
  d.broken.clear();
  void store.flush();
  await d.time.pass(1000);
  assert.equal(store.trouble, undefined);
  assert.equal(told.at(-1), "file");
  assert.deepEqual(d.names(), ["b"]);

  // also when that is only while it ends
  d.broken.add("write");
  store.called("c");
  await d.time.pass(650);
  const ended = store.shutdown();
  await d.time.pass(50);
  d.broken.clear();
  await d.time.pass(1000);
  await ended;
  assert.deepEqual(d.names(), ["c"]);
});

test("the last start is in the backup, which an unreadable file never replaces", async () => {
  const d = disk({ [FILE]: saying("a") });
  let store = await d.start();
  assert.equal(d.files.has(BAK), false, "nothing was changed yet");
  store.called("b");
  await d.time.pass(1000);
  store.called("c");
  await store.end();
  assert.deepEqual(d.names(BAK), ["a"]);

  d.files.set(FILE, d.files.get(FILE).slice(0, 40));
  store = await d.start();
  assert.equal(store.news.id, "synthesis-file-restored");
  assert.match(store.news.name, /^zest-synthesis\.json\.damaged-2027-01-0/);
  assert.ok(d.files.has(`/data/${store.news.name}`), "kept for a repair");
  assert.equal(store.of(main).name, "a");
  // nothing is changed, and it ends at once
  await store.end();
  assert.deepEqual([d.names(), d.names(BAK)], [["a"], ["a"]]);

  store = await d.start();
  assert.equal(store.news, undefined);
  await store.end();
  store = await d.start();
  store.called("d");
  await store.end();
  assert.deepEqual([d.names(), d.names(BAK)], [["d"], ["a"]]);
});

test("a file that has gone comes back from the backup; without one it starts empty", async () => {
  let d = disk({ [BAK]: saying("a") });
  let store = await d.start();
  assert.equal(store.news.id, "synthesis-file-restored");
  await store.end();
  assert.deepEqual(d.names(), ["a"]);

  d = disk({ [FILE]: "{", [BAK]: "also broken" });
  store = await d.start();
  assert.equal(store.news.id, "synthesis-file-empty");
  assert.equal(store.list.length, 0);
  assert.equal([...d.files.values()].join(), "{,also broken", "both are kept");
  store.called("new");
  await store.end();
  assert.deepEqual(d.names(), ["new"]);
});

test("ended while it is still reading, it finishes that first", async () => {
  const d = disk({ [FILE]: "{", [BAK]: saying("a") });
  const store = await d.start(false);
  await store.end();
  assert.deepEqual([d.names(), d.names(BAK)], [["a"], ["a"]]);
  assert.equal(d.files.size, 3);
});

test("a file that can't be set aside is never written over", async () => {
  const d = disk({ [FILE]: "{", [BAK]: saying("a") });
  d.broken.add("move");
  const store = await d.start();
  assert.equal(store.trouble, "synthesis-file-stuck");
  assert.equal(store.of(main).name, "a", "what there is can be read");
  store.called("b");
  await store.end();
  assert.equal(store.of(main).name, "b");
  assert.equal(d.files.get(FILE), "{");
  assert.equal(d.count("write"), 0);
});

test("a file that only can't be read just now is not damaged: it is tried again, then left alone", async () => {
  for (const where of [FILE, BAK]) {
    const files = { [where]: saying("good") };
    if (where === FILE) files[BAK] = saying("old");
    const d = disk(files);
    d.broken.add("read");
    let started = d.start(false);
    await d.time.pass(300);
    d.broken.clear();
    await d.time.pass(5000);
    let store = await started;
    await store.init();
    assert.equal(store.trouble, undefined);
    assert.equal(store.of(main).name, "good");
    await store.end();
    assert.equal(d.files.size, 2, "nothing was set aside");
    const before = Object.fromEntries(d.files);

    d.broken.add("read");
    started = d.start(false);
    await d.time.pass(5000);
    store = await started;
    await store.init();
    assert.equal(store.trouble, "synthesis-file-unread");
    assert.equal(store.news, undefined);
    d.broken.clear();
    store.called("new");
    await store.end();
    assert.deepEqual(Object.fromEntries(d.files), before, "as they were");
  }
  // one whose bytes can be had is damaged
  const d = disk({ [FILE]: BYTES, [BAK]: saying("old") });
  const started = d.start(false);
  await d.time.pass(5000);
  const store = await started;
  await store.init();
  assert.equal(store.news.id, "synthesis-file-restored");
  assert.equal(d.files.get(`/data/${store.news.name}`), BYTES);
});

test("what had to be left out is in a copy, and is said only once", async () => {
  const odd = JSON.parse(saying("a"));
  odd.list[0].loose.push({ ref: "nowhere" });
  odd.list[0].later = "stays";
  const text = JSON.stringify(odd);
  const d = disk({ [FILE]: text });
  let store = await d.start();
  assert.equal(store.news.id, "synthesis-file-lost");
  assert.equal(d.files.get(`/data/${store.news.name}`), text);
  await store.end();
  assert.match(d.files.get(FILE), /"later": "stays"/);
  store = await d.start();
  assert.equal(store.news, undefined);

  const full = disk({ [FILE]: text });
  full.broken.add("copy");
  store = await full.start();
  store.called("b");
  await store.end();
  assert.equal(full.files.get(FILE), text, "no copy, so nothing is written");
});

test("the file of a later Zest is neither read nor written", async () => {
  const text = JSON.stringify({ version: 2, list: [{ id: "s1", name: "a" }] });
  for (const where of [FILE, BAK]) {
    const d = disk({ [where]: text });
    const store = await d.start();
    assert.equal(store.trouble, "synthesis-file-newer");
    assert.equal(store.list.length, 0);
    store.called("b");
    assert.equal(store.of(main).name, "b", "for as long as Zotero is open");
    await store.end();
    assert.deepEqual([...d.files], [[where, text]]);
  }
});

test("steps are taken back and done again; one piece of typing is one step", async () => {
  const store = await disk().start();
  const told = [];
  store.onChange((change) => told.push(change));
  store.called("a");
  const { id } = store.of(main);
  const name = () => store.of(main).name;
  const step = Symbol("typing");
  for (const text of ["b", "bc", "bcd"]) store.called(text, main, step);
  assert.deepEqual(told, ["data", "typing", "typing", "typing"]);
  assert.equal(store.undo(id), true);
  assert.equal(name(), "a");
  assert.equal(store.redo(id), true);
  assert.equal(name(), "bcd");
  assert.equal(store.redo(id), false);
  store.undo(id);
  store.called("e");
  assert.equal(store.redo(id), false, "another way was taken");
  // no change is no step
  store.change(id, (one) => one);
  store.undo(id);
  assert.equal(name(), "a");
  for (let i = 0; i < 80; i++) store.called(`n${i}`);
  let steps = 0;
  while (store.undo(id)) steps++;
  assert.equal(steps, 50);
});

test("one that was deleted can be had back where it was, with its steps", async () => {
  const d = disk({ [FILE]: saying("a", "b", "c") });
  const store = await d.start();
  const names = () => store.list.map(({ name }) => name).join("");
  store.view(main, "s2");
  store.called("B");
  const putBack = store.remove("s2");
  assert.equal(names(), "ac");
  store.add(main, "d");
  putBack();
  putBack();
  assert.equal(names(), "aBcd");
  assert.equal(store.undo("s2"), true);
  assert.equal(names(), "abcd");
  assert.equal(store.remove("gone"), undefined);
});

test("each window remembers which one it looks at", async () => {
  const d = disk({ [FILE]: saying("a", "b") });
  const store = await d.start();
  assert.deepEqual([store.of(main).name, store.of(other).name], ["a", "a"]);
  store.stay(other);
  const mine = store.add(main, "c");
  assert.deepEqual([store.of(main).name, store.of(other).name], ["c", "a"]);
  store.view(other, "s2");
  store.called("B", other);
  assert.deepEqual([store.of(main).name, store.of(other).name], ["c", "B"]);
  store.view(main, "gone");
  assert.equal(store.of(main).id, mine.id);
  // the one that was looked at last stands in for one that has gone
  store.remove(mine.id);
  assert.equal(store.of(main).name, "B");
  assert.equal(store.undo(mine.id), false);
  store.remove("s2");
  store.remove("s1");
  assert.equal(store.of(main).name, "matrix-title");
  await store.end();
  assert.deepEqual(d.names(), []);
  assert.equal((await d.start()).of({}).name, "matrix-title");
});

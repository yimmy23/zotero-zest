const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { setTimeout } = require("node:timers");

/* The list of features that both plugins start and end with (src/kit). */

const { Features } = createHarness({}).load("src/kit/features.ts");
const never = new Promise(() => {});

function setup(make = (list) => list) {
  const did = [];
  const failed = [];
  const feature = (id) => ({
    id,
    start: () => {
      did.push(`${id} starts`);
      return () => did.push(`${id} ends`);
    },
    window: () => {
      did.push(`${id} in window`);
      return () => did.push(`${id} out of window`);
    },
    registered: () => did.push(`${id} registered`),
    quit: () => did.push(`${id} saved`),
  });
  const list = make([feature("a"), feature("b")], did);
  const all = new Features(list, (what) => failed.push(what));
  return { did, failed, all };
}

test("features start in order and end in the opposite one", async () => {
  const { did, failed, all } = setup();
  const win = {};
  assert.equal(await all.start(), true);
  all.openWindow(win);
  all.openWindow(win);
  await all.end(never);
  await all.end(never);
  assert.deepEqual(did, [
    ...["a registered", "a starts", "b registered", "b starts"],
    ...["a in window", "b in window", "b out of window", "a out of window"],
    ...["b ends", "a ends"],
  ]);
  assert.deepEqual(failed, []);
});

test("one that fails takes nothing else with it", async () => {
  const broken = () => {
    throw new Error("broken");
  };
  const { did, failed, all } = setup(([a, b]) => [
    { id: "x", start: broken, window: broken, registered: broken },
    a,
    { ...b, start: () => broken },
  ]);
  await all.start();
  all.openWindow({});
  await all.end(never);
  assert.ok(did.includes("a starts") && did.includes("a ends"));
  assert.deepEqual(failed, [
    "x can't be registered",
    "x can't start",
    "x can't be added to a window",
    "b can't end",
  ]);
});

test("Zotero's sweep in the middle of the start brings back what was there", async () => {
  let go;
  const { did, all } = setup(([a, b]) => [
    a,
    { id: "slow", start: () => new Promise((resolve) => (go = resolve)) },
    b,
  ]);
  const started = all.start();
  await new Promise((resolve) => setTimeout(resolve));
  await all.registerAgain();
  assert.deepEqual(did, ["a registered", "a starts", "a registered"]);
  go();
  await started;
  await all.registerAgain();
  assert.deepEqual(did.slice(-2), ["a registered", "b registered"]);
});

test("ended while it starts: what was under way ends too, nothing new begins", async () => {
  for (const late of [false, true]) {
    let go;
    const { did, all } = setup(([a, b], did) => [
      a,
      {
        id: "slow",
        start: () =>
          new Promise((resolve) => {
            go = () => resolve(() => did.push("slow ends"));
          }),
      },
      b,
    ]);
    const started = all.start();
    await new Promise((resolve) => setTimeout(resolve));
    const ended = all.end(late ? Promise.resolve() : never);
    if (late) await ended;
    go();
    assert.equal(await started, false);
    await ended;
    assert.deepEqual(
      did,
      late
        ? ["a registered", "a starts", "a ends", "slow ends"]
        : ["a registered", "a starts", "slow ends", "a ends"],
    );
  }
});

test("when Zotero closes, things are only saved: the last one first", async () => {
  const { did, all } = setup();
  await all.start();
  did.length = 0;
  await all.quit(never);
  assert.deepEqual(did, ["b saved", "a saved"]);
});

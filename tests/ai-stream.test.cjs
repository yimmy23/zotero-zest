const test = require("node:test");
const assert = require("node:assert/strict");
const { Buffer } = require("node:buffer");
const { setImmediate } = require("node:timers");
const { AbortController, TextDecoder } = globalThis;

const { createHarness } = require("./helpers.cjs");
const { SERVICES } = require("./ai-fixture.cjs");

/* From the bytes on the wire to the answer, with the real core/http.ts. */

const PROMPT = { name: "x", system: "s", input: "i", schema: {} };
const TEXT = '{"items":[{"note":"数字 ✓","n":1}]}';
const turn = () => new Promise((done) => setImmediate(done));

/** `pieces` arrive one after the other; then `after` says how it goes on. */
function setup(pieces, { status = 200, headers = {}, after = "close" } = {}) {
  const seen = {
    logs: [],
    zoteroLogs: 0,
    aborted: false,
    read: 0,
    sent: [],
    asked: [],
  };
  const timers = new Map();
  let id = 0;
  const harness = createHarness({
    mocks: {
      "src/utils/prefs.ts": {
        getPref: (key) =>
          /^ai\.url/.test(key) ? "http://localhost:1" : "model",
        getNumPref: (_, otherwise) => otherwise,
      },
      "src/utils/timers.ts": {
        setTimeout: (fn, ms) => (timers.set(++id, { fn, ms }), id),
        clearTimeout: (key) => timers.delete(key),
      },
      "src/core/secrets.ts": { getSecret: async () => "sk-1" },
    },
    globals: {
      TextDecoder,
      ztoolkit: { log: (...args) => seen.logs.push(args) },
      Zotero: {
        // it has closed: nothing of it does anything
        getMainWindow: () => ({
          AbortController: class {
            signal = new AbortController().signal;
            abort() {}
          },
        }),
        HTTP: { request: () => seen.zoteroLogs++ },
      },
      async fetch(url, { signal, body, redirect, credentials }) {
        seen.asked.push({ url, redirect, credentials });
        if (/\/api\/(show|v1\/models)$/.test(url))
          return {
            status: 200,
            headers: new Map(),
            body: streamOf([Buffer.from("{}")], "close"),
          };
        seen.sent.push({ url, body });
        signal.addEventListener("abort", () => (seen.aborted = true));
        return {
          status,
          headers: new Map(Object.entries(headers)),
          body: streamOf(pieces, after, signal, () => seen.read++),
        };
      },
    },
  });
  const client = harness.load("src/ai/client.ts");
  const ask = (service, prompt, options) =>
    client.ask(service, prompt, { model: "model", ...options });
  return { ...client, ask, seen, timers };
}

function streamOf(pieces, after, signal, onRead = () => {}) {
  const left = [...pieces];
  return {
    getReader: () => ({
      async read() {
        onRead();
        if (signal?.aborted) throw new Error("aborted");
        if (left.length) return { done: false, value: left.shift() };
        if (after === "close") return { done: true };
        if (after === "break") throw new Error("reset");
        return new Promise((_, no) =>
          signal.addEventListener("abort", () => no(new Error("aborted"))),
        );
      },
    }),
  };
}

const cutAt = (bytes, at) => [bytes.subarray(0, at), bytes.subarray(at)];

for (const [service, { start, words, end, bad }] of Object.entries(SERVICES)) {
  test(`${service}: the answer is the same wherever it is cut`, async () => {
    const bytes = Buffer.from(start + words(TEXT) + end);
    const ways = [[...bytes].map((byte) => Buffer.from([byte]))];
    for (let at = 0; at <= bytes.length; at++) ways.push(cutAt(bytes, at));
    for (const pieces of ways) {
      const { ask, seen } = setup(pieces);
      let said = "";
      const onText = (piece) => (said += piece);
      assert.equal(await ask(service, PROMPT, { onText }), TEXT);
      assert.equal(said, TEXT);
      assert.equal(seen.zoteroLogs + seen.logs.length, 0);
    }
  });

  test(`${service}: each bad ending is told apart, wherever it is cut`, async () => {
    for (const [kind, ending] of Object.entries(bad)) {
      const bytes = Buffer.from(start + words('{"items":[') + ending);
      for (let at = 0; at <= bytes.length; at += 3) {
        const { ask, seen } = setup(cutAt(bytes, at), { after: "hang" });
        await assert.rejects(ask(service, PROMPT), { kind }, kind);
        assert.ok(seen.aborted, "nothing more is asked of the service");
      }
    }
    // no ending at all, in the middle of a line or after one
    const whole = Buffer.from(start + words(TEXT));
    for (const after of ["close", "break"])
      for (const length of [whole.length, whole.length - 9]) {
        const { ask } = setup([whole.subarray(0, length)], { after });
        let said = "";
        await assert.rejects(
          ask(service, PROMPT, { onText: (piece) => (said += piece) }),
          { kind: "cut" },
        );
        assert.ok(said && TEXT.startsWith(said), "what came is there");
      }
  });
}

test("words are handed on as they come; stopping closes the connection", async () => {
  const { start, words } = SERVICES.openai;
  const { ask, seen } = setup([Buffer.from(start), Buffer.from(words(TEXT))], {
    after: "hang",
  });
  const controller = new AbortController();
  let said = "";
  const asked = ask("openai", PROMPT, {
    signal: controller.signal,
    onText: (piece) => (said += piece),
  });
  for (let i = 0; i < 9; i++) await turn();
  assert.equal(said, TEXT, "before the answer has ended");
  assert.equal(seen.aborted, false);
  controller.abort();
  await assert.rejects(asked, { kind: "cancelled" });
  assert.equal(seen.aborted, true);
  const none = setup([]);
  await assert.rejects(
    none.ask("openai", PROMPT, { signal: controller.signal }),
    { kind: "cancelled" },
  );
  assert.equal(none.seen.sent.length, 0);
});

test("five minutes without a byte end it, and every byte counts anew", async () => {
  const { ask, seen, timers } = setup(
    [Buffer.from(": keep-alive\n\n"), Buffer.from(": keep-alive\n\n")],
    { after: "hang" },
  );
  const asked = ask("deepseek", PROMPT);
  for (let i = 0; i < 9; i++) await turn();
  assert.equal(seen.read, 3);
  assert.equal(timers.size, 1, "one clock");
  const [[id, { fn, ms }]] = timers;
  assert.equal(id, 4, "started before, and again for every piece");
  assert.equal(ms, 5 * 60_000);
  fn();
  await assert.rejects(asked, { kind: "cut" });
  assert.equal(timers.size, 0);
});

test("how long to wait is read from the answer, in seconds or as a date", async () => {
  const body = Buffer.from('{"error":{"type":"rate_limit_error"}}');
  const waits = async (retry) => {
    const { ask } = setup([body], {
      status: 429,
      headers: retry && { "Retry-After": retry },
    });
    try {
      await ask("claude", PROMPT);
    } catch (e) {
      assert.equal(e.kind, "rate");
      return e.wait;
    }
  };
  assert.equal(await waits("7"), 7000);
  assert.equal(await waits(undefined), 0);
  const date = await waits(new Date(Date.now() + 20_000).toUTCString());
  assert.ok(date > 15_000 && date <= 20_000, String(date));
});

test("in what a service is asked to write, every entry ends in a short field", () => {
  const harness = createHarness({ globals: { Zotero: {} } });
  const tasks = harness.load("src/ai/tasks.ts");
  const last = ({ type, properties, items }) => {
    if (type === "array") return last(items);
    if (type !== "object") return type;
    return last(Object.values(properties).at(-1));
  };
  for (const prompt of [
    tasks.locatePrompt("q", []),
    tasks.omissionPrompt({ finding: "a", value: "b" }, []),
    tasks.gapsPrompt("q", "c", []),
  ])
    assert.equal(last(prompt.schema), "integer", prompt.name);
});

test("a key goes to nobody else, no cookie goes along, and an answer has an end", async () => {
  const { start, words, end } = SERVICES.openai;
  const { ask, seen } = setup([Buffer.from(start + words(TEXT) + end)]);
  await ask("openai", PROMPT);
  const [{ redirect, credentials }] = seen.asked;
  assert.deepEqual(
    { redirect, credentials },
    { redirect: "error", credentials: "omit" },
  );

  const piece = Buffer.from(`: ${"x".repeat(1024 * 1024 - 4)}\n\n`);
  const fits = setup([
    piece,
    piece,
    piece,
    Buffer.from(start + words(TEXT) + end),
  ]);
  assert.equal(await fits.ask("openai", PROMPT), TEXT);
  const much = setup([
    piece,
    piece,
    piece,
    piece,
    Buffer.from(words(TEXT) + end),
  ]);
  await assert.rejects(much.ask("openai", PROMPT), { kind: "cut" });
});

test("claude: a model that takes over begins its answer anew", async () => {
  const { start, words, end } = SERVICES.claude;
  const block = {
    type: "content_block_start",
    index: 1,
    content_block: {
      type: "fallback",
      from: { model: "a" },
      to: { model: "b" },
    },
  };
  const { ask } = setup([
    Buffer.from(
      `${start + words('{"items":[{"note":"ha')}data: ${JSON.stringify(block)}\n\n${words(TEXT) + end}`,
    ),
  ]);
  let said = "";
  const onText = (piece, anew) => (said = anew ? piece : said + piece);
  assert.equal(await ask("claude", PROMPT, { onText }), TEXT);
  assert.equal(said, TEXT);
});

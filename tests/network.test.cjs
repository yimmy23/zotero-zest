const test = require("node:test");
const assert = require("node:assert/strict");
const { setTimeout, clearTimeout, setImmediate } = require("node:timers");
const { closedLater, createHarness } = require("./helpers.cjs");

function memoryCache() {
  const entries = new Map();
  return {
    entries,
    get(ns, key, sanitize) {
      const value = entries.get(`${ns}/${key}`);
      if (value === undefined) return undefined;
      const data = sanitize(value);
      return data ? { data, age: 0 } : undefined;
    },
    ageOf: (ns, key) => (entries.has(`${ns}/${key}`) ? 0 : undefined),
    set: (ns, key, value) => entries.set(`${ns}/${key}`, value),
    remove: (ns, key) => entries.delete(`${ns}/${key}`),
  };
}

function httpHarness({
  status = 200,
  body = { answer: 42 },
  retryAfter,
  send,
} = {}) {
  const logs = [];
  const sent = [];
  let publicCalls = 0;
  let secretCalls = 0;
  class XHR {
    headers = {};
    open(method, url) {
      sent.push({ url, headers: this.headers });
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    getResponseHeader() {
      return retryAfter ?? null;
    }
    send() {
      secretCalls++;
      this.status = status;
      this.responseText = JSON.stringify(body);
      if (status === 0) this.ontimeout();
      else this.onload();
    }
  }
  const h = createHarness({
    lasting: { XMLHttpRequest: XHR },
    mocks: {
      "src/utils/prefs.ts": { getPref: () => "", getNumPref: () => 168 },
      "src/utils/timers.ts": { setTimeout, clearTimeout },
    },
    globals: {
      AbortController: globalThis.AbortController,
      ztoolkit: { log: (...args) => logs.push(args.join(" ")) },
      Zotero: {
        getMainWindow: closedLater,
        HTTP: {
          request: async () => {
            publicCalls++;
            return send
              ? send()
              : {
                  status,
                  response: body,
                  getResponseHeader: () => retryAfter ?? null,
                };
          },
        },
        Promise: { delay: () => new Promise(setImmediate) },
      },
    },
  });
  return {
    ...h,
    http: h.load("src/core/http.ts").http,
    logs,
    sent,
    counts: () => ({ publicCalls, secretCalls }),
  };
}

test("keyed and ordinary requests classify HTTP and transport outcomes identically", async () => {
  for (const [status, kind] of [
    [200, "ok"],
    [404, "not-found"],
    [401, "error"],
    [429, "throttled"],
    [503, "throttled"],
    [0, "unreachable"],
  ]) {
    for (const secret of [false, true, "header"]) {
      const h = httpHarness({ status });
      const result = await h.http.requestResult(
        "GET",
        "https://api.semanticscholar.org/example?api_key=fake-review-key",
        { secret, noCache: true, retries: 0 },
      );
      assert.equal(result.kind, kind, `${status}, secret=${secret}`);
      if (status === 429)
        assert.ok(h.http.throttledFor("https://api.semanticscholar.org/") > 0);
      if (status === 0) assert.equal(h.http.recentlyUnreachable(), true);
      assert.equal(h.logs.join(" ").includes("fake-review-key"), false);
      if (secret) assert.equal(h.counts().publicCalls, 0);
    }
  }
});

test("OpenAlex gets the key in a header, past every log, and its answer is kept in memory", async () => {
  const h = httpHarness({ body: { results: [{ id: "W1" }] } });
  let key = "fake-openalex-key";
  h.mocks["src/core/secrets.ts"] = { getSecret: async () => key };
  const { askOpenAlex } = h.load("src/core/openalex.ts");
  for (const time of ["first", "second"]) {
    const { kind, value } = await askOpenAlex("works?filter=doi:a");
    assert.deepEqual([kind, value.results[0].id], ["ok", "W1"]);
    assert.deepEqual(h.counts(), { publicCalls: 0, secretCalls: 1 }, time);
  }
  assert.deepEqual(h.sent, [
    {
      url: "https://api.openalex.org/works?filter=doi:a",
      headers: { Authorization: `Bearer ${key}` },
    },
  ]);
  await askOpenAlex("works?filter=doi:a", { noCache: true });
  assert.deepEqual(h.counts(), { publicCalls: 0, secretCalls: 2 });
  assert.equal(h.logs.join(" ").includes(key), false);

  key = "";
  await askOpenAlex("works?filter=doi:b");
  assert.deepEqual(h.counts(), { publicCalls: 1, secretCalls: 2 });
});

test("only lists need the key for OpenAlex: for a single record nobody looks it up", async () => {
  const h = httpHarness();
  let looked = 0;
  h.mocks["src/core/secrets.ts"] = {
    getSecret: async () => (looked++, "fake-openalex-key"),
  };
  const { askOpenAlex } = h.load("src/core/openalex.ts");
  for (const path of [
    "works/doi:10.5555/a?select=id",
    "sources/issn:1234-5679",
    "autocomplete/sources?q=Example",
  ])
    assert.equal((await askOpenAlex(path)).kind, "ok");
  assert.deepEqual(
    { looked, ...h.counts() },
    { looked: 0, publicCalls: 3, secretCalls: 0 },
  );
  for (const list of ["works?filter=doi:a", "authors?filter=orcid:a"])
    await askOpenAlex(list);
  assert.deepEqual(
    { looked, ...h.counts() },
    { looked: 2, publicCalls: 3, secretCalls: 2 },
  );
});

test("a list whose key is refused is asked for without it, and a wrong key isn't sent again", async () => {
  for (const [status, sentAgain] of [
    [401, 0],
    // not activated yet: the next list may find it is
    [403, 1],
  ]) {
    const h = httpHarness({ status });
    h.context.Zotero.HTTP.request = async () => ({
      status: 200,
      response: { results: [] },
      getResponseHeader: () => null,
    });
    let key = "fake-wrong-key";
    h.mocks["src/core/secrets.ts"] = { getSecret: async () => key };
    const { askOpenAlex } = h.load("src/core/openalex.ts");
    const list = async (id) =>
      (await askOpenAlex(`works?filter=doi:${id}`)).kind;
    assert.equal(await list("a"), "ok", `${status}`);
    assert.equal(h.sent.length, 1);
    assert.equal(await list("b"), "ok");
    assert.equal(h.sent.length, 1 + sentAgain, `${status}`);
    key = "fake-other-key";
    assert.equal(await list("c"), "ok");
    assert.equal(h.sent.length, 2 + sentAgain);
    assert.equal(h.sent.at(-1).headers.Authorization, `Bearer ${key}`);
    assert.doesNotMatch(h.logs.join(" "), /fake-/);
  }
});

test("a list that fails for another reason isn't asked for twice", async () => {
  const h = httpHarness({ status: 400 });
  h.mocks["src/core/secrets.ts"] = { getSecret: async () => "fake-key" };
  const { askOpenAlex } = h.load("src/core/openalex.ts");
  assert.equal((await askOpenAlex("works?filter=nonsense")).status, 400);
  assert.deepEqual(h.counts(), { publicCalls: 0, secretCalls: 1 });
});

test("a secret that is in the address is never in the cache", async () => {
  const h = httpHarness();
  for (const time of [1, 2]) {
    await h.http.requestResult("GET", "https://example.org/?token=x", {
      secret: true,
    });
    assert.equal(h.counts().secretCalls, time);
  }
});

test("keyed Semantic Scholar throttling is not saved as a six-hour citation miss", async () => {
  const h = httpHarness({ status: 429 });
  const cache = memoryCache();
  h.mocks["src/utils/prefs.ts"] = {
    getPref: (key) => key === "cite.useSemanticScholar",
    getNumPref: () => 168,
  };
  h.mocks["src/core/storage.ts"] = { cache };
  h.mocks["src/core/secrets.ts"] = { getSecret: async () => "fake-review-key" };
  const cite = h.load("src/cite/index.ts");
  const outcome = await cite.updateCitations({
    libraryID: 1,
    key: "TEST",
    isRegularItem: () => true,
    isEditable: () => true,
    getField: (field) => (field === "DOI" ? "10.1234/test" : ""),
  });
  assert.equal(outcome.status, "throttled");
  assert.equal(cache.entries.size, 0);
});

test("back-off survives a force refresh and honours a long or HTTP-date Retry-After", async () => {
  for (const retryAfter of [
    "3600",
    new Date(Date.now() + 3600000).toUTCString(),
  ]) {
    const h = httpHarness({ status: 429, retryAfter });
    await h.http.requestResult("GET", "https://example.org/a", { retries: 0 });
    assert.ok(h.http.throttledFor("https://example.org/") > 3500000);
    const forced = await h.http.requestResult("GET", "https://example.org/b", {
      noCache: true,
    });
    assert.equal(forced.kind, "throttled");
    assert.equal(h.counts().publicCalls, 1);
  }
});

test("when OpenAlex has given out all lists of the day, only lists without a key wait for the next", async () => {
  const asked = [];
  const h = httpHarness();
  h.context.Zotero.HTTP.request = async (_method, url) => {
    asked.push(url.slice("https://api.openalex.org/".length));
    const list = url.includes("?filter=");
    return {
      status: list ? 429 : 200,
      response: list ? { reason: "daily_budget" } : { id: "W1" },
      getResponseHeader: () => (list ? "36000" : null),
    };
  };
  const ask = async (path, options) =>
    (
      await h.http.requestResult(
        "GET",
        `https://api.openalex.org/${path}`,
        options,
      )
    ).kind;
  assert.equal(await ask("works?filter=doi:10.5555/a"), "throttled");
  assert.equal(await ask("works?filter=doi:10.5555/b"), "throttled");
  assert.equal(await ask("works/doi:10.5555/a"), "ok");
  assert.equal(await ask("sources/issn:1234-5678"), "ok");
  assert.deepEqual(asked, [
    "works?filter=doi:10.5555/a",
    "works/doi:10.5555/a",
    "sources/issn:1234-5678",
  ]);
  assert.equal(h.http.throttledFor("https://api.openalex.org/"), 0);
  // a key has an allowance of its own, and is mostly entered just then
  const keyed = { secret: "header", headers: { Authorization: "Bearer fake" } };
  assert.equal(await ask("works?filter=doi:10.5555/a", keyed), "ok");
  assert.equal(await ask("works?filter=doi:10.5555/b"), "throttled");
});

test("single records are asked for although an older copy of the other plugin made all of OpenAlex wait", async () => {
  // Up to 2.1.0 both plugins note the refusal of a list for the whole host.
  const h = httpHarness();
  const quiet = Date.now() + 36_000_000;
  h.context.Zotero.__sharedRequestLimits = JSON.stringify({
    "api.openalex.org": { active: [], next: {}, quiet },
  });
  // whoever waits here gives up instead of waiting for tomorrow
  let waits = 0;
  h.context.Zotero.Promise.delay = async () => void waits++;
  const { kind } = await h.http.requestResult(
    "GET",
    "https://api.openalex.org/works/doi:10.5555/a",
    { shouldContinue: () => waits < 3 },
  );
  assert.equal(kind, "ok");
});

test("one after another, no more than ten requests a second go to OpenAlex", () => {
  let now = 1_000_000;
  const h = createHarness({
    globals: {
      Zotero: {},
      Date: class extends Date {
        static now = () => now;
      },
    },
  });
  const { enter, limitOf } = h.load("src/kit/limits.ts");
  for (const path of ["works/doi:10.5555/a", "works?filter=doi:10.5555/a"]) {
    const limit = limitOf(`https://api.openalex.org/${path}`);
    const starts = [];
    while (starts.length < 40) {
      const { leave, wait } = enter(limit);
      if (leave) {
        starts.push(now);
        // answered quickly
        now += 5;
        leave();
      } else now += wait;
    }
    starts.forEach((start, n) => {
      const within = starts.slice(n).filter((at) => at < start + 1_000);
      assert.ok(within.length <= 10, `${path}: ${within.length} in a second`);
    });
  }
});

test("a queued request checks cancellation and a newly received host back-off before sending", async () => {
  for (const mode of ["cancel", "throttle"]) {
    const completions = [];
    let wanted = true;
    const h = httpHarness({
      send: () => new Promise((resolve) => completions.push(resolve)),
    });
    const running = Array.from({ length: 4 }, (_, i) =>
      h.http.requestResult("GET", `https://example.org/${i}`),
    );
    const queued = h.http.requestResult("GET", "https://example.org/queued", {
      shouldContinue: () => wanted,
    });
    await new Promise(setImmediate);
    assert.equal(completions.length, 4);
    wanted = mode !== "cancel";
    completions.forEach((resolve, i) =>
      resolve({
        status: mode === "throttle" && i === 0 ? 429 : 200,
        response: {},
        getResponseHeader: () => "60",
      }),
    );
    await Promise.all(running);
    assert.equal(
      (await queued).kind,
      mode === "cancel" ? "cancelled" : "throttled",
    );
    assert.equal(h.counts().publicCalls, 4);
  }
});

test("only true missing records enter the HTTP negative cache", async () => {
  for (const [status, expectedCalls] of [
    [404, 1],
    [0, 2],
    [401, 2],
  ]) {
    const h = httpHarness({ status });
    await h.http.request("GET", "https://example.org/a", { retries: 0 });
    await h.http.request("GET", "https://example.org/a", { retries: 0 });
    assert.equal(h.counts().publicCalls, expectedCalls);
  }
});

test("cancelling an active request preserves a server's Retry-After before releasing its queue slot", async () => {
  let complete;
  let wanted = true;
  const h = httpHarness({
    send: () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  });
  const running = h.http.requestResult("GET", "https://example.org/first", {
    shouldContinue: () => wanted,
  });
  await new Promise(setImmediate);
  wanted = false;
  complete({ status: 429, response: {}, getResponseHeader: () => "3600" });
  const result = await running;
  assert.equal(result.kind, "cancelled");
  assert.equal(result.value, null);
  assert.ok(h.http.throttledFor("https://example.org/") > 3500000);
  assert.equal(
    (
      await h.http.requestResult("GET", "https://example.org/second", {
        noCache: true,
      })
    ).kind,
    "throttled",
  );
  assert.equal(h.counts().publicCalls, 1);
});

test("a cancelled easyScholar response still preserves the HTTP-200 business rate limit", async () => {
  let complete;
  let wanted = true;
  const h = httpHarness();
  h.context.Components.utils.getGlobalForObject = () => ({
    XMLHttpRequest: class {
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return null;
      }
      send() {
        complete = () => {
          this.status = 200;
          this.responseText = JSON.stringify({ code: 40006 });
          this.onload();
        };
      }
    },
  });
  h.mocks["src/core/secrets.ts"] = { getSecret: async () => "fake-review-key" };
  const es = h.load("src/rank/sources/easyscholar.ts");
  const running = es.fetchEasyScholar("Example", () => wanted);
  await new Promise(setImmediate);
  wanted = false;
  complete();
  assert.equal((await running).error, "rate");
  assert.equal(es.easyScholarBlocked(), true);
  assert.equal((await es.fetchEasyScholar("Next")).error, "rate");
});

test("offline, a host that can't be reached gets one try per request until it answers", async () => {
  let online = false;
  const h = httpHarness({
    send: () => {
      if (!online) throw new Error("offline");
      return { status: 200, response: {}, getResponseHeader: () => null };
    },
  });
  const calls = () => h.counts().publicCalls;
  const ask = (path) => h.http.request("GET", `https://example.test/${path}`);
  await ask("a");
  assert.equal(calls(), 3, "a first failure is tried again");
  await ask("b");
  await ask("c");
  assert.equal(calls(), 5, "later requests are tried once");
  online = true;
  await ask("d");
  assert.equal(calls(), 6, "and the host is still asked");
  online = false;
  await ask("e");
  assert.equal(calls(), 9, "an answer brings the tries back");
});

test("transport failure tracking can be scoped to one host", async () => {
  const h = httpHarness({ status: 0 });
  await h.http.requestResult("GET", "https://api.crossref.org/example", {
    retries: 0,
  });
  assert.equal(h.http.recentlyUnreachable("https://api.crossref.org/"), true);
  assert.equal(h.http.recentlyUnreachable("https://api.openalex.org/"), false);
});

function authorHarness(request) {
  const cache = memoryCache();
  let automatic = false;
  let calls = 0;
  const h = createHarness({
    mocks: {
      "src/core/storage.ts": { cache },
      "src/core/openalex.ts": {
        askOpenAlex: async (...args) => {
          calls++;
          return request(...args);
        },
      },
      "src/cite/sources.ts": { cleanDOI: (item) => item.doi },
      "src/utils/prefs.ts": { getPref: () => automatic },
    },
  });
  return {
    cache,
    api: h.load("src/authors/authorFetch.ts"),
    calls: () => calls,
    enable: () => {
      automatic = true;
    },
  };
}
const items = (count) =>
  Array.from({ length: count }, (_, i) => ({
    libraryID: 1,
    key: `K${i}`,
    doi: `10.1234/${i}`,
  }));
const authorSuccess = {
  kind: "ok",
  status: 200,
  value: {
    authorships: [
      {
        author: {
          id: "https://openalex.org/A1",
          display_name: "Example Author",
        },
      },
    ],
  },
};

test("automatic authorship lookup is opt-in; offline requests stop without poisoning miss cache", async () => {
  const h = authorHarness(async () => ({
    kind: "unreachable",
    status: 0,
    value: null,
  }));
  assert.equal(
    await h.api.ensureAuthorships(items(40), { automatic: true }),
    false,
  );
  assert.equal(h.calls(), 0);
  h.enable();
  await h.api.ensureAuthorships(items(40), { automatic: true });
  assert.equal(h.calls(), 1);
  assert.equal(h.cache.entries.size, 0);
});

test("concurrent authorship consumers share a DOI request while keeping separate item caches", async () => {
  let complete;
  const h = authorHarness(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const [a, b] = items(2);
  b.doi = a.doi;
  const first = h.api.ensureAuthorships([a]);
  const second = h.api.ensureAuthorships([b]);
  assert.equal(h.calls(), 1);
  complete(authorSuccess);
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(h.cache.entries.size, 2);
});

test("closing a caller or stopping the plugin discards late authorship responses", async () => {
  for (const stop of [false, true]) {
    let complete;
    let wanted = true;
    const h = authorHarness(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const running = h.api.ensureAuthorships(items(3), {
      shouldContinue: () => wanted,
    });
    if (stop) h.api.stopAuthorshipFetches();
    else wanted = false;
    complete(authorSuccess);
    assert.equal(await running, false);
    assert.equal(h.calls(), 1);
    assert.equal(h.cache.entries.size, 0);
  }
});

test("malformed responses stop at the author error limit rather than becoming durable misses", async () => {
  const h = authorHarness(async () => ({ kind: "ok", status: 200, value: {} }));
  await h.api.ensureAuthorships(items(40));
  assert.equal(h.calls(), 3);
  assert.equal(h.cache.entries.size, 0);
});

test("a request outlives the window that was the main one", async () => {
  const Silent = class {
    open() {}
    setRequestHeader() {}
    send() {}
  };
  const Answers = class extends Silent {
    status = 200;
    responseText = '{"a":1}';
    send() {
      this.onload();
    }
  };
  const { http } = createHarness({
    mocks: {
      "src/utils/prefs.ts": { getPref: () => "", getNumPref: (_, n) => n },
    },
    globals: {
      XMLHttpRequest: Answers,
      Zotero: {
        // one that has closed: what it began never says a word
        getMainWindow: () => ({ XMLHttpRequest: Silent }),
        Promise: { delay: async () => {} },
      },
    },
  }).load("src/core/http.ts");
  const soon = (asked) =>
    Promise.race([
      asked,
      new Promise((done) => setTimeout(done, 300, "nothing")),
    ]);
  const url = "https://example.org/x";
  assert.deepEqual(
    { ...(await soon(http.request("GET", url, { secret: true }))) },
    { a: 1 },
  );
  assert.equal(await soon(http.probe(url)), 200);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

function setup({ doi = "10.1/a", key = "", respond } = {}) {
  const requests = [];
  const api = createHarness({
    mocks: {
      "src/cite/sources.ts": { cleanDOI: () => doi, pmidOf: () => "" },
      "src/core/secrets.ts": { getSecret: async () => key },
      "src/core/http.ts": {
        http: {
          async requestResult(method, url, options) {
            requests.push({ url, options });
            return respond;
          },
        },
      },
    },
  }).load("src/cite/contexts.ts");
  return { ...api, requests };
}
const citing = (over, paper = {}) => ({
  contexts: ["As shown [1]."],
  intents: ["background"],
  isInfluential: false,
  citingPaper: {
    title: "T",
    year: 2020,
    authors: [{ name: "A. Li" }, { name: "B. Wu" }],
    url: "https://www.semanticscholar.org/paper/x",
    ...paper,
  },
  ...over,
});

test("influential papers come first, then recent ones; odd values are dropped", () => {
  const { parseContexts } = setup();
  const result = parseContexts({
    next: 500,
    data: [
      citing({ contexts: ["old", "old", 7, "  "] }, { year: 2001 }),
      citing({ contexts: ["new"] }, { year: 2024, url: "javascript:alert(1)" }),
      citing({ contexts: ["key  one"], isInfluential: true }, { year: 1999 }),
      citing({ contexts: null }),
      null,
    ],
  });
  assert.deepEqual(
    Array.from(result.contexts, ({ text }) => text),
    ["key one", "new", "old"],
  );
  assert.equal(result.contexts[0].authors, "A. Li et al.");
  assert.equal(result.contexts[1].url, "");
  assert.equal(result.more, true);
  assert.equal(result.papers, 5);
  assert.equal(parseContexts({ error: "x" }), null);
});

test("a key travels in the header of a secret request and never in the URL", async () => {
  const app = setup({
    key: "s2-secret",
    respond: { kind: "ok", value: { data: [] }, status: 200 },
  });
  assert.equal((await app.citationContexts({})).kind, "ok");
  const [{ url, options }] = app.requests;
  assert.equal(options.secret, true);
  assert.equal(options.headers["x-api-key"], "s2-secret");
  assert.ok(!(url + options.displayURL).includes("s2-secret"));
});

test("no identifier means no request; service answers keep their meaning", async () => {
  const none = setup({ doi: "" });
  assert.equal((await none.citationContexts({})).kind, "no-identifier");
  assert.equal(none.requests.length, 0);
  for (const kind of ["not-found", "throttled", "unreachable"])
    assert.equal(
      (await setup({ respond: { kind } }).citationContexts({})).kind,
      kind,
    );
});

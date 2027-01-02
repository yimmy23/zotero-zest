const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers");
const { AbortController } = globalThis;

const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

/* The line in which a model is asked: tests/ai.test.cjs has what it sends. */

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

/**
 * A task with ten things to be named, as many at once as `most`. The service
 * is played by hand: says(), ends(), fails().
 */
function setup({ prefs = {}, most = 4, models = {}, keys = {} } = {}) {
  let now = 1_000_000;
  const clocks = new Map();
  const asked = [];
  const listed = [];
  const logs = [];
  const values = {
    "ai.enable": true,
    "ai.service": "openai",
    "ai.model.openai": "gpt-x",
    "ai.model.claude": "claude-x",
    "ai.model.ollama": "",
    "ai.model.lmstudio": "",
    "ai.url.ollama": "http://localhost:11434",
    "ai.url.lmstudio": "http://localhost:1234",
    ...prefs,
  };
  const secrets = { openai: "k", ...keys };
  const opened = [];
  const harness = createHarness({
    mocks: {
      "src/utils/locale.ts": {
        getString: (id, { args } = {}) =>
          id === "ai-sentences"
            ? `${args.first} ${args.second}`
            : [id, ...Object.values(args ?? {}).filter(Boolean)]
                .join(" ")
                .trim(),
      },
      "src/utils/prefs.ts": {
        getPref: (key) => values[key],
        setPref: (key, value) => (values[key] = value),
      },
      "src/utils/timers.ts": {
        setInterval: (fn) => (clocks.set(clocks.size + 1, fn), clocks.size),
        clearInterval: (id) => clocks.delete(id),
      },
      "src/settings/open.ts": {
        openZestPreferences: (group) => opened.push(group),
      },
      "src/core/secrets.ts": { getSecret: async (name) => secrets[name] || "" },
      "src/core/http.ts": {
        async sendPrivately(_method, url) {
          listed.push(url);
          const service = /openai/.test(url)
            ? "openai"
            : /anthropic/.test(url)
              ? "claude"
              : /11434/.test(url)
                ? "ollama"
                : "lmstudio";
          const data = await models[service];
          return data
            ? { status: 200, text: JSON.stringify({ data }), wait: 0 }
            : { status: 0, text: "", wait: 0 };
        },
      },
    },
    globals: {
      AbortController,
      Date: class extends Date {
        static now = () => now;
      },
      ztoolkit: { log: (...args) => logs.push(args) },
      Zotero: {
        locale: "zh-CN",
        // it has closed: nothing of it does anything
        getMainWindow: () => ({
          AbortController: class {
            signal = new AbortController().signal;
            abort() {}
          },
        }),
        logError: (e) => logs.push(["error", e]),
      },
    },
  });
  const client = harness.load("src/ai/client.ts");
  client.ask = (service, prompt, options) =>
    new Promise((resolve, reject) => {
      const one = { service, prompt, ...options, text: "" };
      one.says = (text) => {
        one.text += text;
        options.onText(text);
      };
      one.ends = async () => (resolve(one.text), settle());
      one.fails = async (kind, wait) => {
        reject(new client.AIError(kind, "", wait));
        await settle();
      };
      options.signal.addEventListener("abort", () =>
        reject(new client.AIError("cancelled")),
      );
      asked.push(one);
    });
  const { aiCard, newSession, stopSession } = harness.load("src/ai/card.ts");
  const doc = windowFixture().document;
  const session = newSession();
  const named = new Set();
  const all = Array.from({ length: 10 }, (_, i) => i);
  const open = () => all.filter((n) => !named.has(n));
  const batch = (some) => ({
    prompt: { name: "n", system: "s", input: some.join(" "), schema: {} },
    size: some.length,
    count: (text) => text.split(";").length - 1,
    take(text) {
      const whole = text.split(";").slice(0, -1).map(Number);
      for (const n of whole) named.add(n);
      return whole.length;
    },
  });
  const make = () => {
    const box = aiCard(doc, session, {
      button: "Name",
      prepare: async () => ({
        doing: "naming",
        total: 10,
        what: () => `${open().length} things`,
        batches: () => {
          const left = open();
          const out = [];
          while (left.length) out.push(batch(left.splice(0, most)));
          return out;
        },
        result: () => [...named],
      }),
      show: (result, host) => (host.textContent = `named ${result.length}`),
    });
    doc.body.append(box);
    return box;
  };
  const box = make();
  const find = (selector) => box.querySelector(selector);
  const click = async (selector) => {
    const node = find(selector);
    assert.ok(node, `missing ${selector} in ${box.textContent}`);
    if (!node.dispatch("mousedown").defaultPrevented) node.focus();
    node.click();
    await settle();
  };
  const passes = async (seconds) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      for (const tick of [...clocks.values()]) tick();
    }
    await settle();
  };
  const text = () => find(".zest-ai-text")?.textContent;
  return {
    ...{ asked, box, click, clocks, doc, find, listed, logs, make, named },
    ...{ models, opened, passes, session, stopSession, text, values },
  };
}

test("it says what it waits for, how far it is, and when nothing comes", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  assert.match(t.box.textContent, /ai-sends-out ai-in-batches 10 things 3/);
  assert.doesNotMatch(t.box.textContent, /token/i);
  await t.click(".zest-ai-send");
  await t.passes(3);
  assert.match(t.text(), /^ai-waiting .*\b3\b/);
  const [first] = t.asked;
  first.says("0;1;");
  await t.passes(2);
  assert.equal(t.text(), "ai-doing-of naming 5 2 10");
  const track = t.find(".zest-notice-track");
  assert.equal(track.getAttribute("aria-valuenow"), "2");
  assert.equal(t.find(".zest-notice-fill").style.width, "20%");
  await t.passes(10);
  assert.equal(t.text(), "ai-stalled-of naming 12 2 10");
  first.says("2;3;");
  await first.ends();
  assert.equal(t.asked.length, 2, "one after the other");
  assert.equal(t.asked[1].prompt.input, "4 5 6 7");
  await t.passes(1);
  assert.equal(t.text(), "ai-waiting-of naming 1 4 10", "its own seconds");
  await t.passes(8);
  assert.equal(t.text(), "ai-waiting-of naming 9 4 10", "it may take a while");
  // the seconds are not read out
  assert.equal(t.find('[role="status"]').textContent, "naming");
  t.asked[1].says("4;5;6;7;");
  await t.asked[1].ends();
  t.asked[2].says("8;9;");
  await t.asked[2].ends();
  assert.match(t.box.textContent, /named 10/);
  assert.equal(t.clocks.size, 0);
});

test("stopping keeps what came whole; going on asks for the rest only", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  await t.click(".zest-ai-send");
  assert.equal(t.doc.activeElement, t.find(".zest-ai-bar"));
  t.asked[0].says("0;1;2");
  await t.click(".zest-ai-stop");
  assert.ok(t.asked[0].signal.aborted);
  assert.equal(t.text(), "ai-stopped-of 2 10");
  assert.equal(t.clocks.size, 0);
  assert.equal(t.find(".zest-ai-again").textContent, "ai-resume");
  await t.click(".zest-ai-again");
  assert.equal(t.asked.length, 2, "nothing has changed: no question twice");
  assert.equal(t.asked[1].prompt.input, "2 3 4 5");
  t.asked[1].says("2;");
  await t.passes(1);
  assert.equal(t.text(), "ai-doing-of naming 1 3 10");
  await t.click(".zest-ai-stop");
  await t.click(".zest-ai-close");
  assert.ok(t.find(".zest-ai-run"));
  assert.deepEqual(
    t.logs.filter(([what]) => what === "error"),
    [],
  );
});

test("too many requests: the seconds run down, then it goes on", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  await t.click(".zest-ai-send");
  t.asked[0].says("0;1;2;3;");
  await t.asked[0].ends();
  await t.asked[1].fails("rate", 7000);
  assert.equal(t.text(), "ai-error-rate ai-done-wait 4 10 7");
  assert.equal(t.find(".zest-ai-again").disabled, true);
  await t.passes(3);
  assert.equal(t.text(), "ai-error-rate ai-done-wait 4 10 4");
  await t.passes(4);
  assert.equal(t.text(), "ai-error-rate ai-done-of 4 10");
  assert.equal(t.clocks.size, 0);
  await t.click(".zest-ai-again");
  assert.equal(t.asked.at(-1).prompt.input, "4 5 6 7");
  // none of it done and no time given
  const other = setup();
  await other.click(".zest-ai-run");
  await other.click(".zest-ai-send");
  await other.asked[0].fails("rate");
  assert.equal(other.text(), "ai-error-rate");
  assert.equal(other.find(".zest-ai-again").textContent, "ai-retry");
  // the page goes away while the seconds run
  await other.click(".zest-ai-again");
  await other.asked[1].fails("rate", 60_000);
  assert.equal(other.clocks.size, 1);
  other.stopSession(other.session);
  assert.equal(other.clocks.size, 0);
});

test("settings that change between two requests stop it, and it asks again", async () => {
  for (const [key, value] of [
    ["ai.model.openai", "gpt-y"],
    ["ai.service", "claude"],
  ]) {
    const t = setup({ keys: { claude: "k" } });
    await t.click(".zest-ai-run");
    await t.click(".zest-ai-send");
    t.asked[0].says("0;1;2;3;");
    t.values[key] = value;
    await t.asked[0].ends();
    assert.equal(t.asked.length, 1);
    assert.match(t.box.textContent, /ai-changed ai-done-of 4 10/);
    assert.match(t.box.textContent, /gpt-y|claude-x/);
    assert.match(t.box.textContent, /6 things/);
    await t.click(".zest-ai-send");
    assert.equal(t.asked[1].prompt.input, "4 5 6 7");
    assert.equal(t.asked[1].model, key === "ai.service" ? "claude-x" : "gpt-y");
  }
  const t = setup({
    prefs: { "ai.service": "ollama", "ai.model.ollama": "a:cloud" },
  });
  await t.click(".zest-ai-run");
  await t.click(".zest-ai-send");
  t.asked[0].says("0;");
  t.values["ai.url.ollama"] = "http://192.168.1.9:11434";
  await t.asked[0].ends();
  assert.equal(t.asked.length, 1);
  assert.match(t.box.textContent, /ai-sends-relay 192\.168\.1\.9:11434/);
});

test("where another model is needed, the choice is there beside the reason", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  await t.click(".zest-ai-send");
  await t.asked[0].fails("model");
  assert.ok(t.find(".zest-ai-model"));
  assert.match(t.find(".zest-ai-trouble").textContent, /ai-error-model/);
  await t.click(".zest-ai-settings");
  assert.deepEqual(t.opened, ["ai"]);
});

test("the whole text and its size are behind 查看内容, and stay open", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  assert.equal(t.find("pre"), null);
  await t.click(".zest-ai-look");
  assert.match(
    t.find(".zest-ai-preview").textContent,
    /ai-preview-lead 10 thi/,
  );
  assert.match(t.find("pre").textContent, /0 1 2 3[\s\S]*4 5 6 7[\s\S]*8 9/);
  t.values["ai.model.openai"] = "gpt-y";
  await t.click(".zest-ai-send");
  assert.ok(t.find("pre"), "drawn again");
  assert.equal(t.find(".zest-ai-look").getAttribute("aria-expanded"), "true");
});

test("the menu names what is set up, asks for models only when it opens", async () => {
  let arrives;
  const t = setup({
    keys: { claude: "k" },
    models: {
      openai: [
        { id: "gpt-old", created: 1 },
        { id: "gpt-new", created: 3 },
        { id: "gpt-x", created: 2 },
        { id: "gpt-new-2026-01-01", created: 4 },
        { id: "gpt-image-2", created: 5 },
        { id: "whisper-1", created: 6 },
      ],
      // claude doesn't answer
      ollama: new Promise((resolve) => (arrives = resolve)),
    },
  });
  const menu = () => t.find(".zest-ai-menu");
  const lines = () =>
    [...menu().querySelectorAll("p, button")].map((n) => n.textContent);
  await t.click(".zest-ai-run");
  assert.deepEqual(t.listed, [], "nobody is asked before");
  await t.click(".zest-ai-model");
  // at once, with what the settings say; no key for DeepSeek, no line
  assert.deepEqual(lines(), [
    "ai-service-openai",
    "gpt-x",
    "ai-service-claude",
    "claude-x",
    "ai-elsewhere",
    "ai-settings",
  ]);
  arrives([{ name: "qwen" }, { name: "big:cloud" }]);
  await settle();
  assert.deepEqual(lines(), [
    "ai-service-openai",
    "gpt-new",
    "gpt-x",
    "gpt-old",
    "ai-service-claude",
    "claude-x",
    "ai-service-ollamaai-stays-here",
    "qwen",
    "big:cloudai-goes-away",
    "ai-elsewhere",
    "ai-settings",
  ]);
  const checked = menu().querySelectorAll('[aria-checked="true"]');
  assert.deepEqual(
    [...checked].map((n) => n.textContent),
    ["gpt-x"],
  );
  assert.equal(t.doc.activeElement, checked[0], "the keyboard is there");
  const press = (key) => t.doc.activeElement.dispatch("keydown", { key });
  press("ArrowDown");
  assert.equal(t.doc.activeElement.textContent, "gpt-old");
  press("Escape");
  assert.equal(menu(), null);
  assert.equal(t.doc.activeElement, t.find(".zest-ai-model"));
  assert.equal(t.values["ai.model.openai"], "gpt-x");

  await t.click(".zest-ai-model");
  [...menu().querySelectorAll("button")]
    .find((n) => n.textContent === "qwen")
    .click();
  await settle();
  assert.equal(menu(), null);
  assert.equal(t.values["ai.service"], "ollama");
  assert.equal(t.values["ai.model.ollama"], "qwen");
  assert.match(t.box.textContent, /qwen[\s\S]*ai-sends-here/);
  assert.equal(t.doc.activeElement, t.find(".zest-ai-model"));
  assert.equal(t.asked.length, 0, "choosing sends nothing");
  await t.click(".zest-ai-model");
  await t.click(".zest-ai-model");
  assert.equal(menu(), null, "a second press closes it");
});

test("a local service without a model in the settings shows the one it asks", async () => {
  const t = setup({
    prefs: { "ai.service": "lmstudio" },
    models: { lmstudio: [{ id: "first" }, { id: "second" }] },
  });
  await t.click(".zest-ai-run");
  assert.match(t.find(".zest-ai-model").textContent, /lmstudiofirst/);
  await t.click(".zest-ai-send");
  assert.equal(t.asked[0].model, "first");
});

test("where no model is known, Send looks again and asks again, and chooses none", async () => {
  const t = setup({ prefs: { "ai.service": "ollama" } });
  await t.click(".zest-ai-run");
  assert.match(t.box.textContent, /ai-sends-out.*ai-error-network/);
  await t.click(".zest-ai-send");
  assert.equal(t.asked.length, 0);
  assert.match(t.find(".zest-ai-trouble").textContent, /ai-error-network/);
  // Ollama has been started meanwhile
  t.models.ollama = [{ name: "big:cloud" }, { name: "small" }];
  await t.click(".zest-ai-send");
  assert.equal(t.asked.length, 0, "nobody was told of this model");
  assert.match(t.find(".zest-ai-model").textContent, /ollamabig:cloud/);
  assert.match(t.box.textContent, /ai-sends-cloud.*ai-changed/);
  await t.click(".zest-ai-send");
  assert.equal(t.asked[0].model, "big:cloud");
});

test("with the AI switched off, nothing more is sent", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  t.values["ai.enable"] = false;
  await t.click(".zest-ai-send");
  assert.equal(t.asked.length, 0);
  t.values["ai.enable"] = true;
  await t.click(".zest-ai-run");
  await t.click(".zest-ai-send");
  t.asked[0].says("0;1;2;3;");
  t.values["ai.enable"] = false;
  await t.asked[0].ends();
  assert.equal(t.asked.length, 1);
  assert.equal(t.session.phase, "idle");
});

test("another model that goes on begins anew: what the first one said is no answer", async () => {
  const t = setup();
  await t.click(".zest-ai-run");
  await t.click(".zest-ai-send");
  const [first] = t.asked;
  first.says("0;1;2");
  first.onText("", true);
  await t.passes(1);
  first.onText("3;");
  await first.fails("cut");
  assert.deepEqual([...t.named], [3]);
});

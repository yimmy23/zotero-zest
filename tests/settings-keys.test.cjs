const test = require("node:test");
const assert = require("node:assert/strict");
const { config } = require("../package.json");
const { nameOf, settings } = require("./settings-fixture.cjs");

const KEY = "sk-very-secret-0123456789";
const NEXT = "sk-another-secret-987654321";
const BULLETS = "••••••••";
/** keys first, then what needs none */
const SERVICES = [
  "openai",
  "claude",
  "deepseek",
  "ollama",
  "lmstudio",
  "paste",
];
const KEYS = [
  "easyscholar",
  "semanticscholar",
  "openAlexApiKey",
  "openai",
  "claude",
  "deepseek",
];

/** The settings with some keys stored already. */
async function setup({ keys = {}, ...options } = {}) {
  const s = settings(options);
  s.close();
  for (const [name, password] of Object.entries(keys))
    s.Services.logins.all.push({
      origin:
        name === "openAlexApiKey"
          ? "chrome://refs"
          : `chrome://${config.addonRef}`,
      httpRealm: name,
      username: name,
      password,
    });
  const page = s.open();
  await s.pass();
  /** where the key of a service is */
  function at(name) {
    const title = {
      easyscholar: "easyScholar",
      semanticscholar: "Semantic Scholar",
      openAlexApiKey: "OpenAlex",
    }[name];
    if (!title) s.setPref("ai.service", name);
    const within = title
      ? page.row(title)
      : page.all(".zest-set-service")[SERVICES.indexOf(name)];
    // a service with its own line has its key behind the arrow
    const more = within.querySelector(".zest-set-more");
    if (more?.getAttribute("aria-expanded") === "false") more.click();
    const field = within
      .querySelectorAll("input")
      .find((node) => nameOf(node) === "set-key");
    const line = field.closest(".zest-set-item");
    const button = (label) =>
      line
        .querySelectorAll("button")
        .find((node) => node.textContent === label);
    return {
      within,
      field,
      line,
      save: button("set-key-save"),
      check: button("set-key-check"),
      status: () => line.querySelector("[role=status]").textContent,
      wrong: () =>
        line
          .querySelector("[role=status]")
          .classList.contains("zest-set-wrong"),
      /** what the line above says without being unfolded */
      headline: () =>
        within.querySelector(".zest-set-line > .zest-set-about")?.textContent,
    };
  }
  return {
    ...s,
    ...page,
    at,
    stored: (name) =>
      s.Services.logins.all
        .filter((one) => one.httpRealm === name)
        .map((one) => one.password),
    /** everything in the window that a script or a saved page could read */
    everything: () =>
      page.win.document
        .querySelectorAll("*")
        .flatMap((node) => [
          node.value,
          ...node.attributes.values(),
          ...node.childNodes.map((child) => child.data),
        ])
        .join("\n"),
    /** and what is written down outside the login manager */
    written: () =>
      JSON.stringify([
        [...s.files],
        s.did,
        s.Services.prefs
          .getBranch("")
          .getChildList("")
          .map((name) => s.Zotero.Prefs.get(name, true)),
      ]),
  };
}

test("a stored key is a row of bullets; the key itself never gets into the window", async () => {
  const s = await setup({
    keys: Object.fromEntries(KEYS.map((name) => [name, KEY])),
  });
  for (const name of KEYS) {
    const { field, save, status, headline } = s.at(name);
    assert.equal(field.value, BULLETS, name);
    assert.equal(field.type, "text", "bullets are nothing to hide");
    assert.equal(field.autocomplete, "off");
    assert.equal(status(), "set-key-stored");
    assert.equal(save.disabled, true);
    if (headline()) assert.equal(headline(), "set-key-has");
    field.focus();
    assert.equal(field.type, "password");
    assert.equal(field.value, "");
    field.blur();
  }
  assert.doesNotMatch(s.everything(), new RegExp(KEY));
  assert.doesNotMatch(s.written(), new RegExp(KEY));
  assert.deepEqual(s.sent, [], "looking at the settings asks nobody");
});

test("without a key the field is empty and the line says so", async () => {
  const s = await setup();
  for (const name of KEYS) {
    const { field, status, headline, check } = s.at(name);
    assert.equal(field.value, "");
    assert.equal(status(), "");
    if (headline()) assert.equal(headline(), "set-key-has-none");
    if (check) assert.equal(check.disabled, true);
  }
});

test("a typed key goes into the login manager and out of the window", async () => {
  const s = await setup({ keys: { openai: KEY } });
  for (const name of KEYS) {
    const { field, save, status, headline, check } = s.at(name);
    field.focus();
    field.enter(` ${NEXT} `);
    assert.equal(field.type, "password");
    assert.equal(save.disabled, false);
    save.click();
    await s.pass();
    assert.deepEqual(s.stored(name), [NEXT], "the old one is gone");
    assert.equal(field.value, BULLETS);
    assert.equal(field.type, "text");
    assert.equal(status(), "set-key-saved");
    assert.equal(save.disabled, true);
    if (headline()) assert.equal(headline(), "set-key-has");
    if (check) assert.equal(check.disabled, false);
  }
  assert.doesNotMatch(s.everything(), new RegExp(NEXT));
  assert.doesNotMatch(s.written(), new RegExp(NEXT));
});

test("going into the field and out again keeps the key", async () => {
  const s = await setup({ keys: { claude: KEY } });
  const { field, save, status } = s.at("claude");
  field.focus();
  field.blur();
  assert.equal(field.value, BULLETS);
  assert.equal(save.disabled, true);
  // the field still has the keyboard after a save; a click starts over
  field.focus();
  field.enter(NEXT, { leave: false });
  field.dispatch("keydown", { key: "Escape" });
  assert.equal(field.value, BULLETS);
  assert.equal(status(), "set-key-stored");
  assert.deepEqual(s.stored("claude"), [KEY]);
});

test("a key dropped on the field is taken without the bullets around it", async () => {
  const s = await setup({ keys: { openai: KEY } });
  const { field, save } = s.at("openai");
  field.enter(`••••${NEXT}••••`);
  assert.equal(field.type, "password");
  assert.equal(field.value, NEXT);
  save.click();
  await s.pass();
  assert.deepEqual(s.stored("openai"), [NEXT]);
});

test("only a field emptied on purpose removes the key", async () => {
  const s = await setup({ keys: { easyscholar: KEY } });
  const { field, save, status, headline, check } = s.at("easyscholar");
  field.focus();
  field.enter("x", { leave: false });
  field.enter("");
  assert.deepEqual(s.stored("easyscholar"), [KEY]);
  save.click();
  await s.pass();
  assert.deepEqual(s.stored("easyscholar"), []);
  assert.equal(status(), "set-key-removed");
  assert.equal(headline(), "set-key-has-none");
  assert.equal(check.disabled, true);
});

test("Enter saves; Escape leaves the field and not the settings", async () => {
  const s = await setup();
  const { field, save } = s.at("deepseek");
  let reached = 0;
  s.win.addEventListener("keydown", () => reached++);
  field.focus();
  const before = field.dispatch("keydown", { key: "Enter" });
  assert.equal(before.defaultPrevented, false, "nothing to save");
  field.enter(KEY, { leave: false });
  field.dispatch("keydown", { key: "Enter" });
  await s.pass();
  assert.deepEqual(s.stored("deepseek"), [KEY]);
  assert.notEqual(s.win.document.activeElement, field);
  assert.equal(save.disabled, true);
  reached = 0;
  field.focus();
  field.dispatch("keydown", { key: "Escape" });
  assert.equal(reached, 0);
  assert.notEqual(s.win.document.activeElement, field);
});

test("a key that can't be saved is saved nowhere; it stays in the field, and red words say so", async () => {
  const s = await setup({ keys: { semanticscholar: KEY } });
  const { field, save, status, wrong, headline } = s.at("semanticscholar");
  s.Services.logins.locked = true;
  field.focus();
  field.enter(NEXT);
  save.click();
  await s.pass();
  assert.equal(status(), "set-key-unsaved");
  assert.equal(wrong(), true);
  assert.equal(field.value, NEXT, "for another try");
  assert.equal(field.type, "password");
  assert.equal(save.disabled, false);
  assert.doesNotMatch(s.written(), new RegExp(`${KEY}|${NEXT}`));
  // unlocked, it takes one more press
  s.Services.logins.locked = false;
  save.click();
  await s.pass();
  assert.equal(status(), "set-key-saved");
  assert.equal(wrong(), false);
  assert.equal(headline(), "set-key-has");
  assert.equal(field.value, BULLETS);
  assert.deepEqual(s.stored("semanticscholar"), [NEXT]);
  assert.doesNotMatch(s.everything(), new RegExp(`${KEY}|${NEXT}`));
  assert.doesNotMatch(s.written(), new RegExp(`${KEY}|${NEXT}`));
});

test("a key that an older version left in the clear moves when the settings open", async () => {
  const s = await setup({ prefs: { "secret.easyscholar": KEY } });
  const { status, headline } = s.at("easyscholar");
  assert.equal(status(), "set-key-stored");
  assert.equal(headline(), "set-key-has");
  assert.deepEqual(s.stored("easyscholar"), [KEY]);
  assert.doesNotMatch(s.written(), new RegExp(KEY));

  // and while that is not possible, the line says where it is
  const locked = await setup();
  locked.close();
  locked.Services.logins.locked = true;
  locked.setPref("secret.easyscholar", KEY);
  const page = locked.open();
  await locked.pass();
  const line = page.row("easyScholar").querySelectorAll("[role=status]").at(-1);
  assert.equal(line.textContent, "set-key-plain");
  assert.ok(line.classList.contains("zest-set-wrong"));
  assert.doesNotMatch(
    page.win.document
      .querySelectorAll("input")
      .map(({ value }) => value)
      .join(),
    new RegExp(KEY),
  );
});

test("a removal that is still owed is said, and Save tries it again", async () => {
  const s = await setup({ keys: { openai: KEY } });
  const { field, save, status, wrong } = s.at("openai");
  s.Services.logins.locked = true;
  field.focus();
  field.enter("x", { leave: false });
  field.enter("");
  save.click();
  await s.pass();
  assert.equal(status(), "set-key-pending");
  assert.equal(wrong(), true);
  assert.equal(save.disabled, false, "there is something left to do");
  s.Services.logins.locked = false;
  save.click();
  await s.pass();
  assert.deepEqual(s.stored("openai"), []);
  assert.equal(status(), "set-key-removed");
});

/* ------------------------------------------------------------------ */
/* does it work                                                        */

test("Check asks the service once and says what it answered", async () => {
  let answer;
  const s = await setup({
    keys: { semanticscholar: KEY, openAlexApiKey: KEY, easyscholar: KEY },
    reply: () => answer,
  });
  const byStatus = [
    [{ status: 200, body: {} }, "set-key-works"],
    [{ status: 401 }, "set-key-refused"],
    [{ status: 403 }, "set-key-refused"],
    [{ status: 500 }, "set-key-network"],
    [{ status: 0 }, "set-key-network"],
    [{ status: 429 }, "set-key-busy"],
  ];
  const cases = {
    semanticscholar: byStatus,
    openAlexApiKey: byStatus,
    easyscholar: [
      [
        {
          body: {
            code: 200,
            data: { officialRank: { all: { sciif: "50.5" } } },
          },
        },
        "set-key-works",
      ],
      [{ body: { code: 40002 } }, "set-key-refused"],
      [{ status: 0 }, "set-key-network"],
      // it answers "too often" with a good status, and is then left alone
      [{ body: { code: 40006 } }, "set-key-busy"],
    ],
  };
  for (const [name, answers] of Object.entries(cases)) {
    const { check, status, wrong } = s.at(name);
    for (const [given, text] of answers) {
      answer = given;
      const before = s.sent.length;
      check.click();
      await s.pass();
      assert.equal(status(), text, name);
      assert.equal(wrong(), text !== "set-key-works");
      assert.equal(s.sent.length, before + 1);
    }
  }
  const [semantic] = s.sent;
  assert.equal(semantic.headers["x-api-key"], KEY);
  const openAlex = s.sent[byStatus.length];
  assert.equal(openAlex.url, "https://api.openalex.org/rate-limit");
  assert.equal(openAlex.headers.Authorization, `Bearer ${KEY}`);
  for (const { url } of s.sent.slice(0, 2 * byStatus.length))
    assert.doesNotMatch(url, new RegExp(KEY));
  assert.doesNotMatch(s.everything(), new RegExp(KEY));
  assert.doesNotMatch(s.written(), new RegExp(KEY), "nor into a log line");
});

test("a pause that easyScholar asked for holds for another check, too", async () => {
  const s = await setup({
    keys: { easyscholar: KEY },
    reply: () => ({ body: { code: 40006 } }),
  });
  const { check, status } = s.at("easyscholar");
  check.click();
  await s.pass();
  check.click();
  await s.pass();
  assert.equal(status(), "set-key-busy");
  assert.equal(s.sent.length, 1);
});

test("another easyScholar key makes what the old one could see out of date", async () => {
  const s = await setup({ keys: { easyscholar: KEY } });
  const { cache } = s.harness.load("src/core/storage.ts");
  const kept = () => cache.get("rank", "issn:0028-0836", (data) => data);
  cache.set("rank", "issn:0028-0836", { key: "issn:0028-0836", values: [] });
  assert.ok(kept());
  const { field, save } = s.at("easyscholar");
  field.focus();
  field.enter(NEXT);
  save.click();
  await s.pass();
  assert.equal(kept(), undefined);
});

/* ------------------------------------------------------------------ */
/* AI services                                                         */

const service = (s) => {
  const blocks = s.all(".zest-set-service");
  return {
    shown: () =>
      SERVICES.filter((_, i) => blocks[i].getAttribute("hidden") !== "true"),
    of: (name) => {
      const block = blocks[SERVICES.indexOf(name)];
      const control = (label) =>
        block
          .querySelectorAll("input, button")
          .find((node) => nameOf(node) === label);
      return {
        block,
        control,
        model: control("set-ai-model"),
        pick: control("set-ai-pick"),
        test: control("set-ai-check"),
        status: () => block.lastElementChild.textContent,
        wrong: () =>
          block.lastElementChild.classList.contains("zest-set-wrong"),
      };
    },
  };
};

test("AI is off and asks nobody; it goes by an API key first, and each service has only what it needs", async () => {
  const s = await setup();
  const { shown, of } = service(s);
  assert.equal(s.pref("ai.enable"), false);
  assert.deepEqual(shown(), ["openai"]);
  assert.ok(of("openai").control("set-key"));
  assert.equal(of("paste").block.textContent, "set-ai-paste-hint");
  assert.equal(of("paste").block.querySelector("input"), null);
  const select = s.control("set-ai-service");
  assert.deepEqual(
    select.options.map((option) => option.value),
    SERVICES,
  );
  for (const name of SERVICES) {
    select.value = name;
    select.dispatch("change");
    assert.deepEqual(shown(), [name]);
    if (name === "paste") continue;
    const { control, model } = of(name);
    const local = name === "ollama" || name === "lmstudio";
    assert.equal(!!control("set-key"), !local);
    assert.equal(!!control("set-ai-address"), local);
    assert.equal(model.value, s.pref(`ai.model.${name}`));
  }
  await s.pass();
  assert.deepEqual(s.sent, []);
});

test("a service that Zest no longer knows falls back to the default one", async () => {
  const s = await setup({ prefs: { "ai.service": "chatgpt" } });
  assert.deepEqual(service(s).shown(), ["openai"]);
  assert.equal(s.control("set-ai-service").value, "openai");
});

test("the connection is tested with the free list of models, and every outcome has words", async () => {
  let answer;
  const s = await setup({
    keys: { openai: KEY, claude: KEY, deepseek: KEY },
    prefs: { "ai.model.ollama": "qwen3", "ai.model.lmstudio": "mine" },
    reply: () => answer,
  });
  const list = (...ids) => ({ body: { data: ids.map((id) => ({ id })) } });
  for (const [name, given, text] of [
    ["openai", list("gpt-6.2-sol", "gpt-6"), "set-ai-works"],
    ["openai", list("gpt-6"), "set-ai-wrong-model[gpt-6.2-sol]"],
    ["openai", list(), "set-ai-no-models"],
    ["openai", { status: 401, body: {} }, "ai-error-key"],
    ["claude", list("claude-opus-5-6"), "set-ai-works"],
    ["claude", { status: 0 }, "ai-error-network"],
    ["deepseek", { status: 402, body: {} }, "ai-error-quota"],
    ["deepseek", { body: "<html>" }, "ai-error-format"],
    // Ollama names a version even when nobody asked for one
    [
      "ollama",
      { body: { models: [{ name: "qwen3:latest" }] } },
      "set-ai-works",
    ],
    ["lmstudio", list("mine"), "set-ai-works"],
  ]) {
    s.setPref("ai.service", name);
    const { test, status, wrong } = service(s).of(name);
    answer = given;
    test.click();
    assert.equal(status(), "set-ai-checking");
    await s.pass();
    assert.equal(status(), text, name);
    assert.equal(wrong(), text !== "set-ai-works");
  }
  assert.ok(s.sent.every(({ method }) => method === "GET"));
  assert.ok(s.sent.every(({ url }) => !url.includes(KEY)));
  assert.doesNotMatch(s.everything(), new RegExp(KEY));
  assert.doesNotMatch(s.written(), new RegExp(KEY));
});

test("without a key or with an address across the internet nothing is sent", async () => {
  const s = await setup({
    prefs: { "ai.url.ollama": "http://example.com:11434" },
  });
  for (const [name, text] of [
    ["claude", "ai-error-key"],
    ["ollama", "ai-error-address"],
  ]) {
    s.setPref("ai.service", name);
    const { test, status } = service(s).of(name);
    test.click();
    await s.pass();
    assert.equal(status(), text);
  }
  assert.deepEqual(s.sent, []);
});

test("a model can be picked from what the service offers, or typed", async () => {
  const s = await setup({
    prefs: { "ai.service": "ollama" },
    reply: () => ({
      body: {
        models: [
          { name: "qwen3:8b" },
          { name: "nomic-embed-text" },
          { name: "gemma4" },
        ],
      },
    }),
  });
  const { model, pick, status } = service(s).of("ollama");
  assert.equal(model.placeholder, "set-ai-model-first");
  assert.equal(pick.getAttribute("aria-haspopup"), "menu");
  pick.click();
  await s.pass();
  const menu = s.menu();
  assert.equal(menu.openedAt.anchor, pick);
  assert.deepEqual(
    menu.children.map((line) => line.getAttribute("label")),
    ["qwen3:8b", "gemma4"],
    "a model for embeddings can't answer",
  );
  menu.choose("gemma4");
  assert.equal(s.pref("ai.model.ollama"), "gemma4");
  assert.equal(model.value, "gemma4");
  assert.equal(status(), "set-ai-works");
  pick.click();
  await s.pass();
  const [ticked] = s
    .menu()
    .children.filter((line) => line.getAttribute("checked"));
  assert.equal(ticked.getAttribute("label"), "gemma4");
  s.menu().hidePopup();
  model.enter("own-model");
  assert.equal(s.pref("ai.model.ollama"), "own-model");
});

test("models that arrive after the settings were closed open no menu", async () => {
  let arrive;
  const s = await setup({
    prefs: { "ai.service": "ollama" },
    reply: () => new Promise((resolve) => (arrive = resolve)),
  });
  service(s).of("ollama").pick.click();
  await s.pass();
  s.close();
  arrive({ body: { models: [{ name: "gemma4" }] } });
  await s.pass();
  assert.equal(s.menu(), null);
  assert.deepEqual(s.did.logged, []);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes, later } = require("./pane-fixture.cjs");

const LONG = 900;
const ONLINE = `The complete abstract as its source has it. ${"It goes on. ".repeat(4)}`;

/** 判断依据 for papers of which only the abstract matters. */
function setup({ papers = [{}], prefs, fetch, translate, at } = {}) {
  const fetches = [];
  const translations = [];
  const host = itemPanes({
    at,
    prefs,
    papers: papers.map((data, i) => ({
      title: "",
      author: "",
      doi: `10.1000/${i + 1}`,
      ...data,
    })),
    mocks: {
      "src/panes/abstractSource.ts": (real) => ({
        ...real,
        async fetchAbstract(item, options) {
          fetches.push({ item, wanted: options.shouldContinue });
          return fetch ? fetch(item, options) : { kind: "missing" };
        },
      }),
    },
  });
  // The plugin that translates, as Zest finds it.
  host.Zotero.PDFTranslate = {
    api: {
      async translate(text) {
        translations.push(text);
        const answer = await translate?.(text);
        return answer?.kind === "ok"
          ? { status: "success", result: answer.text }
          : { status: "fail", result: "private-provider-key and raw payload" };
      },
    },
  };
  /** what looking the abstract up leaves behind */
  function keep(item, text = ONLINE.trim()) {
    const doi = item.fields.DOI;
    const { abstractIdentity } = host.harness.load(
      "src/panes/abstractSource.ts",
    );
    const record = {
      text,
      source: "Crossref",
      url: `https://doi.org/${encodeURIComponent(doi)}`,
      fetchedAt: Date.now(),
      doi,
    };
    host.cache.set("abstracts", abstractIdentity(item).key, record);
    return { kind: "ok", record };
  }
  const pane = host.show("info");
  return {
    ...host,
    fetches,
    translations,
    keep,
    pane,
    block: () => pane.find(".zest-info-abstract"),
    text: () => pane.text(".zest-info-abstract-text"),
    language: () =>
      pane.find(".zest-info-abstract-text").getAttribute("data-language"),
    said: () => pane.text(".zest-info-abstract .zest-info-feedback"),
    fetchButton: () => pane.find(".zest-abstract-fetch"),
    translateButton: () => pane.find(".zest-abstract-translate"),
    async press(selector) {
      pane.find(selector).click();
      await host.pass();
    },
  };
}
const ok = (text) => ({ kind: "ok", text });

/** Neither fetching nor translating may touch the paper itself. */
function untouched({ did, library }, fields) {
  assert.deepEqual(did.saved, []);
  assert.deepEqual(did.logged, []);
  for (const [name, value] of Object.entries(fields ?? {}))
    assert.equal(library[0].fields[name], value);
}

test("without a text there is one button to fetch it, and nothing else is said or asked", async () => {
  const s = setup();
  assert.equal(s.block().localName, "div", "nothing to fold");
  assert.equal(
    s.pane.text(".zest-info-abstract-label"),
    "info-abstract",
    "the label stays, or the button would say too little",
  );
  assert.deepEqual(
    s
      .block()
      .querySelectorAll("button")
      .map((node) => node.textContent),
    ["info-abstract-fetch"],
  );
  assert.equal(s.pane.find(".zest-info-abstract-text"), null);
  await s.pass(60_000);
  assert.deepEqual([s.fetches, s.translations], [[], []]);
  untouched(s);
});

test("a paper with neither abstract nor identifier has no such block, even with a translation in Extra", () => {
  const s = setup({
    papers: [{ doi: "", extra: "abstractTranslation: 旧译文不应默认展示" }],
  });
  assert.equal(s.block(), null);
  assert.doesNotMatch(s.pane.body.textContent, /旧译文/);
});

test("fetching replaces the stored text on show, names its source, and leaves the paper alone", async () => {
  const stored = {
    abstractNote: "A short local abstract.",
    extra: "abstractTranslation: 背景：已有译文\nRemark: My note",
  };
  const s = setup({
    papers: [{ abstract: stored.abstractNote, extra: stored.extra }],
    fetch: async (item) => s.keep(item),
  });
  assert.equal(s.fetchButton().textContent, "info-abstract-complete");
  const old = s.fetchButton();
  await s.press(".zest-abstract-fetch");
  assert.equal(s.fetches.length, 1);
  assert.equal(old.isConnected, false);
  assert.equal(s.text(), ONLINE.trim());
  assert.equal(s.pane.all(".zest-info-abstract-text").length, 1);
  assert.equal(s.pane.text(".zest-info-abstract-source"), "Crossref");
  assert.doesNotMatch(s.pane.body.textContent, /short local|已有译文/);
  s.pane.button("info-abstract-source-link").click();
  assert.deepEqual(s.did.launched, ["https://doi.org/10.1000%2F1"]);
  assert.equal(s.fetchButton(), null, "it is complete now");
  untouched(s, stored);
});

test("what was fetched before comes first, and can be translated", () => {
  const s = setup({ papers: [{ abstract: "Short stored abstract." }] });
  s.keep(s.library[0]);
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.text(), ONLINE.trim());
  assert.equal(s.language(), "original");
  const button = s.translateButton();
  assert.equal(button.textContent, "info-abstract-translate");
  assert.equal(button.disabled, false);
  assert.match(button.title, /Translate for Zotero/);
  assert.deepEqual([s.fetches, s.translations], [[], []]);
});

test("literal tags, entities and comparisons in a fetched text are shown as they are", () => {
  const text =
    "A<B and C>D are comparison symbols; literal <b> and &lt; must remain exactly as they were provided.";
  const s = setup();
  s.keep(s.library[0], text);
  s.refreshInfoSections();
  assert.equal(s.text(), text);
  assert.equal(s.pane.find(".zest-info-abstract-text b"), null);
});

test("every way fetching can fail is named, and it can be tried again", async () => {
  for (const [kind, message] of [
    ["missing", "info-abstract-missing"],
    ["no-id", "info-abstract-error"],
    ["throttled", "info-abstract-throttled"],
    ["unreachable", "info-abstract-offline"],
    ["error", "info-abstract-error"],
    [new Error("offline"), "info-abstract-error"],
  ]) {
    const s = setup({
      fetch: async () => {
        if (kind instanceof Error) throw kind;
        return { kind };
      },
    });
    await s.press(".zest-abstract-fetch");
    assert.equal(s.said(), message);
    assert.equal(
      s.pane
        .find(".zest-info-abstract .zest-info-feedback")
        .getAttribute("role"),
      "status",
    );
    assert.equal(s.fetchButton().disabled, false);
    await s.press(".zest-abstract-fetch");
    assert.equal(s.fetches.length, 2);
  }
});

test("translating happens on a click only, replaces the text, and is asked for once", async () => {
  const original = "A<B and C>D remain literal; a complete original abstract.";
  const translated = "中文译文 A<B 和 C>D；保留 <b> 与 &lt; 字面文本。";
  const s = setup({
    papers: [
      { abstract: original, extra: "abstractTranslation: 其他插件的译文" },
    ],
    translate: async () => ok(translated),
  });
  assert.equal(s.translations.length, 0);
  await s.press(".zest-abstract-translate");
  assert.equal(s.translations[0], original);
  const showsTranslation = () => {
    assert.equal(s.text(), translated);
    assert.equal(s.language(), "translation");
    assert.equal(s.pane.all(".zest-info-abstract-text").length, 1);
    assert.equal(s.pane.find(".zest-info-abstract-text b"), null);
    assert.equal(s.translateButton().textContent, "info-abstract-original");
    assert.equal(s.translateButton().getAttribute("aria-pressed"), "true");
    assert.equal(
      s.pane.text(".zest-info-abstract-source"),
      "info-abstract-translation-source[Translate for Zotero]",
    );
  };
  showsTranslation();
  s.refreshInfoSections(s.library[0].id);
  showsTranslation();
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), original);
  assert.equal(s.language(), "original");
  await s.press(".zest-abstract-translate");
  showsTranslation();
  assert.equal(s.translations.length, 1);
  untouched(s, { abstractNote: original });
});

test("a stored abstract without an identifier can be translated, not looked up", async () => {
  const s = setup({
    papers: [{ doi: "", abstract: "Locally stored abstract." }],
    translate: async () => ok("本地摘要的译文。"),
  });
  assert.equal(s.fetchButton(), null);
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), "本地摘要的译文。");
});

test("a translation in Markdown becomes headings, emphasis and lists, and never live HTML", async () => {
  const original = "A<B and C>D remain literal; the original abstract.";
  const translated = [
    "**目的**",
    "比较 **总体生存** 与 __无病生存__。",
    "",
    "__方法__",
    "- **取样组**：随机分配。",
    "- 清扫组：保留 P<0.001 和 95% CI 0.46–0.72。",
    "",
    "## 结果",
    "4. A<B and C>D。",
    "7. 保留 <b>、&lt; 与未配对 **标记和单个 *。",
    "",
    "<script>alert(1)</script> <img src=x onerror=alert(1)>",
    "[来源](javascript:alert(1)) ![图](https://example.test/tracker.png)",
  ].join("\n");
  const s = setup({
    papers: [{ abstract: original }],
    translate: async () => ok(translated),
  });
  await s.press(".zest-abstract-translate");
  assert.equal(s.translations[0], original, "sent as it is");
  assert.deepEqual(s.pane.texts(".zest-info-abstract-heading"), [
    "目的",
    "方法",
    "结果",
  ]);
  const strong = s.pane.texts(".zest-info-abstract-text strong");
  for (const text of ["总体生存", "无病生存", "取样组"])
    assert.ok(strong.includes(text), text);
  const items = (list) =>
    s.pane
      .find(`.zest-info-abstract-text ${list}`)
      .children.map((node) => node.localName);
  assert.deepEqual(items("ul"), ["li", "li"]);
  assert.deepEqual(items("ol"), ["li", "li"]);
  const ordered = s.pane.find(".zest-info-abstract-text ol");
  assert.equal(ordered.getAttribute("start"), "4");
  assert.equal(ordered.children[1].getAttribute("value"), "7");
  assert.doesNotMatch(
    s.text(),
    /\*\*目的\*\*|__方法__|## 结果|\*\*总体生存|__无/,
  );
  for (const literal of [
    "P<0.001",
    "95% CI 0.46–0.72",
    "A<B and C>D",
    "<b>、&lt;",
    "未配对 **标记和单个 *",
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "[来源](javascript:alert(1))",
    "![图](https://example.test/tracker.png)",
  ])
    assert.ok(s.text().includes(literal), `kept: ${literal}`);
  assert.equal(
    s.pane.find(".zest-info-abstract-text :is(script, img, a, b, iframe)"),
    null,
  );
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), original);
  assert.equal(s.pane.find(".zest-info-abstract-text :is(ul, ol)"), null);
  untouched(s, { abstractNote: original });
});

test("Markdown marks that mean something else stay as they are", async () => {
  for (const [translated, shown] of [
    [
      "HR 0.58**; OR 0.65**。P<0.05**（校正前）；P<0.01**（校正后）。",
      "HR 0.58**; OR 0.65**。P<0.05**（校正前）；P<0.01**（校正后）。",
    ],
    [String.raw`**保留\**；__保留\__`, "**保留**；__保留__"],
  ]) {
    const s = setup({
      papers: [{ abstract: "Original abstract." }],
      translate: async () => ok(translated),
    });
    await s.press(".zest-abstract-translate");
    assert.equal(s.text(), shown);
    assert.equal(s.pane.find(".zest-info-abstract-text strong"), null);
  }
});

test("a code span with the name of a section in it is not cut in two", async () => {
  const s = setup({
    papers: [{ abstract: "Original abstract." }],
    translate: async () => ok("结果：`P<0.001. Methods: **原文**`"),
  });
  await s.press(".zest-abstract-translate");
  assert.deepEqual(s.pane.texts(".zest-info-abstract-heading"), ["结果"]);
  assert.deepEqual(s.pane.texts(".zest-info-abstract-text code"), [
    "P<0.001. Methods: **原文**",
  ]);
  assert.doesNotMatch(s.text(), /`/);
});

test("a failed translation keeps the original and says so; nothing of the service's answer shows", async () => {
  let answer = async () => ({ kind: "throttled" });
  const s = setup({
    papers: [{ abstract: "Original text" }],
    translate: () => answer(),
  });
  await s.press(".zest-abstract-translate");
  assert.equal(s.said(), "info-abstract-translation-error");
  answer = async () => {
    throw new Error("private-provider-key and raw payload");
  };
  await s.press(".zest-abstract-translate");
  assert.equal(s.said(), "info-abstract-translation-error");
  assert.equal(s.text(), "Original text");
  assert.equal(s.language(), "original");
  assert.doesNotMatch(s.pane.body.textContent, /private|payload/);
  assert.equal(JSON.stringify(s.did.logged), "[]", "nor in the log");
  answer = async () => ok("重试后的译文");
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), "重试后的译文");
  assert.equal(s.said(), "");
  assert.equal(s.translations.length, 3);
});

const REQUESTS = [
  {
    name: "a text",
    papers: [{}, {}],
    button: ".zest-abstract-fetch",
    asked: "fetches",
    good: (s, text) => s.keep(s.library[0], text),
    waits: (answer) => ({ fetch: answer.ask }),
  },
];
const ANSWER = `${"An answer long enough to be taken for an abstract. ".repeat(2)}`;

for (const kind of REQUESTS) {
  const start = () => {
    const answer = later();
    const s = setup({ papers: kind.papers, ...kind.waits(answer) });
    return { s, answer, button: () => s.pane.find(kind.button) };
  };

  test(`${kind.name} under way survives a repaint and isn't asked for twice`, async () => {
    const { s, answer, button } = start();
    await s.press(kind.button);
    const old = button();
    s.refreshInfoSections(s.library[0].id);
    assert.equal(old.isConnected, false);
    assert.equal(s[kind.asked][0].wanted(), true);
    assert.equal(button().disabled, true);
    assert.equal(button().getAttribute("aria-busy"), "true");
    await s.press(kind.button);
    assert.equal(answer.asked.length, 1);
    answer.asked[0].resolve(kind.good(s, ANSWER.trim()));
    await s.pass();
    assert.equal(s.text(), ANSWER.trim());
    untouched(s);
  });

  for (const [reason, act] of [
    ["another paper", ({ pane, library }) => pane.to(library[1])],
    ["another DOI", (s) => change(s, "DOI", "10.1000/replaced")],
    ["the pane being hidden", ({ pane }) => pane.hide()],
    ["the pane being closed", ({ pane }) => pane.close()],
    ["the setting being turned off", (s) => turnOff(s)],
  ])
    test(`${kind.name} that comes after ${reason} is dropped`, async () => {
      const { s, answer } = start();
      await s.press(kind.button);
      assert.equal(s[kind.asked][0].wanted(), true);
      act(s);
      assert.equal(s[kind.asked][0].wanted(), false, "it can stop early");
      const { repaints } = s.pane;
      answer.asked[0].resolve(ok("Stale answer"));
      await s.pass();
      assert.equal(s.pane.repaints, repaints);
      assert.doesNotMatch(s.pane.body.textContent, /Stale answer/);
      untouched(s);
    });

  test(`${kind.name} given up while the pane was hidden can be asked for again`, async () => {
    const { s, answer, button } = start();
    await s.press(kind.button);
    s.pane.hide();
    const { repaints } = s.pane;
    answer.asked[0].resolve({ kind: "cancelled" });
    await s.pass();
    assert.equal(s.pane.repaints, repaints, "hidden panes draw nothing");
    s.pane.reveal();
    s.refreshInfoSections(s.library[0].id);
    assert.equal(button().disabled, false);
    assert.equal(s.said(), "");
  });

  for (const [name, away] of [
    ["leaving the paper", (s) => s.pane.to(s.library[1])],
    ["turning the setting off", turnOff],
  ])
    test(`${name} and coming back starts afresh: the first request for ${kind.name} can't end the second`, async () => {
      const { s, answer, button } = start();
      await s.press(kind.button);
      away(s);
      s.setPref("info.abstract", true);
      s.refreshInfoSections();
      s.pane.to(s.library[0]);
      assert.equal(button().disabled, false);
      await s.press(kind.button);
      assert.deepEqual(
        s[kind.asked].map(({ wanted }) => wanted()),
        [false, true],
      );
      const { repaints } = s.pane;
      answer.asked[0].resolve({ kind: "missing" });
      await s.pass();
      assert.equal(s.pane.repaints, repaints);
      assert.equal(button().disabled, true);
      assert.equal(s.said(), "");
      answer.asked[1].resolve({ kind: "error" });
      await s.pass();
      assert.equal(button().disabled, false);
      assert.match(s.said(), /error/);
    });
}

function change({ library, refreshInfoSections }, field, value) {
  library[0].fields[field] = value;
  refreshInfoSections(library[0].id);
}
function turnOff(s) {
  s.setPref("info.abstract", false);
  s.refreshInfoSections();
  assert.equal(s.block(), null);
}

test("a longer text that arrives makes the translation of the shorter one out of date", async () => {
  const s = setup({
    papers: [{ abstract: "Short local text" }],
    translate: async (text) => ok(`译文：${text}`),
  });
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), "译文：Short local text");
  s.keep(s.library[0]);
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.text(), ONLINE.trim());
  assert.equal(s.language(), "original");
  await s.press(".zest-abstract-translate");
  assert.equal(s.translations.length, 2);
  assert.equal(s.text(), `译文：${ONLINE.trim()}`);
});

test("only a text of more than 900 characters starts shortened, and it is all there", async () => {
  const s = setup({
    papers: [{ abstract: "x".repeat(LONG) }, { abstract: "y".repeat(901) }],
  });
  const more = () => s.pane.find(".zest-info-abstract-expand");
  const shortened = () => s.pane.find(".zest-info-abstract-preview");
  assert.equal(more(), null);
  assert.equal(shortened(), null);
  s.pane.to(s.library[1]);
  assert.equal(shortened().textContent.length, 901);
  assert.equal(more().textContent, "info-abstract-read-all");
  assert.equal(more().getAttribute("aria-expanded"), "false");
  more().click();
  assert.equal(shortened(), null);
  assert.equal(more().textContent, "info-collapse");
  assert.equal(more().getAttribute("aria-expanded"), "true");
  more().click();
  assert.ok(shortened());
});

test("a text once unfolded stays so for its paper, in both languages", async () => {
  const original = "A complete original abstract sentence. ".repeat(40).trim();
  const translated = "完整译文保留所有内容，包括研究方法和结果。".repeat(60);
  const s = setup({
    papers: [{ abstract: original }, { abstract: original }],
    translate: async () => ok(translated),
  });
  const open = () =>
    s.pane.find(".zest-info-abstract-expand").getAttribute("aria-expanded");
  await s.press(".zest-abstract-translate");
  assert.equal(open(), "false");
  assert.equal(s.text(), translated, "shortened, but complete");
  await s.press(".zest-info-abstract-expand");
  s.refreshInfoSections(s.library[0].id);
  assert.equal(open(), "true");
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), original);
  assert.equal(open(), "true");
  s.pane.to(s.library[1]);
  assert.equal(open(), "false", "another paper starts shortened");
  s.pane.to(s.library[0]);
  assert.equal(open(), "false");
});

test("a folded abstract stays folded when the pane is drawn again", () => {
  const s = setup({ papers: [{ abstract: "An abstract" }, { abstract: "B" }] });
  const old = s.block();
  assert.equal(old.open, true);
  old.querySelector("summary").click();
  s.refreshInfoSections(s.library[0].id);
  assert.equal(old.isConnected, false);
  assert.equal(s.block().open, false);
  // the browser reports the fold of the old block only now
  old.open = true;
  old.dispatch("toggle");
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.block().open, false);
  s.pane.to(s.library[1]);
  assert.equal(s.block().open, true);
});

/** A service that lets a test write into its task, as those that stream do. */
function streaming(s) {
  const tasks = [];
  s.Zotero.PDFTranslate.data = {
    translate: {
      services: {
        getAllServices: () => [{ id: "gpt" }],
        getServiceNameByID: () => "DeepSeek🗝️",
        runTranslationTask: (task) =>
          new Promise((resolve) => {
            tasks.push(
              Object.assign(task, {
                end(text, status = "success") {
                  Object.assign(task, { result: text, status });
                  resolve();
                },
              }),
            );
          }),
      },
    },
  };
  return tasks;
}
const LINES = "The trial of the drug was large.\n\nIt was worth the wait.";

test("how the translation gets on is seen each second, and its text as it comes", async () => {
  const s = setup({ at: "2027-01-02", papers: [{ abstract: LINES }] });
  const tasks = streaming(s);
  await s.press(".zest-abstract-translate");
  const { repaints } = s.pane;
  assert.equal(s.translateButton().textContent, "translate-stop");
  assert.equal(s.said(), "translate-waiting[DeepSeek, 0, 0]translate-switch");
  await s.pass(3_000);
  assert.match(s.said(), /^translate-waiting\[DeepSeek, 3, 0\]/);
  assert.equal(s.pane.find(".zest-abstract-switch").hidden, true);
  await s.pass(6_000);
  assert.match(s.said(), /^translate-slow\[DeepSeek, 9, 0\]/);
  assert.equal(s.pane.find(".zest-abstract-switch").hidden, false);
  assert.equal(s.language(), "original", "readable until there is something");
  tasks[0].result = "试验很大。";
  await s.pass(200);
  assert.equal(s.text(), "试验很大。");
  const first = s.pane.find(".zest-info-abstract-text p");
  tasks[0].result = "试验很大。\n\n值得";
  await s.pass(1_000);
  assert.match(s.said(), /^translate-receiving\[DeepSeek, \d+, 9\]/);
  assert.equal(
    s.pane.find(".zest-info-abstract-text p"),
    first,
    "what is selected there stays",
  );
  assert.equal(s.pane.repaints, repaints, "the section is not drawn again");
  tasks[0].end("试验很大。\n\n值得等待。");
  await s.pass();
  assert.equal(s.text(), "试验很大。值得等待。");
  assert.equal(s.said(), "");
  untouched(s, { abstractNote: LINES });
});

test("it can be stopped, and asked for again", async () => {
  const s = setup({ papers: [{ abstract: LINES }] });
  const tasks = streaming(s);
  await s.press(".zest-abstract-translate");
  await s.press(".zest-abstract-translate");
  assert.equal(s.said(), "translate-stopped");
  assert.equal(s.language(), "original");
  await s.press(".zest-abstract-translate");
  tasks[1].end("译文");
  await s.pass();
  assert.equal(s.text(), "译文");
  await s.press(".zest-abstract-again");
  tasks[2].end("新译文");
  await s.pass();
  assert.equal(s.text(), "新译文");
});

test("it goes on for a paper that was left, and draws nothing there", async () => {
  const s = setup({ papers: [{ abstract: LINES }, { abstract: "Another." }] });
  const tasks = streaming(s);
  await s.press(".zest-abstract-translate");
  s.pane.to(s.library[1]);
  const { repaints } = s.pane;
  tasks[0].result = "试验";
  await s.pass(2_000);
  tasks[0].end("试验的译文");
  await s.pass();
  assert.equal(s.pane.repaints, repaints);
  assert.equal(s.text(), "Another.");
  s.pane.to(s.library[0]);
  assert.equal(s.text(), "试验的译文");
  assert.equal(tasks.length, 1);
});

test("a hidden pane draws nothing, and has the result when it is back", async () => {
  const s = setup({ papers: [{ abstract: LINES }] });
  const tasks = streaming(s);
  await s.press(".zest-abstract-translate");
  s.pane.hide();
  const { repaints } = s.pane;
  tasks[0].end("译文");
  await s.pass(2_000);
  assert.equal(s.pane.repaints, repaints);
  s.pane.reveal();
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.text(), "译文");
});

test("while Google stands in for Microsoft, Microsoft is not offered", async () => {
  const s = setup({ papers: [{ abstract: LINES }] });
  const tasks = streaming(s);
  const { services } = s.Zotero.PDFTranslate.data.translate;
  services.getAllServices = () => [{ id: "gpt" }, { id: "googleapi" }];
  s.lasting.XMLHttpRequest = class {
    open() {}
    setRequestHeader() {}
    send() {
      this.status = 500;
      this.onload();
    }
    abort() {}
  };
  await s.press(".zest-abstract-translate");
  tasks[0].end("", "fail");
  await s.pass(12_000);
  assert.equal(tasks[1].service, "googleapi");
  assert.equal(s.pane.find(".zest-abstract-switch").hidden, true);
});

test("Microsoft is never asked silently", async () => {
  const s = setup({ papers: [{ abstract: LINES }] });
  s.lasting.XMLHttpRequest = class {
    open() {}
    setRequestHeader() {}
    send() {
      this.status = 200;
      this.response = [{ translations: [{ text: "微软的译文" }] }];
      this.onload();
    }
    abort() {}
  };
  await s.press(".zest-abstract-translate");
  assert.equal(s.text(), "微软的译文");
  assert.equal(s.said(), "translate-swapped[translate-microsoft]");
  assert.match(
    s.pane.text(".zest-info-abstract-source"),
    /translate-microsoft/,
  );
});

test("what ended while another tab was in front is there when the paper is back", async () => {
  const s = setup({ papers: [{ abstract: LINES }] });
  const tasks = streaming(s);
  await s.press(".zest-abstract-translate");
  const section = { _syncRenderPending: false };
  const { body } = s.pane;
  const closest = body.closest.bind(body);
  body.closest = (selector) =>
    selector === "item-pane-custom-section" ? section : closest(selector);
  s.pane.hide();
  tasks[0].end("译文");
  await s.pass();
  s.pane.reveal();
  await s.notify("select", "tab", ["zotero-pane"]);
  await s.pass();
  assert.notEqual(s.text(), "译文", "nothing was put off");
  // Zotero notes it and then shows the same paper without drawing it.
  section._syncRenderPending = true;
  await s.notify("select", "tab", ["zotero-pane"]);
  await s.pass();
  assert.equal(s.text(), "译文");
  assert.equal(s.said(), "");
});

test("the button says into which language, and who will do it", () => {
  const s = setup({ papers: [{ abstract: LINES }] });
  assert.match(
    s.translateButton().title,
    /^info-abstract-translate-tip\[.+, Translate for Zotero\]$/,
  );
});

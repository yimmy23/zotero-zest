const test = require("node:test");
const assert = require("node:assert/strict");
const { closedLater, createHarness } = require("./helpers.cjs");
const { clock } = require("./zotero-fixture.cjs");

/** The translator both plugins share (src/kit/translate.ts). */
const TITLE =
  "Mutational landscape of metastatic cancer revealed from prospective clinical sequencing";
const NEXT = [
  "Integrating genomics into clinical oncology",
  "The cancer genome atlas of lung adenocarcinoma",
];
const ABSTRACT =
  "Background\nThe trial of pembrolizumab was controlled and the patients were followed for long.\n\nResults\nP<0.001.";
const PATH = "/data/zest-translations.json";
const ROOT = "extensions.zotero.ZoteroPDFTranslate.";

function setup({
  choice = "auto",
  locale = "zh-CN",
  /** what Microsoft answers: a status, or the texts for those sent */
  edge = (texts) => texts.map((text) => `微：${text}`),
  /** how the chosen service works on a task */
  service,
  /** the other plugin's own interface */
  api,
  files = new Map(),
  slowFile,
  others = [],
} = {}) {
  const time = clock("2027-01-02T00:00:00Z");
  const sent = [];
  const tasks = [];
  const logged = [];
  class XMLHttpRequest {
    constructor(options) {
      this.options = options;
    }
    open(method, url) {
      Object.assign(this, { method, url });
    }
    setRequestHeader() {}
    getResponseHeader() {
      return null;
    }
    abort() {
      if (!this.over) this.aborted = true;
      this.finish("abort", 0);
    }
    finish(event, status, response = null) {
      if (this.over) return;
      this.over = true;
      Object.assign(this, { status, response });
      this[`on${event}`]();
    }
    async send(body) {
      this.texts = JSON.parse(body);
      sent.push(this);
      const answer = await edge(this.texts, this);
      if (typeof answer === "number") this.finish("load", answer);
      else
        this.finish(
          "load",
          200,
          answer.map((text) =>
            typeof text === "string" ? { translations: [{ text }] } : text,
          ),
        );
    }
  }
  const prefs = { [`${ROOT}translateSource`]: "gpt" };
  const plugin = () => ({
    api: {
      translate: (raw, options) => {
        tasks.push({ raw, options });
        return api(raw, options);
      },
    },
    ...(service
      ? {
          data: {
            translate: {
              services: {
                getAllServices: () =>
                  ["googleapi", "gpt"].map((id) => ({ id })),
                getServiceNameByID: (id) =>
                  id === "gpt" ? "DeepSeek🗝️" : "Google(API)",
                async runTranslationTask(task, options) {
                  tasks.push({ raw: task.raw, task, options });
                  task.result = "";
                  task.secret = "KEY";
                  await service(task);
                },
              },
            },
          },
        }
      : {}),
  });
  const Zotero = {
    locale,
    DataDirectory: { dir: "/data" },
    Prefs: { get: (name) => prefs[name] },
    getMainWindow: closedLater,
    Items: new Proxy({}, { get: () => assert.fail("no item is touched") }),
    ...(service || api ? { PDFTranslate: plugin() } : {}),
  };
  const make = () => {
    const { load } = createHarness({
      lasting: { XMLHttpRequest },
      globals: {
        Zotero,
        Date: time.Date,
        PathUtils: { join: (...parts) => parts.join("/") },
        IOUtils: {
          exists: async (path) => files.has(path),
          async readUTF8(path) {
            if (slowFile)
              await new Promise((resolve) =>
                time.setTimeout(resolve, slowFile),
              );
            return files.get(path);
          },
          writeUTF8: async (path, text) => void files.set(path, text),
        },
      },
    });
    const kit = load("src/kit/translate.ts");
    return new kit.Translator({
      setTimeout: time.setTimeout,
      clearTimeout: time.clearTimeout,
      choice: () => choice,
      others,
      log: (...args) => logged.push(args),
    });
  };
  const translator = make();
  /** every state it goes through, as a view sees it */
  const follow = (job) => {
    const seen = [];
    translator.watch(job, () =>
      seen.push([job.state, job.partial || job.text, job.seconds]),
    );
    return seen;
  };
  return {
    translator,
    make,
    sent,
    tasks,
    logged,
    files,
    follow,
    Zotero,
    prefs,
    ...time,
  };
}
const success = (text) => (task) => {
  task.result = text;
  task.status = "success";
};

test("titles ask Microsoft first, abstracts the service the user chose", async () => {
  const s = setup({ service: success("译文") });
  const title = s.translator.job(TITLE, "title");
  void s.translator.start(title);
  await s.pass();
  assert.deepEqual(
    [title.state, title.text, title.via],
    ["done", `微：${TITLE}`, "microsoft"],
  );
  assert.equal(s.tasks.length, 0);
  const abstract = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(abstract);
  await s.pass();
  assert.deepEqual(
    [abstract.state, abstract.text, abstract.service, abstract.swapped],
    ["done", "译文", "DeepSeek", false],
  );
  assert.equal(s.sent.length, 1);
  const { task, options } = s.tasks[0];
  assert.equal(options.noDisplay, true);
  assert.deepEqual(
    [task.type, task.langfrom, task.langto, task.itemId, task.callerID],
    ["custom", "en-US", "zh-CN", -1, "zest@zotero-zest.app"],
  );
  assert.equal(task.secret, "", "the key is not kept");
  assert.deepEqual(s.logged, []);
});

test("without the other plugin Microsoft gets one anonymous request, headings in Chinese", async () => {
  const s = setup();
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  const [request] = s.sent;
  assert.equal(request.options.mozAnon, true);
  assert.equal(
    request.url,
    "https://edge.microsoft.com/translate/translatetext?from=en-US&to=zh-CN&isEnterpriseClient=false",
  );
  assert.match(request.texts[0], /^背景\nThe trial[^]*\n\n结果\nP<0\.001\.$/);
  assert.equal(job.source, ABSTRACT);
});

test("text shows while it comes, thinking is no silence, and the seconds go on", async () => {
  let task;
  let finish;
  const s = setup({
    service: (one) => {
      task = one;
      return new Promise((resolve) => (finish = resolve));
    },
  });
  const job = s.translator.job(ABSTRACT, "abstract");
  const seen = s.follow(job);
  void s.translator.start(job);
  await s.pass(3_000);
  assert.equal(job.state, "waiting");
  assert.deepEqual(seen.at(-1), ["waiting", "", 3]);
  assert.equal(job.slow, false);
  // A model that thinks for longer than the silence allowed.
  for (let i = 0; i < 6; i++) {
    await s.pass(10_000);
    task.result = "";
  }
  await s.pass(200);
  assert.equal(job.state, "thinking");
  assert.equal(job.slow, true);
  task.result = "背景";
  task.result = "背景：对照";
  await s.pass(200);
  assert.deepEqual(seen.at(-1).slice(0, 2), ["receiving", "背景：对照"]);
  // Bold words of which only the beginning is there show no stars.
  task.result = "**背景：**对照\n\n**方";
  await s.pass(200);
  assert.equal(job.partial, "**背景：**对照\n\n方");
  const before = seen.length;
  await s.pass(2_000);
  assert.ok(seen.length >= before + 2, "told every second");
  success("背景：对照试验。")(task);
  finish();
  await s.pass();
  assert.deepEqual(
    [job.state, job.text, job.partial],
    ["done", "背景：对照试验。", ""],
  );
});

test("the word that stands in for a text is never taken for one", async () => {
  for (const settle of [
    // never replaced, and still a success
    async () => {},
    // replaced by the text
    async (task) => void (task.result = "背景：译文。"),
  ]) {
    let on;
    const s = setup({
      choice: "plugin",
      service: async (task) => {
        task.result = "Translating...";
        await new Promise((resolve) => (on = resolve));
        await settle(task);
        task.status = "success";
      },
    });
    const job = s.translator.job(ABSTRACT, "abstract");
    const seen = s.follow(job);
    void s.translator.start(job);
    await s.pass(2_000);
    on();
    await s.pass();
    assert.ok(seen.every(([, text]) => !/Translating/.test(text)));
    assert.equal(job.state, job.text ? "done" : "failed");
  }
});

test("a text the other plugin had at hand counts at once", async () => {
  const s = setup({ service: success("早已译好。") });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  assert.equal(job.text, "早已译好。");
});

test("the other service takes over, says so, and is not kept in place of the first", async () => {
  for (const service of [
    async (task) => {
      await null;
      task.status = "success";
      task.result = "SECRET 401";
      task.status = "fail";
    },
    () => Promise.reject(new Error("SECRET token")),
    () => new Promise(() => {}),
  ]) {
    const s = setup({ service });
    const job = s.translator.job(ABSTRACT, "abstract");
    const seen = s.follow(job);
    void s.translator.start(job);
    await s.pass(31_000);
    assert.deepEqual(
      [job.state, job.via, job.swapped],
      ["done", "microsoft", true],
    );
    assert.ok(seen.every(([, text]) => !/SECRET/.test(text)));
    assert.deepEqual(s.logged, []);
    await s.translator.close();
    assert.equal(s.files.has(PATH), false);
  }
});

test("a fixed choice stays fixed", async () => {
  const s = setup({ choice: "plugin", service: () => Promise.reject() });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  assert.equal(job.state, "failed");
  assert.equal(s.sent.length, 0);
  assert.deepEqual(
    [...setup({ choice: "plugin" }).translator.order("title")],
    [],
  );
  const m = setup({ choice: "microsoft", service: success("译") });
  assert.deepEqual([...m.translator.order("abstract")], ["microsoft"]);
});

test("another service can be picked while the first is slow, and a late answer changes nothing", async () => {
  let task;
  let finish;
  const s = setup({
    service: (one) => {
      task = one;
      return new Promise((resolve) => (finish = resolve));
    },
  });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass(9_000);
  assert.equal(job.slow, true);
  void s.translator.start(job, { via: "microsoft" });
  await s.pass();
  assert.equal(job.via, "microsoft");
  const { text } = job;
  success("迟到的译文")(task);
  finish();
  await s.pass();
  assert.deepEqual([job.state, job.text], ["done", text]);
});

test("stopping ends the waiting at once and the request with it", async () => {
  const s = setup({ edge: () => new Promise(() => {}) });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass(1_000);
  s.translator.stop(job);
  assert.equal(job.state, "stopped");
  assert.equal(s.sent[0].aborted, true);
  await s.pass(60_000);
  assert.equal(job.state, "stopped");
});

test("a network that swallows requests costs a title five seconds, not thirty", async () => {
  const s = setup({
    edge: () => new Promise(() => {}),
    service: success("译题"),
  });
  const job = s.translator.job(TITLE, "title");
  void s.translator.start(job);
  await s.pass(6_000);
  assert.deepEqual([job.text, job.via, job.swapped], ["译题", "google", true]);
});

test("a title goes to the free services only, the user's own takes a click", async () => {
  const s = setup({
    edge: () => 500,
    service: (task) => {
      if (task.service === "gpt") return success("付费译题")(task);
      task.status = "fail";
    },
  });
  const jobs = [];
  for (let i = 0; i < 2; i++) {
    const job = s.translator.job(`${TITLE} ${i}`, "title");
    jobs.push(job);
    s.follow(job);
    void s.translator.startAlone(job);
    await s.pass(1_000);
    void s.translator.start(job);
    await s.pass(1_000);
    assert.equal(job.state, "failed");
  }
  const asked = s.tasks.map(({ task }) => task.service);
  assert.deepEqual([...new Set(asked)], ["googleapi"]);
  assert.equal(s.translator.spare("title"), "DeepSeek");
  assert.equal(s.translator.spare("abstract"), undefined);
  void s.translator.start(jobs[0], { via: "plugin" });
  await s.pass();
  assert.deepEqual([jobs[0].text, jobs[0].via], ["付费译题", "plugin"]);
});

test("after Microsoft failed, the next titles go to Google at once", async () => {
  let works = false;
  const s = setup({
    edge: (texts) => (works ? texts.map(() => "微") : 500),
    service: success("译题"),
  });
  for (let i = 0; i < 3; i++) {
    const job = s.translator.job(`${TITLE} ${i}`, "title");
    s.follow(job);
    void s.translator.startAlone(job, NEXT);
    await s.pass(1_000);
    assert.deepEqual(
      [job.text, job.via, job.swapped],
      ["译题", "google", true],
    );
  }
  // The first title and those after it; then nobody asks Microsoft.
  assert.equal(s.sent.length, 2);
  // A click finds that it works again.
  works = true;
  void s.translator.start(s.translator.job(`${TITLE} 8`, "title"));
  await s.pass(1_000);
  const job = s.translator.job(`${TITLE} 9`, "title");
  s.follow(job);
  void s.translator.startAlone(job);
  await s.pass(1_000);
  assert.equal(job.via, "microsoft");
});

test("the window that was in front may close: the answer comes, and stopping stops", async () => {
  const s = setup({ edge: () => new Promise(() => {}) });
  const job = s.translator.job(TITLE, "title");
  void s.translator.start(job);
  await s.pass();
  s.sent[0].finish("load", 200, [{ translations: [{ text: "译题" }] }]);
  await s.pass();
  assert.deepEqual([job.state, job.text], ["done", "译题"]);
  const other = s.translator.job(NEXT[0], "title");
  void s.translator.start(other);
  await s.pass();
  s.translator.stop(other);
  assert.equal(s.sent[1].aborted, true);
});

test("who may be asked, in which order", () => {
  const s = setup({ service: success("译文") });
  const order = (kind) => [...s.translator.order(kind)];
  assert.deepEqual(order("title"), ["microsoft", "google"]);
  assert.deepEqual(order("abstract"), ["plugin", "microsoft", "google"]);
  // Google is the user's own: once is enough, and it costs nothing.
  s.prefs[`${ROOT}translateSource`] = "googleapi";
  assert.deepEqual(order("abstract"), ["plugin", "microsoft"]);
  assert.equal(s.translator.spare("title"), undefined);
  const fixed = setup({ choice: "microsoft", service: success("译文") });
  assert.deepEqual([...fixed.translator.order("abstract")], ["microsoft"]);
  assert.equal(fixed.translator.spare("title"), undefined);
});

test("an abstract gets to Google when the two before it fail", async () => {
  const s = setup({
    edge: () => 500,
    service: (task) => {
      if (task.service === "googleapi") return success("谷歌译文")(task);
      task.status = "fail";
    },
  });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  assert.deepEqual(
    [job.text, job.via, job.service, job.swapped],
    ["谷歌译文", "google", "Google(API)", true],
  );
});

test("Google finds out the language when nobody knows it", async () => {
  const s = setup({ edge: () => 500, service: success("译题") });
  const title = "Behandling av hjertesvikt hos eldre";
  void s.translator.start(s.translator.job(title, "title"));
  await s.pass();
  assert.equal(s.tasks[0].task.langfrom, "auto");
});

test("a paid answer that came too late is there for the next click", async () => {
  let finish;
  const s = setup({
    service: (task) =>
      new Promise((resolve) => {
        finish = () => resolve(success("付费译题")(task));
      }),
  });
  const job = s.translator.job(TITLE, "title");
  const click = () => void s.translator.start(job, { via: "plugin" });
  click();
  await s.pass(3_000);
  s.translator.stop(job);
  finish();
  await s.pass();
  click();
  await s.pass();
  assert.deepEqual([job.state, job.text], ["done", "付费译题"]);
  assert.equal(s.tasks.length, 1);
});

test("a slow Microsoft is waited for with an abstract, a silent Google not with a title", async () => {
  const { promise, resolve } = Promise.withResolvers();
  const s = setup({
    edge: async (texts) => {
      await promise;
      return texts.map(() => "译文");
    },
    service: (task) =>
      task.service === "gpt"
        ? void (task.status = "fail")
        : new Promise(() => {}),
  });
  const abstract = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(abstract);
  await s.pass(7_000);
  resolve();
  await s.pass();
  assert.deepEqual([abstract.state, abstract.via], ["done", "microsoft"]);
  const t = setup({ edge: () => 500, service: () => new Promise(() => {}) });
  const title = t.translator.job(TITLE, "title");
  void t.translator.start(title);
  await t.pass(7_000);
  assert.equal(title.state, "failed");
});

test("titles on their way together leave one alone that another service has", async () => {
  let arrive;
  let finish;
  const s = setup({
    edge: async (texts) => {
      if (texts.includes(NEXT[0])) await new Promise((r) => (arrive = r));
      return texts.map((text) => `微：${text}`);
    },
    service: (task) =>
      new Promise((resolve) => {
        finish = () => resolve(success("付费译题")(task));
      }),
  });
  const first = s.translator.job(TITLE, "title");
  s.follow(first);
  void s.translator.startAlone(first, NEXT);
  await s.pass(500);
  const job = s.translator.job(NEXT[0], "title");
  void s.translator.start(job, { via: "plugin" });
  await s.pass(500);
  arrive();
  await s.pass();
  assert.deepEqual([job.state, job.via], ["waiting", "plugin"]);
  finish();
  await s.pass();
  assert.deepEqual([job.text, job.service], ["付费译题", "DeepSeek"]);
});

test("asked for peace, Microsoft is left alone", async () => {
  const s = setup({ edge: () => 429 });
  for (let i = 0; i < 3; i++) {
    const job = s.translator.job(`${TITLE} ${i}`, "title");
    void s.translator.start(job);
    await s.pass();
    assert.equal(job.state, "busy");
  }
  assert.equal(s.sent.length, 1);
});

test("what was translated is there after a restart, without a question", async () => {
  const files = new Map();
  const s = setup({ files, service: success("摘要译文") });
  for (const [text, kind] of [
    [TITLE, "title"],
    [ABSTRACT, "abstract"],
  ])
    void s.translator.start(s.translator.job(text, kind));
  await s.pass();
  await s.translator.close();
  // The file takes longer than the card.
  const t = setup({ files, service: success("anders"), slowFile: 300 });
  const title = t.translator.job(`${TITLE.replace("-", "‐")}.`, "title");
  const abstract = t.translator.job(ABSTRACT, "abstract");
  void t.translator.start(title);
  const seen = t.follow(abstract);
  await t.pass(400);
  assert.equal(title.text, `微：${TITLE}`);
  assert.deepEqual(
    [abstract.state, abstract.text, abstract.shown],
    ["done", "摘要译文", true],
  );
  assert.equal(seen.length, 1, "the view is told");
  assert.deepEqual([t.sent.length, t.tasks.length], [0, 0]);
  // Again on request, and another service makes a new one.
  void t.translator.start(abstract, { again: true });
  await t.pass();
  assert.equal(abstract.text, "anders");
  t.prefs[`${ROOT}translateSource`] = "deepl";
  const u = setup({ files, service: success("neu") });
  u.prefs[`${ROOT}translateSource`] = "deepl";
  assert.equal(u.translator.job(ABSTRACT, "abstract").state, "idle");
});

test("the original stays chosen where it was, and a damaged file costs nothing", async () => {
  const files = new Map();
  const s = setup({ files });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  s.translator.show(job, false);
  await s.translator.close();
  const t = setup({ files });
  const again = t.translator.job(ABSTRACT, "abstract");
  await t.pass();
  assert.deepEqual([again.state, again.shown], ["done", false]);
  for (const text of [
    "{",
    '{"texts":[["x"]]}',
    '{"texts":[["t1",{"text":5,"via":"plugin"}]]}',
  ]) {
    const u = setup({ files: new Map([[PATH, text]]) });
    const one = u.translator.job(TITLE, "title");
    void u.translator.start(one);
    await u.pass();
    assert.equal(one.state, "done");
  }
});

test("a title nobody asked for brings the next ones along, each asked for once", async () => {
  const s = setup();
  const job = s.translator.job(TITLE, "title");
  s.follow(job);
  void s.translator.startAlone(job, [
    TITLE,
    ...NEXT,
    "EGFR-TKI治疗耐药机制的研究",
    NEXT[0],
  ]);
  await s.pass();
  assert.deepEqual(s.sent.map(({ texts }) => texts.length).sort(), [1, 2]);
  const next = s.translator.job(NEXT[0], "title");
  assert.equal(next.text, `微：${NEXT[0]}`);
  s.follow(next);
  void s.translator.startAlone(next, NEXT);
  await s.pass();
  assert.equal(s.sent.length, 2);
});

test("a title on its way with others is waited for, not asked for again", async () => {
  let open;
  const s = setup({
    edge: async (texts) => {
      if (texts.length > 1) await new Promise((resolve) => (open = resolve));
      return texts.map((text) => `微：${text}`);
    },
  });
  const job = s.translator.job(TITLE, "title");
  s.follow(job);
  void s.translator.startAlone(job, NEXT);
  await s.pass();
  const next = s.translator.job(NEXT[0], "title");
  s.follow(next);
  void s.translator.startAlone(next);
  await s.pass();
  assert.equal(next.state, "waiting");
  open();
  await s.pass();
  assert.equal(next.state, "done");
  assert.equal(s.sent.length, 2);
});

test("nothing is asked unasked that nobody looks at or needs", async () => {
  const s = setup();
  for (const title of ["EGFR-TKI治疗耐药机制的研究", "2017"]) {
    const job = s.translator.job(title, "title");
    s.follow(job);
    void s.translator.startAlone(job);
  }
  void s.translator.startAlone(s.translator.job(TITLE, "title"));
  await s.pass(1_000);
  assert.equal(s.sent.length, 0);
  const english = setup({ locale: "en-US" });
  for (const title of [TITLE, "Genomische Landschaft"]) {
    const job = english.translator.job(title, "title");
    english.follow(job);
    void english.translator.startAlone(job);
  }
  await english.pass();
  assert.equal(english.sent.length, 0);
});

test("after a title nobody could translate there is a rest; a click still works", async () => {
  let works = false;
  const s = setup({ edge: (texts) => (works ? texts.map(() => "译") : 500) });
  const alone = async (title) => {
    const job = s.translator.job(title, "title");
    s.follow(job);
    void s.translator.startAlone(job);
    await s.pass();
    return job;
  };
  assert.equal((await alone(TITLE)).state, "failed");
  works = true;
  const second = await alone(NEXT[0]);
  assert.equal(second.state, "idle");
  void s.translator.start(second);
  await s.pass();
  assert.equal(second.state, "done");
  await s.pass(61_000);
  assert.equal((await alone(NEXT[1])).state, "done");
});

test("hovering many rows leaves tasks of the other plugin for the one who clicks", async () => {
  const s = setup({ choice: "plugin", service: () => new Promise(() => {}) });
  for (let i = 0; i < 30; i++) {
    const job = s.translator.job(`${TITLE} ${i}`, "title");
    const leave = s.translator.watch(job, () => {});
    void s.translator.startAlone(job);
    await s.pass(300);
    leave();
  }
  assert.equal(s.tasks.length, 2);
  void s.translator.start(s.translator.job(ABSTRACT, "abstract"));
  await s.pass();
  assert.equal(s.tasks.length, 3);
});

test("a text in the reader's language already is remembered as such", async () => {
  const files = new Map();
  const s = setup({
    files,
    locale: "de",
    edge: (texts) =>
      texts.map((text) => ({
        detectedLanguage: { language: "de" },
        translations: [{ text }],
      })),
  });
  const title = "Genomische Landschaft des metastasierten Karzinoms";
  const job = s.translator.job(title, "title");
  s.follow(job);
  void s.translator.startAlone(job);
  await s.pass();
  assert.equal(job.state, "same");
  assert.doesNotMatch(s.sent[0].url, /from=/);
  await s.translator.close();
  const t = setup({ files, locale: "de" });
  const again = t.translator.job(title, "title");
  await t.pass();
  assert.equal(again.state, "same");
});

test("an older version of the other plugin is asked the official way", async () => {
  const s = setup({ api: async () => ({ status: "success", result: "译文" }) });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  assert.equal(job.text, "译文");
  assert.deepEqual(
    { ...s.tasks[0].options },
    {
      pluginID: "zest@zotero-zest.app",
      service: "gpt",
      langfrom: "en-US",
      langto: "zh-CN",
    },
  );
});

test("odd texts never leave, odd answers never show", async () => {
  const s = setup();
  for (const text of [
    undefined,
    null,
    42,
    "",
    " \n",
    "a\0b",
    "x".repeat(40_001),
  ])
    assert.equal(s.translator.job(text, "abstract"), undefined);
  for (const row of [
    null,
    {},
    { translations: [] },
    { translations: [{ text: {} }] },
    { translations: [{ text: " " }] },
    { translations: [{ text: "a\0b" }] },
    { translations: [{ text: "x".repeat(80_001) }] },
  ]) {
    const t = setup({ edge: () => [row] });
    const job = t.translator.job(ABSTRACT, "abstract");
    void t.translator.start(job);
    await t.pass();
    assert.equal(job.state, "failed");
  }
});

test("an abstract in the reader's language goes the other way", async () => {
  const s = setup();
  const job = s.translator.job("本研究评估了帕博利珠单抗的疗效。", "abstract");
  void s.translator.start(job);
  await s.pass();
  assert.match(s.sent[0].url, /from=zh-CN&to=en-US/);
});

test("closing ends everything that is under way", async () => {
  const s = setup({ edge: () => new Promise(() => {}) });
  const job = s.translator.job(TITLE, "title");
  const seen = s.follow(job);
  void s.translator.start(job);
  await s.pass();
  const before = seen.length;
  await s.translator.close();
  await s.pass(60_000);
  assert.equal(seen.length, before);
  assert.equal(s.sent[0].aborted, true);
});

test("nobody gets a language they did not choose", async () => {
  const english = setup({ locale: "en-US" }).translator;
  const abstract = english.job(ABSTRACT, "abstract");
  const kit = createHarness({ globals: {} }).load("src/kit/translate.ts");
  assert.equal(kit.needsTranslation(abstract), "no");
  assert.equal(kit.needsTranslation(english.job(TITLE, "title")), "no");
  // Zest names the language, so there it can go on to Chinese.
  const zest = setup({ locale: "en-US", others: ["zh-CN"] }).translator;
  assert.equal(zest.job(ABSTRACT, "abstract").direction.to, "zh-CN");
  const japanese = setup({ locale: "ja-JP", others: ["zh-CN"] }).translator;
  assert.equal(
    japanese.job("この試験では薬の効果を調べた。", "abstract").direction.to,
    "en-US",
  );
  // It can be Japanese without kana: nothing happens unasked.
  const title = japanese.job("進行胃癌長期生存例", "title");
  assert.equal(title.direction.from, undefined);
  assert.equal(kit.needsTranslation(title), "maybe");
  // "for" and "of" are no proof of English.
  assert.equal(
    english.job("Behandling for hjertesvikt", "title").direction.from,
    undefined,
  );
});

test("a stream that stops on its way is called slow, and can be left", async () => {
  let task;
  const s = setup({
    service: (one) => {
      task = one;
      return new Promise(() => {});
    },
  });
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass(5_000);
  task.result = "背景";
  await s.pass(7_000);
  assert.equal(job.slow, false);
  await s.pass(2_000);
  assert.deepEqual([job.state, job.slow, job.still], ["receiving", true, 9]);
  task.result = "背景：对照";
  await s.pass(1_000);
  assert.equal(job.slow, false);
});

test("waiting for the other titles has its seconds, and an end", async () => {
  const s = setup({ edge: () => new Promise(() => {}) });
  const first = s.translator.job(TITLE, "title");
  s.follow(first);
  void s.translator.startAlone(first, NEXT);
  await s.pass();
  const second = s.translator.job(NEXT[0], "title");
  const seen = s.follow(second);
  void s.translator.start(second);
  await s.pass(3_000);
  assert.deepEqual(seen.at(-1), ["waiting", "", 3]);
  assert.equal(s.sent.length, 2);
  await s.pass(3_000);
  assert.equal(s.sent.length, 3, "now by itself");
  assert.equal(s.sent.filter(({ aborted }) => aborted).length, 1);
});

test("when Microsoft is out of reach, titles nobody asked for leave room as well", async () => {
  const s = setup({ edge: () => 500, service: () => new Promise(() => {}) });
  const jobs = [];
  for (let i = 0; i < 5; i++) {
    const job = s.translator.job(`${TITLE} ${i}`, "title");
    jobs.push(job);
    s.follow(job);
    void s.translator.startAlone(job);
    await s.pass(300);
  }
  assert.equal(s.tasks.length, 2);
  assert.deepEqual([jobs[4].state, jobs[4].via], ["waiting", "google"]);
  s.translator.stop(jobs[4]);
  assert.equal(jobs[4].state, "stopped");
  // One that nobody looks at any more gives up by itself.
  jobs[3].watchers.clear();
  await s.pass(600);
  assert.equal(jobs[3].state, "idle");
  const abstract = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(abstract);
  await s.pass();
  assert.equal(s.tasks.length, 3);
  assert.equal(abstract.via, "plugin");
});

test("a file that can't be read for a moment loses nothing, a broken entry only itself", async () => {
  const files = new Map();
  const s = setup({ files });
  for (const title of [TITLE, NEXT[0]]) {
    void s.translator.start(s.translator.job(title, "title"));
    await s.pass();
  }
  await s.translator.close();
  const file = JSON.parse(files.get(PATH));
  file.texts.splice(1, 0, null, ["t1", null], [3, {}], "x");
  let held = true;
  const text = JSON.stringify(file);
  const busy = new Map([[PATH, text]]);
  busy.get = () => {
    if (held) throw new Error("locked");
    return Map.prototype.get.call(busy, PATH);
  };
  const t = setup({ files: busy });
  void t.translator.start(t.translator.job(NEXT[1], "title"));
  await t.pass(1_000);
  held = false;
  await t.translator.close();
  assert.equal(JSON.parse(busy.get()).texts.length, 3);
});

test("a translation is kept under the name of who made it, and made anew when asked", async () => {
  let finish;
  const s = setup({
    service: (task) =>
      new Promise((resolve) => {
        finish = () => resolve(success("译文")(task));
      }),
  });
  const services = s.Zotero.PDFTranslate.data.translate.services;
  services.getServiceNameByID = (id) => id;
  const job = s.translator.job(ABSTRACT, "abstract");
  void s.translator.start(job);
  await s.pass();
  s.prefs[`${ROOT}translateSource`] = "google";
  finish();
  await s.pass();
  void s.translator.start(job, { again: true });
  await s.pass();
  assert.deepEqual(
    s.tasks.map(({ options }) => !!options.noCache),
    [false, true],
  );
  await s.translator.close();
  const [[, kept]] = JSON.parse(s.files.get(PATH)).texts;
  assert.deepEqual([kept.service, kept.first], ["gpt", "plugin gpt"]);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("./helpers.cjs");

const root = path.resolve(path.dirname(module.filename), "..");
const copy = (value) => JSON.parse(JSON.stringify(value));
const rankValue = (field, value, source = "easyscholar") => ({
  field,
  value,
  source,
});
const journal = (xr = "医学1区") => ({
  key: "issn:1234-5678",
  name: "Example Journal",
  issn: "1234-5678",
  updated: 1767225600000,
  values: [
    ...(xr === undefined ? [] : [rankValue("xr", xr)]),
    rankValue("sciUp", "医学2区"),
    rankValue("sci", "Q1"),
    rankValue("sciif", "12.3"),
  ],
});

function displayHarness({
  locale = "zh-CN",
  prefs = {},
  record = journal(),
  getString,
} = {}) {
  const entries = new Map([[record.key, record]]);
  const localeFile = /^zh(?:-|$)/i.test(locale) ? "zh-CN" : "en-US";
  const messages = Object.fromEntries(
    Array.from(
      fs
        .readFileSync(
          path.join(root, "addon/locale", localeFile, "addon.ftl"),
          "utf8",
        )
        .matchAll(/^([\w-]+) = (.+)$/gm),
      (match) => [match[1], match[2]],
    ),
  );
  class Item {
    id = 1;
    isRegularItem() {
      return true;
    }
    getField(field) {
      return { publicationTitle: record.name, ISSN: record.issn }[field] || "";
    }
  }
  const item = new Item();
  const h = createHarness({
    globals: { Zotero: { locale, Item, Items: { get: () => item } } },
    mocks: {
      // the interface only opens it
      "src/workbench/window.ts": {},
      "src/utils/prefs.ts": {
        getPref: (key) => prefs[key],
        getNumPref: () => 30,
      },
      "src/utils/locale.ts": {
        listed: (list) => list.join(/^zh/.test(locale) ? "、" : ", "),
        getString(id, { args = {} } = {}) {
          if (getString) return getString(id, args);
          assert.ok(
            Object.hasOwn(messages, id),
            `missing ${localeFile} message ${id}`,
          );
          return messages[id].replace(/\{ \$(\w+) \}/g, (_, key) => args[key]);
        },
      },
      "src/utils/timers.ts": {},
      "src/core/storage.ts": {
        cache: {
          get(ns, key, sanitize) {
            const data = sanitize(entries.get(key));
            return data ? { data, age: 0 } : undefined;
          },
        },
      },
      "src/core/http.ts": { http: {} },
      "src/rank/sources/easyscholar.ts": {},
      "src/rank/sources/openalex.ts": {},
      "src/rank/sources/localDataset.ts": {
        lookupDatasetRecord: () => ({ values: [] }),
      },
      "src/reading/store.ts": {},
      "src/reading/status.ts": {},
      "src/columns/rating.ts": {},
      "src/cite/index.ts": {},
      "src/annots/density.ts": {},
      "src/columns/textTags.ts": {},
    },
  });
  const rank = h.load("src/rank/index.ts");
  const display = h.load("src/rank/display.ts");
  const configured = h.load("src/rank/rank.ts");
  return {
    ...h,
    prefs,
    record,
    item,
    rank,
    display,
    fields: () =>
      display.rankFieldsForDisplay(configured.displayFields(), record),
    shown() {
      return rank.displayValuesForUI(record, this.fields());
    },
  };
}

test("the shipped default uses one XinRui slot and preserves locale positions", () => {
  for (const locale of ["zh-CN", "zh-TW", "en-US", "de-DE"]) {
    for (const fields of [undefined, "xr, sci, sciif", "XR； SCI，SCIIF"]) {
      const prefs = fields === undefined ? {} : { "rank.fields": fields };
      const before = copy(prefs);
      const h = displayHarness({ locale, prefs });
      assert.deepEqual(
        copy(h.shown()).map((value) => value.sourceField),
        locale.startsWith("zh")
          ? ["xr", "sci", "sciif"]
          : ["sci", "xr", "sciif"],
      );
      assert.deepEqual(
        prefs,
        before,
        "display migration never rewrites preferences",
      );
    }
  }
});

test("a list with CAS in it is the reader's own, whatever else is in it", () => {
  for (const fields of [
    "sciUp, sci",
    "sciUp, sci, sciif",
    "sciUp, sciif, sci",
  ]) {
    const h = displayHarness({ prefs: { "rank.fields": fields } });
    assert.deepEqual(copy(h.fields()), fields.split(", "));
    assert.ok(
      copy(h.shown()).some(({ sourceField }) => sourceField === "sciUp"),
    );
  }
});

test("without a XinRui zone none is shown, CAS neither, and the stored values stay", () => {
  for (const value of [
    null,
    false,
    {},
    [],
    "",
    "  ",
    "N/A",
    "Ｎ／Ａ",
    "n.a.",
    "null",
    "undefined",
    "unknown",
    "not available",
    "暂无数据",
    "无分区",
    "未知",
    "未收录",
    "—",
    "--",
    "?",
    "NaN",
    "Infinity",
    "false",
    "[object Object]",
    "{}",
    "[]",
    "0",
    "-1",
    "999",
    "0区",
    "99区",
    "医学0区",
    "医学6区",
    "医学９９区。",
    "新兴交叉学科-1区",
    "医学1.5区",
    "未知学科零区",
    "医学六区",
    "医学十一区。",
    "新兴交叉学科玖区",
  ]) {
    for (const locale of ["zh-CN", "en-US"]) {
      const record = journal(value);
      const before = copy(record);
      const h = displayHarness({ locale, record });
      assert.deepEqual(
        copy(h.shown()).map((entry) => entry.sourceField),
        ["sci", "sciif"],
        `XR ${JSON.stringify(value)} in ${locale}`,
      );
      assert.deepEqual(record, before);
    }
  }
  const record = journal();
  record.values = record.values.filter((value) => value.field !== "xr");
  const h = displayHarness({ record });
  // still wanted, so that it is looked up
  assert.deepEqual(copy(h.fields()), ["xr", "sci", "sciif"]);
  assert.deepEqual(
    copy(h.shown()).map((entry) => entry.sourceField),
    ["sci", "sciif"],
  );
});

test("unknown subjects and unfamiliar nonempty XinRui labels remain available", () => {
  for (const value of [
    "新兴交叉学科1区",
    "新兴交叉学科5区",
    "新兴交叉学科五区",
    "未知学科伍区",
    "医学：内科一区。",
    "超一流期刊",
    "未来等级",
    "1",
    "Ａ类",
  ]) {
    const h = displayHarness({ record: journal(value) });
    assert.equal(h.shown()[0].sourceField, "xr", value);
  }
});

test("absent CAS or both partitions never removes the remaining JCR and impact factor", () => {
  for (const locale of ["zh-CN", "en-US"]) {
    for (const keepXR of [true, false]) {
      const record = journal();
      record.values = record.values.filter(
        (value) => value.field !== "sciUp" && (keepXR || value.field !== "xr"),
      );
      const h = displayHarness({ locale, record });
      assert.deepEqual(
        copy(h.shown()).map((value) => value.sourceField),
        keepXR
          ? locale === "zh-CN"
            ? ["xr", "sci", "sciif"]
            : ["sci", "xr", "sciif"]
          : ["sci", "sciif"],
      );
    }
  }
});

test("custom field lists retain exact fields and order, including both systems and explicit CAS only", () => {
  for (const locale of ["zh-CN", "en-US"]) {
    for (const fields of [
      ["sciUp"],
      ["sciif", "sciUp", "sci"],
      ["sciUp", "xr", "sci", "sciif"],
      ["xr", "sciUp"],
      ["sci", "xr"],
      ["XR", "sciUp", "SCIIF"],
    ]) {
      const h = displayHarness({
        locale,
        prefs: { "rank.fields": fields.join(", ") },
      });
      assert.deepEqual(copy(h.fields()), fields);
      assert.deepEqual(
        copy(h.shown()).map((value) => value.sourceField),
        fields,
      );
    }
    const h = displayHarness({
      locale,
      prefs: { "rank.fields": "xr, sciif" },
      record: journal("N/A"),
    });
    assert.deepEqual(
      copy(h.shown()).map((value) => value.value),
      ["N/A", "12.3"],
    );
  }
});

test("Map renames, replacements and hiding remain exact after default selection", () => {
  for (const locale of ["zh-CN", "en-US"]) {
    for (const map of [
      "xr=My partition\n医学1区=Keep this exact label",
      "医学1区=医学2区",
      "xr=My partition",
    ]) {
      const h = displayHarness({ locale, prefs: { "rank.map": map } });
      const value = h.shown().find((entry) => entry.sourceField === "xr");
      assert.equal(value.customized, true);
      const display = h.display.rankValueDisplay(
        value,
        value.sourceField,
        value.customized,
      );
      assert.equal(display.text, value.value);
      assert.equal(display.description, value.value);
    }
    for (const map of ["xr=", "医学1区="]) {
      const h = displayHarness({ locale, prefs: { "rank.map": map } });
      assert.deepEqual(
        copy(h.shown()).map((value) => value.sourceField),
        ["sci", "sciif"],
      );
    }
    const h = displayHarness({
      locale,
      prefs: {
        "rank.fields": "xr, sciUp",
        "rank.map": "xr=New\nsciUp=Old\n医学1区=First\n医学2区=Second",
      },
    });
    assert.deepEqual(
      copy(h.shown()).map(({ field, value }) => ({ field, value })),
      [
        { field: "New", value: "First" },
        { field: "Old", value: "Second" },
      ],
    );
  }
});

test("partition labels stay compact in Chinese and identify historical CAS", () => {
  for (const locale of ["zh-CN", "en-US"]) {
    const h = displayHarness({ locale });
    for (const field of [
      "xr",
      "xrSmall",
      "xrTop",
      "sciUp",
      "sciUpSmall",
      "sciUpTop",
      "sciBase",
    ]) {
      for (const raw of [
        "医学1区",
        "新兴交叉学科1区",
        "1区",
        "医学TOP",
        "未来等级",
      ]) {
        const value = rankValue(field, raw, "dataset");
        const before = copy(value);
        const display = h.display.rankValueDisplay(value);
        const xr = field.startsWith("xr");
        if (locale === "zh-CN" && xr) {
          assert.equal(display.text, raw);
          assert.equal(display.description, `期刊分区——${raw}`);
        } else {
          assert.match(
            display.text,
            locale === "zh-CN" ? /^中科院 / : xr ? /^XR / : /^CAS /,
          );
        }
        assert.match(
          display.description,
          locale === "zh-CN"
            ? xr
              ? /^期刊分区——/
              : /中科院历史/
            : xr
              ? /XinRui/
              : /CAS.*historical/,
        );
        if (
          locale === "zh-CN" ||
          raw === "新兴交叉学科1区" ||
          raw === "未来等级"
        ) {
          assert.ok(display.text.includes(raw));
        } else {
          assert.doesNotMatch(display.text, /医学|区/);
        }
        assert.deepEqual(value, before);
      }
    }
    const custom = rankValue("myCustom", "医学1区");
    assert.deepEqual(copy(h.display.rankValueDisplay(custom)), {
      text: "医学1区",
      description: "医学1区",
    });
  }
});

test("journalRanks shares default priority and locale order but keeps raw cache and API values", () => {
  for (const locale of ["zh-CN", "en-US"]) {
    for (const xr of ["医学1区", "N/A"]) {
      const record = journal(xr);
      const before = copy(record);
      const h = displayHarness({ locale, record });
      const api = h.load("src/api.ts").api;
      const values = copy(api.journalRanks(h.item));
      const zone = xr === "N/A" ? [] : ["xr"];
      assert.deepEqual(
        values.map((value) => value.field),
        locale === "zh-CN"
          ? [...zone, "sci", "sciif"]
          : ["sci", ...zone, "sciif"],
      );
      assert.equal(
        values.find((value) => value.field === "xr")?.value,
        zone.length ? xr : undefined,
      );
      for (const value of values)
        assert.deepEqual(Object.keys(value), ["field", "value", "source"]);
      values[0].value = "caller edit";
      assert.notEqual(api.journalRanks(h.item)[0].value, "caller edit");
      assert.deepEqual(record, before);
      assert.deepEqual(
        copy(h.rank.getJournalRecord(h.item)).values.map(
          ({ field, value, source }) => ({ field, value, source }),
        ),
        before.values,
      );
    }
  }
});

test("journalRanks retains custom Map output and its existing all-record fallback contract", () => {
  const h = displayHarness({
    prefs: { "rank.fields": "sciUp, xr", "rank.map": "xr=New\n医学1区=Custom" },
  });
  const api = h.load("src/api.ts").api;
  assert.deepEqual(copy(api.journalRanks(h.item)), [
    rankValue("sciUp", "医学2区"),
    rankValue("New", "Custom"),
  ]);
  h.prefs["rank.fields"] = "absentCustomField";
  assert.deepEqual(copy(api.journalRanks(h.item)), h.record.values);
});

test("journalRanks never revives configured ranks hidden by Map when the result is empty", () => {
  for (const locale of ["zh-CN", "en-US"]) {
    for (const scenario of [
      { fields: undefined, xr: "医学1区", map: "xr=" },
      { fields: undefined, xr: "医学1区", map: "医学1区=" },
      { fields: undefined, xr: "N/A", map: "" },
      { fields: "XR", xr: "医学1区", map: "xr=" },
      { fields: "sciUp, xr", xr: "医学1区", map: "xr=\nsciUp=" },
    ]) {
      const record = journal(scenario.xr);
      record.values = record.values.filter((value) =>
        ["xr", "sciUp"].includes(value.field),
      );
      const before = copy(record);
      const h = displayHarness({
        locale,
        record,
        prefs: { "rank.fields": scenario.fields, "rank.map": scenario.map },
      });
      const api = h.load("src/api.ts").api;
      assert.deepEqual(copy(h.shown()), [], JSON.stringify(scenario));
      assert.deepEqual(
        copy(api.journalRanks(h.item)),
        [],
        JSON.stringify(scenario),
      );
      assert.equal(api.journalRank(h.item), "");
      assert.deepEqual(record, before);
    }
  }
});

/** one line of Fluent, with the choice between true and the rest */
const inFull = (locale) => {
  const text = fs.readFileSync(
    path.join(root, "addon/locale", locale, "addon.ftl"),
    "utf8",
  );
  return (id, args) => {
    const [, body] = new RegExp(
      `^${id} = ([^]*?)(?=^[\\w#-]|(?![^]))`,
      "m",
    ).exec(text);
    return body
      .replace(
        /\{ \$(\w+) ->\s*\[true\] ([^\n]*)\n\s*\*\[other\] ([^\n]*)\s*\}/g,
        (_, key, yes, no) => (args[key] === "true" ? yes : no),
      )
      .replace(/\{""\}/g, "")
      .replace(/\{ \$(\w+) \}/g, (_, key) => args[key])
      .trim();
  };
};

test("a journal under review says so in orange, after its zone, and says since when", () => {
  const record = journal("计算机科学4区");
  const from = (entry) => ({
    ...entry,
    source: "dataset",
    provider: "showjcr",
    year: 2026,
  });
  record.values = [
    from(rankValue("xr", "计算机科学4区")),
    from(rankValue("xrTop", "计算机科学TOP")),
    from(rankValue("xrSmall", "计算机：人工智能4区 / 医学2区")),
    from(rankValue("xrWarn", "Under Review")),
    {
      ...from(rankValue("sci", "Q1 / Q3")),
      year: 2025,
      subjects: ["A Q1", "B Q3"],
    },
  ];
  for (const [locale, order, zone, warning, jcr] of [
    [
      "zh-CN",
      ["xr", "xrWarn", "sci"],
      "新锐 2026：计算机科学4区，Top\n小类：计算机：人工智能4区、医学2区\n来源：ShowJCR",
      "Under Review：新锐 2026 发布时标记，之后可能有变化\n来源：ShowJCR",
      "JCR 2025：Q1 / Q3\n小类：A Q1、B Q3\n来源：ShowJCR",
    ],
    [
      "en-US",
      ["sci", "xr", "xrWarn"],
      "XinRui 2026: Computer Science, Zone 4, Top\nSubjects: 计算机：人工智能4区, Medicine, Zone 2\nSource: ShowJCR",
      "Under Review: marked when XinRui 2026 was published; this may have changed\nSource: ShowJCR",
      "JCR 2025: Q1 / Q3\nSubjects: A Q1, B Q3\nSource: ShowJCR",
    ],
  ]) {
    const h = displayHarness({ locale, record, getString: inFull(locale) });
    const { inferRank } = h.load("src/rank/rank.ts");
    for (const value of record.values)
      value.rank = inferRank(value.field, value.value);
    const shown = copy(h.shown());
    assert.deepEqual(
      shown.map(({ sourceField }) => sourceField),
      order,
    );
    const { describeRank } = h.load("src/columns/pubTags.ts");
    const label = (field) =>
      describeRank(
        h.shown().find((value) => value.sourceField === field),
        record,
      );
    assert.equal(label("xr").title, zone);
    assert.equal(label("xrWarn").title, warning);
    assert.equal(label("xrWarn").text, "Under Review");
    assert.equal(label("xrWarn").hue, "orange");
    assert.equal(label("sci").title, jcr);
    // the best of several quartiles is the one the colour goes by
    assert.equal(label("sci").hue, "plum");
  }
});

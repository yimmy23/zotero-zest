const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const model = createHarness().load("src/annots/matrixModel.ts");
const row = (values = {}) => ({
  annotation: {},
  attachment: {},
  key: "ANN00001",
  page: "iv",
  text: "Lung cancer trial",
  comment: "A useful method",
  color: "#ffd400",
  type: "highlight",
  tags: ["Method/Cohort"],
  itemTitle: "Study A",
  itemID: 1,
  itemIdentity: "1/STUDY001",
  attachmentTitle: "Main PDF",
  sourceURL:
    "zotero://open-pdf/library/items/ATT00001?page=4&annotation=ANN00001",
  ...values,
});
const plain = (value) => JSON.parse(JSON.stringify(value));

test("matrix query preserves AND, OR and exclusions and accepts spaced pipes", () => {
  const sample = row();
  for (const query of [
    "",
    "  ",
    "lung trial",
    "LUNG TRIAL",
    "lung|heart",
    "heart | lung trial",
    "heart| lung trial",
    "heart |lung trial",
    "lung -heart",
    "method/cohort",
    "main PDF",
  ]) {
    assert.equal(model.matchesQuery(sample, query), true, query);
  }
  for (const query of ["lung heart", "heart|liver", "lung -trial", "-useful"]) {
    assert.equal(model.matchesQuery(sample, query), false, query);
  }
});

test("quoted phrases, escaped quotes and literal pipes do not change the grammar", () => {
  assert.equal(model.matchesQuery(row(), '"lung cancer" trial'), true);
  assert.equal(model.matchesQuery(row(), '"cancer lung"'), false);
  assert.equal(model.matchesQuery(row(), '-"lung cancer"'), false);
  assert.equal(
    model.matchesQuery(row(), '"heart trial" | "lung cancer"'),
    true,
  );
  assert.equal(model.matchesQuery(row(), '"lung cancer'), true);
  assert.equal(
    model.matchesQuery(row({ text: 'a "trial"' }), '"a \\"trial\\""'),
    true,
  );
  assert.equal(model.matchesQuery(row({ text: "foo|bar" }), '"foo|bar"'), true);
  assert.equal(
    model.matchesQuery(row({ text: "foo bar" }), '"foo|bar"'),
    false,
  );
  assert.equal(model.matchesQuery(row(), "| lung || | heart |"), true);
  assert.equal(model.matchesQuery(row(), "|"), true);
});

test("combined filters are exact, use cached search text and do not mutate input", () => {
  const first = row({ searchText: "cached topic" });
  const second = row({ key: "ANN00002", comment: " ", type: "image" });
  const rows = [first, second];
  const snapshot = JSON.stringify(rows);
  const filters = {
    ...model.emptyFilters(),
    query: "cached topic",
    colors: new Set(["#ffd400", "#ff6666"]),
    tags: new Set(["Method/Cohort"]),
    types: new Set(["highlight"]),
    commentsOnly: true,
  };
  assert.deepEqual(plain(model.filterRows(rows, filters)), plain([first]));
  const count = (more) =>
    model.filterRows(rows, { ...filters, ...more }).length;
  assert.equal(count({ tags: new Set(["Method"]) }), 0, "no part of a tag");
  assert.equal(count({ colors: new Set(["#ff6666"]) }), 0);
  assert.equal(count({ types: new Set(["note"]) }), 0);
  assert.equal(
    model.filterRows(rows, {
      ...model.emptyFilters(),
      types: new Set(["highlight", "image"]),
    }).length,
    2,
    "one kind can hold several values",
  );
  assert.equal(model.filterRows(rows, { ...filters, query: "lung" }).length, 0);
  assert.equal(JSON.stringify(rows), snapshot);
  assert.notEqual(model.emptyFilters(), model.emptyFilters());
});

test("title sorting is stable and source order never sorts page labels", () => {
  const rows = [
    row({ itemTitle: "Study 10", key: "ANN00003", page: "1" }),
    row({ itemTitle: "Study 2", key: "ANN00002", page: "iv" }),
    row({ itemTitle: "Study 2", key: "ANN00001", page: "ii" }),
  ];
  const sorted = model.filterRows(rows, {
    ...model.emptyFilters(),
    sort: "title",
  });
  assert.deepEqual(
    Array.from(sorted, (r) => r.key),
    ["ANN00002", "ANN00001", "ANN00003"],
  );
  assert.deepEqual(
    Array.from(model.filterRows(rows, model.emptyFilters()), (r) => r.key),
    ["ANN00003", "ANN00002", "ANN00001"],
  );
});

test("CSV retains the six original columns, all provenance and formula protection", () => {
  const csv = model.toCSV([
    row({ itemTitle: "=SUM(A1)", text: 'A, "quote"\nnext', comment: "@risk" }),
  ]);
  assert.equal(
    csv.split("\n")[0],
    "item,page,text,comment,color,tags,type,attachment,sourceURL,itemIdentity,key",
  );
  assert.ok(csv.includes('"\'=SUM(A1)"'));
  assert.ok(csv.includes('"A, ""quote""\nnext"'));
  assert.ok(csv.includes('"\'@risk"'));
  assert.ok(csv.includes('"1/STUDY001","ANN00001"'));
  assert.equal(model.toCSV([]).split("\n").length, 1);
});

test("Markdown keeps same-title papers separate and includes both text and comments", () => {
  const markdown = model.toMarkdown(
    [
      row(),
      row({
        itemIdentity: "2/STUDY001",
        key: "ANN00002",
        comment: "Different library",
      }),
    ],
    { page: "页码", comment: "批注", tags: "标签", source: "定位" },
  );
  assert.equal((markdown.match(/^## Study A$/gm) || []).length, 2);
  assert.ok(markdown.includes("页码 iv"));
  assert.ok(markdown.includes("批注:\n\n> A useful method"));
  assert.ok(markdown.includes("标签: Method/Cohort"));
  assert.ok(markdown.includes("[定位](zotero://open-pdf/"));
  assert.ok(markdown.includes("> Lung cancer trial"));
  assert.ok(markdown.includes("> Different library"));
});

test("Markdown escapes untrusted HTML, links, headings and multiline content", () => {
  const markdown = model.toMarkdown([
    row({
      itemTitle: "# title\n<script>x</script>",
      text: "[link](javascript:evil)\n# injected\n<img onerror=evil>",
      comment: "**raw** & <tag>\nsecond line",
      tags: ["a|b", "<svg>"],
      sourceURL: "javascript:alert(1)",
    }),
  ]);
  assert.ok(markdown.includes("\\[link\\]\\(javascript:evil\\)"));
  assert.ok(markdown.includes("> \\# injected"));
  assert.ok(markdown.includes("&lt;img onerror=evil&gt;"));
  assert.ok(markdown.includes("\\*\\*raw\\*\\* &amp; &lt;tag&gt;"));
  assert.ok(markdown.includes("> second line"));
  assert.ok(!markdown.includes("<script>"));
  assert.ok(!markdown.includes("javascript:alert"));
  assert.ok(!markdown.includes("\n# injected"));
});

test("textless marks remain visible in Markdown without inventing annotation text", () => {
  const markdown = model.toMarkdown([
    row({ text: "", comment: "", type: "image", page: "" }),
  ]);
  assert.ok(markdown.includes("Main PDF · image"));
  assert.ok(markdown.includes("annotation=ANN00001"));
  assert.ok(!markdown.includes("> "));
});

test("async export preserves exact escaping, line endings, labels and empty output", async () => {
  const app = exportHarness(
    () => 0,
    () => assert.fail("an idle clock must not yield"),
  );
  const sample = row({
    itemTitle: "Title",
    itemIdentity: "1/ONE",
    key: "MARK",
    page: "",
    text: 'A, "B"\r\n<x>',
    comment: "@check",
    tags: [],
    attachmentTitle: "PDF",
    sourceURL: "javascript:alert(1)",
  });
  const header =
    "item,page,text,comment,color,tags,type,attachment,sourceURL,itemIdentity,key";
  const csv =
    header +
    '\n"Title","","A, ""B""\r\n<x>","\'@check","#ffd400","","highlight","PDF","javascript:alert(1)","1/ONE","MARK"';
  const md =
    '## Title\n\n- PDF · highlight\n\n> A, "B"  \n> &lt;x&gt;  \n\n批注:\n\n> @check  \n';
  const labels = { comment: "批注" };
  for (const [kind, expected, empty] of [
    ["csv", csv, header],
    ["md", md, ""],
  ]) {
    assert.equal(
      await app.formatExport([sample], kind, labels, () => false),
      expected,
    );
    assert.equal(await app.formatExport([], kind, labels, () => false), empty);
  }
});

function exportHarness(now, onYield) {
  return createHarness({
    globals: {
      Date: { now },
      Zotero: {
        Promise: {
          async delay(ms) {
            assert.equal(ms, 0);
            onYield();
          },
        },
      },
    },
  }).load("src/annots/matrixModel.ts");
}

test("async export yields inside a long paper and groups interleaved libraries across pages", async () => {
  const labels = { comment: "批注", source: "定位", tags: "标签", page: "页" };
  for (const kind of ["md", "csv"]) {
    let clock = 0;
    const pauses = [];
    const app = exportHarness(
      () => clock,
      () => pauses.push(clock),
    );
    const rows = Array.from({ length: 501 }, (_, i) => ({
      ...row({ key: String(i), tags: ["A|B", "<tag>"] }),
      get text() {
        // Charge the virtual clock for formatting, not merely for grouping.
        clock++;
        return "Paragraph " + i;
      },
    }));
    rows.splice(
      25,
      0,
      row({ itemIdentity: "2/STUDY001", text: "Other library" }),
    );
    const output = await app.formatExport(rows, kind, labels, () => false);
    assert.ok(
      pauses.some((time) => time > 0 && time < 501),
      kind,
    );
    if (kind === "md") {
      assert.equal(output, model.toMarkdown(rows, labels));
      assert.equal((output.match(/^## Study A$/gm) || []).length, 2);
      assert.ok(
        output.indexOf("Paragraph 500") < output.indexOf("Other library"),
      );
    } else {
      assert.equal(output, model.toCSV(rows));
      assert.ok(
        output.indexOf("Paragraph 500") > output.indexOf("Other library"),
      );
    }
  }
});

test("cancelled exports stop before reading, after a yield and before returning a short final slice", async () => {
  for (const kind of ["md", "csv"]) {
    let clock = 0,
      yields = 0,
      cancelled = true;
    const app = exportHarness(
      () => clock,
      () => {
        yields++;
        cancelled = true;
      },
    );
    const format = (rows) => app.formatExport(rows, kind, {}, () => cancelled);
    const unreadable = new Proxy(
      {},
      {
        get() {
          assert.fail("read after cancellation");
        },
      },
    );
    assert.equal(await format([unreadable]), undefined);
    cancelled = false;
    const slow = {
      ...row(),
      get itemIdentity() {
        clock += 9;
        return "1/FIRST";
      },
    };
    assert.equal(await format([slow, unreadable]), undefined);
    assert.equal(yields, 1);
    cancelled = false;
    const last = {
      ...row(),
      get text() {
        cancelled = true;
        return "Last mark";
      },
    };
    assert.equal(await format([last]), undefined);
    assert.equal(yields, 1);
  }
});

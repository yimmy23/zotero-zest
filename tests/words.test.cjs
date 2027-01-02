const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(path.dirname(module.filename), "..");

/** What readers said isn't Chinese, and what it is called instead. */
const TURNED_DOWN = [[/还没有收(?![录到])/, "未在文库"]];

/* Refs has the same list, in scripts/locale-regression.mjs. */
test("words that readers turned down don't come back", () => {
  const folder = "addon/locale/zh-CN";
  const files = [
    "README.md",
    "docs/guide.zh-CN.md",
    ...fs.readdirSync(path.join(root, folder)).map((one) => `${folder}/${one}`),
  ];
  assert.ok(files.length >= 3);
  const found = files.flatMap((file) =>
    fs
      .readFileSync(path.join(root, file), "utf8")
      .split("\n")
      .flatMap((line, at) =>
        TURNED_DOWN.filter(([words]) => words.test(line)).map(
          ([, instead]) => `${file}:${at + 1} say ${instead}: ${line.trim()}`,
        ),
      ),
  );
  assert.deepEqual(found, []);
});

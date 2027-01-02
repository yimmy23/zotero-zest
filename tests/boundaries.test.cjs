const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

/* What only one file may do, because it keeps the rules for it. */

const root = path.resolve(path.dirname(module.filename), "..");
const sources = fs
  .readdirSync(path.join(root, "src"), { recursive: true })
  .filter((name) => name.endsWith(".ts"))
  .map((name) => ({
    file: `src/${name.split(path.sep).join("/")}`,
    // what a comment says isn't done
    code: fs
      .readFileSync(path.join(root, "src", name), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, ""),
  }));
const where = (pattern) =>
  sources.filter(({ code }) => pattern.test(code)).map(({ file }) => file);

test("requests leave only from the files that keep the limits and the secrets", () => {
  // the translation keeps the limits of kit/limits.ts itself
  assert.deepEqual(
    where(
      /\bfetch\(|XMLHttpRequest|\bHTTP\s*\.\s*request\b|\.HTTP\b|sendBeacon|WebSocket/,
    ),
    ["src/core/http.ts", "src/kit/translate.ts"],
  );
  // the plugin's own scope has none
  assert.deepEqual(where(/new AbortController/), []);
});

test("nothing that has to outlive a window is made by one", () => {
  // `win.` and the like, a cast, and taking it out of the window by name
  const name = String.raw`(?:XMLHttpRequest|AbortController|fetch)\b`;
  assert.deepEqual(
    where(
      new RegExp(
        String.raw`\b(?:\w*[wW]in(?:dow)?|main|view|defaultView)\)?[!?]?\.${name}|getMainWindow\(\)[^;]{0,20}\.${name}|${name}[^;]{0,40}getMainWindow\(\)`,
      ),
    ),
    [],
  );
});

test("the user's Extra is written only where the other lines are kept", () => {
  assert.deepEqual(where(/setField\(\s*["'`]extra|replaceExtraFields/), [
    "src/utils/extra.ts",
  ]);
});

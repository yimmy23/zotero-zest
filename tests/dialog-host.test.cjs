/* global __dirname */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("./helpers.cjs");
const themeHarness = () =>
  createHarness({
    mocks: { "src/ui/accent.ts": { accentColor: () => "#123456" } },
  });

test("shared chrome host loads native select popup styles outside the replaced body", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../addon/content/panel.xhtml"),
    "utf8",
  );
  const head = source.match(/<head>([\s\S]*?)<\/head>/)?.[1];
  assert.ok(head);
  assert.match(
    head,
    /<link\s+rel="stylesheet"\s+href="chrome:\/\/global\/skin\/global\.css"\s*\/>/,
  );
  // The window and its pages replace body content, never the head.
  assert.match(
    fs.readFileSync(path.join(__dirname, "../src/workbench/window.ts"), "utf8"),
    /content\/panel\.xhtml/,
  );
});

test("shared dialog theme preserves rem sizing after native chrome styles load", () => {
  const { dialogThemeCSS } = themeHarness().load("src/ui/dialogTheme.ts");
  assert.match(
    dialogThemeCSS(),
    /:root\s*\{\s*font-size:calc\(var\(--zest-body-font,14px\) \* 8 \/ 7\);/,
  );
});

test("preferences focus rings use Zotero's native focus token", () => {
  const css = fs.readFileSync(
    path.join(__dirname, "../addon/content/preferences.css"),
    "utf8",
  );
  assert.doesNotMatch(css, /--accent-color\b/);
  const focusRules = css.match(/[^{}]*:focus-visible[^{}]*\{[^}]*\}/g);
  assert.ok(focusRules?.length);
  for (const rule of focusRules)
    assert.match(rule, /var\(--color-focus-border,\s*var\(--fill-primary\)\)/);
});

test("shared dialog surfaces are native-neutral without changing the chart palette", () => {
  const harness = themeHarness();
  const { dialogThemeCSS } = harness.load("src/ui/dialogTheme.ts");
  const { READING_STATS_PALETTE } = harness.load("src/ui/palette.ts");
  const css = dialogThemeCSS();
  for (const color of ["#f2f2f2", "#ffffff", "#303030", "#1e1e1e"])
    assert.ok(css.includes(color));
  assert.doesNotMatch(css, /#181c24|#222731|#f5f4f1|#fffefa/);
  for (const palette of Object.values(READING_STATS_PALETTE)) {
    for (const family of ["blue", "violet", "bronze"])
      assert.ok(css.includes(`--zest-stats-${family}:${palette[family]}`));
  }
  assert.match(css, /--zest-accent:#123456/, "one accent, the user's own");
  assert.match(css, /--zest-focus:AccentColor/);
});

test("matrix and statistics translations have matching keys and variables", () => {
  const messages = (locale) => {
    const source = fs.readFileSync(
      path.join(__dirname, `../addon/locale/${locale}/addon.ftl`),
      "utf8",
    );
    return Object.fromEntries(
      [
        ...source.matchAll(
          /^((?:matrix|stats)-[\w-]+)\s*=([^\n]*(?:\n[ \t]+[^\n]*)*)/gm,
        ),
      ].map(([, key, text]) => [
        key,
        [...new Set([...text.matchAll(/\$([\w-]+)/g)].map((m) => m[1]))].sort(),
      ]),
    );
  };
  const english = messages("en-US");
  assert.ok(Object.keys(english).length > 100);
  assert.deepEqual(messages("zh-CN"), english);
});

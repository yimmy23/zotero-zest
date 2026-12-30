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

test("a rem is Zotero's font size once the native styles have loaded", () => {
  const { dialogThemeCSS } = themeHarness().load("src/ui/dialogTheme.ts");
  const css = dialogThemeCSS();
  assert.match(
    css,
    /:root \{[^}]*--zotero-font-size: 13px; font-size: var\(--zotero-font-size\);/,
  );
  assert.match(css, /body \{[^}]*font: 1rem\/1\.45 /);
});

test("windows of ours are as neutral as Zotero's, in the reader's own accent", () => {
  const { dialogThemeCSS } = themeHarness().load("src/ui/dialogTheme.ts");
  const [light, dark] = dialogThemeCSS().split("prefers-color-scheme: dark");
  for (const [css, colors] of [
    [light, { "--material-background": "#fff", "--zest-side": "#f2f2f2" }],
    [dark, { "--material-background": "#1e1e1e", "--zest-side": "#292929" }],
  ])
    for (const [name, color] of Object.entries(colors))
      assert.ok(css.includes(`${name}: ${color};`), `${name} ${color}`);
  assert.match(light, /--zest-accent: #123456;/);
  assert.match(dark, /--zest-accent: color-mix\(in srgb, #123456 \d+%, #fff\)/);
  assert.match(light, /--color-focus-border: AccentColor;/);
});

test("both languages say the same things with the same values", () => {
  const messages = (locale) => {
    const source = fs.readFileSync(
      path.join(__dirname, `../addon/locale/${locale}/addon.ftl`),
      "utf8",
    );
    return Object.fromEntries(
      [...source.matchAll(/^([\w-]+)\s*=([^\n]*(?:\n[ \t]+[^\n]*)*)/gm)].map(
        ([, key, text]) => [
          key,
          [
            ...[...text.matchAll(/^\s+(\.[\w-]+)\s*=/gm)].map((m) => m[1]),
            ...new Set([...text.matchAll(/\$([\w-]+)/g)].map((m) => m[1])),
          ].sort(),
        ],
      ),
    );
  };
  const english = messages("en-US");
  assert.ok(Object.keys(english).length > 500);
  assert.deepEqual(messages("zh-CN"), english);
});

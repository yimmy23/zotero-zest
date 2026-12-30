/* global __dirname */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const { files, FOLDER } = require("../scripts/draw-icons.cjs");

test("icon files are drawn from the one icon set", () => {
  for (const [name, svg] of Object.entries(files)) {
    assert.equal(readFileSync(path.join(FOLDER, name), "utf8"), svg, name);
    // Zotero colours them; a colour of their own would not follow the theme
    assert.match(svg, /stroke="context-fill"/);
    assert.match(svg, /stroke-opacity="context-fill-opacity"/);
  }
});

test("every icon file is used", () => {
  const source = ["src/panes", "src/modules", "src/ui", "src/hooks.ts"]
    .flatMap((name) => {
      const at = path.join(__dirname, "..", name);
      return name.endsWith(".ts")
        ? [at]
        : readdirSync(at).map((file) => path.join(at, file));
    })
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  const drawn = new Set(Object.keys(files));
  for (const folder of ["", "20"])
    for (const name of readdirSync(path.join(FOLDER, folder))) {
      if (!name.endsWith(".svg")) continue;
      const file = path.join(folder, name);
      if (drawn.has(file))
        assert.match(source, new RegExp(`"${name.slice(0, -4)}"`), file);
      else assert.match(source, new RegExp(`icons/${file}`), file);
    }
});

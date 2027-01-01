/**
 * Icon files for the places where Zotero draws the picture itself: section
 * headers, their buttons and the side navigation. Same paths as in
 * src/ui/icons.ts; tests/sidebar-icons.test.cjs fails when they differ.
 *
 *   node scripts/draw-icons.cjs
 */
const fs = require("node:fs");
const path = require("node:path");
const { createHarness } = require("../tests/helpers.cjs");

const { PATHS } = createHarness().load("src/ui/icons.ts");
const FOLDER = path.join(
  path.dirname(module.filename),
  "../addon/content/icons",
);

const SECTIONS = ["annots", "book", "scales"];
const ACTIONS = ["ai", "copy", "note", "open", "refresh"];

/** The 20px drawing is the 16px one enlarged, lines included. */
const draw = (name, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="context-fill" stroke-opacity="context-fill-opacity" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">\n  <path d="${PATHS[name]}"/>\n</svg>\n`;

const files = Object.fromEntries([
  ...[...SECTIONS, ...ACTIONS].map((name) => [`${name}.svg`, draw(name, 16)]),
  ...SECTIONS.map((name) => [`20/${name}.svg`, draw(name, 20)]),
]);

module.exports = { files, FOLDER };

if (require.main === module)
  for (const [name, svg] of Object.entries(files))
    fs.writeFileSync(path.join(FOLDER, name), svg);

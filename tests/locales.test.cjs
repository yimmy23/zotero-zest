"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "../addon/locale");

/**
 * Interface languages Zotero ships (chrome/locale in zotero/zotero). en-GB is
 * left out on purpose: Zotero falls back to a locale of the same language, so
 * British English gets en-US.
 */
const ZOTERO_LOCALES =
  "af-ZA ar bg-BG br ca-AD cs-CZ da-DK de el-GR en-US es-ES et-EE eu-ES fa fi-FI fr-FR gl-ES he-IL hr-HR hu-HU id-ID is-IS it-IT ja-JP km ko-KR lt-LT mn-MN nb-NO nl-NL nn-NO pl-PL pt-BR pt-PT ro-RO ru-RU sk-SK sl-SI sr-Latn-RS sr-RS sv-SE ta th-TH tr-TR uk-UA vi-VN zh-CN zh-TW".split(
    " ",
  );

/** Message id → its attributes and variables, in a comparable form. */
function messages(locale, file) {
  const found = {};
  let id;
  const source = fs.readFileSync(path.join(root, locale, file), "utf8");
  for (const line of source.split("\n")) {
    const start = line.match(/^([a-zA-Z][\w-]*) =/);
    if (start) {
      assert.ok(!(start[1] in found), `${locale}/${file}: ${start[1]} twice`);
      found[(id = start[1])] = new Set();
    } else if (!/^\s+\S/.test(line)) id = undefined;
    if (!id) {
      assert.match(line, /^(#.*)?$/, `${locale}/${file}: stray text`);
      continue;
    }
    const attribute = line.match(/^\s+(\.[\w-]+) = *(.*)/);
    if (attribute) {
      assert.ok(attribute[2], `${locale}/${file}: ${id} is blank`);
      found[id].add(attribute[1]);
    }
    for (const [name] of line.matchAll(/\$\w+/g)) found[id].add(name);
  }
  return Object.fromEntries(
    Object.entries(found).map(([key, parts]) => [key, [...parts].sort()]),
  );
}

test("every Zotero interface language is translated", () => {
  assert.deepEqual(fs.readdirSync(root).sort(), [...ZOTERO_LOCALES].sort());
});

for (const locale of ZOTERO_LOCALES) {
  test(`${locale} has the same messages as en-US`, () => {
    for (const file of ["addon.ftl", "preferences.ftl"]) {
      assert.deepEqual(messages(locale, file), messages("en-US", file));
    }
  });
}

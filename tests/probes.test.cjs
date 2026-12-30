const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const { DEFAULTS } = require("./zotero-fixture.cjs");
const { config } = require("../package.json");

/**
 * The probes run in a real Zotero, which this machine may not have, and they
 * reach into Zest by name. A name that has gone would only show there, long
 * after the change that took it away.
 */
const root = path.resolve(path.dirname(module.filename), "..");
const at = (...parts) => path.join(root, ...parts);
const read = (file) => fs.readFileSync(file, "utf8");
const filesIn = (folder, ending) =>
  fs
    .readdirSync(at(folder), { recursive: true })
    .filter((name) => name.endsWith(ending))
    .map((name) => at(folder, name));

const SCRIPTS = filesIn("scripts", "-probe.js");
const SOURCE = [...filesIn("src", ".ts"), ...filesIn("addon", ".xhtml")]
  .map(read)
  .join("\n");

/** what a probe makes sure is no longer there */
const GONE = {
  members: ["colorSchemes", "typeFilter"],
  marks: ["zest-graph-pane", "zest-hide-native-tabs", "zest-tabbar"],
  prefs: ["if.progress", "if.style"],
};

const parse = (name, text) =>
  ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
function walk(node, visit) {
  visit(node);
  node.forEachChild((child) => walk(child, visit));
}

/** The names a module gives out. */
function exportsOf(file) {
  const names = new Set();
  for (const node of parse(file, read(file)).statements) {
    if (ts.isExportDeclaration(node))
      node.exportClause?.elements?.forEach(({ name }) => names.add(name.text));
    const exported = node.modifiers?.some(
      ({ kind }) => kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) continue;
    if (ts.isVariableStatement(node))
      for (const { name } of node.declarationList.declarations)
        if (ts.isIdentifier(name)) names.add(name.text);
        else name.elements.forEach((part) => names.add(part.name.text));
    else if (node.name) names.add(node.name.text);
  }
  return names;
}

/** what the eval endpoint hands to a probe as `dev`, and what is in each */
function handedOver() {
  const file = at("src/modules/devEval.ts");
  const modules = new Map();
  const members = new Map();
  walk(parse(file, read(file)), (node) => {
    if (ts.isImportDeclaration(node)) {
      const base = path.resolve(path.dirname(file), node.moduleSpecifier.text);
      const from = [`${base}.ts`, path.join(base, "index.ts")].find((name) =>
        fs.existsSync(name),
      );
      const names = node.importClause?.namedBindings;
      if (names && ts.isNamespaceImport(names))
        modules.set(names.name.text, exportsOf(from));
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "fn"
    )
      for (const { name } of node.arguments[2].properties)
        members.set(name.text, modules.get(name.text));
  });
  return members;
}

const probes = SCRIPTS.map((file) => ({
  name: path.basename(file),
  tree: parse(
    file,
    `async function probe(Zotero, addon, dev) {${read(file)}\n}`,
  ),
}));

test("every probe can be read as the function it is run as", () => {
  assert.ok(probes.length >= 10);
  const AsyncFunction = (async () => undefined).constructor;
  for (const file of SCRIPTS)
    assert.doesNotThrow(
      () => new AsyncFunction("Zotero", "addon", "dev", read(file)),
      path.basename(file),
    );
});

test("what the probes call in Zest is there", () => {
  const dev = handedOver();
  assert.ok(dev.size > 60);
  const missing = [];
  for (const { name, tree } of probes)
    walk(tree, (node) => {
      if (
        !ts.isPropertyAccessExpression(node) ||
        !ts.isIdentifier(node.expression) ||
        node.expression.text !== "dev"
      )
        return;
      const member = node.name.text;
      if (GONE.members.includes(member)) return;
      if (!dev.has(member)) return missing.push(`${name}: dev.${member}`);
      const inside = ts.isPropertyAccessExpression(node.parent)
        ? node.parent.name.text
        : undefined;
      // a store or a cache is an object: its methods are the tests' own matter
      const exported = dev.get(member);
      if (inside && exported && !exported.has(inside))
        missing.push(`${name}: dev.${member}.${inside}`);
    });
  assert.deepEqual(missing, []);
  for (const member of GONE.members) assert.ok(!dev.has(member), member);
});

test("the classes and ids the probes look for are drawn by Zest", () => {
  // `zest-status-${slug}`, `${config.addonRef}-notices`, a column's `zest-${key}`
  const starts = [...SOURCE.matchAll(/(zest-[\w-]+-)\$\{/g)].map(([, s]) => s);
  const columns = [...SOURCE.matchAll(/\bkey: "(\w+)"/g)].map(([, key]) => key);
  const drawn = (mark) =>
    new RegExp(`\\b${mark}\\b(?!-)`).test(SOURCE) ||
    SOURCE.includes(`\${config.addonRef}${mark.slice("zest".length)}`) ||
    columns.includes(mark.slice("zest-".length)) ||
    starts.some((start) => mark.startsWith(start));
  const missing = [];
  for (const { name, tree } of probes)
    walk(tree, (node) => {
      if (!ts.isStringLiteralLike(node) && !ts.isTemplateHead(node)) return;
      for (const [, mark] of node.text.matchAll(
        /[.#](zest-[\w-]*\w)(?![\w-])/g,
      ))
        if (!GONE.marks.includes(mark) && !/probe/.test(mark) && !drawn(mark))
          missing.push(`${name}: ${mark}`);
    });
  assert.deepEqual(missing, []);
  for (const mark of GONE.marks) assert.ok(!drawn(mark), mark);
});

test("the preferences the probes set exist", () => {
  const known = new Set(
    Object.keys(DEFAULTS).map((name) =>
      name.replace(`${config.prefsPrefix}.`, ""),
    ),
  );
  const groupOf = (name) => name.split(".")[0];
  const groups = new Set([...known].map(groupOf));
  const geckos = ["ui.systemUsesDarkTheme"];
  const missing = [];
  let seen = 0;
  for (const { name, tree } of probes)
    walk(tree, (node) => {
      const text = ts.isCallExpression(node) && node.arguments[0]?.text;
      if (!text || geckos.includes(text)) return;
      let pref;
      if (text.startsWith(`${config.prefsPrefix}.`))
        pref = text.slice(config.prefsPrefix.length + 1);
      // the probes' own helpers take a name without what all of them share
      else if (["setPref", "prefKey", "pref"].includes(node.expression.text))
        pref = groups.has(groupOf(text)) ? text : undefined;
      if (!pref) return;
      seen++;
      if (!known.has(pref) && !GONE.prefs.includes(pref))
        missing.push(`${name}: ${pref}`);
    });
  assert.ok(seen > 50, String(seen));
  assert.deepEqual(missing, []);
  for (const pref of GONE.prefs) assert.ok(!known.has(pref), pref);
});

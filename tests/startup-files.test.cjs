const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHarness } = require("./helpers.cjs");

const APP_SHUTDOWN = 2;

function boot() {
  const calls = [];
  const hook =
    (name) =>
    async (...args) =>
      void calls.push([name, ...args]);
  const names = [
    "onStartup",
    "onShutdown",
    "onAppShutdown",
    "onMainWindowLoad",
    "onMainWindowUnload",
    "onLibraryViewLoad",
    "onLibraryViewUnload",
  ];
  const copy = { hooks: Object.fromEntries(names.map((n) => [n, hook(n)])) };
  const context = vm.createContext({
    APP_SHUTDOWN,
    // a newer copy already holds the shared name
    Zotero: { Zest: { hooks: {} } },
    Components: {
      interfaces: {},
      classes: {
        "@mozilla.org/addons/addon-manager-startup;1": {
          getService: () => ({
            registerChrome: (uri, entries) => {
              calls.push(["register", uri, JSON.stringify(entries)]);
              return { destruct: () => calls.push(["destruct"]) };
            },
          }),
        },
      },
    },
    Services: {
      io: { newURI: (uri) => uri },
      scriptloader: {
        loadSubScript(uri, scope) {
          calls.push(["load", uri]);
          assert.equal(scope.zestScope, scope);
          assert.equal(scope.rootURI, "jar:x!/");
          scope.zestScope.addon = copy;
        },
      },
    },
  });
  vm.runInContext(
    fs
      .readFileSync(
        path.join(path.dirname(module.filename), "../addon/bootstrap.js"),
        "utf8",
      )
      .replaceAll("__addonRef__", "zest"),
    context,
  );
  return { context, calls };
}

test("the bootstrap loads this copy and passes every event on to it", async () => {
  const { context, calls } = boot();
  await context.startup({ rootURI: "jar:x!/" }, 1);
  await context.onMainWindowLoad({ window: "w" });
  await context.onLibraryViewLoad({ libraryView: "v" });
  await context.onLibraryViewUnload({ libraryView: "v" });
  await context.onMainWindowUnload({ window: "w" });
  await context.shutdown({}, 4);
  assert.deepEqual(calls, [
    [
      "register",
      "jar:x!/manifest.json",
      '[["content","zest","jar:x!/content/"]]',
    ],
    ["load", "jar:x!/content/scripts/zest.js"],
    ["onStartup"],
    ["onMainWindowLoad", "w"],
    ["onLibraryViewLoad", "v"],
    ["onLibraryViewUnload", "v"],
    ["onMainWindowUnload", "w"],
    ["onShutdown"],
    ["destruct"],
  ]);
});

test("closing Zotero only saves, and events before startup do nothing", async () => {
  const { context, calls } = boot();
  await context.onMainWindowLoad({ window: "w" });
  await context.shutdown({}, APP_SHUTDOWN);
  assert.deepEqual(calls, []);
  await context.startup({ rootURI: "jar:x!/" }, 1);
  await context.shutdown({}, APP_SHUTDOWN);
  assert.equal(calls.at(-1)[0], "onAppShutdown");
});

test("the list of plugins asks for the icon of this version", () => {
  // Zotero keeps a picture by its address: while that list is open, an update
  // under the same address goes on showing the old one
  const addon = path.join(path.dirname(module.filename), "../addon");
  const { icons } = JSON.parse(
    fs.readFileSync(path.join(addon, "manifest.json"), "utf8"),
  );
  assert.deepEqual(Object.keys(icons), ["48", "96"]);
  for (const address of Object.values(icons)) {
    const [file, query] = address.split("?");
    assert.equal(query, "__buildVersion__", address);
    assert.ok(fs.existsSync(path.join(addon, file)), file);
  }
});

test("messages: value, attribute, values for placeables, and the ID when missing", () => {
  const messages = {
    "zest-a": { value: "A", attributes: [{ name: "label", value: "L" }] },
    "zest-plain": { value: "P", attributes: null },
  };
  let asked;
  const { load, context } = createHarness({
    globals: {
      Localization: class {
        constructor(files) {
          assert.deepEqual(Array.from(files), ["zest-addon.ftl"]);
        }
        formatMessagesSync([request]) {
          asked = request;
          return [messages[request.id] ?? null];
        }
      },
    },
  });
  const { initLocale, getString, getLocaleID } = load("src/utils/locale.ts");
  assert.equal(getString("a"), "zest-a");
  initLocale();
  assert.ok(context.addon.data.locale.current);
  assert.equal(getString("a"), "A");
  assert.equal(getString("a", "label"), "L");
  assert.equal(getString("a", { branch: "label" }), "L");
  assert.equal(getString("a", "tooltiptext"), "zest-a");
  assert.equal(getString("plain", "label"), "P");
  assert.equal(getString("gone"), "zest-gone");
  getString("a", { args: { n: 2 } });
  assert.equal(asked.args.n, 2);
  assert.equal(getLocaleID("a"), "zest-a");
});

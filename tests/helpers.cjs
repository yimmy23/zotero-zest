const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const console = require("node:console");
const process = require("node:process");
const { URL } = require("node:url");
const {
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
} = require("node:timers");
const ts = require("typescript");
const { AbortController } = globalThis;

const root = path.resolve(path.dirname(module.filename), "..");
const compiled = new Map();

/** A message that hides itself after 12 seconds must not hold up the run. */
const patient =
  (context, name) =>
  (fn, delay, ...args) => {
    const timer = context[name](fn, delay, ...args);
    if (delay > 2_000) timer?.unref?.();
    return timer;
  };

/**
 * Execute real source modules with isolated host/transport substitutes. A
 * substitute that is a function gets the real module and answers with what
 * stands in for it. `lasting` is what there is as long as Zotero runs, without
 * any window (kit/lasting.ts).
 */
function createHarness({ mocks = {}, globals = {}, lasting } = {}) {
  const modules = new Map();
  const context = vm.createContext({
    console,
    URL,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ztoolkit: {
      log(...args) {
        if (process.env.ZEST_TEST_LOG) console.log("LOG", ...args);
      },
    },
    addon: { data: { alive: true } },
    // what belongs to the process and to no window (kit/lasting.ts)
    Services: {},
    ...globals,
    Components: {
      ...globals.Components,
      utils: {
        getGlobalForObject: () => ({
          AbortController,
          // a fixture has one network, whoever asks
          XMLHttpRequest:
            globals.XMLHttpRequest ??
            context.Zotero?.getMainWindow?.()?.XMLHttpRequest,
          ...lasting,
        }),
      },
    },
    // Timer.sys.mjs, the only module Zest takes this way (utils/timers.ts)
    ChromeUtils: {
      importESModule: () => ({
        setTimeout: patient(context, "setTimeout"),
        clearTimeout: (id) => context.clearTimeout(id),
        setInterval: patient(context, "setInterval"),
        clearInterval: (id) => context.clearInterval(id),
      }),
      ...globals.ChromeUtils,
    },
  });

  function load(name) {
    const filename = path.resolve(root, name);
    const key = path.relative(root, filename).split(path.sep).join("/");
    if (typeof mocks[key] === "function")
      mocks[key] = mocks[key](execute(filename, key));
    if (Object.hasOwn(mocks, key)) return mocks[key];
    return execute(filename, key);
  }

  function execute(filename, key) {
    if (modules.has(filename)) return modules.get(filename).exports;
    if (filename.endsWith(".json")) {
      return JSON.parse(fs.readFileSync(filename, "utf8"));
    }
    const source = fs.readFileSync(filename, "utf8");
    let entry = compiled.get(filename);
    if (!entry || entry.source !== source) {
      entry = {
        source,
        code: ts.transpileModule(source, {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
          },
          fileName: filename,
        }).outputText,
      };
      compiled.set(filename, entry);
    }
    const module = { exports: {} };
    modules.set(filename, module);
    const localRequire = (request) => {
      if (Object.hasOwn(mocks, request)) return mocks[request];
      if (!request.startsWith(".")) {
        throw new Error(`Missing test substitute for ${request} in ${key}`);
      }
      const base = path.resolve(path.dirname(filename), request);
      const target = [base, `${base}.ts`, path.join(base, "index.ts")].find(
        (candidate) =>
          fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
      );
      if (!target) throw new Error(`Cannot resolve ${request} in ${key}`);
      return load(target);
    };
    const run = vm.runInContext(
      `(function(require, module, exports) {${entry.code}\n})`,
      context,
      { filename },
    );
    run(localRequire, module, module.exports);
    return module.exports;
  }

  return { load, context, mocks };
}

/**
 * A main window that closes while a request is under way: what it made hears
 * of nothing any more, and stops nothing.
 */
const closedLater = () => ({
  XMLHttpRequest: class {
    open() {}
    setRequestHeader() {}
    send() {}
    abort() {}
  },
  AbortController: class {
    signal = new AbortController().signal;
    abort() {}
  },
});

module.exports = { closedLater, createHarness };

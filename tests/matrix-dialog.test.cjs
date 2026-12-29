const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { events, windowFixture } = require("./dialog-fixture.cjs");

const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
function row(index, values = {}) {
  const value = {
    annotation: { id: index },
    attachment: { id: index + 10000 },
    key: `ANN${String(index).padStart(5, "0")}`,
    itemTitle: `Paper ${index}`,
    itemID: index,
    itemIdentity: `1/ITEM${index}`,
    attachmentTitle: `PDF ${index}`,
    text: `Unique annotation ${index}`,
    comment: index % 2 ? `Comment ${index}` : "",
    color: "#ffd400",
    page: String(index),
    type: "highlight",
    tags: [index % 2 ? "Methods" : "Results"],
    sourceURL: `zotero://open-pdf/library/items/ATT00001?annotation=ANN${String(index).padStart(5, "0")}`,
    ...values,
  };
  value.searchText = [
    value.itemTitle,
    value.text,
    value.comment,
    value.tags.join(" "),
    value.attachmentTitle,
  ]
    .join(" ")
    .toLowerCase();
  return value;
}

function setup({
  rows = [row(1), row(2)],
  windows,
  manualLoads = false,
  realSource = false,
  prefs = { "matrix.layout": "list", "matrix.colorNames": "{}" },
} = {}) {
  const allWindows = windows || [windowFixture()];
  const queue = [...allWindows];
  const loads = [];
  const logs = [];
  const openCalls = [];
  const copies = [];
  const navigations = [];
  const writes = [];
  const pickers = [];
  const observers = new Map();
  const items = new Map();
  let nextObserver = 0;
  let pickerResult = "/virtual/annotations-export";
  let navigateResult = true;
  const newHost = (viewRows = rows, selectedRows = viewRows.slice(0, 1)) => {
    const viewListeners = new Set();
    const selectListeners = new Set();
    const host = {
      closed: false,
      viewItems: [{ rows: viewRows }],
      selectedItems: [{ rows: selectedRows }],
      viewListeners,
      refreshView() {
        for (const listener of [...viewListeners]) listener();
      },
      selectListeners,
      select(items) {
        host.selectedItems = items;
        for (const listener of [...selectListeners]) listener();
      },
      ZoteroPane: {
        itemsView: {
          getSortedItems: () => host.viewItems,
          getSelectedItems: () => host.selectedItems,
          onRefresh: {
            addListener: (listener) => viewListeners.add(listener),
            removeListener: (listener) => viewListeners.delete(listener),
          },
          onSelect: {
            addListener: (listener) => selectListeners.add(listener),
            removeListener: (listener) => selectListeners.delete(listener),
          },
        },
      },
      openDialog(...args) {
        openCalls.push({ host, args });
        const win = queue.shift() || windowFixture();
        events(win.document);
        if (!allWindows.includes(win)) allWindows.push(win);
        return win;
      },
    };
    return host;
  };
  const host = newHost();
  const harness = createHarness({
    mocks: {
      "src/utils/locale.ts": {
        getString: (id, options) =>
          id + (options?.args ? ` ${JSON.stringify(options.args)}` : ""),
      },
      ...(!realSource && {
        "src/annots/matrixSource.ts": {
          collectMatrix: (items) => items.flatMap((item) => item.rows),
          collectMatrixAsync: (items, cancelled) => {
            const load = { items, cancelled };
            loads.push(load);
            if (manualLoads)
              return new Promise((resolve, reject) =>
                Object.assign(load, { resolve, reject }),
              );
            return Promise.resolve(items.flatMap((item) => item.rows));
          },
        },
      }),
      "src/utils/timers.ts": {
        setTimeout: () => 1,
        clearTimeout: () => {},
      },
      "src/columns/remark.ts": { remarkOf: () => "" },
      "src/utils/prefs.ts": {
        getPref: (key) => prefs[key],
        setPref: (key, value) => (prefs[key] = value),
      },
      "src/utils/items.ts": {
        async openAttachmentAt(attachment, location) {
          navigations.push({ attachment, location });
          if (navigateResult instanceof Error) throw navigateResult;
          return navigateResult;
        },
      },
    },
    globals: {
      Zotero: {
        getMainWindow: () => host,
        Items: {
          registry: items,
          get(id) {
            return this.registry.get(Number(id));
          },
        },
        Notifier: {
          registerObserver(observer, types) {
            const id = `matrix-${++nextObserver}`;
            observers.set(id, { observer, types });
            return id;
          },
          unregisterObserver(id) {
            observers.delete(id);
          },
        },
        logError: (error) => logs.push(error),
        Utilities: {
          Internal: {
            copyTextToClipboard(text) {
              copies.push(text);
            },
          },
        },
        File: {
          async putContentsAsync(path, text) {
            writes.push({ path, text });
          },
        },
      },
      Services: { wm: { getEnumerator: () => allWindows } },
      ztoolkit: {
        log: (...args) => logs.push(args),
        FilePicker: class {
          constructor(...args) {
            pickers.push(args);
          }
          async open() {
            return pickerResult;
          }
        },
      },
    },
  });
  const matrix = harness.load("src/panes/annotMatrix.ts");
  // The workbench owns the window; these tests drive the page inside it.
  const pages = new Map();
  const openMatrix = (owner, source) => {
    const page = pages.get(owner);
    if (page && !page.win.closed) return page.mount.refresh();
    const win = owner.openDialog();
    const show = () => {
      const open = pages.get(owner);
      if (open) open.mount.setActive(!win.document.hidden);
      else if (!win.document.hidden)
        pages.set(owner, {
          win,
          mount: matrix.mountMatrix(win, owner, source),
        });
    };
    win.document.addEventListener("visibilitychange", show);
    show();
  };
  const closeMatrix = () => {
    for (const { win, mount } of pages.values()) {
      mount.dispose();
      win.close();
    }
    pages.clear();
  };
  return {
    ...matrix,
    openMatrix,
    closeMatrix,
    host,
    newHost,
    allWindows,
    loads,
    logs,
    openCalls,
    copies,
    navigations,
    writes,
    pickers,
    observers,
    items,
    notify(event, type, ids = []) {
      for (const { observer, types } of observers.values()) {
        if (types.includes(type)) observer.notify(event, type, ids);
      }
    },
    zotero: harness.context.Zotero,
    win: allWindows[0],
    picker: (result) => {
      pickerResult = result;
    },
    navigate: (result) => {
      navigateResult = result;
    },
  };
}
const find = (win, selector) => {
  const result = win.document.querySelector(selector);
  assert.ok(result, `Missing ${selector}`);
  return result;
};
const rendered = (win) => win.document.querySelectorAll(".zest-matrix-row");
const change = (win, selector, value) => {
  const input = find(win, selector);
  input.value = value;
  input.dispatch("change");
  return input;
};

test("a run of annotations from one paper names it once and stays labelled for readers", async () => {
  const win = windowFixture();
  const app = setup({ windows: [win] });
  const [item] = app.host.ZoteroPane.itemsView.getSortedItems();
  const row = item.rows[0];
  item.rows = [row, { ...row, key: "SECOND" }];
  app.openMatrix(app.host);
  await settle();
  const own = rendered(win).filter(
    (node) => node.getAttribute("aria-label") === row.itemTitle,
  );
  assert.equal(own.length, 2);
  assert.ok(own[0].querySelector(".zest-matrix-item-title"));
  assert.equal(own[1].querySelector(".zest-matrix-item-title"), null);
  assert.ok(own[1].classList.contains("zest-matrix-continued"));
});

test("each host has an independent matrix, source snapshot and search", async () => {
  const first = windowFixture();
  const second = windowFixture();
  const app = setup({ windows: [first, second] });
  const other = app.newHost([row(999)]);
  app.openMatrix(app.host);
  app.openMatrix(other);
  await settle();
  assert.equal(rendered(first).length, 2);
  assert.equal(rendered(second).length, 1);
  const search = find(first, ".zest-matrix-search");
  search.value = "missing";
  search.dispatch("input");
  first.flushTimers();
  assert.equal(rendered(first).length, 0);
  assert.equal(rendered(second).length, 1);
  assert.equal(find(second, ".zest-matrix-search").value, "");
  app.openMatrix(other);
  await settle();
  first.close();
  assert.equal(second.closed, false);
  assert.equal(
    app.loads[1].cancelled(),
    true,
    "the refreshed second snapshot supersedes its first load",
  );
  find(second, ".zest-matrix-refresh").click();
  await settle();
  assert.equal(rendered(second).length, 1);
});

test("the library matrix follows the selection in Selected items only, and sourced matrices stay pinned", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  app.openMatrix(app.host);
  await settle();
  assert.equal(app.host.selectListeners.size, 1);
  let loads = app.loads.length;
  app.host.select([{ rows: [row(7)] }]);
  app.win.flushTimers();
  await settle();
  assert.equal(app.loads.length, loads, "Current view ignores the selection");

  change(app.win, ".zest-matrix-scope", "selected");
  await settle();
  loads = app.loads.length;
  app.host.select([{ rows: [row(8)] }]);
  app.host.select([{ rows: [row(9)] }]);
  app.win.flushTimers();
  await settle();
  assert.equal(app.loads.length, loads + 1, "a burst queues one scan");
  assert.equal(rendered(app.win).length, 1);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 9"));

  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    allowViewScope: true,
    getItems: () => [{ rows: [row(1)] }],
  });
  await settle();
  assert.equal(app.host.selectListeners.size, 1, "sources do not subscribe");
  mount.dispose();
  app.closeMatrix();
  assert.equal(app.host.selectListeners.size, 0);
});

test("retrying a failed read restores the applied tag without broadening the export", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  change(app.win, ".zest-matrix-tag", "Methods");
  const view = app.host.ZoteroPane.itemsView;
  const read = view.getSortedItems;
  view.getSortedItems = () => {
    throw Error("temporary");
  };
  find(app.win, ".zest-matrix-refresh").click();
  await settle();
  assert.equal(find(app.win, ".zest-matrix-tag").value, "Methods");
  assert.equal(find(app.win, ".zest-matrix-tag").disabled, true);
  assert.equal(find(app.win, ".zest-matrix-copy-md").disabled, true);
  assert.equal(rendered(app.win).length, 0);
  view.getSortedItems = read;
  find(app.win, ".zest-matrix-retry").click();
  await settle();
  assert.equal(find(app.win, ".zest-matrix-tag").disabled, false);
  assert.equal(rendered(app.win).length, 1);
  find(app.win, ".zest-matrix-copy-md").click();
  assert.match(app.copies[0], /Unique annotation 1/);
  assert.doesNotMatch(app.copies[0], /Unique annotation 2/);
  app.closeMatrix();
});

test("a pending selection change immediately blocks all output and navigation from the old snapshot", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  change(app.win, ".zest-matrix-scope", "selected");
  await settle();
  const actions = ["copy-md", "export-md", "export-csv"].map((k) =>
    find(app.win, ".zest-matrix-" + k),
  );
  const copy = find(app.win, ".zest-matrix-copy");
  const open = find(app.win, ".zest-matrix-open");
  find(app.win, ".zest-matrix-export").open = true;
  app.host.select([{ rows: [row(9)] }]);
  for (const button of actions) {
    assert.equal(button.disabled, true);
    button.dispatch("click");
  }
  copy.click();
  open.click();
  assert.equal(rendered(app.win).length, 0);
  assert.equal(app.copies.length, 0);
  assert.equal(app.pickers.length, 0);
  assert.equal(app.navigations.length, 0);
  app.win.flushTimers();
  await settle();
  actions[0].click();
  assert.match(app.copies[0], /Unique annotation 9/);
  app.host.select([]);
  app.win.flushTimers();
  await settle();
  assert.ok(actions.every((b) => b.disabled));
  assert.equal(rendered(app.win).length, 0);
  app.closeMatrix();
});

test("scope changes cancel in-flight reloads and late results cannot replace the new scope", async () => {
  const app = setup({ manualLoads: true });
  app.openMatrix(app.host);
  const first = app.loads[0];
  assert.equal(
    find(app.win, ".zest-matrix-list").getAttribute("aria-busy"),
    "true",
  );
  change(app.win, ".zest-matrix-scope", "selected");
  assert.equal(app.loads.length, 2);
  assert.equal(first.cancelled(), true);
  assert.equal(app.loads[1].items, app.host.selectedItems);
  app.loads[1].resolve([row(55)]);
  await settle();
  assert.equal(rendered(app.win).length, 1);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 55"));
  first.resolve([row(66), row(67)]);
  await settle();
  assert.equal(rendered(app.win).length, 1);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 55"));
  assert.equal(
    find(app.win, ".zest-matrix-list").getAttribute("aria-busy"),
    "false",
  );
});

test("closing during reload cancels the source and prevents DOM writes after resolution", async () => {
  const app = setup({ manualLoads: true });
  app.openMatrix(app.host);
  const pending = app.loads[0];
  app.win.close();
  const writes = app.win.document.writes;
  assert.equal(pending.cancelled(), true);
  pending.resolve([row(5)]);
  await settle();
  assert.equal(app.win.document.writes, writes);
});

test("a passive refresh keeps the expanded and focused annotation on page two", async () => {
  const rows = Array.from({ length: 101 }, (_, i) =>
    row(i + 1, { text: "x".repeat(800) }),
  );
  const app = setup({ rows });
  app.openMatrix(app.host);
  await settle();
  find(app.win, ".zest-matrix-next").click();
  const expand = find(app.win, ".zest-matrix-expand");
  expand.focus();
  expand.click();
  app.host.refreshView();
  app.win.flushTimers();
  await settle();
  assert.equal(rendered(app.win).length, 1);
  assert.match(rendered(app.win)[0].textContent, /Paper 101/);
  const restored = find(app.win, ".zest-matrix-expand");
  assert.equal(restored.getAttribute("aria-expanded"), "true");
  assert.equal(app.win.document.activeElement, restored);
  app.host.viewItems = [{ rows: rows.slice(0, 100) }];
  const search = find(app.win, ".zest-matrix-search");
  search.focus();
  app.host.refreshView();
  app.win.flushTimers();
  await settle();
  assert.equal(app.win.document.activeElement, search);
  assert.equal(rendered(app.win).length, 100);
  assert.match(
    find(app.win, ".zest-matrix-status").textContent,
    /matrix-position/,
  );
  app.closeMatrix();
});

test("100-row pages expose all 2500 marks without recollecting or truncating", async () => {
  const app = setup({
    rows: Array.from({ length: 2500 }, (_, i) => row(i + 1)),
  });
  app.openMatrix(app.host);
  await settle();
  assert.equal(rendered(app.win).length, 100);
  assert.equal(find(app.win, ".zest-matrix-previous").disabled, true);
  for (let page = 1; page < 25; page++) {
    find(app.win, ".zest-matrix-next").click();
    assert.equal(rendered(app.win).length, 100);
  }
  assert.ok(
    rendered(app.win).at(-1).textContent.includes("Unique annotation 2500"),
  );
  assert.equal(find(app.win, ".zest-matrix-next").disabled, true);
  assert.equal(app.loads.length, 1);
  assert.equal(
    app.win.document.activeElement,
    find(app.win, ".zest-matrix-list"),
  );
  change(app.win, ".zest-matrix-tag", "Methods");
  assert.equal(rendered(app.win).length, 100);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 1"));
  assert.equal(app.loads.length, 1);
});

test("debounced search preserves input identity, caret, focus and uses no new collection", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  search.focus();
  search.value = '"annotation 1"';
  search.selectionStart = search.selectionEnd = 7;
  search.dispatch("input");
  assert.equal(app.win.timers.size, 1);
  search.dispatch("input");
  assert.equal(app.win.timers.size, 1);
  assert.equal(rendered(app.win).length, 2);
  app.win.flushTimers();
  assert.equal(rendered(app.win).length, 1);
  assert.equal(find(app.win, ".zest-matrix-search"), search);
  assert.equal(app.win.document.activeElement, search);
  assert.equal(search.selectionStart, 7);
  assert.equal(app.loads.length, 1);
});

test("exporting before debounce synchronizes the displayed count and all-page hint, even from zero matches", async () => {
  const app = setup({
    rows: Array.from({ length: 101 }, (_, i) => row(i + 1)),
  });
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  const menu = find(app.win, ".zest-matrix-export");
  const summary = find(app.win, "summary");
  const copy = find(app.win, ".zest-matrix-copy-md");
  const hint = find(app.win, ".zest-matrix-export-hint");
  assert.match(summary.textContent, /"count":101/);
  assert.match(hint.textContent, /"count":101/);
  search.value = "absent";
  search.dispatch("input");
  app.win.flushTimers();
  assert.equal(copy.disabled, true);
  search.value = "Methods";
  search.dispatch("input");
  assert.match(
    find(app.win, ".zest-matrix-count").textContent,
    /matrix-filtering/,
  );
  menu.open = true;
  menu.dispatch("toggle");
  assert.equal(copy.disabled, false);
  assert.match(hint.textContent, /"count":51/);
  search.value = "";
  search.dispatch("input");
  assert.match(hint.textContent, /"count":101/);
  copy.click();
  assert.equal((app.copies[0].match(/Unique annotation/g) || []).length, 101);
  assert.match(find(app.win, ".zest-matrix-count").textContent, /"shown":101/);
  app.picker(false);
  const save = find(app.win, ".zest-matrix-export-csv");
  save.focus();
  save.click();
  await settle();
  assert.equal(app.win.document.activeElement, summary);
  app.closeMatrix();
});

test("IME composition waits for committed search text even with the export menu open", async () => {
  const app = setup({ rows: [row(1, { text: "研究设计" }), row(2)] });
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  find(app.win, ".zest-matrix-export").open = true;
  search.value = "yanjiu";
  search.dispatch("input", { isComposing: true });
  app.win.flushTimers();
  assert.equal(rendered(app.win).length, 2);
  search.value = "研究";
  search.dispatch("compositionend");
  app.win.flushTimers();
  assert.equal(rendered(app.win).length, 1);
  find(app.win, ".zest-matrix-copy-md").click();
  assert.match(app.copies[0], /研究设计/);
  app.closeMatrix();
});

for (const latest of ["copy row", "hide window"]) {
  test("pending clipboard export yields to " + latest, async () => {
    const app = setup({
      rows: Array.from({ length: 3100 }, (_, i) => row(i + 1)),
    });
    let resume;
    app.zotero.Promise = {
      delay: () =>
        new Promise((resolve) => {
          resume = resolve;
        }),
    };
    app.openMatrix(app.host);
    await settle();
    const get = (name) => find(app.win, ".zest-matrix-" + name);
    get("copy-md").click();
    await settle();
    if (latest === "copy row") get("copy").click();
    else {
      app.win.document.hidden = true;
      app.win.document.dispatch("visibilitychange");
    }
    const writes = app.win.document.writes;
    resume();
    await settle();
    if (latest === "copy row") {
      assert.equal(app.copies.length, 1);
      assert.equal(get("status").textContent, "matrix-copied");
    } else {
      assert.equal(app.copies.length, 0);
      assert.equal(app.win.document.writes, writes);
      app.win.document.hidden = false;
      app.win.document.dispatch("visibilitychange");
      assert.doesNotMatch(get("status").textContent, /matrix-exporting/);
    }
    assert.equal(get("cancel-export").hidden, true);
    assert.equal(get("copy-md").disabled, false);
    app.closeMatrix();
  });
}

test("large clipboard and file exports can be cancelled before committing bytes", async () => {
  const app = setup({
    rows: Array.from({ length: 3100 }, (_, i) => row(i + 1)),
  });
  let resume;
  app.zotero.Promise = {
    delay: () =>
      new Promise((resolve) => {
        resume = resolve;
      }),
  };
  app.openMatrix(app.host);
  await settle();
  const cancel = find(app.win, ".zest-matrix-cancel-export");
  for (const action of ["copy-md", "export-md", "export-csv"]) {
    find(app.win, ".zest-matrix-" + action).click();
    await settle();
    assert.equal(cancel.hidden, false);
    cancel.click();
    resume();
    await settle();
    assert.equal(cancel.hidden, true);
    assert.equal(app.copies.length, 0);
    assert.equal(app.writes.length, 0);
    assert.equal(find(app.win, ".zest-matrix-copy-md").disabled, false);
  }
  app.closeMatrix();
});

test("passive view membership changes never expand a one-mark export", async () => {
  const app = setup();
  const { host, win } = app;
  const get = (name) => find(win, ".zest-matrix-" + name);
  host.viewItems = [{ id: 1, rows: [row(1), row(2), row(3)] }];
  app.openMatrix(host);
  await settle();
  get("pick").click();
  const box = get("pick-row");
  box.checked = true;
  box.dispatch("change");
  for (const rows of [[], [row(4)]]) {
    host.viewItems.push({ id: host.viewItems.length + 1, rows });
    host.refreshView();
    win.flushTimers();
    await settle();
    get("copy-md").click();
    await settle();
    assert.deepEqual(app.copies.at(-1).match(/Unique annotation \d+/g), [
      "Unique annotation 1",
    ]);
    assert.equal(get("pick").getAttribute("aria-pressed"), "true");
  }
  host.viewItems.shift();
  host.refreshView();
  win.flushTimers();
  await settle();
  assert.equal(get("copy-md").disabled, true);
  assert.match(get("status").textContent, /matrix-pick-lost/);
  app.closeMatrix();
});

test("an unreadable attachment keeps sibling rows and picks across retries without offering incomplete exports", async () => {
  const app = setup({ realSource: true });
  const { win, host, items } = app;
  const get = (name) => find(win, ".zest-matrix-" + name);
  const parent = {
    id: 1,
    key: "PAPER001",
    libraryID: 1,
    isRegularItem: () => true,
    getAttachments: () => [2, 3, 4],
    getField: () => "Paper",
  };
  items.set(1, parent);
  const unreadable = new Set();
  for (const id of parent.getAttachments()) {
    items.set(id, {
      id,
      key: "FILE000" + id,
      libraryID: 1,
      parentItemID: 1,
      isAttachment: () => true,
      isFileAttachment: () => id !== 4,
      getField: () => "File",
      getAnnotations() {
        if (id === 4 || unreadable.has(id)) throw Error("Cannot read");
        return [
          {
            id: id + 10,
            libraryID: 1,
            key: "MARK000" + id,
            parentItemID: id,
            isAnnotation: () => true,
            annotationText: "Mark " + id,
            getTags: () => [],
          },
        ];
      },
    });
  }
  host.viewItems = [parent];
  app.openMatrix(host);
  await settle();
  get("pick").click();
  const box = get("pick-row");
  box.checked = true;
  box.dispatch("change");
  unreadable.add(2);
  get("refresh").click();
  await settle();
  assert.equal(rendered(win).length, 1);
  assert.match(get("count").textContent, /matrix-partial/);
  assert.doesNotMatch(
    get("status").textContent,
    /matrix-pick-lost|matrix-position-moved/,
  );
  assert.match(get("count").textContent, /matrix-partial-picked.*"count":1/);
  for (const name of ["copy-md", "export-md", "export-csv"])
    assert.equal(get(name).disabled, true);
  unreadable.add(3);
  get("retry").click();
  await settle();
  assert.equal(rendered(win).length, 0);
  assert.match(get("count").textContent, /matrix-partial/);
  assert.doesNotMatch(get("empty").textContent, /matrix-empty/);
  unreadable.clear();
  get("retry").click();
  await settle();
  assert.equal(rendered(win).length, 2);
  assert.equal(get("pick-row").checked, true);
  assert.equal(get("copy-md").disabled, false);
  get("copy-md").click();
  await settle();
  assert.deepEqual(app.copies[0].match(/Mark \d/g), ["Mark 2"]);
  app.closeMatrix();
});

test("same items reordered keep picks, a vanished pick cannot turn into an export of everything", async () => {
  const app = setup();
  app.host.viewItems = [
    { id: 1, rows: [row(1)] },
    { id: 2, rows: [row(2)] },
  ];
  app.openMatrix(app.host);
  await settle();
  const control = (name) => find(app.win, ".zest-matrix-" + name);
  control("copy-md").click();
  control("pick").click();
  const box = control("pick-row");
  box.checked = true;
  box.dispatch("change");
  const oldFeedback = control("status").textContent;
  app.host.viewItems = [
    { id: 2, rows: [row(2)] },
    { id: 1, rows: [row(1)] },
  ];
  app.host.refreshView();
  app.win.flushTimers();
  await settle();
  assert.equal(control("pick").getAttribute("aria-pressed"), "true");
  control("copy-md").click();
  assert.equal((app.copies[1].match(/Unique annotation/g) || []).length, 1);
  assert.match(app.copies[1], /Unique annotation 1\b/);
  app.host.viewItems[1].rows = [];
  app.host.refreshView();
  app.win.flushTimers();
  await settle();
  assert.equal(control("copy-md").disabled, true);
  assert.match(control("status").textContent, /matrix-pick-lost/);
  assert.equal(oldFeedback, "");
  app.closeMatrix();
});

test("interleaved picks use the same paper order in the preview, CSV and Markdown after refresh", async () => {
  const app = setup({
    rows: [
      row(1),
      row(2),
      row(3, { itemIdentity: "1/ITEM1", itemTitle: "Paper 1" }),
    ],
  });
  app.openMatrix(app.host);
  await settle();
  const get = (name) => find(app.win, ".zest-matrix-" + name);
  get("pick").click();
  for (const box of app.win.document.querySelectorAll(
    ".zest-matrix-pick-row",
  )) {
    box.checked = true;
    box.dispatch("change");
  }
  for (const refresh of [false, true]) {
    if (refresh) {
      get("refresh").click();
      await settle();
    }
    const menu = get("export");
    menu.open = true;
    menu.dispatch("toggle");
    assert.deepEqual(
      [...get("pick-preview").children].map(
        (li) => li.textContent.split(" · ")[0],
      ),
      ["Paper 1", "Paper 1", "Paper 2"],
    );
    get("copy-md").click();
    get("export-csv").click();
    await settle();
    for (const text of [app.copies.at(-1), app.writes.at(-1).text]) {
      assert.deepEqual(text.match(/Unique annotation \d/g), [
        "Unique annotation 1",
        "Unique annotation 3",
        "Unique annotation 2",
      ]);
    }
  }
  app.closeMatrix();
});

test("picking across pages previews hidden choices, exports only those rows and resets on scope change", async () => {
  const app = setup({
    rows: Array.from({ length: 101 }, (_, i) => row(i + 1)),
  });
  app.openMatrix(app.host);
  await settle();
  const toggle = find(app.win, ".zest-matrix-pick");
  toggle.click();
  const pick = () => {
    const box = find(app.win, ".zest-matrix-pick-row");
    box.checked = true;
    box.dispatch("change");
  };
  pick();
  find(app.win, ".zest-matrix-next").click();
  pick();
  const search = find(app.win, ".zest-matrix-search");
  search.value = '"annotation 101"';
  search.dispatch("input");
  app.win.flushTimers();
  const menu = find(app.win, ".zest-matrix-export");
  menu.open = true;
  menu.dispatch("toggle");
  assert.match(
    find(app.win, ".zest-matrix-export-hint").textContent,
    /"hidden":1/,
  );
  assert.match(
    find(app.win, ".zest-matrix-pick-preview").textContent,
    /Paper 101/,
  );
  find(app.win, ".zest-matrix-copy-md").click();
  assert.equal((app.copies[0].match(/Unique annotation/g) || []).length, 2);
  assert.match(app.copies[0], /Unique annotation 1\b/);
  assert.match(app.copies[0], /Unique annotation 101/);
  change(app.win, ".zest-matrix-scope", "selected");
  await settle();
  assert.equal(toggle.getAttribute("aria-pressed"), "false");
  assert.equal(find(app.win, ".zest-matrix-copy-md").disabled, true);
  app.closeMatrix();
});

test("export uses the latest typed query before debounce and writes actual filtered CSV", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  search.value = '"annotation 2"';
  search.dispatch("input");
  find(app.win, ".zest-matrix-export-csv").click();
  await settle();
  assert.equal(app.pickers.length, 1);
  assert.equal(app.writes.length, 1);
  assert.equal(app.writes[0].path, "/virtual/annotations-export");
  assert.ok(app.writes[0].text.includes('"Unique annotation 2"'));
  assert.ok(!app.writes[0].text.includes('"Unique annotation 1"'));
  assert.equal(app.loads.length, 1);
  assert.ok(
    find(app.win, ".zest-matrix-status").textContent.includes('"count":1'),
  );
});

test("export captures a snapshot before the file picker; cancelling or closing prevents writes", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  let finishPicker;
  app.picker(
    new Promise((resolve) => {
      finishPicker = resolve;
    }),
  );
  find(app.win, ".zest-matrix-export-md").click();
  const search = find(app.win, ".zest-matrix-search");
  search.value = "missing";
  search.dispatch("input");
  app.win.flushTimers();
  finishPicker("/virtual/snapshot.md");
  await settle();
  assert.equal(app.writes.length, 1);
  assert.ok(app.writes[0].text.includes("Unique annotation 1"));
  assert.ok(app.writes[0].text.includes("Unique annotation 2"));
  find(app.win, ".zest-matrix-reset").click();
  app.picker(false);
  find(app.win, ".zest-matrix-export-md").click();
  await settle();
  assert.equal(app.writes.length, 1);
  app.picker(
    new Promise((resolve) => {
      finishPicker = resolve;
    }),
  );
  find(app.win, ".zest-matrix-export-md").click();
  app.win.close();
  finishPicker("/virtual/closed.md");
  await settle();
  assert.equal(app.writes.length, 1);
});

test("long text and comments expand independently of copying complete original content", async () => {
  const text = `Long text ${"x".repeat(900)}`;
  const comment = `Long comment ${"y".repeat(750)}`;
  const app = setup({ rows: [row(1, { text, comment })] });
  app.openMatrix(app.host);
  await settle();
  const preview = find(app.win, ".zest-matrix-text");
  const expand = find(app.win, ".zest-matrix-expand");
  assert.equal(preview.textContent.length, 651);
  assert.equal(expand.getAttribute("aria-expanded"), "false");
  find(app.win, ".zest-matrix-copy").click();
  assert.equal(app.copies[0], `${text}\n\n${comment}`);
  assert.equal(
    find(app.win, ".zest-matrix-status").textContent,
    "matrix-copied",
  );
  expand.click();
  assert.equal(preview.textContent, text);
  assert.equal(find(app.win, ".zest-matrix-comment p").textContent, comment);
  assert.equal(expand.getAttribute("aria-expanded"), "true");
  expand.click();
  assert.equal(preview.textContent.length, 651);
});

test("textless image marks copy their locator; open false gives user feedback and reenables action", async () => {
  const sample = row(1, { text: "", comment: "", type: "image" });
  const app = setup({ rows: [sample] });
  app.openMatrix(app.host);
  await settle();
  assert.ok(find(app.win, ".zest-matrix-no-text"));
  find(app.win, ".zest-matrix-copy").click();
  assert.equal(app.copies[0], sample.sourceURL);
  app.navigate(false);
  const open = find(app.win, ".zest-matrix-open");
  open.click();
  assert.equal(open.disabled, true);
  open.click();
  assert.equal(app.navigations.length, 1);
  await settle();
  assert.equal(open.disabled, false);
  assert.equal(app.navigations[0].attachment, sample.attachment);
  assert.equal(app.navigations[0].location.annotationID, sample.key);
  assert.equal(
    find(app.win, ".zest-matrix-status").textContent,
    "matrix-open-failed",
  );
});

test("annotation HTML and unsafe colour values are inert text, not injected DOM or style", async () => {
  const text = '<img src=x onerror="alert(1)"><script>evil()</script>';
  const app = setup({
    rows: [
      row(1, {
        text,
        itemTitle: text,
        comment: text,
        color: "red; background:url(evil)",
        tags: [text],
      }),
    ],
  });
  app.openMatrix(app.host);
  await settle();
  assert.equal(find(app.win, ".zest-matrix-text").textContent, text);
  assert.equal(find(app.win, ".zest-matrix-item-title").textContent, text);
  assert.equal(app.win.document.querySelectorAll("script").length, 0);
  assert.equal(app.win.document.querySelectorAll("img").length, 0);
  assert.equal(
    find(app.win, ".zest-matrix-type").style.getPropertyValue(
      "--annotation-color",
    ),
    "",
  );
  assert.equal(app.logs.length, 0);
});

test("keyboard shortcuts target only local search and export menu; advanced filters toggle", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const root = find(app.win, ".zest-matrix");
  const search = find(app.win, ".zest-matrix-search");
  search.value = "lung";
  const event = root.dispatch("keydown", { metaKey: true, key: "f" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(app.win.document.activeElement, search);
  assert.equal(search.selectionEnd, 4);
  const menu = find(app.win, ".zest-matrix-export");
  menu.open = true;
  root.dispatch("keydown", { key: "Escape" });
  assert.equal(menu.open, false);
  assert.equal(app.win.document.activeElement.tagName, "summary");
  const toggle = find(app.win, ".zest-matrix-filter-toggle");
  const filters = find(app.win, ".zest-matrix-filters");
  assert.equal(filters.hidden, true);
  toggle.click();
  assert.equal(filters.hidden, false);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
});

test("session presets apply to the current scope without dropping a missing tag or reusing a query", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const get = (key) => find(app.win, ".zest-matrix-" + key);
  get("filter-toggle").click();
  change(app.win, ".zest-matrix-tag", "Methods");
  get("search").value = "annotation 1";
  get("search").dispatch("input");
  get("preset-save").click();
  get("preset-name").value = "First review";
  get("preset-confirm").click();
  get("reset").click();
  app.host.selectedItems = [{ rows: [row(2)] }];
  change(app.win, ".zest-matrix-scope", "selected");
  await settle();
  get("preset-apply").click();
  assert.equal(get("scope").value, "selected");
  assert.equal(get("search").value, "");
  assert.equal(get("tag").value, "Methods");
  assert.equal(rendered(app.win).length, 0);
  assert.equal(get("copy-md").disabled, true);
  get("reset").click();
  assert.equal(rendered(app.win).length, 1);
  app.closeMatrix();
});

test("folded filters are individually removable and a new scope announces dropped choices", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  change(app.win, ".zest-matrix-type", "highlight");
  change(app.win, ".zest-matrix-tag", "Methods");
  const chip = find(app.win, ".zest-matrix-remove-filter");
  assert.match(chip.getAttribute("aria-label"), /matrix-type-highlight/);
  chip.click();
  assert.equal(find(app.win, ".zest-matrix-type").value, "");
  assert.equal(find(app.win, ".zest-matrix-tag").value, "Methods");
  assert.equal(rendered(app.win).length, 1);
  app.host.selectedItems = [{ rows: [row(2)] }];
  change(app.win, ".zest-matrix-scope", "selected");
  await settle();
  assert.equal(find(app.win, ".zest-matrix-tag").value, "");
  assert.match(find(app.win, ".zest-matrix-status").textContent, /Methods/);
  assert.equal(find(app.win, ".zest-matrix-applied").hidden, true);
  app.closeMatrix();
});

test("folded matrix filters count comments-only and clear the count on reset", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const toggle = find(app.win, ".zest-matrix-filter-toggle");
  const filters = find(app.win, ".zest-matrix-filters");
  const comments = find(app.win, ".zest-matrix-comments");
  toggle.click();
  comments.checked = true;
  comments.dispatch("change");
  toggle.click();
  assert.equal(filters.hidden, true);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(rendered(app.win).length, 1);
  assert.equal(toggle.querySelector("span").textContent, "matrix-filters · 1");
  find(app.win, ".zest-matrix-reset").click();
  assert.equal(comments.checked, false);
  assert.equal(filters.hidden, true);
  assert.equal(rendered(app.win).length, 2);
  assert.equal(toggle.querySelector("span").textContent, "matrix-filters");
  app.closeMatrix();
});

test("closing cancels debounce timers and captured callbacks cannot repaint", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  search.value = "test";
  search.dispatch("input");
  const late = [...app.win.timers.values()][0].fn;
  app.closeMatrix();
  assert.equal(app.win.timers.size, 0);
  const writes = app.win.document.writes;
  late();
  assert.equal(app.win.document.writes, writes);
});

test("item and tag shortcuts restore focus to results; reset returns focus to search", async () => {
  const app = setup({ rows: [row(1), row(2), row(3)] });
  app.openMatrix(app.host);
  await settle();
  const title = find(app.win, ".zest-matrix-item-title");
  title.focus();
  title.click();
  assert.equal(rendered(app.win).length, 1);
  assert.equal(find(app.win, ".zest-matrix-item").value, "1/ITEM1");
  assert.equal(
    app.win.document.activeElement,
    find(app.win, ".zest-matrix-list"),
  );
  find(app.win, ".zest-matrix-reset").click();
  assert.equal(rendered(app.win).length, 3);
  assert.equal(
    app.win.document.activeElement,
    find(app.win, ".zest-matrix-search"),
  );
  const tag = find(app.win, ".zest-matrix-tag-chip");
  tag.focus();
  tag.click();
  assert.equal(rendered(app.win).length, 2);
  assert.equal(find(app.win, ".zest-matrix-tag").tagName, "select");
  assert.equal(find(app.win, ".zest-matrix-tag").value, "Methods");
  assert.equal(
    app.win.document.activeElement,
    find(app.win, ".zest-matrix-list"),
  );
  assert.equal(app.loads.length, 1);
  assert.doesNotMatch(
    find(app.win, "style").textContent,
    /\.zest-matrix-tag\s*\{/,
  );
});

test("late navigation success or failure cannot overwrite a newer reload error", async () => {
  for (const result of [true, false]) {
    const app = setup();
    app.openMatrix(app.host);
    await settle();
    let finish;
    app.navigate(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    find(app.win, ".zest-matrix-open").click();
    app.host.closed = true;
    find(app.win, ".zest-matrix-refresh").click();
    await settle();
    assert.equal(
      find(app.win, ".zest-matrix-status").textContent,
      "matrix-load-failed",
    );
    assert.equal(
      rendered(app.win).length,
      0,
      "a failed source must not show the previous snapshot",
    );
    assert.equal(
      find(app.win, ".zest-matrix-empty h2").textContent,
      "matrix-unavailable",
    );
    assert.equal(find(app.win, ".zest-matrix-count").textContent, "");
    finish(result);
    await settle();
    assert.equal(
      find(app.win, ".zest-matrix-status").textContent,
      "matrix-load-failed",
    );
  }
});

test("late export feedback cannot replace a newer copy confirmation", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  let finish;
  app.picker(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  find(app.win, ".zest-matrix-export-md").click();
  find(app.win, ".zest-matrix-copy").click();
  finish("/virtual/late-export.md");
  await settle();
  assert.equal(app.writes.length, 1);
  assert.equal(
    find(app.win, ".zest-matrix-status").textContent,
    "matrix-copied",
  );
});

test("copy Markdown includes all 2501 results, not the current page, without I/O or recollection", async () => {
  const rows = Array.from({ length: 2501 }, (_, i) => row(i + 1));
  const original = JSON.stringify(rows);
  const app = setup({ rows });
  const mutations = [];
  const unexpectedWrite = (...args) => {
    mutations.push(args);
    throw new Error("Copy must not write the library");
  };
  app.zotero.DB = { executeTransaction: unexpectedWrite };
  app.zotero.Item = unexpectedWrite;
  for (const sample of rows) {
    sample.annotation.saveTx = unexpectedWrite;
    sample.attachment.saveTx = unexpectedWrite;
  }
  app.openMatrix(app.host);
  await settle();
  find(app.win, ".zest-matrix-next").click();
  assert.equal(rendered(app.win).length, 100);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 101"));
  const menu = find(app.win, ".zest-matrix-export");
  const copy = find(app.win, ".zest-matrix-copy-md");
  assert.equal(find(app.win, ".zest-matrix-export-menu button"), copy);
  menu.open = true;
  copy.click();
  assert.equal(app.copies.length, 1);
  assert.equal((app.copies[0].match(/^## Paper /gm) || []).length, 2501);
  assert.ok(app.copies[0].includes("> Unique annotation 1  \n"));
  assert.ok(app.copies[0].includes("> Unique annotation 2501  \n"));
  assert.ok(app.copies[0].includes(rows.at(-1).sourceURL));
  assert.equal(
    find(app.win, ".zest-matrix-status").textContent,
    'matrix-copied-md {"count":2501}',
  );
  assert.equal(copy.disabled, false);
  assert.equal(menu.open, false);
  assert.equal(app.loads.length, 1);
  assert.equal(app.pickers.length, 0);
  assert.equal(app.writes.length, 0);
  assert.equal(app.navigations.length, 0);
  assert.equal(mutations.length, 0);
  assert.equal(JSON.stringify(rows), original);
  assert.equal(rendered(app.win).length, 100);
});

test("copy Markdown combines selected scope and all filters with the latest unpainted query", async () => {
  const common = {
    itemID: 1,
    itemIdentity: "1/ITEM1",
    itemTitle: "Selected paper",
    text: "Lung cancer evidence",
    comment: "Important",
    tags: ["Methods"],
  };
  const rows = [
    row(1, common),
    row(2, { ...common, text: "Lung cancer second result" }),
    row(3, { ...common, color: "#ff6666" }),
    row(4, { ...common, tags: ["Results"] }),
    row(5, { ...common, type: "underline" }),
    row(6, { ...common, comment: " " }),
    row(7, { ...common, itemIdentity: "2/ITEM1", itemID: 7 }),
    row(8, { ...common, text: "Lung cancer excluded" }),
    row(9, { ...common, text: "Lung cancer outside selection" }),
  ];
  const app = setup({ rows });
  app.host.selectedItems = [{ rows: rows.slice(0, -1) }];
  app.openMatrix(app.host);
  await settle();
  change(app.win, ".zest-matrix-scope", "selected");
  await settle();
  change(app.win, ".zest-matrix-item", "1/ITEM1");
  change(app.win, ".zest-matrix-color", "#ffd400");
  change(app.win, ".zest-matrix-tag", "Methods");
  change(app.win, ".zest-matrix-type", "highlight");
  const comments = find(app.win, ".zest-matrix-comments");
  comments.checked = true;
  comments.dispatch("change");
  assert.equal(rendered(app.win).length, 3);
  const search = find(app.win, ".zest-matrix-search");
  search.value = '"lung cancer" -excluded';
  search.dispatch("input");
  assert.equal(app.win.timers.size, 1);
  find(app.win, ".zest-matrix-copy-md").click();
  assert.equal(app.copies.length, 1);
  for (const sample of rows.slice(0, 2))
    assert.ok(app.copies[0].includes(sample.sourceURL));
  for (const sample of rows.slice(2))
    assert.ok(!app.copies[0].includes(sample.sourceURL));
  assert.equal(
    find(app.win, ".zest-matrix-status").textContent,
    'matrix-copied-md {"count":2}',
  );
  assert.equal(app.loads.length, 2);
  assert.equal(app.loads[1].items, app.host.selectedItems);
  assert.equal(app.pickers.length, 0);
  assert.equal(app.writes.length, 0);
});

test("copy Markdown and file export preserve identical full content, escaping, grouping and provenance", async () => {
  const text = `Long ${"x".repeat(1000)}\n[raw](javascript:evil)\n<img src=x>`;
  const comment = `**Comment** ${"y".repeat(800)}\nsecond & final`;
  const title = "# Same <title>";
  const first = row(1, { itemTitle: title, text, comment, page: "iv" });
  const second = row(2, {
    itemTitle: title,
    itemIdentity: "2/ITEM1",
    text: "",
    comment: "",
    type: "image",
    sourceURL:
      "zotero://open-pdf/groups/123/items/ATT00002?annotation=ANN00002",
  });
  const app = setup({ rows: [first, second] });
  app.openMatrix(app.host);
  await settle();
  assert.equal(find(app.win, ".zest-matrix-text").textContent.length, 651);
  find(app.win, ".zest-matrix-copy-md").click();
  assert.equal(app.copies.length, 1);
  assert.equal(app.pickers.length, 0);
  assert.equal(app.writes.length, 0);
  const markdown = app.copies[0];
  assert.equal((markdown.match(/^## /gm) || []).length, 2);
  assert.ok(markdown.includes("x".repeat(1000)));
  assert.ok(markdown.includes("y".repeat(800)));
  assert.ok(markdown.includes("\\[raw\\]\\(javascript:evil\\)"));
  assert.ok(markdown.includes("&lt;img src=x&gt;"));
  assert.ok(markdown.includes("\\*\\*Comment\\*\\*"));
  assert.ok(markdown.includes("> second &amp; final"));
  assert.ok(markdown.includes("matrix\\-col\\-page iv"));
  assert.ok(markdown.includes("matrix\\-comment:"));
  assert.ok(markdown.includes("matrix\\-col\\-tags:"));
  assert.ok(markdown.includes(first.sourceURL));
  assert.ok(markdown.includes(second.sourceURL));
  assert.ok(markdown.includes("PDF 2 · matrix\\-col\\-page 2 · image"));
  assert.ok(!markdown.includes("<img"));
  find(app.win, ".zest-matrix-export-md").click();
  await settle();
  assert.equal(app.writes.length, 1);
  assert.equal(app.writes[0].text, markdown);
  assert.equal(app.loads.length, 1);
});

test("copy Markdown is disabled while loading, empty or saving and recovers after cancellation", async () => {
  const app = setup({ manualLoads: true });
  app.openMatrix(app.host);
  const copy = find(app.win, ".zest-matrix-copy-md");
  assert.equal(copy.disabled, true);
  copy.click();
  app.loads[0].resolve([]);
  await settle();
  assert.equal(copy.disabled, true);
  copy.click();
  find(app.win, ".zest-matrix-refresh").click();
  assert.equal(copy.disabled, true);
  app.loads[1].resolve([row(1), row(2)]);
  await settle();
  assert.equal(copy.disabled, false);
  let finishPicker;
  app.picker(
    new Promise((resolve) => {
      finishPicker = resolve;
    }),
  );
  find(app.win, ".zest-matrix-export-md").click();
  assert.equal(copy.disabled, true);
  copy.click();
  assert.equal(app.copies.length, 0);
  finishPicker(false);
  await settle();
  assert.equal(copy.disabled, false);
  copy.click();
  assert.equal(app.copies.length, 1);
  assert.equal(app.pickers.length, 1);
  assert.equal(app.writes.length, 0);
});

test("an unpainted zero-match query never copies stale results", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  search.value = "definitely missing";
  search.dispatch("input");
  find(app.win, ".zest-matrix-copy-md").click();
  assert.equal(app.copies.length, 0);
  assert.doesNotMatch(
    find(app.win, ".zest-matrix-status").textContent,
    /copied/,
  );
  app.win.flushTimers();
  assert.equal(find(app.win, ".zest-matrix-copy-md").disabled, true);
  assert.equal(app.pickers.length, 0);
  assert.equal(app.loads.length, 1);
});

test("copy Markdown reports unavailable or throwing clipboard and allows a successful retry", async () => {
  for (const unavailable of [
    undefined,
    null,
    () => {
      throw new Error("clipboard busy");
    },
  ]) {
    const app = setup();
    app.openMatrix(app.host);
    await settle();
    const internal = app.zotero.Utilities.Internal;
    const workingCopy = internal.copyTextToClipboard;
    internal.copyTextToClipboard = unavailable;
    const copy = find(app.win, ".zest-matrix-copy-md");
    copy.click();
    assert.equal(
      find(app.win, ".zest-matrix-status").textContent,
      "matrix-copy-failed",
    );
    assert.equal(copy.disabled, false);
    assert.equal(app.copies.length, 0);
    internal.copyTextToClipboard = workingCopy;
    copy.click();
    assert.equal(app.copies.length, 1);
    assert.equal(
      find(app.win, ".zest-matrix-status").textContent,
      'matrix-copied-md {"count":2}',
    );
    assert.equal(app.pickers.length, 0);
    assert.equal(app.writes.length, 0);
    assert.equal(app.loads.length, 1);
  }
});

test("copy Markdown keeps each window's filters and feedback isolated", async () => {
  const first = windowFixture();
  const second = windowFixture();
  const app = setup({ windows: [first, second] });
  const other = app.newHost([row(900), row(901)]);
  app.openMatrix(app.host);
  app.openMatrix(other);
  await settle();
  const search = find(first, ".zest-matrix-search");
  search.value = '"annotation 1"';
  search.dispatch("input");
  find(first, ".zest-matrix-copy-md").click();
  assert.equal(find(second, ".zest-matrix-status").textContent, "");
  assert.equal(find(second, ".zest-matrix-search").value, "");
  const firstStatus = find(first, ".zest-matrix-status").textContent;
  find(second, ".zest-matrix-copy-md").click();
  assert.equal(app.copies.length, 2);
  assert.ok(app.copies[0].includes("Unique annotation 1"));
  assert.ok(!app.copies[0].includes("Unique annotation 2"));
  assert.ok(app.copies[1].includes("Unique annotation 900"));
  assert.ok(app.copies[1].includes("Unique annotation 901"));
  assert.equal(find(first, ".zest-matrix-status").textContent, firstStatus);
  assert.equal(
    find(second, ".zest-matrix-status").textContent,
    'matrix-copied-md {"count":2}',
  );
  first.close();
  find(second, ".zest-matrix-copy-md").click();
  assert.equal(app.copies[2], app.copies[1]);
  assert.equal(app.loads.length, 2);
  assert.equal(app.pickers.length, 0);
  assert.equal(app.writes.length, 0);
});

test("embedded matrices isolate the current reader source from the background library", async () => {
  const app = setup();
  const frame = windowFixture();
  const readerItems = [{ rows: [row(800), row(801)] }];
  const requested = [];
  const readerHost = {
    closed: false,
    get ZoteroPane() {
      throw new Error("Reader source must not inspect the hidden library");
    },
  };
  const mount = app.mountMatrix(frame, readerHost, {
    getItems(scope) {
      requested.push(scope);
      return readerItems;
    },
    selectedLabel: "matrix-scope-current",
  });
  await settle();
  assert.deepEqual(requested, ["selected"]);
  assert.equal(app.loads[0].items, readerItems);
  assert.equal(rendered(frame).length, 2);
  assert.equal(find(frame, ".zest-matrix-scope").disabled, true);
  assert.equal(
    find(frame, ".zest-matrix-scope option").textContent,
    "matrix-scope-current",
  );
  assert.equal(app.logs.length, 0);
  mount.dispose();
  assert.equal(frame.closed, false);
  assert.equal(frame.listeners.get("unload").size, 0);
});

test("matrices page 100 rows while export and totals stay full-snapshot", async () => {
  const rows = Array.from({ length: 151 }, (_, i) => row(i + 1));
  const app = setup({ rows });
  const frame = windowFixture();
  app.mountMatrix(frame, app.host, {
    getItems: () => [{ rows }],
  });
  await settle();
  assert.equal(rendered(frame).length, 100);
  assert.ok(
    find(frame, ".zest-matrix-count").textContent.includes('"total":151'),
  );
  find(frame, ".zest-matrix-next").click();
  assert.equal(rendered(frame).length, 51);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 101"));
  find(frame, ".zest-matrix-copy-md").click();
  assert.equal((app.copies[0].match(/^## Paper /gm) || []).length, 151);
});

test("mounting refuses the owner document or an unloaded or unrelated iframe", () => {
  const app = setup();
  const owner = windowFixture();
  const source = { getItems: () => [] };
  for (const [win, host] of [
    [owner, owner],
    [windowFixture({ url: "about:blank" }), owner],
    [windowFixture({ body: false }), owner],
    [windowFixture({ url: "chrome://zotero/content/zoteroPane.xhtml" }), owner],
  ]) {
    assert.throws(() => app.mountMatrix(win, host, source), /panel iframe/);
    assert.equal(win.document.querySelector(".zest-matrix"), null);
  }
  assert.equal(app.loads.length, 0);
});

test("embedded scope choices are explicit and never fall through to a library source", async () => {
  const app = setup();
  const frame = windowFixture();
  const selected = [{ rows: [row(1)] }];
  const view = [{ rows: [row(2), row(3)] }];
  app.mountMatrix(frame, app.host, {
    allowViewScope: true,
    getItems: (scope) => (scope === "view" ? view : selected),
  });
  await settle();
  assert.equal(find(frame, ".zest-matrix-scope").value, "selected");
  assert.equal(find(frame, ".zest-matrix-scope").children.length, 2);
  assert.equal(app.loads[0].items, selected);
  app.notify("modify", "item", [1]);
  change(frame, ".zest-matrix-scope", "view");
  await settle();
  assert.equal(
    app.loads.length,
    2,
    "scope change absorbs a queued notifier refresh",
  );
  assert.equal(app.loads[1].items, view);
  assert.equal(rendered(frame).length, 2);
});

test("library view refresh restores empty filters and removes stale choices without a selection change", async () => {
  const app = setup({ rows: [] });
  const frame = windowFixture();
  const selected = app.host.selectedItems;
  const mount = app.mountMatrix(frame, app.host, {
    allowViewScope: true,
    getItems: (scope) =>
      scope === "view" ? app.host.viewItems : app.host.selectedItems,
  });
  await settle();
  change(frame, ".zest-matrix-scope", "view");
  await settle();
  assert.equal(rendered(frame).length, 0);
  assert.equal(find(frame, ".zest-matrix-tag").disabled, true);
  const before = app.loads.length;

  app.host.viewItems = [{ rows: [row(1), row(2)] }];
  app.host.refreshView();
  app.host.refreshView();
  assert.equal(app.loads.length, before, "view events queue one refresh");
  frame.flushTimers();
  await settle();
  assert.equal(app.loads.length, before + 1);
  assert.equal(app.host.selectedItems, selected);
  assert.equal(rendered(frame).length, 2);
  for (const key of ["item", "type", "color", "tag"])
    assert.equal(find(frame, `.zest-matrix-${key}`).disabled, false, key);
  change(frame, ".zest-matrix-tag", "Methods");
  assert.equal(rendered(frame).length, 1);

  app.host.viewItems = [{ rows: [row(2)] }];
  app.host.refreshView();
  frame.flushTimers();
  await settle();
  assert.equal(find(frame, ".zest-matrix-tag").value, "");
  assert.equal(find(frame, ".zest-matrix-tag").children.length, 2);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 2"));
  assert.equal(app.host.selectedItems, selected);

  app.host.viewItems = [];
  app.host.refreshView();
  frame.flushTimers();
  await settle();
  assert.equal(rendered(frame).length, 0);
  assert.equal(find(frame, ".zest-matrix-tag").disabled, true);
  mount.dispose();
});

test("hidden view refreshes do no source reads or painting and coalesce on resume", async () => {
  const app = setup();
  const frame = windowFixture();
  let reads = 0;
  const mount = app.mountMatrix(frame, app.host, {
    allowViewScope: true,
    getItems(scope) {
      reads++;
      return scope === "view" ? app.host.viewItems : app.host.selectedItems;
    },
  });
  await settle();
  change(frame, ".zest-matrix-scope", "view");
  await settle();
  const before = reads;
  mount.setActive(false);
  const writes = frame.document.writes;
  app.host.viewItems = [{ rows: [row(99)] }];
  app.host.refreshView();
  app.host.refreshView();
  frame.flushTimers();
  await settle();
  assert.equal(reads, before);
  assert.equal(frame.document.writes, writes);
  mount.setActive(true);
  await settle();
  assert.equal(reads, before + 1);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 99"));
  const late = [...app.host.viewListeners][0];
  mount.dispose();
  assert.equal(app.host.viewListeners.size, 0);
  assert.equal(app.observers.size, 0);
  late();
  app.host.refreshView();
  frame.flushTimers();
  await settle();
  assert.equal(reads, before + 1);
});

test("library view refresh leaves selected and reader sources unchanged", async () => {
  const app = setup();
  const selected = windowFixture();
  const reader = windowFixture();
  const selectedMount = app.mountMatrix(selected, app.host, {
    allowViewScope: true,
    getItems: () => app.host.selectedItems,
  });
  const readerMount = app.mountMatrix(reader, app.host, {
    allowViewScope: false,
    getItems: () => [{ rows: [row(99)] }],
  });
  await settle();
  assert.equal(app.host.viewListeners.size, 1, "reader does not subscribe");
  const loads = app.loads.length;
  app.host.viewItems = [];
  app.host.refreshView();
  selected.flushTimers();
  reader.flushTimers();
  await settle();
  assert.equal(app.loads.length, loads);
  assert.equal(rendered(selected).length, 1);
  assert.ok(rendered(reader)[0].textContent.includes("Unique annotation 99"));
  selectedMount.dispose();
  readerMount.dispose();
});

test("standalone matrices watch view and annotation changes once and fully detach on close", async () => {
  const app = setup({ rows: [] });
  app.openMatrix(app.host);
  await settle();
  app.openMatrix(app.host);
  await settle();
  assert.equal(app.host.viewListeners.size, 1);
  assert.equal(app.observers.size, 1);
  const late = [...app.host.viewListeners][0];
  app.host.viewItems = [{ rows: [row(1)] }];
  app.host.refreshView();
  app.win.flushTimers();
  await settle();
  assert.equal(rendered(app.win).length, 1);
  app.host.viewItems = [{ rows: [row(1), row(2)] }];
  app.notify("add", "item", [2]);
  app.win.flushTimers();
  await settle();
  assert.equal(rendered(app.win).length, 2);

  const loads = app.loads.length;
  app.host.refreshView();
  app.closeMatrix();
  assert.equal(app.host.viewListeners.size, 0);
  assert.equal(app.observers.size, 0);
  late();
  app.win.flushTimers();
  await settle();
  assert.equal(app.loads.length, loads, "closing cancels the queued scan");
});

test("hidden standalone matrices defer collection and coalesce view and item changes on restore", async () => {
  const app = setup();
  app.win.document.hidden = true;
  app.openMatrix(app.host);
  await settle();
  assert.equal(app.loads.length, 0, "opening hidden does not scan");
  assert.equal(app.win.document.listeners.get("visibilitychange").size, 1);
  const initialWrites = app.win.document.writes;
  app.host.viewItems = [{ rows: [row(99)] }];
  app.host.refreshView();
  app.notify("add", "item", [99]);
  app.win.flushTimers();
  await settle();
  assert.equal(app.loads.length, 0);
  assert.equal(app.win.document.writes, initialWrites);

  app.win.document.hidden = false;
  app.win.document.dispatch("visibilitychange");
  await settle();
  assert.equal(app.loads.length, 1);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 99"));
  app.openMatrix(app.host);
  await settle();
  assert.equal(app.win.document.listeners.get("visibilitychange").size, 1);
  app.win.document.hidden = true;
  app.win.document.dispatch("visibilitychange");
  const hiddenWrites = app.win.document.writes;
  const loads = app.loads.length;
  app.host.viewItems = [];
  app.host.refreshView();
  app.notify("delete", "item", [99]);
  app.host.refreshView();
  app.win.flushTimers();
  await settle();
  assert.equal(app.loads.length, loads);
  assert.equal(app.win.document.writes, hiddenWrites);
  app.win.document.hidden = false;
  app.win.document.dispatch("visibilitychange");
  await settle();
  assert.equal(app.loads.length, loads + 1);
  assert.equal(rendered(app.win).length, 0);
  app.win.document.hidden = true;
  app.win.document.dispatch("visibilitychange");
  app.win.document.hidden = false;
  app.win.document.dispatch("visibilitychange");
  await settle();
  assert.equal(app.loads.length, loads + 1, "unchanged snapshots are reused");

  app.closeMatrix();
});

test("hiding standalone cancels in-flight collection and pending search until restore", async () => {
  const app = setup({ manualLoads: true });
  app.openMatrix(app.host);
  const initial = app.loads[0];
  app.win.document.hidden = true;
  app.win.document.dispatch("visibilitychange");
  const writes = app.win.document.writes;
  assert.equal(initial.cancelled(), true);
  initial.resolve([row(99)]);
  await settle();
  assert.equal(app.win.document.writes, writes);
  app.win.document.hidden = false;
  app.win.document.dispatch("visibilitychange");
  assert.equal(app.loads.length, 2);
  app.loads[1].resolve([row(1), row(2)]);
  await settle();
  assert.equal(rendered(app.win).length, 2);

  const search = find(app.win, ".zest-matrix-search");
  search.value = "Unique annotation 2";
  search.dispatch("input");
  app.win.document.hidden = true;
  app.win.document.dispatch("visibilitychange");
  const hiddenWrites = app.win.document.writes;
  app.win.flushTimers();
  assert.equal(app.win.document.writes, hiddenWrites);
  app.win.document.hidden = false;
  app.win.document.dispatch("visibilitychange");
  await settle();
  assert.equal(app.loads.length, 2, "pending filters repaint without scanning");
  assert.equal(rendered(app.win).length, 1);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 2"));
  app.closeMatrix();
});

test("a library refresh during collection discards stale results and scans the latest view", async () => {
  const app = setup({ manualLoads: true });
  app.openMatrix(app.host);
  app.host.viewItems = [{ rows: [row(99)] }];
  app.host.refreshView();
  assert.equal(
    app.loads[0].cancelled(),
    true,
    "obsolete walk stops at its next checkpoint",
  );
  app.loads[0].resolve([row(1), row(2)]);
  await settle();
  assert.equal(app.loads.length, 2);
  assert.equal(app.loads[1].items, app.host.viewItems);
  assert.equal(rendered(app.win).length, 0);
  app.loads[1].resolve([row(99)]);
  await settle();
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 99"));
  app.closeMatrix();
});

test("changing a standalone source detaches view listeners and tolerates unavailable view APIs", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  assert.equal(app.host.viewListeners.size, 1);
  app.closeMatrix();
  app.openMatrix(app.host, { getItems: () => [{ rows: [row(99)] }] });
  await settle();
  assert.equal(app.host.viewListeners.size, 0);
  assert.equal(app.observers.size, 1);
  app.closeMatrix();
  delete app.host.ZoteroPane.itemsView.onRefresh;
  app.openMatrix(app.host);
  await settle();
  assert.equal(rendered(app.win).length, 2);
  assert.equal(app.observers.size, 1);
  assert.equal(app.logs.length, 0);
  app.closeMatrix();
});

test("hiding cancels an embedded scan; inactive refresh coalesces into one resume scan", async () => {
  const app = setup({ manualLoads: true });
  const frame = windowFixture();
  const source = { getItems: () => app.host.selectedItems };
  const mount = app.mountMatrix(frame, app.host, source);
  const original = app.loads[0];
  mount.setActive(false);
  const writes = frame.document.writes;
  assert.equal(original.cancelled(), true);
  mount.refresh();
  mount.refresh();
  original.resolve([row(700)]);
  await settle();
  assert.equal(app.loads.length, 1);
  assert.equal(frame.document.writes, writes);
  mount.setActive(true);
  assert.equal(app.loads.length, 2);
  app.loads[1].resolve([row(701)]);
  await settle();
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 701"));
  mount.setActive(false);
  mount.setActive(true);
  assert.equal(
    app.loads.length,
    2,
    "a settled, unchanged snapshot needs no scan",
  );
  mount.dispose();
  mount.refresh();
  mount.setActive(false);
  mount.setActive(true);
  assert.equal(app.loads.length, 2);
  assert.equal(frame.closed, false);
});

test("matrix notifier dirties active snapshots, coalesces hidden events, and unregisters", async () => {
  const app = setup();
  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => app.host.selectedItems,
  });
  await settle();
  assert.equal(app.observers.size, 1);
  app.host.selectedItems = [{ rows: [row(99)] }];
  app.notify("add", "item", [1]);
  app.notify("modify", "item-tag", ["1-7"]);
  app.notify("delete", "item", [1]);
  assert.equal(app.loads.length, 1, "events wait for one merged refresh turn");
  frame.flushTimers();
  await settle();
  assert.equal(app.loads.length, 2);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 99"));

  mount.setActive(false);
  app.notify("modify", "item", [999999]);
  app.notify("delete", "item-tag", ["1-7"]);
  app.notify("add", "item", [1]);
  frame.flushTimers();
  assert.equal(app.loads.length, 2, "hidden events only set dirty");
  mount.setActive(true);
  assert.equal(app.loads.length, 3);
  await settle();

  mount.dispose();
  assert.equal(app.observers.size, 0);
  app.notify("modify", "item", [1]);
  frame.flushTimers();
  assert.equal(
    app.loads.length,
    3,
    "late notifications cannot revive a disposed mount",
  );
});

test("unrelated item notifications do not reload or reset the embedded page", async () => {
  const rows = Array.from({ length: 175 }, (_, i) => row(i + 1));
  const app = setup({ rows });
  const frame = windowFixture();
  app.mountMatrix(frame, app.host, {
    getItems: () => [{ rows }],
  });
  await settle();
  find(frame, ".zest-matrix-next").click();
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 101"));
  app.items.set(999999, { id: 999999, parentItemID: 888888 });
  app.items.set(888888, { id: 888888, parentItemID: 777777 });
  app.items.set(777777, { id: 777777 });
  app.notify("modify", "item", [999999]);
  app.notify("modify", "item-tag", ["999999-7"]);
  frame.flushTimers();
  await settle();
  assert.equal(app.loads.length, 1);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 101"));
});

test("unknown active modifies conservatively invalidate when lookup is unavailable", async () => {
  for (const mode of ["missing", "throw", "empty"]) {
    const app = setup();
    const frame = windowFixture();
    app.mountMatrix(frame, app.host, {
      getItems: () => app.host.selectedItems,
    });
    await settle();
    if (mode === "missing") delete app.zotero.Items.get;
    else if (mode === "throw")
      app.zotero.Items.get = function () {
        throw new Error("lookup failed");
      };
    else app.zotero.Items.get = function () {};
    app.notify("modify", "item", [999999]);
    frame.flushTimers();
    await settle();
    assert.equal(app.loads.length, 2, mode);
  }

  const app = setup();
  const frame = windowFixture();
  app.mountMatrix(frame, app.host, {
    getItems: () => app.host.selectedItems,
  });
  await settle();
  const throwingParent = { id: 999999 };
  Object.defineProperty(throwingParent, "parentItemID", {
    get() {
      throw new Error("stale item");
    },
  });
  app.items.set(999999, throwingParent);
  app.notify("modify", "item", [999999]);
  frame.flushTimers();
  await settle();
  assert.equal(app.loads.length, 2, "throwing parent getter");

  const hiddenApp = setup();
  const hiddenFrame = windowFixture();
  const hiddenMount = hiddenApp.mountMatrix(hiddenFrame, hiddenApp.host, {
    getItems: () => hiddenApp.host.selectedItems,
  });
  await settle();
  hiddenMount.setActive(false);
  let getCalls = 0;
  hiddenApp.zotero.Items.get = function () {
    getCalls++;
    return undefined;
  };
  hiddenApp.notify("modify", "item", [999999]);
  assert.equal(getCalls, 0, "hidden notifications do not inspect items");
});

test("attachment sources do not request regular-item child lists", async () => {
  let childReads = 0;
  const attachment = {
    id: 2,
    isRegularItem: () => false,
    getAttachments() {
      childReads++;
      throw new Error("getAttachments is only valid for regular items");
    },
    rows: [row(1)],
  };
  const app = setup();
  const frame = windowFixture();
  app.mountMatrix(frame, app.host, { getItems: () => [attachment] });
  await settle();
  assert.equal(childReads, 0);
  assert.equal(rendered(frame).length, 1);
});

test("empty scoped attachments invalidate when an annotation is reparented into them", async () => {
  const paper = {
    id: 1,
    isRegularItem: () => true,
    getAttachments: (includeTrashed) => (includeTrashed ? [2] : []),
    rows: [],
  };
  const app = setup();
  const frame = windowFixture();
  app.mountMatrix(frame, app.host, {
    getItems: () => [paper],
  });
  await settle();
  paper.rows = [
    row(100, {
      annotation: { id: 100, parentItemID: 2 },
      attachment: { id: 2, parentItemID: 1 },
      itemID: 1,
    }),
  ];
  app.notify("modify", "item", [100, 2, 9]);
  frame.flushTimers();
  await settle();
  assert.equal(app.loads.length, 2);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 100"));
});

test("active unmatched annotation changes follow only two parent links", async () => {
  const paper = {
    id: 1,
    isRegularItem: () => true,
    getAttachments: () => [],
    rows: [],
  };
  const app = setup();
  const frame = windowFixture();
  app.mountMatrix(frame, app.host, {
    getItems: () => [paper],
  });
  await settle();
  app.items.set(100, { id: 100, parentItemID: 2 });
  app.items.set(2, { id: 2, parentItemID: 1 });
  paper.rows = [row(100)];
  app.notify("modify", "item", [100]);
  frame.flushTimers();
  await settle();
  assert.equal(app.loads.length, 2);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 100"));
});

test("a notifier during a scan keeps the stale result loading until the replacement settles", async () => {
  const app = setup({ manualLoads: true });
  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => app.host.selectedItems,
  });
  const initial = app.loads[0];
  initial.resolve([row(1)]);
  await settle();
  app.host.selectedItems = [{ rows: [row(2)] }];
  mount.refresh();
  const stale = app.loads[1];
  app.notify("modify", "item", [999999]);
  stale.resolve([row(1)]);
  await settle();
  assert.equal(app.loads.length, 3);
  assert.equal(rendered(frame).length, 0);
  assert.equal(find(frame, ".zest-matrix-copy-md").disabled, true);
  app.loads[2].resolve([row(2)]);
  await settle();
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 2"));
  assert.equal(find(frame, ".zest-matrix-copy-md").disabled, false);
});

test("hiding and resuming preserves matrix filters and page without recollection", async () => {
  const rows = Array.from({ length: 250 }, (_, i) => row(i + 1));
  const app = setup({ rows });
  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => [{ rows }],
  });
  await settle();
  const search = find(frame, ".zest-matrix-search");
  search.value = "annotation";
  search.dispatch("input");
  frame.flushTimers();
  find(frame, ".zest-matrix-next").click();
  const firstText = rendered(frame)[0].textContent;
  assert.ok(firstText.includes("Unique annotation 101"));
  mount.setActive(false);
  const writes = frame.document.writes;
  mount.setActive(true);
  assert.equal(frame.document.writes, writes);
  assert.equal(search.value, "annotation");
  assert.equal(rendered(frame)[0].textContent, firstText);
  assert.equal(app.loads.length, 1);
});

test("hidden search debounce is cancelled and its pending filter paints only on resume", async () => {
  const app = setup();
  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => app.host.viewItems,
  });
  await settle();
  const search = find(frame, ".zest-matrix-search");
  search.value = '"annotation 2"';
  search.dispatch("input");
  const late = [...frame.timers.values()][0].fn;
  mount.setActive(false);
  const writes = frame.document.writes;
  assert.equal(frame.timers.size, 0);
  late();
  assert.equal(frame.document.writes, writes);
  assert.equal(rendered(frame).length, 2);
  mount.setActive(true);
  assert.equal(rendered(frame).length, 1);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 2"));
  const resumedWrites = frame.document.writes;
  late();
  assert.equal(frame.document.writes, resumedWrites);
  assert.equal(app.loads.length, 1);
});

test("closing standalone matrices never closes embedded frames or the owner window", async () => {
  const standalone = windowFixture();
  const owner = windowFixture({
    url: "chrome://zotero/content/zoteroPane.xhtml",
  });
  const frame = windowFixture();
  frame.frameElement = {};
  const app = setup({ windows: [standalone, owner, frame] });
  owner.document.body.append(owner.document.createElement("div"));
  owner.document.body.children[0].className = "zest-matrix";
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => app.host.selectedItems,
  });
  app.openMatrix(app.host);
  await settle();
  app.closeMatrix();
  assert.equal(standalone.closed, true);
  assert.equal(owner.closed, false);
  assert.equal(frame.closed, false);
  mount.refresh();
  await settle();
  assert.equal(rendered(frame).length, 1);
  mount.dispose();
  assert.equal(owner.closed, false);
  assert.equal(frame.closed, false);
});

test("matrix sidebar instances and standalone filters remain independent with full Markdown export", async () => {
  const app = setup();
  const first = windowFixture();
  const second = windowFixture();
  const rows = Array.from({ length: 251 }, (_, i) => row(i + 1));
  const mount = app.mountMatrix(first, app.host, {
    getItems: () => [{ rows }],
  });
  app.mountMatrix(second, app.host, {
    getItems: () => [{ rows: [row(900)] }],
  });
  app.openMatrix(app.host);
  await settle();
  const search = find(first, ".zest-matrix-search");
  search.value = "annotation -251";
  search.dispatch("input");
  first.flushTimers();
  find(first, ".zest-matrix-next").click();
  find(first, ".zest-matrix-copy-md").click();
  const markdown = app.copies[0];
  assert.equal((markdown.match(/^## Paper /gm) || []).length, 250);
  assert.ok(markdown.includes(rows[0].sourceURL));
  assert.ok(markdown.includes(rows[249].sourceURL));
  assert.ok(!markdown.includes(rows[250].sourceURL));
  assert.equal(find(second, ".zest-matrix-search").value, "");
  assert.equal(find(app.win, ".zest-matrix-search").value, "");
  assert.equal(rendered(second).length, 1);
  assert.equal(rendered(app.win).length, 2);
  const writes = first.document.writes;
  mount.dispose();
  find(first, ".zest-matrix-next").click();
  assert.equal(first.document.writes, writes);
  assert.equal(second.closed, false);
  assert.equal(app.win.closed, false);
});

test("an explicit source stays frozen across refreshes", async () => {
  const app = setup();
  const frozen = [{ rows: [row(950)] }];
  const requested = [];
  const source = {
    getItems(scope) {
      requested.push(scope);
      return frozen;
    },
    selectedLabel: "matrix-scope-current",
  };
  app.openMatrix(app.host, source);
  await settle();
  app.host.selectedItems = [{ rows: [row(960)] }];
  find(app.win, ".zest-matrix-refresh").click();
  await settle();
  assert.equal(app.loads[1].items, frozen);
  assert.deepEqual(requested, ["selected", "selected"]);
  assert.ok(rendered(app.win)[0].textContent.includes("Unique annotation 950"));
  assert.equal(find(app.win, ".zest-matrix-scope").children.length, 1);
});

test("disposing an embedded matrix cancels late scans without closing or repainting the iframe", async () => {
  const app = setup({ manualLoads: true });
  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => app.host.selectedItems,
  });
  const pending = app.loads[0];
  mount.dispose();
  const writes = frame.document.writes;
  assert.equal(pending.cancelled(), true);
  pending.resolve([row(4)]);
  await settle();
  assert.equal(frame.document.writes, writes);
  assert.equal(frame.closed, false);
  assert.equal(frame.listeners.get("unload").size, 0);
  mount.refresh();
  assert.equal(app.loads.length, 1);
});

test("a cancelled file picker while hidden does not repaint and restores actions on the same page", async () => {
  const rows = Array.from({ length: 201 }, (_, i) => row(i + 1));
  const app = setup({ rows });
  const frame = windowFixture();
  const mount = app.mountMatrix(frame, app.host, {
    getItems: () => [{ rows }],
  });
  await settle();
  find(frame, ".zest-matrix-next").click();
  let finish;
  app.picker(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  find(frame, ".zest-matrix-export-md").click();
  assert.equal(find(frame, ".zest-matrix-copy-md").disabled, true);
  mount.setActive(false);
  const writes = frame.document.writes;
  finish(false);
  await settle();
  assert.equal(frame.document.writes, writes);
  mount.setActive(true);
  assert.equal(find(frame, ".zest-matrix-copy-md").disabled, false);
  assert.ok(rendered(frame)[0].textContent.includes("Unique annotation 101"));
  assert.equal(app.loads.length, 1);
  assert.equal(app.writes.length, 0);
});

test("empty annotation scopes disable unavailable filters and refresh restores choices", async () => {
  const app = setup({ rows: [] });
  app.openMatrix(app.host);
  await settle();
  const selectors = ["item", "type", "color", "tag", "sort"];
  const disabled = (expected) => {
    for (const key of selectors)
      assert.equal(
        find(app.win, `.zest-matrix-${key}`).disabled,
        expected,
        key,
      );
  };
  disabled(true);
  assert.equal(
    find(app.win, ".zest-matrix-empty h2").textContent,
    "matrix-empty",
  );
  assert.equal(
    find(app.win, ".zest-matrix-empty p").textContent,
    "matrix-empty-hint",
  );
  app.host.viewItems = [{ rows: [row(1), row(2)] }];
  find(app.win, ".zest-matrix-refresh").click();
  await settle();
  disabled(false);
  change(app.win, ".zest-matrix-tag", "Methods");
  assert.equal(rendered(app.win).length, 1);
  app.host.viewItems = [];
  find(app.win, ".zest-matrix-refresh").click();
  await settle();
  disabled(true);
  assert.equal(find(app.win, ".zest-matrix-tag").value, "");
  assert.equal(rendered(app.win).length, 0);
});

test("large paper and tag menus defer options while closed and still support direct filters", async () => {
  const app = setup({
    rows: Array.from({ length: 1200 }, (_, i) =>
      row(i + 1, { tags: ["Tag " + (i + 1)] }),
    ),
  });
  app.openMatrix(app.host);
  await settle();
  const item = find(app.win, ".zest-matrix-item");
  const tag = find(app.win, ".zest-matrix-tag");
  assert.ok(item.children.length < 10 && tag.children.length < 10);
  find(app.win, ".zest-matrix-tag-chip").click();
  assert.equal(rendered(app.win).length, 1);
  assert.equal(tag.value, "Tag 1");
  find(app.win, ".zest-matrix-filter-toggle").click();
  const search = find(app.win, ".zest-matrix-find-item");
  search.value = "Paper 1200";
  search.dispatch("input");
  assert.equal(item.children.length, 2);
  change(app.win, ".zest-matrix-item", "1/ITEM1200");
  assert.equal(rendered(app.win).length, 0);
  find(app.win, ".zest-matrix-reset").click();
  assert.equal(search.value, "");
  assert.equal(rendered(app.win).length, 100);
  assert.equal(app.loads.length, 1);
  app.closeMatrix();
});

test("a single available tag remains selectable when other annotations are untagged", async () => {
  const app = setup({ rows: [row(1), row(2, { tags: [] })] });
  app.openMatrix(app.host);
  await settle();
  const tag = find(app.win, ".zest-matrix-tag");
  assert.equal(tag.disabled, false);
  change(app.win, ".zest-matrix-tag", "Methods");
  assert.equal(rendered(app.win).length, 1);
  find(app.win, ".zest-matrix-reset").click();
  assert.equal(rendered(app.win).length, 2);
});

test("a zero-result search keeps existing filters and sorting usable", async () => {
  const app = setup();
  app.openMatrix(app.host);
  await settle();
  const search = find(app.win, ".zest-matrix-search");
  search.value = "does-not-exist";
  search.dispatch("input");
  app.win.flushTimers();
  assert.equal(rendered(app.win).length, 0);
  for (const key of ["item", "type", "color", "tag", "sort"])
    assert.equal(find(app.win, `.zest-matrix-${key}`).disabled, false, key);
  assert.equal(
    find(app.win, ".zest-matrix-empty p").textContent,
    "matrix-empty-filter-hint",
  );
  change(app.win, ".zest-matrix-tag", "Methods");
  find(app.win, ".zest-matrix-reset").click();
  assert.equal(rendered(app.win).length, 2);
});

test("empty reader and reader pop-out hints never offer an unavailable library scope", async () => {
  const app = setup({ rows: [] });
  const frame = windowFixture();
  const source = { allowViewScope: false, getItems: () => [] };
  const mount = app.mountMatrix(frame, app.host, source);
  app.openMatrix(app.host, source);
  await settle();
  for (const win of [frame, app.win]) {
    assert.equal(find(win, ".zest-matrix-scope").disabled, true);
    assert.equal(
      find(win, ".zest-matrix-empty p").textContent,
      "matrix-empty-current-hint",
    );
  }
  mount.dispose();
  app.closeMatrix();
});

const papersSetup = (rows, prefs = {}) => {
  const win = windowFixture();
  const app = setup({
    windows: [win],
    rows,
    prefs: { "matrix.layout": "papers", "matrix.colorNames": "{}", ...prefs },
  });
  app.host.focus = () => (app.focused = true);
  app.host.ZoteroPane.selectItem = async (id) => (app.selected = id);
  app.openMatrix(app.host);
  return { win, app };
};
const inPaper = (id, index, values) =>
  row(index, {
    itemIdentity: `1/ITEM${id}`,
    itemTitle: `Paper ${id}`,
    itemID: id,
    annotation: { id: index, libraryID: 1 },
    ...values,
  });
const tick = (node, on = true) => {
  const box = node.querySelector(".zest-matrix-pick-row");
  box.checked = on;
  box.dispatch("change");
};

test("papers stand side by side, one row each, with a column per colour in palette order", async () => {
  const { win } = papersSetup([
    inPaper(1, 1, { color: "#5fb236", remark: "Works in mice", use: "method" }),
    inPaper(1, 2, { color: "#ffd400" }),
    inPaper(2, 3, { color: "#5fb236" }),
  ]);
  await settle();
  const lines = win.document.querySelectorAll(".zest-synth-row");
  assert.equal(lines.length, 2);
  assert.deepEqual(
    Array.from(win.document.querySelectorAll(".zest-synth-name")).map(
      (node) => node.textContent,
    ),
    ["matrix-color-yellow", "matrix-color-green"],
  );
  assert.equal(
    lines[0].querySelector(".zest-synth-remark").textContent,
    "Works in mice",
  );
  assert.equal(
    lines[0].querySelector(".zest-synth-use").textContent,
    "notes-use-method",
  );
  assert.equal(lines[1].querySelectorAll(".zest-synth-mark").length, 1);
});

test("ticked passages carry their number in the export; without ticks everything goes out", async () => {
  const { win, app } = papersSetup([
    inPaper(1, 1),
    inPaper(2, 2),
    inPaper(1, 3),
  ]);
  await settle();
  const marks = () => win.document.querySelectorAll(".zest-synth-mark");
  const numbers = () =>
    Array.from(marks()).map(
      (node) => node.querySelector(".zest-synth-number").textContent,
    );
  assert.deepEqual(numbers(), ["", "", ""]);
  find(win, ".zest-matrix-copy-md").click();
  await settle();
  assert.match(app.copies[0], /annotation 1[\s\S]*annotation 2/);
  assert.match(app.copies[0], /annotation 3/);
  tick(marks()[2]);
  tick(marks()[1]);
  assert.equal(numbers().filter(Boolean).sort().join(), "1,2");
  find(win, ".zest-matrix-copy-md").click();
  await settle();
  assert.doesNotMatch(app.copies[1], /annotation 1\b/);
});

test("a colour named by the reader is kept, and an empty name gives the colour its own back", async () => {
  const prefs = { "matrix.layout": "papers", "matrix.colorNames": "{}" };
  const win = windowFixture();
  const app = setup({ windows: [win], prefs });
  app.openMatrix(app.host);
  await settle();
  const rename = (value) => {
    find(win, ".zest-synth-name").click();
    const input = find(win, ".zest-synth-rename");
    input.value = value;
    input.dispatch("blur");
  };
  rename("  Methods  used ");
  assert.equal(find(win, ".zest-synth-name").textContent, "Methods used");
  assert.deepEqual(JSON.parse(prefs["matrix.colorNames"]), {
    "#ffd400": "Methods used",
  });
  rename("");
  assert.equal(
    find(win, ".zest-synth-name").textContent,
    "matrix-color-yellow",
  );
  assert.equal(prefs["matrix.colorNames"], "{}");
});

test("a Zotero note is made only from ticked passages of one library", async () => {
  const { win, app } = papersSetup([
    inPaper(1, 1),
    inPaper(2, 2, { annotation: { id: 2, libraryID: 5 } }),
  ]);
  const made = [];
  app.zotero.EditorInstance = {
    async createNoteFromAnnotations(annotations) {
      made.push(Array.from(annotations, (item) => item.id));
      return {
        id: 77,
        libraryID: 1,
        addToCollection: (id) => filed.push(id),
        // Saving refreshes the library view before the note is reported.
        async saveTx() {
          app.host.refreshView();
          win.flushTimers();
          await settle();
        },
      };
    },
  };
  const filed = [];
  app.host.ZoteroPane.itemsView.collectionTreeRows = [
    { ref: { id: 9, libraryID: 1 }, isCollection: () => true },
  ];
  await settle();
  const button = find(win, ".zest-matrix-note");
  assert.equal(button.disabled, true);
  const marks = win.document.querySelectorAll(".zest-synth-mark");
  tick(marks[0]);
  tick(marks[1]);
  button.click();
  await settle();
  assert.deepEqual(made, []);
  assert.equal(
    find(win, ".zest-matrix-status").textContent,
    "synthesis-note-libraries",
  );
  tick(marks[1], false);
  button.click();
  await settle();
  await settle();
  await settle();
  assert.deepEqual(made, [[1]]);
  assert.equal(app.selected, 77);
  assert.deepEqual(filed, [9]);
  // The new note refreshes the list; the confirmation must outlive that.
  app.host.refreshView();
  win.flushTimers();
  await settle();
  assert.match(
    find(win, ".zest-matrix-status").textContent,
    /synthesis-note-made/,
  );
});

test("the use filter keeps only papers with that use", async () => {
  const { win } = papersSetup([
    inPaper(1, 1, { use: "method" }),
    inPaper(2, 2, { use: "background" }),
    inPaper(3, 3),
  ]);
  await settle();
  change(win, ".zest-matrix-use", "background");
  const titles = win.document.querySelectorAll(".zest-synth-title");
  assert.deepEqual(
    Array.from(titles).map((node) => node.textContent),
    ["Paper 2"],
  );
});

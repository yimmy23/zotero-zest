/**
 * Zest's interface in a real Zotero — run inside the DEV instance:
 *   scripts/dev-eval.sh -f scripts/ui-probe.js
 *
 * What the unit tests can't show: Zotero's own menus with our entries, the
 * mouse on a label in the list, who has the keyboard in the workbench, how its
 * pages stand in a narrow window, how much room a layout leaves the title, and
 * the colours of both themes. It makes and deletes its own papers, puts back
 * every preference and the columns, and never talks to the network.
 */
if (
  !String(PathUtils.profileDir).endsWith("/.scaffold/dev-profile") ||
  !String(Zotero.DataDirectory.dir).endsWith("/.scaffold/dev-data")
)
  throw Error("Isolated development profile and data directory required");
const out = { zotero: Zotero.version, ok: [], fail: [], notes: [] };
const win = Zotero.getMainWindow();
const doc = win.document;
const host = dev.library.activeHost(win);
const view = dev.library.itemsViewOf(host);
const errorsBefore = Zotero.getErrors(true).length;
const delay = (ms) => Zotero.Promise.delay(ms);
const check = (name, cond, note) => {
  (cond ? out.ok : out.fail).push(name);
  if (note) out.notes.push(`${name}: ${note}`);
};
/** Waits until something is so; the last answer when it isn't after a while. */
const until = async (condition, ms = 4000) => {
  for (let waited = 0; waited < ms; waited += 50) {
    const value = condition();
    if (value) return value;
    await delay(50);
  }
  return condition();
};
const visible = (node) => !!node?.getClientRects().length;
const prefKey = (name) => `extensions.zotero.zest.${name}`;
const saved = new Map();
const setPref = (name, value) => {
  if (!saved.has(name)) saved.set(name, Zotero.Prefs.get(prefKey(name), true));
  Zotero.Prefs.set(prefKey(name), value, true);
};

/** A string that has no words shows its own name. */
const nameless = (root) => {
  const found = new Set();
  const look = (text) => {
    if (/^zest-[a-z0-9-]+$|undefined|\[object|NaN/.test(text ?? ""))
      found.add(text);
  };
  const walk = root.ownerDocument.createTreeWalker(root, 4 /* text */);
  while (walk.nextNode())
    if (visible(walk.currentNode.parentElement))
      look(walk.currentNode.data.trim());
  for (const node of root.querySelectorAll(
    "[title], [aria-label], [placeholder], [label]",
  ))
    for (const name of ["title", "aria-label", "placeholder", "label"])
      look(node.getAttribute(name));
  return [...found];
};

const papers = [];
const paper = async (title, tags) => {
  const item = new Zotero.Item("journalArticle");
  item.libraryID = Zotero.Libraries.userLibraryID;
  item.setField("title", title);
  item.setField("date", "2024");
  item.setCreators([
    { creatorType: "author", firstName: "Ada", lastName: "Probe" },
  ]);
  for (const tag of tags) item.addTag(tag);
  await item.saveTx();
  papers.push(item);
  return item;
};
const LABEL = "zest-probe-label";
const columnsBefore = dev.viewGroups.captureView(host, "before the probe");
const size = [win.outerWidth, win.outerHeight];

try {
  setPref("textTags.match", "#");
  for (const name of [
    "textTags",
    "status",
    "rating",
    "reading",
    "authors",
    "pubtags",
    "if",
    "citations",
    "remark",
  ])
    setPref(`column.${name}.enable`, true);
  setPref("nestedTags.show", false);
  const labelled = await paper("Zest interface probe one", [`#${LABEL}`]);
  const other = await paper("Zest interface probe two", [`#${LABEL}`]);
  const plain = await paper("Zest interface probe three", ["#zest-probe-rest"]);
  for (const [index, item] of papers.entries())
    for (let page = 0; page <= index; page++)
      dev.readingStore.addSample(item.libraryID, item.key, "", page, 60, 9);
  const rowOf = (item) => {
    for (let i = 0; i < view.rowCount; i++)
      if (view.getRow(i).ref?.id === item.id) {
        view.ensureRowIsVisible(i);
        return doc.querySelector(`#${view.id}-row-${i}`);
      }
    return null;
  };
  await win.ZoteroPane.collectionsView.selectLibrary(labelled.libraryID);
  await until(() => rowOf(labelled));

  /* ---------- 1. a label in the list: select, filter, back ---------- */
  const keyOf = (name) => dev.registry.registeredDataKey(name);
  await until(() => keyOf("texttags"));
  const labelOf = (item) => rowOf(item)?.querySelector(".zest-badge");
  const columns = {
    id: "zest-ui-probe",
    name: "probe",
    columns: [
      { dataKey: "title", ordinal: 0 },
      { dataKey: keyOf("texttags"), ordinal: 1, width: 170 },
      { dataKey: keyOf("status"), ordinal: 2, width: 110 },
      { dataKey: keyOf("rating"), ordinal: 3, width: 96 },
    ],
    sortField: "dateAdded",
    sortDirection: -1,
  };
  // a column that was just switched on takes a moment to get into the list
  for (let turn = 0; turn < 3 && !labelOf(labelled); turn++) {
    await dev.viewGroups.applyView(host, columns);
    await until(() => labelOf(labelled), 1500);
  }
  const press = (node, detail = 1) => {
    for (const type of ["mousedown", "mouseup", "click"])
      node?.dispatchEvent(
        new win.MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail,
          view: win,
        }),
      );
  };
  const line = () => doc.querySelector("#zest-notices .zest-notice-filter");
  const listed = () =>
    new Set(
      (view.getSortedItems?.() ?? []).map((item) => item.topLevelItem.id),
    );
  await view.selectItems([plain.id]);
  await until(() => labelOf(labelled));
  press(labelOf(labelled));
  await delay(600);
  check(
    "labels.firstClickOnlySelects",
    view.getSelectedItems(true).join() === String(labelled.id) &&
      !visible(line()),
    `selected ${view.getSelectedItems(true).join()}, wanted ${labelled.id}`,
  );
  press(labelOf(labelled), 1);
  press(labelOf(labelled), 2);
  await delay(600);
  check("labels.doubleClickFiltersNothing", !visible(line()));
  press(labelOf(labelled));
  await until(() => visible(line()));
  await until(() => !listed().has(plain.id));
  const words = line()?.textContent ?? "";
  check(
    "labels.clickShowsOnlyItsPapers",
    listed().has(labelled.id) &&
      listed().has(other.id) &&
      !listed().has(plain.id) &&
      words.includes(LABEL) &&
      words.includes("2"),
    words,
  );
  if (line()) {
    const box = line().getBoundingClientRect();
    const list = doc
      .getElementById("zotero-items-pane")
      .getBoundingClientRect();
    check(
      "notices.lineStandsAboveTheList",
      box.height > 16 &&
        box.height < 48 &&
        box.bottom <= list.top + 1 &&
        box.width > list.width - 24,
      `${Math.round(box.width)}×${Math.round(box.height)} over a list of ${Math.round(list.width)}`,
    );
  }
  line()?.querySelector(".zest-notice-action")?.click();
  await until(() => listed().has(plain.id));
  check(
    "labels.clearingBringsEverythingBack",
    listed().has(plain.id) && !visible(line()),
  );

  /* ---------- 2. Zotero's menus with our entries ---------- */
  const entries = (popup) =>
    [...(popup?.children ?? [])].filter((node) => !node.hidden);
  const kinds = (popup) =>
    entries(popup).map((node) =>
      node.localName === "menuseparator"
        ? "–"
        : (node.getAttribute("label") ?? ""),
    );
  const wellFormed = (popup) => {
    const names = kinds(popup);
    return (
      names.length > 0 &&
      names.every(
        (name, index) =>
          !!name &&
          !/^zest-/.test(name) &&
          (name !== "–" ||
            (index > 0 &&
              index < names.length - 1 &&
              names[index - 1] !== "–")),
      )
    );
  };
  const show = async (popup, anchor) => {
    popup.openPopup(anchor, "after_start", 0, 0, false, false);
    await until(() => popup.state === "open", 1500);
    await delay(100);
  };
  /**
   * The lines of a menu inside a menu. Zotero makes them when it opens, and
   * names them a moment later. A window that isn't in front may not open it at
   * all; then it is told that it opens.
   */
  const unfold = async (menu) => {
    const popup = menu?.querySelector(":scope > menupopup");
    if (!popup) return undefined;
    const named = () =>
      entries(popup).length > 0 && kinds(popup).every(Boolean);
    menu.openMenu(true);
    if (!(await until(named, 1500))) {
      popup.dispatchEvent(new win.Event("popupshowing", { bubbles: true }));
      await until(named, 1500);
      out.notes.push(
        `menus: "${menu.getAttribute("label")}" did not open by itself, ${entries(popup).length} lines when told`,
      );
    }
    return popup;
  };
  const button = doc.getElementById("zest-tb-menu");
  const toolbar = button?.querySelector("menupopup");
  if (toolbar) {
    await show(toolbar, button);
    const lines = entries(toolbar);
    const pictured = lines.filter((node) =>
      /^data:/.test(node.getAttribute("image") ?? ""),
    );
    // the one line that opens: the layouts
    const layouts = await unfold(lines.find((n) => n.localName === "menu"));
    const choices = entries(layouts ?? toolbar).filter(
      (node) => node.getAttribute("type") === "radio",
    );
    check(
      "menus.toolbarIsComplete",
      wellFormed(toolbar) && pictured.length === 6 && choices.length >= 3,
      `${kinds(toolbar).join(" | ")} > ${choices.length} layouts`,
    );
    toolbar.hidePopup();
  } else check("menus.toolbarIsComplete", false, "no Zest button");

  const itemMenu = doc.getElementById("zotero-itemmenu");
  const ours = () =>
    [...itemMenu.querySelectorAll(":scope > menu")].find((node) =>
      /^zest$/i.test(node.getAttribute("label") ?? ""),
    );
  const commandsFor = async (items) => {
    await view.selectItems(items.map((item) => item.id));
    await win.ZoteroPane.buildItemContextMenu();
    await show(itemMenu, rowOf(items[0]));
    return unfold(await until(ours, 1500));
  };
  try {
    await dev.status.setReadStatus(labelled, "To Read");
    let popup = await commandsFor([labelled]);
    const forOne = kinds(popup);
    check(
      "menus.onePaper",
      wellFormed(popup) && forOne.length === 8,
      popup ? forOne.join(" | ") : "no Zest entry in the menu",
    );
    const status = entries(popup).find((node) => node.localName === "menu");
    const choices = await unfold(status);
    if (choices) {
      const ticked = entries(choices).filter(
        (node) => node.getAttribute("checked") === "true",
      );
      check(
        "menus.statusIsTicked",
        wellFormed(choices) &&
          ticked.length === 1 &&
          ticked[0].getAttribute("label") === dev.status.statusLabel("To Read"),
        `${kinds(choices).join(" | ")} / ticked ${ticked.map((node) => node.getAttribute("label")).join()}`,
      );
      const pictures = entries(choices)
        .filter((node) => node.localName === "menuitem")
        .map((node) => {
          const css = win.getComputedStyle(node);
          return `${node.className} ${(node.getAttribute("style") ?? "").slice(0, 60)} ${css.listStyleImage.slice(0, 40)}`;
        });
      out.notes.push(`menus.pictures: ${pictures.slice(0, 2).join(" || ")}`);
    } else check("menus.statusIsTicked", false, "no status menu");
    itemMenu.hidePopup();
    await delay(150);
    popup = await commandsFor([labelled, other]);
    const forTwo = kinds(popup);
    check(
      "menus.severalPapers",
      wellFormed(popup) &&
        forTwo.length === 8 &&
        forTwo[0] !== forOne[0] &&
        forTwo[1] !== forOne[1],
      forTwo.join(" | "),
    );
  } finally {
    itemMenu.hidePopup();
  }

  /* ---------- 3. the side pane keeps its width, whatever the words ---------- */
  setPref("info.enable", true);
  setPref("reading.section", true);
  const endless = "Unbroken_".repeat(24);
  const long = await paper(`Zest interface probe ${endless}`, [`#${endless}`]);
  long.setField("publicationTitle", endless);
  long.setField("citationKey", endless);
  await long.saveTx();
  await dev.remark.setRemark(long, endless);
  await view.selectItems([long.id]);
  const bodies = () => [...doc.querySelectorAll(".zest-info")].filter(visible);
  await until(() => bodies().length > 1);
  await delay(300);
  const wide = [];
  /** cut off by something around it that itself stays inside */
  const clipped = (node, body) => {
    for (let up = node.parentElement; up && up !== body; up = up.parentElement)
      if (win.getComputedStyle(up).overflowX !== "visible") return true;
    return false;
  };
  for (const body of bodies()) {
    const style = body.getAttribute("style") ?? "";
    for (const [name, value] of [
      ["width", "260px"],
      ["max-width", "260px"],
      ["min-width", "0"],
      ["box-sizing", "border-box"],
    ])
      body.style.setProperty(name, value, "important");
    await delay(80);
    const edge = body.getBoundingClientRect().right;
    for (const node of body.querySelectorAll("*"))
      if (
        visible(node) &&
        node.getBoundingClientRect().right > edge + 1 &&
        !clipped(node, body)
      ) {
        wide.push(
          `${node.localName}.${node.className} ${Math.round(node.getBoundingClientRect().right - edge)}px`,
        );
        break;
      }
    if (body.scrollWidth > body.clientWidth + 1)
      wide.push(`${body.className} scrolls`);
    body.setAttribute("style", style);
  }
  check(
    "sidepane.longWordsStayInside",
    bodies().length > 1 && !wide.length,
    `${bodies().length} sections ${wide.join(" | ")}`,
  );

  /* ---------- 4. the workbench: keyboard, paper chosen, narrow windows ---------- */
  await dev.status.setReadStatus(labelled, "In Progress");
  // what another probe left open has no first moment any more
  dev.workbench.closeWorkbenches();
  await view.selectItems([labelled.id]);
  const scopeOf = { works: "library", synthesis: "library" };
  const pageOf = async (id) => {
    dev.workbench.openWorkbench(win, id, host, scopeOf[id]);
    return until(() => dev.workbench.pageWindow(win, id), 8000);
  };
  const rows = (page) => [
    ...page.document.querySelectorAll(".zest-table-row, .zest-passage"),
  ];
  const chosenRow = (page) =>
    page.document.querySelector('.zest-table-row[aria-selected="true"]');
  const started = Date.now();
  const reading = await pageOf("reading");
  await until(() => rows(reading).filter(visible).length > 1);
  out.notes.push(`workbench: list there after ${Date.now() - started} ms`);
  await delay(200);
  const at = reading.document.activeElement;
  check(
    "workbench.keyboardIsInTheListAtOnce",
    !!at?.closest?.(".zest-table"),
    `${at?.localName}.${at?.className}`,
  );
  const title = () =>
    reading.document.querySelector(".zest-inspector .zest-info-title")
      ?.textContent;
  const opened = title();
  check(
    "workbench.opensAtThePaperOfTheLibrary",
    opened === labelled.getField("title"),
    opened,
  );
  const rowBefore = chosenRow(reading)?.textContent;
  for (const key of ["ArrowDown", "ArrowUp"]) {
    at?.dispatchEvent(
      new reading.KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      }),
    );
    if (chosenRow(reading)?.textContent !== rowBefore) break;
  }
  check(
    "workbench.arrowsWalkTheList",
    !!rowBefore && chosenRow(reading)?.textContent !== rowBefore,
  );
  await view.selectItems([other.id]);
  await until(() => title() === other.getField("title"));
  check(
    "workbench.followsThePaperOfTheLibrary",
    title() === other.getField("title"),
    title(),
  );

  const bench = reading.top;
  const benchSize = [bench.outerWidth, bench.outerHeight];
  const problems = [];
  const missing = new Set();
  for (const id of ["reading", "works", "synthesis", "stats"]) {
    const page = await pageOf(id);
    if (!page) {
      problems.push(`${id} did not load`);
      continue;
    }
    await until(
      () =>
        rows(page).some(visible) ||
        visible(page.document.querySelector(".zest-goal")),
      3000,
    );
    await delay(300);
    for (const text of nameless(page.document.body)) missing.add(text);
    const troubles = () => {
      const edge = page.innerWidth;
      const root = page.document.documentElement;
      const found = [];
      if (root.scrollWidth > root.clientWidth + 1)
        found.push(`scrolls to ${root.scrollWidth}/${edge}`);
      for (const node of page.document.querySelectorAll(
        ".zest-page-bar button, .zest-page-bar input, .zest-inspector button, .zest-pool button",
      )) {
        if (!visible(node)) continue;
        const { left, right } = node.getBoundingClientRect();
        const name = (node.getAttribute("aria-label") || node.textContent)
          .trim()
          .slice(0, 24);
        if (left < -1 || right > edge + 1)
          found.push(`"${name}" outside (${Math.round(right)}/${edge})`);
        else if (
          node.localName === "button" &&
          node.scrollWidth > node.clientWidth + 1
        )
          found.push(`"${name}" cut`);
      }
      // the names of the pages are always there in full
      for (const {
        firstElementChild: icon,
        lastElementChild: name,
      } of bench.document.querySelectorAll(".zest-wb-tab"))
        if (icon !== name && name.scrollWidth > name.clientWidth + 1)
          found.push(`"${name.textContent}" cut`);
      return found;
    };
    const views =
      id === "synthesis"
        ? [
            ...page.document.querySelectorAll(
              ':is([data-value="map"], [data-value="detail"], [data-value="marks"])',
            ),
          ]
        : [undefined];
    for (const width of [1280, 1100, 900, 700, 560]) {
      bench.resizeTo(width, 760);
      for (const shown of views) {
        shown?.click();
        await delay(180);
        // a bar makes room for itself in the next frame, which can take a while
        // in a window that is behind others
        await until(() => !troubles().length, 2500);
        for (const trouble of troubles())
          problems.push(
            `${id} ${shown?.dataset.value ?? ""} at ${width}: ${trouble}`,
          );
      }
    }
  }
  for (const text of nameless(bench.document.body)) missing.add(text);
  check(
    "workbench.everyPageFitsANarrowWindow",
    !problems.length,
    problems.slice(0, 12).join(" | "),
  );
  check(
    "strings.everythingHasWords",
    !missing.size,
    [...missing].slice(0, 12).join(" | "),
  );
  bench.resizeTo(...benchSize);

  /* ---------- 5. labels can be read in both themes ---------- */
  const themePrefs = [
    "browser.theme.toolbar-theme",
    "browser.theme.content-theme",
    "ui.systemUsesDarkTheme",
  ];
  const themeBefore = themePrefs.map((name) =>
    Services.prefs.prefHasUserValue(name)
      ? Services.prefs.getIntPref(name)
      : null,
  );
  const setTheme = async (dark) => {
    const [toolbar, content, system] = themePrefs;
    Services.prefs.setIntPref(toolbar, dark ? 0 : 1);
    Services.prefs.setIntPref(content, dark ? 0 : 1);
    Services.prefs.setIntPref(system, dark ? 1 : 0);
    await until(
      () => win.matchMedia("(prefers-color-scheme: dark)").matches === dark,
      5000,
    );
    await delay(200);
  };
  const luminance = (color) => {
    const [r, g, b] = color
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map((part) => {
        const c = Number(part) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (one, two) => {
    const [a, b] = [luminance(one), luminance(two)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  };
  try {
    for (const dark of [false, true]) {
      await setTheme(dark);
      const weak = [];
      let least = Infinity;
      for (const page of [win, reading]) {
        const holder = page.document.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "div",
        );
        holder.style.cssText = "position:fixed;left:-10000px;top:0";
        (page.document.body ?? page.document.documentElement).append(holder);
        for (const hue of dev.hues.HUES) {
          const label = page.document.createElementNS(
            "http://www.w3.org/1999/xhtml",
            "span",
          );
          label.className = `zest-badge ${dev.hues.hueClass(hue)}`;
          label.textContent = "Probe";
          holder.append(label);
          const css = page.getComputedStyle(label);
          const ratio = contrast(css.color, css.backgroundColor);
          least = Math.min(least, ratio);
          if (!(ratio >= 4.5))
            weak.push(`${hue} ${css.color} on ${css.backgroundColor}`);
        }
        holder.remove();
      }
      check(
        dark ? "colors.labelsReadInTheDark" : "colors.labelsReadInTheLight",
        !weak.length,
        `least ${least.toFixed(2)} ${weak.join(" | ")}`,
      );
    }
  } finally {
    themePrefs.forEach((name, index) => {
      if (themeBefore[index] === null) Services.prefs.clearUserPref(name);
      else Services.prefs.setIntPref(name, themeBefore[index]);
    });
  }
  dev.workbench.closeWorkbenches();

  /* ---------- 6. a layout leaves the title its room ---------- */
  win.resizeTo(1280, 840);
  await delay(500);
  const list = doc.getElementById("zotero-items-tree");
  const rooms = [];
  const cut = [];
  const lines = [];
  const isCut = (node) =>
    node.clientWidth > 0 &&
    node.scrollWidth > node.clientWidth + 1 &&
    win.getComputedStyle(node).overflowX !== "visible";
  for (const id of ["triage", "reading", "review"]) {
    dev.viewGroups.switchLayout(host, id);
    await delay(900);
    const cell = rowOf(labelled)?.querySelector(".cell.primary");
    rooms.push([id, Math.round(cell?.getBoundingClientRect().width ?? 0)]);
    for (const head of list.querySelectorAll(".virtualized-table-header .cell"))
      if ([head, ...head.querySelectorAll("*")].some(isCut))
        cut.push(`${id}: ${head.textContent.trim()}`);
    lines.push(
      doc.querySelector(".zest-notice-done .zest-notice-text")?.textContent,
    );
  }
  const heads = list.querySelectorAll(".virtualized-table-header .cell").length;
  check(
    "layouts.titleKeepsItsRoom",
    rooms.every(([, width]) => width >= Math.min(240, list.clientWidth * 0.33)),
    `list ${list.clientWidth}px in a window of ${win.outerWidth}: ${rooms.map((room) => room.join(" ")).join(", ")}`,
  );
  check(
    "layouts.everyHeaderCanBeRead",
    heads > 3 && !cut.length,
    `${heads} headers; cut: ${cut.join(", ") || "none"}`,
  );
  check(
    "layouts.theLineNamesWhatFoundNoRoom",
    lines.every((line) => line && !/zest-|itemFields|zotero\.items/.test(line)),
    lines.join(" | "),
  );
} finally {
  dev.workbench.closeWorkbenches();
  win.resizeTo(...size);
  if (columnsBefore) await dev.viewGroups.applyView(host, columnsBefore);
  for (const [name, value] of saved) {
    if (value === undefined) Zotero.Prefs.clear(prefKey(name), true);
    else Zotero.Prefs.set(prefKey(name), value, true);
  }
  for (const item of papers) {
    try {
      await dev.readingStore.clearItem(item.libraryID, item.key);
      await item.eraseTx();
    } catch (e) {
      out.notes.push(`cleanup failed: ${e}`);
    }
  }
}
const errors = Zotero.getErrors(true)
  .slice(errorsBefore)
  .filter((error) => /zest/i.test(String(error)));
check("noPluginErrors", !errors.length, errors.slice(0, 2).join(" | "));
out.summary = `${out.ok.length} ok · ${out.fail.length} fail`;
return JSON.stringify(out, null, 1);

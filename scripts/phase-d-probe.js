/**
 * Phase D acceptance probe — run inside the DEV Zotero instance:
 *   scripts/dev-eval.sh -f scripts/phase-d-probe.js
 *
 * Covers the author columns, citation counts, the info panel, the reading
 * statistics window, the annotation matrix and the vertical tab manager.
 * It creates and deletes its own probe items, and closes the windows it opens.
 */
const out = { zotero: Zotero.version, ok: [], fail: [], notes: [] };
const win = Zotero.getMainWindow();
const doc = win.document;
const delay = (ms) => Zotero.Promise.delay(ms);
const check = (name, cond, note) => {
  (cond ? out.ok : out.fail).push(name);
  if (note) out.notes.push(`${name}: ${note}`);
};

// library scope, so counts are comparable
try {
  const cv = win.ZoteroPane.collectionsView;
  cv.selection?.select(0);
  await win.ZoteroPane.itemsView.changeCollectionTreeRow(cv.getRow(0));
  await delay(800);
} catch {
  // older layout
}

/* ---------- 1. authors pipeline ---------- */
const mk = async (type, creators, fields = {}) => {
  const item = new Zotero.Item(type);
  item.libraryID = 1;
  item.setField("title", "phase-d probe");
  for (const [k, v] of Object.entries(fields)) item.setField(k, v);
  item.setCreators(creators);
  await item.saveTx();
  return item;
};
const fmt = (item, policy, rules) =>
  dev.authors
    .formatAuthors(item, {
      policy,
      rules: rules || { order: "auto", given: "full", initialsDot: true },
      etAlText: "et al.",
    })
    .parts.map((p) => p.text)
    .join("");

const latin = await mk("journalArticle", [
  { firstName: "Ada", lastName: "Lovelace", creatorType: "author" },
  { firstName: "Alan", lastName: "Turing", creatorType: "author" },
  { firstName: "Grace", lastName: "Hopper", creatorType: "author" },
]);
const cjk = await mk("journalArticle", [
  { firstName: "小明", lastName: "王", creatorType: "author" },
  { firstName: "雷", lastName: "李", creatorType: "author" },
]);
const film = await mk("film", [
  { firstName: "Akira", lastName: "Kurosawa", creatorType: "director" },
]);
check(
  "authors.all",
  fmt(latin, { kind: "all" }) === "Ada Lovelace, Alan Turing, Grace Hopper",
);
check(
  "authors.cjkSeparator",
  fmt(cjk, { kind: "all" }) === "王小明、李雷",
  fmt(cjk, { kind: "all" }),
);
check(
  "authors.roleFromItemType",
  fmt(film, { kind: "all" }) === "Akira Kurosawa",
);
const marked = dev.authors.formatAuthors(latin, {
  policy: { kind: "all" },
  rules: { order: "auto", given: "full", initialsDot: true },
  marks: { last: "†" },
});
check(
  "authors.markNotInSortKey",
  !marked.sortKey.includes("†"),
  marked.sortKey,
);

/* ---------- 2. citation counts ---------- */
const legacy = {
  ours: "Citations: 42 (Crossref) [2026-07-28]",
  gscc: "GSCC: 0001719 2025-04-25T18:45:33.000Z 2.34",
  zscc: "ZSCC: 0000123",
  eschnett: "42 citations (Crossref) [2026-07-28]",
  openalex: "openalex.cit_count: 42",
};
const parsed = {};
for (const [name, line] of Object.entries(legacy)) {
  latin.setField("extra", `${line}\nPublisher: X`);
  await latin.saveTx();
  parsed[name] = dev.citeExtra.readCitations(latin)?.count ?? null;
}
check(
  "citations.legacyFormats",
  Object.values(parsed).every((v) => typeof v === "number"),
  JSON.stringify(parsed),
);
latin.setField(
  "extra",
  "GSCC: 0000010\nPublisher: X\nCitations: 1 (Crossref) [2026-01-01]",
);
await latin.saveTx();
latin.setField(
  "extra",
  dev.citeExtra.withCitationLine(
    latin.getField("extra"),
    "Citations: 7 (Crossref) [2026-08-18]",
  ),
);
await latin.saveTx();
// our own line is replaced IN PLACE; another plugin's record is never deleted
check(
  "citations.replacesOwnLineOnly",
  latin.getField("extra").includes("GSCC: 0000010") &&
    latin.getField("extra").includes("Citations: 7") &&
    !latin.getField("extra").includes("Citations: 1"),
  latin.getField("extra").replace(/\n/g, " | "),
);

/* ---------- 3. info panel ---------- */
const withPdf = (await Zotero.Items.getAll(1)).find(
  (i) => i.isRegularItem?.() && i.getAttachments().length,
);
if (withPdf) {
  await win.ZoteroPane.selectItem(withPdf.id);
  await delay(1800);
  const panel = doc.querySelector(".zest-info");
  const rows = [...(panel?.querySelectorAll(".zest-info-row") || [])].length;
  check("infoPanel.rows", rows >= 4, `${rows} rows`);
  check(
    "infoPanel.icons",
    doc.querySelectorAll(".zest-info-btn .zest-icon").length > 0,
  );
}

// The strip draws a reading record, which a fresh profile does not have. Give a
// probe item one, and check that an unread item shows none.
{
  const segments = async (item) => {
    await win.ZoteroPane.selectItem(item.id);
    await delay(1800);
    return doc.querySelectorAll(".zest-info-heat-seg").length;
  };
  try {
    for (let page = 0; page < 4; page++)
      dev.readingStore.addSample(latin.libraryID, latin.key, "", page, 20, 4);
    const read = await segments(latin);
    const unread = await segments(cjk);
    check(
      "infoPanel.heatStrip",
      read === 4 && unread === 0,
      `${read} segments when read, ${unread} when unread`,
    );
  } finally {
    await dev.readingStore.clearItem(latin.libraryID, latin.key);
  }
}

/* ---------- 4. remark ---------- */
if (withPdf) {
  await dev.remark.setRemark(withPdf, "probe remark");
  await delay(400);
  check("remark.roundTrip", dev.remark.remarkOf(withPdf) === "probe remark");
  await dev.remark.setRemark(withPdf, "");
}

/* ---------- 5. reading statistics ---------- */
async function workbenchPage(host, id) {
  dev.workbench.openWorkbench(host, id);
  for (let i = 0; i < 120; i++) {
    const page = dev.workbench.pageWindow(host, id);
    if (page) return page;
    await Zotero.Promise.delay(50);
  }
  throw Error(`workbench page did not load: ${id}`);
}
const statsWin = await workbenchPage(win, "stats");
await delay(500);
if (statsWin) {
  const d = statsWin.document;
  const cells = d.querySelectorAll(".zest-cal-cell").length;
  const coloured = [...d.querySelectorAll(".zest-cal-cell")].filter(
    (c) => c.style.backgroundColor,
  ).length;
  check(
    "stats.calendar",
    cells > 350,
    `${cells} cells, ${coloured} with reading`,
  );
  check("stats.cards", d.querySelectorAll(".zest-stats-card").length === 6);
  check(
    "stats.goalRings",
    d.querySelectorAll(".zest-ring-progress").length === 3 &&
      [...d.querySelectorAll(".zest-goal-metric progress")].length === 3 &&
      [...d.querySelectorAll(".zest-goal-metric progress")].every(
        (p) => p.max > 0 && p.value >= 0 && p.value <= p.max,
      ),
  );
  check(
    "stats.goalWeek",
    d.querySelectorAll(".zest-goal-day").length === 7 &&
      [...d.querySelectorAll(".zest-goal-day")].every(
        (day) => day.getAttribute("role") === "img",
      ),
  );
  check("stats.medals", d.querySelectorAll(".zest-medal img").length === 9);
  check("stats.trend", !!d.querySelector("svg.zest-stats-trend"));
  check(
    "stats.weekdays",
    d.querySelector(".zest-stats-weekdays")?.children.length === 7,
  );
  const achievements = [...d.querySelectorAll(".zest-achievement")];
  check(
    "stats.achievements",
    achievements.length === 9 &&
      achievements.every((card) => {
        const progress = card.querySelector("progress");
        return (
          progress &&
          progress.max > 0 &&
          progress.value >= 0 &&
          progress.value <= progress.max
        );
      }),
  );
  check(
    "stats.rangeDefault",
    ["7", "30", "90"].every((days) => {
      const button = d.querySelector(`button[data-range="${days}"]`);
      return (
        button && button.getAttribute("aria-pressed") === String(days === "30")
      );
    }),
  );
  d.querySelector('button[data-range="7"]')?.click();
  await delay(300);
  check(
    "stats.rangeChange",
    d.querySelector('button[data-range="7"]')?.getAttribute("aria-pressed") ===
      "true" &&
      d
        .querySelector('button[data-range="30"]')
        ?.getAttribute("aria-pressed") === "false" &&
      !!d.querySelector('[data-period-days="7"]'),
  );
  check(
    "stats.dailyDetails",
    d.querySelectorAll(".zest-stats-daily-table tbody tr").length === 7,
  );
  const refresh = d.querySelector(".zest-stats-refresh");
  refresh?.click();
  await delay(300);
  check(
    "stats.refreshKeepsRange",
    !!refresh &&
      d
        .querySelector('button[data-range="7"]')
        ?.getAttribute("aria-pressed") === "true" &&
      !!d.querySelector('[data-period-days="7"]') &&
      d.querySelectorAll(".zest-stats").length === 1 &&
      d.querySelectorAll(".zest-stats-daily-table tbody tr").length === 7,
  );
  if (statsWin.innerWidth > 700) {
    const root = d.querySelector(".zest-stats");
    check(
      "stats.noHorizontalOverflow",
      root.scrollWidth <= root.clientWidth + 1 &&
        d.documentElement.scrollWidth <= d.documentElement.clientWidth + 1,
      `window ${statsWin.innerWidth}px, content ${root.scrollWidth}/${root.clientWidth}px`,
    );
  }
  dev.workbench.closeWorkbenches();
} else {
  out.fail.push("stats.window");
}

/* ---------- 6. annotation matrix ---------- */
const matrixWin = await workbenchPage(win, "synthesis");
await delay(2000);
if (matrixWin) {
  const d = matrixWin.document;
  // Papers side by side is the default view; the list checks follow it.
  const layoutButtons = d.querySelectorAll(".zest-matrix-layout");
  const layoutBefore = Zotero.Prefs.get(
    "extensions.zotero.zest.matrix.layout",
    true,
  );
  layoutButtons[0]?.click();
  check(
    "synthesis.grid",
    d.querySelectorAll(".zest-synth-row").length > 0 &&
      d.querySelectorAll(".zest-synth-name").length > 0 &&
      !!d.querySelector(".zest-synth-mark .zest-matrix-pick-row"),
    `${d.querySelectorAll(".zest-synth-row").length} papers`,
  );
  check(
    "synthesis.nativeNote",
    typeof Zotero.EditorInstance?.createNoteFromAnnotations === "function",
  );
  {
    // Saving the note refreshes the list; the confirmation must outlive it.
    const library = Zotero.Libraries.userLibraryID;
    const before = new Set(await Zotero.Items.getAllIDs(library));
    const selected = win.ZoteroPane.getSelectedItems(true);
    const status = d.querySelector(".zest-matrix-status");
    const mark = d.querySelector(".zest-synth-mark .zest-matrix-pick-row");
    mark?.click();
    status.textContent = "";
    d.querySelector(".zest-matrix-note")?.click();
    let notes = [];
    for (let i = 0; i < 40 && !notes.length; i++) {
      await delay(100);
      const added = (await Zotero.Items.getAllIDs(library)).filter(
        (id) => !before.has(id),
      );
      notes = (await Zotero.Items.getAsync(added)).filter((item) =>
        item.isNote(),
      );
    }
    // Long enough for the list refresh, short of the message's own end.
    await delay(1000);
    check(
      "synthesis.noteConfirmed",
      notes.length === 1 && status.isConnected && !!status.textContent.trim(),
      `${notes.length} notes, "${status.textContent}"`,
    );
    for (const note of notes) await note.eraseTx();
    await win.ZoteroPane.selectItems(selected);
    await delay(500);
    const left = d.querySelector(".zest-synth-mark .zest-matrix-pick-row");
    if (left?.checked) left.click();
  }
  layoutButtons[1]?.click();
  Zotero.Prefs.set("extensions.zotero.zest.matrix.layout", layoutBefore, true);
  const rows = d.querySelectorAll(".zest-matrix-row").length;
  check("matrix.rows", rows > 0, `${rows} annotations`);
  const search = d.querySelector(".zest-matrix-search");
  if (search) {
    search.value = "text 1";
    search.dispatchEvent(new matrixWin.Event("input", { bubbles: true }));
    await delay(400);
    check(
      "matrix.search",
      d.querySelectorAll(".zest-matrix-row").length < rows,
      `${d.querySelectorAll(".zest-matrix-row").length} after search`,
    );
    search.value = "";
    search.dispatchEvent(new matrixWin.Event("input", { bubbles: true }));
  }
  check(
    "matrix.flatButtons",
    !!d.querySelector(".zest-matrix-refresh") &&
      !!d.querySelector(".zest-matrix-export-csv") &&
      !!d.querySelector(".zest-matrix-export-md") &&
      matrixWin.getComputedStyle(d.querySelector(".zest-flat-btn"))
        .boxShadow === "none",
  );
  await delay(250);
  check(
    "matrix.explicitActions",
    !!d.querySelector(".zest-matrix-copy") &&
      !!d.querySelector(".zest-matrix-open"),
  );
  const fileOpen = Zotero.FileHandlers.open;
  const tabsBeforeNavigation = new Set(win.Zotero_Tabs._tabs.map((t) => t.id));
  let navigation;
  try {
    Zotero.FileHandlers.open = async function (attachment, options) {
      navigation = { attachment, options };
      return fileOpen.call(this, attachment, options);
    };
    d.querySelector(".zest-matrix-open")?.click();
    await delay(2000);
    check(
      "matrix.nativeNavigation",
      !!navigation?.options?.location?.annotationID &&
        !d.querySelector(".zest-matrix-status").textContent,
    );
  } finally {
    Zotero.FileHandlers.open = fileOpen;
    for (const tab of [...win.Zotero_Tabs._tabs]) {
      if (!tabsBeforeNavigation.has(tab.id)) win.Zotero_Tabs.close(tab.id);
    }
    await delay(300);
  }
  dev.workbench.closeWorkbenches();
} else {
  out.fail.push("matrix.window");
}

/* ---------- 8. icons everywhere ---------- */
check(
  "icons.present",
  doc.querySelectorAll(".zest-icon").length > 0,
  `${doc.querySelectorAll(".zest-icon").length} icons`,
);

/* ---------- cleanup + errors ---------- */
for (const item of [latin, cjk, film]) {
  try {
    await item.eraseTx();
  } catch {
    // already gone
  }
}
const errors = Zotero.getErrors(true).filter(
  (e) => /zest/i.test(String(e)) && !/already installed/i.test(String(e)),
);
check("noPluginErrors", errors.length === 0, errors.slice(0, 2).join(" | "));

out.summary = `${out.ok.length} passed, ${out.fail.length} failed`;
return JSON.stringify(out, null, 1);

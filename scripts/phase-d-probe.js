/**
 * Phase D acceptance probe — run inside the DEV Zotero instance:
 *   scripts/dev-eval.sh -f scripts/phase-d-probe.js
 *
 * Covers the author columns, citation counts, the item pane and two pages of
 * the workbench: 阅读统计 and 证据综合. It creates and deletes its own probe
 * items, and closes the windows it opens.
 */
const out = { zotero: Zotero.version, ok: [], fail: [], notes: [] };
const win = Zotero.getMainWindow();
const doc = win.document;
const delay = (ms) => Zotero.Promise.delay(ms);
// what is picked is saved; an earlier run may have left some
dev.picks.picksOf(win).clear();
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
  // the three sections, each with the part that is always in it
  const sections = [...doc.querySelectorAll(".zest-info")].filter(
    (body) => body.getClientRects().length,
  );
  const parts = [
    ".zest-info-state .zest-info-status",
    ".zest-info-kept .zest-info-question",
    ".zest-info-kept .zest-info-remark",
    ".zest-annot-card, .zest-annot-empty",
    ".zest-info-title",
    ".zest-info-figures, .zest-info-missing",
    ".zest-info-links .zest-link",
  ];
  const missing = parts.filter(
    (part) => !sections.some((body) => body.querySelector(part)),
  );
  check(
    "infoPanel.partsAreThere",
    sections.length === 3 && !missing.length,
    `${sections.length} sections, missing: ${missing.join(" / ") || "nothing"}`,
  );
  check(
    "infoPanel.icons",
    doc.querySelectorAll(".zest-btn .zest-icon").length > 0,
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
/** Waits until something is so; false when it isn't after four seconds. */
const until = async (test) => {
  for (let i = 0; i < 80; i++) {
    if (test()) return true;
    await delay(50);
  }
  return false;
};
const fits = (page, ...boxes) =>
  [page.document.documentElement, ...boxes].every(
    (box) => box.scrollWidth <= box.clientWidth + 1,
  );
try {
  // Reading of today, so that every chart has something to draw.
  for (let page = 0; page < 4; page++)
    dev.readingStore.addSample(latin.libraryID, latin.key, "", page, 300, 4);
  const page = await workbenchPage(win, "stats");
  const d = page.document;
  const all = (selector) => [...d.querySelectorAll(selector)];
  await until(() => all(".zest-cal-day[data-day]").length);
  const calendar = all(".zest-cal-day[data-day]");
  const read = calendar.filter(({ dataset }) => dataset.level !== "0");
  check(
    "stats.calendar",
    calendar.length > 350 && read.length > 0,
    `${calendar.length} days, ${read.length} with reading`,
  );
  const goals = all(".zest-goal");
  check(
    "stats.goals",
    goals.length === 3 &&
      goals.every((goal) => {
        const track = goal.querySelector(".zest-track");
        const share = parseFloat(track?.style.getPropertyValue("--zest-bar"));
        return track.clientWidth > 0 && share >= 0 && share <= 100;
      }),
  );
  check("stats.totals", all(".zest-stats-totals > span").length === 4);
  const bars = (part) => all(`.zest-stats-${part} .zest-plot-bar`);
  const heightOf = (bar) =>
    parseFloat(page.getComputedStyle(bar, "::before").height);
  const today = () => bars("trend").at(-1);
  check(
    "stats.trendIsDrawn",
    bars("trend").length === 30 &&
      today().getAttribute("aria-current") === "date" &&
      heightOf(today()) > 10,
    `${bars("trend").length} days, today ${heightOf(today())}px high`,
  );
  check("stats.weekdays", bars("week").length === 7);
  check(
    "stats.milestones",
    all(".zest-milestone .zest-track").length > 0 ||
      all(".zest-milestones-done li").length > 0,
  );
  const range = (count) => d.querySelector(`button[data-value="${count}"]`);
  const pressed = () =>
    [7, 30, 90].filter(
      (count) => range(count)?.getAttribute("aria-pressed") === "true",
    );
  check("stats.rangeDefault", pressed().join() === "30");
  range(7).click();
  check(
    "stats.rangeChange",
    pressed().join() === "7" && bars("trend").length === 7,
  );
  const listed = () => all(".zest-stats-most .zest-table-row");
  today().click();
  check(
    "stats.dayListsItsPapers",
    today().getAttribute("aria-pressed") === "true" &&
      listed().some((row) => row.textContent.includes("phase-d probe")),
    `${listed().length} papers`,
  );
  today().click();
  check(
    "stats.sameDayAgainIsThePeriod",
    today().getAttribute("aria-pressed") === "false",
  );
  all(".zest-goal")[0].click();
  await delay(300);
  const menu = d.querySelector("#zest-popupset > menupopup");
  const lines = menu ? [...menu.querySelectorAll('[type="radio"]')] : [];
  check(
    "stats.goalMenuOpensInItsPage",
    ["open", "showing"].includes(menu?.state) &&
      lines.length === 7 &&
      lines.filter((line) => line.getAttribute("checked") === "true").length ===
        2,
    `${menu?.state}, ${lines.length} lines`,
  );
  menu?.hidePopup();
  if (page.innerWidth > 700)
    check(
      "stats.noHorizontalOverflow",
      fits(page, d.querySelector(".zest-stats")),
      `page ${page.innerWidth}px`,
    );
  d.querySelector(".zest-page-bar .zest-btn").click();
  const tab = () =>
    page.parent.document
      .querySelector('.zest-wb-tab[data-page="reading"]')
      ?.getAttribute("aria-selected");
  check(
    "stats.backToReading",
    (await until(() => dev.workbench.pageWindow(win, "reading"))) &&
      tab() === "true",
  );
} catch (e) {
  check("stats.completed", false, String(e));
} finally {
  dev.workbench.closeWorkbenches();
  await dev.readingStore.clearItem(latin.libraryID, latin.key);
}

/* ---------- 6. evidence synthesis ---------- */
{
  const layoutKey = "extensions.zotero.zest.matrix.layout";
  const layoutBefore = Zotero.Prefs.get(layoutKey, true);
  try {
    const page = await workbenchPage(win, "synthesis");
    const d = page.document;
    const all = (selector) => [...d.querySelectorAll(selector)];
    const passages = () => all(".zest-evidence .zest-passage");
    const layout = (name) =>
      d.querySelector(`button[data-value="${name}"]`).click();
    layout("marks");
    await until(() => passages().length);
    layout("papers");
    const papers = all(".zest-evidence-paper");
    const heads = all(".zest-evidence-color");
    const count = passages().length;
    const left = (node) => node.getBoundingClientRect().left;
    check(
      "synthesis.papersSideBySide",
      papers.length > 0 &&
        count > 0 &&
        !!d.querySelector(".zest-evidence-papers"),
      `${papers.length} papers, ${heads.length} colours, ${count} passages`,
    );
    check(
      "synthesis.passagesStandUnderTheirColour",
      heads.length > 0 &&
        papers.every((paper) =>
          [...paper.querySelectorAll(".zest-evidence-cell")].every(
            (cell, i) => Math.abs(left(cell) - left(heads[i])) <= 1,
          ),
        ),
    );
    check(
      "synthesis.nativeNote",
      typeof Zotero.EditorInstance?.createNoteFromAnnotations === "function",
    );
    {
      const picked = () => all(".zest-pool .zest-annot-card").length;
      // what the menu of 未归类 has to offer, by its place
      const more = (place) => {
        d.querySelector(".zest-pool-head button").click();
        const popup = d.querySelector("popupset").lastChild;
        [...popup.children].at(place).doCommand();
        popup.hidePopup();
      };
      passages()[0].click();
      check(
        "synthesis.clickPicks",
        passages()[0].getAttribute("aria-checked") === "true" && picked() === 1,
      );
      // Saving the note refreshes the list; the confirmation must outlive it.
      const library = Zotero.Libraries.userLibraryID;
      const before = new Set(await Zotero.Items.getAllIDs(library));
      const selected = win.ZoteroPane.getSelectedItems(true);
      more(1);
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
      await delay(1500);
      const said = d.querySelector(".zest-notice-done .zest-notice-text");
      check(
        "synthesis.noteConfirmed",
        notes.length === 1 && !!said?.textContent.trim(),
        `${notes.length} notes, "${said?.textContent}"`,
      );
      // By question: Zotero knows every citation, and a picture is one file
      // although it is in two questions and the note is open in the item pane.
      const { ids } = dev.picks.picksOf(win);
      const [libraryID, pickedKey] = ids[0].split("/");
      const annotation = Zotero.Items.getByLibraryAndKey(
        Number(libraryID),
        pickedKey,
      );
      const canvas = doc.createElement("canvas");
      canvas.getContext("2d").fillRect(0, 0, 40, 30);
      const key = Zotero.DataObjectUtilities.generateKey();
      const picture = await Zotero.Annotations.saveFromJSON(
        annotation.parentItem,
        {
          id: key,
          key,
          type: "image",
          color: "#ffd400",
          pageLabel: "1",
          sortIndex: "00000|000001|00001",
          position: { pageIndex: 0, rects: [[72, 72, 112, 102]] },
          tags: [],
        },
      );
      await Zotero.Annotations.saveCacheImage(
        picture,
        await new Promise((done) => canvas.toBlob(done, "image/png")),
      );
      const question = (text, side) => ({
        id: text,
        text,
        conclusion: "",
        evidence: [annotation, picture].map((one) => ({
          ref: `user/${one.key}`,
          was: "",
          side,
        })),
      });
      const { note: byQuestion, used } =
        await dev.synthesisNote.createSynthesisNote({
          name: "phase-d probe",
          questions: [question("A?", "for"), question("B?", "limits")],
        });
      await win.ZoteroPane.selectItem(byQuestion.id);
      await delay(1500);
      const files = await Zotero.DB.valueQueryAsync(
        "SELECT COUNT(*) FROM itemAttachments WHERE parentItemID=?",
        [byQuestion.id],
      );
      const inside = new win.DOMParser().parseFromString(
        await Zotero.Notes.getExportableNote(byQuestion),
        "text/html",
      );
      const inNote = (selector) => inside.querySelectorAll(selector).length;
      check(
        "synthesis.noteByQuestion",
        used === 2 &&
          files === 1 &&
          inNote("h2") === 2 &&
          inNote('img[src^="data:"]') === 2 &&
          inNote(".citation[data-citation]") === 4 &&
          !inside.body.textContent.includes("MISSING CITATION"),
        `${used} used, ${files} picture, ${inNote(".citation")} citations`,
      );
      await picture.eraseTx();
      for (const note of [...notes, byQuestion]) await note.eraseTx();
      await win.ZoteroPane.selectItems(selected);
      await delay(1500);
      more(-1);
      check(
        "synthesis.clearEmptiesPicked",
        picked() === 0 &&
          passages().every(
            (each) => each.getAttribute("aria-checked") === "false",
          ),
      );
    }
    layout("list");
    check(
      "synthesis.list",
      !!d.querySelector(".zest-evidence-list") && passages().length === count,
      `${passages().length} annotations`,
    );
    const field = d.querySelector(".zest-page-search input");
    const search = (text) => {
      field.value = text;
      field.dispatchEvent(new page.Event("input", { bubbles: true }));
    };
    search("text 1");
    check(
      "synthesis.search",
      passages().length < count,
      `${passages().length} after search`,
    );
    search("");
    check("synthesis.searchCleared", passages().length === count);
    check(
      "synthesis.flatButtons",
      all(".zest-page-bar .zest-btn").every(
        (button) => page.getComputedStyle(button).boxShadow === "none",
      ) && fits(page, d.querySelector(".zest-evidence")),
      `page ${page.innerWidth}px`,
    );
    const fileOpen = Zotero.FileHandlers.open;
    const tabsBefore = new Set(win.Zotero_Tabs._tabs.map((t) => t.id));
    let navigation;
    try {
      Zotero.FileHandlers.open = async function (attachment, options) {
        navigation = { attachment, options };
        return fileOpen.call(this, attachment, options);
      };
      d.querySelector(".zest-passage .zest-annot-page").click();
      await delay(2000);
      check(
        "synthesis.nativeNavigation",
        !!navigation?.options?.location?.annotationID &&
          !d.querySelector(".zest-notice-error"),
      );
    } finally {
      Zotero.FileHandlers.open = fileOpen;
      for (const tab of [...win.Zotero_Tabs._tabs])
        if (!tabsBefore.has(tab.id)) win.Zotero_Tabs.close(tab.id);
      await delay(300);
    }
  } catch (e) {
    check("synthesis.completed", false, String(e));
  } finally {
    dev.workbench.closeWorkbenches();
    if (layoutBefore === undefined) Zotero.Prefs.clear(layoutKey, true);
    else Zotero.Prefs.set(layoutKey, layoutBefore, true);
  }
}

/* ---------- 7. icons everywhere ---------- */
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

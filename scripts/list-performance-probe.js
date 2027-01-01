/**
 * What Zest's columns cost while the list is drawn — run inside the DEV
 * instance, best with the window in sight:
 *   scripts/dev-eval.sh -f scripts/list-performance-probe.js
 *
 * It fills the isolated library with papers that have everything a column can
 * show, draws a screen of them again and again at several places in the list,
 * once with Zotero's own columns and once with all of Zest's, and deletes them.
 */
if (
  !String(PathUtils.profileDir).endsWith("/.scaffold/dev-profile") ||
  !String(Zotero.DataDirectory.dir).endsWith("/.scaffold/dev-data")
)
  throw Error("Isolated development profile and data directory required");
const out = { zotero: Zotero.version, ok: [], fail: [], notes: [], ms: {} };
const PAPERS = 300;
/** two frames at 60 Hz: a screen that takes longer is felt while scrolling */
const LIMIT = 34;

const win = Zotero.getMainWindow();
const host = dev.library.activeHost(win);
const view = dev.library.itemsViewOf(host);
const clock = win.performance;
const delay = (ms) => Zotero.Promise.delay(ms);
const prefKey = (name) => `extensions.zotero.zest.${name}`;
const COLUMNS = [
  "reading",
  "status",
  "rating",
  "tags",
  "textTags",
  "annots",
  "pubtags",
  "if",
  "venue",
  "authors",
  "citations",
  "remark",
];
const KEYS = COLUMNS.map((name) => name.toLowerCase());
const saved = new Map(
  COLUMNS.map((name) => [
    `column.${name}.enable`,
    Zotero.Prefs.get(prefKey(`column.${name}.enable`), true),
  ]),
);
const columnsBefore = dev.viewGroups.captureView(host, "before the probe");
const ids = [];

/** Draws what is in sight, with the layout that follows, and takes the time. */
const draw = (again) => {
  const start = clock.now();
  again();
  view.domEl?.getBoundingClientRect();
  win.document.documentElement.getBoundingClientRect();
  return clock.now() - start;
};
const summary = (times) => {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (part) => sorted[Math.floor((sorted.length - 1) * part)];
  return {
    median: +at(0.5).toFixed(1),
    p95: +at(0.95).toFixed(1),
    screens: sorted.length,
  };
};
const measure = async () => {
  const cold = [];
  const warm = [];
  for (let turn = 0; turn < 10; turn++) {
    const row = Math.floor((view.rowCount - 1) * (turn / 9));
    view.ensureRowIsVisible(row);
    await delay(60);
    // the first asks every column anew, the others only draw
    cold.push(
      draw(() => {
        view.invalidateRowCache(true);
        view.tree.invalidate();
      }),
    );
    for (let i = 0; i < 4; i++) warm.push(draw(() => view.tree.invalidate()));
  }
  return { cold: summary(cold), warm: summary(warm) };
};

try {
  await Zotero.DB.executeTransaction(async () => {
    for (let n = 0; n < PAPERS; n++) {
      const item = new Zotero.Item("journalArticle");
      item.libraryID = Zotero.Libraries.userLibraryID;
      item.setField(
        "title",
        `Zest drawing probe ${n}: a title of usual length`,
      );
      item.setField("publicationTitle", "Journal of Drawing Probes");
      item.setField("date", String(2000 + (n % 25)));
      item.setField(
        "extra",
        [
          `rate: ${n % 6}`,
          `Read_Status: ${n % 2 ? "Read" : "In Progress"}`,
          `Remark: What was found in paper ${n}`,
          `Citations: ${n * 7} (Crossref) [2026-12-30]`,
        ].join("\n"),
      );
      item.setCreators(
        ["Ada", "Ben", "Cho", "Dee"].map((firstName, i) => ({
          creatorType: "author",
          firstName,
          lastName: `Probe${(n + i) % 40}`,
        })),
      );
      for (let tag = 0; tag < 4; tag++)
        item.addTag(`#zest-probe/topic-${(n + tag) % 12}`);
      ids.push(await item.save());
    }
  });
  for (const id of ids.filter((_, n) => n % 2)) {
    const item = Zotero.Items.get(id);
    for (let page = 0; page < 24; page++)
      dev.readingStore.addSample(item.libraryID, item.key, "", page, 40, 24);
  }
  for (const [name] of saved) Zotero.Prefs.set(prefKey(name), true, true);
  await win.ZoteroPane.collectionsView.selectLibrary(
    Zotero.Libraries.userLibraryID,
  );
  await delay(1500);

  const show = async (columns) => {
    await dev.viewGroups.applyView(host, {
      id: "zest-drawing-probe",
      name: "probe",
      columns: [
        { dataKey: "title", ordinal: 0 },
        ...columns.map((dataKey, i) => ({
          dataKey,
          ordinal: i + 1,
          width: 80,
        })),
      ],
      sortField: "title",
      sortDirection: 1,
    });
    await delay(800);
  };
  await show(["firstCreator", "year", "publicationTitle"]);
  out.ms.zoteroOnly = await measure();
  await show(
    KEYS.map((key) => dev.registry.registeredDataKey(key)).filter(Boolean),
  );
  out.ms.allOfZest = await measure();
  out.drawn = {
    rowsInSight: win.document.querySelectorAll(
      "#zotero-items-tree .row, .zotero-items-tree .row",
    ).length,
    columns: win.document.querySelectorAll(
      ":is(#zotero-items-tree, .zotero-items-tree) .virtualized-table-header .cell",
    ).length,
    labels: win.document.querySelectorAll(".zest-badge").length,
  };
  (out.drawn.labels > 0 ? out.ok : out.fail).push("drawing.columnsAreThere");
  (out.ms.allOfZest.warm.median <= LIMIT ? out.ok : out.fail).push(
    "drawing.aScreenWithinTwoFrames",
  );
} finally {
  try {
    if (columnsBefore) await dev.viewGroups.applyView(host, columnsBefore);
  } catch (e) {
    out.notes.push(`columns: ${e}`);
  }
  for (const [name, value] of saved)
    if (value === undefined) Zotero.Prefs.clear(prefKey(name), true);
    else Zotero.Prefs.set(prefKey(name), value, true);
  for (const id of ids.filter((_, n) => n % 2)) {
    const item = Zotero.Items.get(id);
    if (item) await dev.readingStore.clearItem(item.libraryID, item.key);
  }
  await Zotero.Items.erase(ids);
}
return JSON.stringify(out, null, 1);

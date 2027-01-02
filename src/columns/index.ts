import { config } from "../../package.json";
import { readingStore, splitKey } from "../reading/store";
import { readingColumn } from "./reading";
import { statusColumn } from "./status";
import {
  ratingColumn,
  ratingDisplayMode,
  ratingListDisplayEnabled,
} from "./rating";
import { tagsColumn } from "./tags";
import { textTagsColumn } from "./textTags";
import { annotationsColumn } from "./annotations";
import { citationsColumn } from "./citations";
import { withinColumn } from "./within";
import { countAgain, startWithin, stopWithin } from "../links/within";
import { refsCounts } from "../links/refs";
import { remarkColumn } from "./remark";
import {
  authorsColumn,
  firstAuthorColumn,
  lastAuthorColumn,
  bumpAuthorsVersion,
} from "./authors";
import {
  publicationTagsColumn,
  impactFactorColumn,
  venueColumn,
} from "./pubTags";
import { startRankService, stopRankService } from "../rank";
import { refreshInfoSections } from "../panes/paneState";
import { loadDatasets } from "../rank/sources/localDataset";
import { startAnnotationWatch, stopAnnotationWatch } from "../annots/density";
import {
  registerColumn,
  unregisterColumn,
  unregisterAllColumns,
  refreshItems,
  refreshAllRows,
  redrawAll,
  sortLate,
  isRegistered,
  type ColumnSpec,
} from "./registry";
import { getPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { installTitleDecor, uninstallTitleDecor } from "./titleDecor";

/**
 * Column layer entry point: registers the Phase-B columns, wires the
 * reading store → row refresh, and reacts to prefs (enable/disable a
 * column = register/unregister; display prefs = repaint).
 */

const SPECS: Array<() => ColumnSpec> = [
  readingColumn,
  statusColumn,
  tagsColumn,
  textTagsColumn,
  annotationsColumn,
  publicationTagsColumn,
  impactFactorColumn,
  venueColumn,
  authorsColumn,
  firstAuthorColumn,
  lastAuthorColumn,
  citationsColumn,
  remarkColumn,
];

/** the columns whose order hangs on one and the same source */
const BY_READING = ["reading", "status"];
const BY_JOURNAL = ["pubtags", "if"];
const BY_AUTHOR = ["authors", "firstauthor", "lastauthor"];

const prefObservers: symbol[] = [];
let unsubStore: (() => void) | undefined;
let notifierID: string | undefined;

export function registerAllColumns() {
  for (const make of SPECS) {
    try {
      registerColumn(make());
    } catch (e) {
      ztoolkit.log("[columns] register failed", e);
    }
  }
  // reading data changed → refresh those rows
  unsubStore = readingStore.onChange((keys) => {
    const ids: number[] = [];
    for (const key of keys) {
      const [lib, itemKey] = splitKey(key);
      try {
        const id = Zotero.Items.getIDFromLibraryAndKey(lib, itemKey);
        if (id) ids.push(id as number);
      } catch {
        // unknown key (deleted item)
      }
    }
    if (ids.length > 400) refreshAllRows(...BY_READING);
    else if (ids.length) refreshItems(ids, { resort: BY_READING });
  });
  // tag colours live in the SyncedSetting `tagColors`; Zotero only repaints
  // rows on change (dataProvider output stays cached) → recompute ourselves.
  // priority 101 = after Zotero.Tags refreshed its colour cache (100).
  // Child attachments carry Zotero's own last-read stamp, which feeds the
  // derived read status of the PARENT row: a modified attachment refreshes it.
  notifierID = Zotero.Notifier.registerObserver(
    {
      notify: (event: string, type: string, ids: any[]) => {
        if (type === "tab") {
          if (event === "select") sortLate();
          return;
        }
        if (type === "setting") {
          if (ids.some((id) => String(id).endsWith("/tagColors")))
            refreshAllRows("tags", "texttags");
          return;
        }
        if (type === "item") countSoon();
        if (type === "item" && event === "modify") {
          const parents: number[] = [];
          for (const id of ids) {
            try {
              const it = Zotero.Items.get(Number(id)) as Zotero.Item | false;
              if (it && it.isAttachment() && it.parentID)
                parents.push(it.parentID);
            } catch {
              // gone
            }
          }
          if (parents.length) refreshItems(parents, { resort: ["status"] });
        }
      },
    },
    ["setting", "item", "tab"],
    `${config.addonRef}-columns`,
    101,
  );
  // prefs
  const P = config.prefsPrefix;
  const watchEnable = (specMake: () => ColumnSpec, pref: string) => {
    prefObservers.push(
      Zotero.Prefs.registerObserver(
        `${P}.${pref}`,
        () => {
          const spec = specMake();
          const on = !!Zotero.Prefs.get(`${P}.${pref}`, true);
          if (on && !isRegistered(spec.key)) registerColumn(spec);
          else if (!on && isRegistered(spec.key)) unregisterColumn(spec.key);
        },
        true,
      ),
    );
  };

  // Rating is the one list surface that can move into the native Title cell.
  // Register/unregister only our column and let Zotero retain the user's
  // persisted width, ordinal and hidden state; never rewrite tree prefs here.
  const syncRatingDisplayColumn = () => {
    const showColumn =
      ratingListDisplayEnabled() &&
      (ratingDisplayMode() === "column" || ratingDisplayMode() === "both");
    if (showColumn && !isRegistered("rating")) registerColumn(ratingColumn());
    else if (!showColumn && isRegistered("rating")) unregisterColumn("rating");
  };
  syncRatingDisplayColumn();
  watchEnable(readingColumn, "column.reading.enable");
  watchEnable(statusColumn, "column.status.enable");
  for (const p of ["column.rating.enable", "rating.display"]) {
    prefObservers.push(
      Zotero.Prefs.registerObserver(
        `${P}.${p}`,
        () => {
          syncRatingDisplayColumn();
          // The Title renderer reads this pref directly, so it needs a paint
          // even when no plugin column is currently registered.
          redrawAll();
        },
        true,
      ),
    );
  }
  watchEnable(tagsColumn, "column.tags.enable");
  watchEnable(textTagsColumn, "column.textTags.enable");
  watchEnable(annotationsColumn, "column.annots.enable");
  watchEnable(publicationTagsColumn, "column.pubtags.enable");
  watchEnable(impactFactorColumn, "column.if.enable");
  watchEnable(venueColumn, "column.venue.enable");
  watchEnable(authorsColumn, "column.authors.enable");
  watchEnable(firstAuthorColumn, "column.firstAuthor.enable");
  watchEnable(lastAuthorColumn, "column.lastAuthor.enable");
  watchEnable(citationsColumn, "column.citations.enable");
  // Only Refs can count who cites whom here, so the column comes and goes
  // with it. The number in the citations column leads to Refs as well.
  const syncWithin = () => {
    const on = refsCounts() && getPref("column.within.enable") !== false;
    if (on && !isRegistered("within")) registerColumn(withinColumn());
    else if (!on && isRegistered("within")) unregisterColumn("within");
  };
  startWithin(
    () => {
      syncWithin();
      redrawAll();
    },
    (ids) => refreshItems(ids, { resort: ["within"] }),
  );
  prefObservers.push(
    Zotero.Prefs.registerObserver(
      `${P}.column.within.enable`,
      syncWithin,
      true,
    ),
  );
  watchEnable(remarkColumn, "column.remark.enable");
  // journal ranks resolve in the background; repaint the rows that were
  // waiting, and re-sort once if the tree is sorted by one of these columns
  startRankService((ids) => refreshItems(ids, { resort: BY_JOURNAL }));
  void loadDatasets()
    .then(() => {
      if (!addon.data.alive) return;
      journalRowsChanged();
      refreshInfoSections();
    })
    .catch((error) => ztoolkit.log("[rank] dataset load failed", error));
  // annotation summaries are computed lazily; when a batch finishes (or the
  // user annotates something) repaint exactly those rows
  startAnnotationWatch((ids) => refreshItems(ids, { resort: ["annots"] }));
  // These two lists are the whole contract between the settings pane and the
  // item tree: Zotero fires pref observers on an EXACT name only — a
  // prefix/branch registration never fires (verified on 10.0) — so every
  // preference a column reads while drawing has to be named here or the
  // control is dead until something else happens to invalidate the tree.
  //   read in dataProvider → recompute (the row cache holds the old value)
  //   read in renderCell   → repaint
  // A colour-picker drag emits a stream of writes; both helpers are debounced.
  // author formatting changes both what is drawn AND the sort key, so the
  // memo has to be dropped before the rows are recomputed
  for (const p of [
    "authors.preset",
    "authors.count",
    "authors.order",
    "authors.given",
    "authors.initialsDot",
    "authors.markLast",
    "authors.lastMark",
    "authors.selfNames",
    "authors.separator",
    "authors.etAl",
    "authors.omitted",
  ]) {
    prefObservers.push(
      Zotero.Prefs.registerObserver(
        `${P}.${p}`,
        () => {
          bumpAuthorsVersion();
          refreshAllRows(...BY_AUTHOR);
        },
        true,
      ),
    );
  }
  // what is recomputed, and the columns that it can put in another order
  const recomputed: Record<string, string[]> = {
    "textTags.match": ["texttags", "tags"],
    // the Tags column hides what the #Tags column claims, so its cached rows
    // change when that column is switched on or off
    "column.textTags.enable": ["tags"],
    "rank.fields": ["pubtags"],
    "rank.sortBy": ["pubtags"],
    "rank.map": ["pubtags"],
    // toggling online lookups changes what dataProvider CAN return, so the
    // rows have to be recomputed — without this the toolbar switch looks dead
    // until something else happens to invalidate the tree
    "rank.autoFetch": BY_JOURNAL,
    // decides whether a cached record is still returned at all
    "rank.ttlDays": BY_JOURNAL,
    // Both preferences change the IF sort key as well as the visible number.
    "if.field": ["if"],
    "if.standardOnly": ["if"],
    // the derived read status is computed in dataProvider
    "status.derive": ["status"],
    "statusAuto.readThreshold": ["status"],
    "statusAuto.minMinutes": ["status"],
  };
  for (const [pref, resort] of Object.entries(recomputed)) {
    prefObservers.push(
      Zotero.Prefs.registerObserver(
        `${P}.${pref}`,
        () => refreshAllRows(...resort),
        true,
      ),
    );
  }
  for (const p of [
    "rank.colors",
    "rank.defaultColor",
    // decides which citation counts are drawn dimmed
    "cite.staleDays",
    "annots.style",
    "annots.color",
    "textTags.color",
    "nestedTags.linkSymbol",
    "heat.color",
    "reading.look",
    "titleDecor.unreadBold",
    "titleDecor.unreadIncludesEmpty",
    "rating.mark",
    "rating.option",
    "rating.color",
  ]) {
    prefObservers.push(
      Zotero.Prefs.registerObserver(`${P}.${p}`, () => redrawAll(), true),
    );
  }
}

/** What is known about the journals is another thing now, for all papers. */
export const journalRowsChanged = () => refreshAllRows(...BY_JOURNAL);

/** Papers come, go and are edited by the hundred. */
let recount: number | undefined;
function countSoon() {
  clearTimeout(recount);
  recount = setTimeout(countAgain, 1_000);
}

export function unregisterAll() {
  clearTimeout(recount);
  stopWithin();
  unsubStore?.();
  unsubStore = undefined;
  if (notifierID) {
    try {
      Zotero.Notifier.unregisterObserver(notifierID);
    } catch {
      // ignore
    }
    notifierID = undefined;
  }
  for (const s of prefObservers) {
    try {
      Zotero.Prefs.unregisterObserver(s);
    } catch {
      // ignore
    }
  }
  prefObservers.length = 0;
  stopAnnotationWatch();
  stopRankService();
  unregisterAllColumns();
  uninstallTitleDecor();
}

export { installTitleDecor, uninstallTitleDecor, refreshAllRows };

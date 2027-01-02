import { config } from "../package.json";
import { aiEnabled } from "./ai/service";
import { api } from "./api";
import { stopAuthorshipFetches } from "./authors/authorFetch";
import { clearAllAuthorFilters } from "./authors/authorMenu";
import { startCitations, stopCitations } from "./cite";
import {
  installTitleDecor,
  refreshAllRows,
  registerAllColumns,
  uninstallTitleDecor,
  unregisterAll as unregisterColumns,
} from "./columns";
import { forgetRegistrations } from "./columns/registry";
import {
  installSorting,
  uninstallAllSorting,
  uninstallSorting,
} from "./columns/sorting";
import { zestConfig } from "./core/config";
import { zestDB } from "./core/db";
import { tidySecrets } from "./core/secrets";
import { cache } from "./core/storage";
import {
  hasLibraryViews,
  hostsOf,
  itemsViewOf,
  libraryViewCount,
} from "./host/library";
import type { Feature, Stop } from "./kit/features";
import { winter } from "./kit/snow";
import {
  installExportPatch,
  uninstallExportPatch,
} from "./modules/exportPatch";
import {
  OFFER_PREFS,
  offerTables,
  startTableOffer,
} from "./modules/journalTables";
import { registerMenus, unregisterMenus } from "./modules/menus";
import { stopAbstractFetches } from "./panes/abstractSource";
import { stopAbstractTranslations } from "./panes/abstractTranslation";
import { forgetAIReading } from "./panes/aiReading";
import {
  registerAnnotSection,
  unregisterAnnotSection,
} from "./panes/annotSection";
import { registerInfoSection } from "./panes/infoSection";
import { refreshInfoSections, unregisterPanes } from "./panes/paneState";
import { closeAllRatingImports, closeRatingImport } from "./panes/ratingImport";
import { registerReadingSection } from "./panes/readingSection";
import { displayFields } from "./rank/rank";
import { repairEmptyThemeSetting } from "./reader/themes";
import { readingStore } from "./reading/store";
import { readingTracker } from "./reading/tracker";
import { setPrefPaneID } from "./settings/open";
import { disposeSettings } from "./settings/pane";
import { syntheses } from "./synthesis/store";
import { clearAllLabelFilters } from "./tags/labelFilter";
import {
  installTagOptionsMenu,
  uninstallTagOptionsMenu,
} from "./tags/optionsMenu";
import {
  isTreeShown,
  refreshAllTagTrees,
  setTreeShown,
  syncTagPanes,
  uninstallAllTagTrees,
} from "./tags/nestedTree";
import { clearTagCache } from "./tags/scope";
import { iconFile } from "./ui/icons";
import { removeAllNotices } from "./ui/notices";
import { openPopup, removePopups } from "./ui/popup";
import {
  applyRootFlags,
  registerStyles,
  syncAccent,
  unregisterStyles,
} from "./ui/styles";
import { uninstallAllToolbarMenus } from "./ui/toolbarMenu";
import { getString, linkMessages, unlinkMessages } from "./utils/locale";
import { getPref, setPref } from "./utils/prefs";
import { forgetColumnSets, startColumnSets } from "./views/columnSets";
import { clearItemFilters } from "./views/itemFilter";
import { releaseLibraryView } from "./views/libraryViews";
import {
  installRevealGuard,
  uninstallAllRevealGuards,
  uninstallRevealGuard,
} from "./views/reveal";
import { installViewMenu, uninstallViewMenu } from "./views/viewMenu";
import {
  installViewShortcuts,
  uninstallViewShortcuts,
} from "./views/viewShortcuts";
import { finishNotes } from "./workbench/notes";
import { closeWorkbenches } from "./workbench/window";

/**
 * Everything Zest adds to Zotero: what comes first, and how each goes again.
 * They start one after the other and end in the opposite order, so a feature
 * may use everything above it.
 */

/* ---- preferences ---- */

/** Zotero tells of exact names only. Returns what stops it. */
function follow(names: string[], run: () => void): () => void {
  const observers = names.map((name) =>
    Zotero.Prefs.registerObserver(
      name.startsWith("extensions.") ? name : `${config.prefsPrefix}.${name}`,
      run,
      true,
    ),
  );
  return () => {
    for (const observer of observers) Zotero.Prefs.unregisterObserver(observer);
  };
}

const together =
  (...stops: Array<() => unknown>): Stop =>
  () => {
    for (const stop of stops)
      try {
        stop();
      } catch (e) {
        ztoolkit.log("[shutdown] a part could not be ended", e);
      }
  };

const eachWindow = (run: (win: Window) => void) => {
  for (const win of Zotero.getMainWindows()) run(win as unknown as Window);
};

/** Settings that were dropped with the choice they stood for. */
const RETIRED_PREFS = [
  "heat.opacity",
  "if.progress",
  "if.style",
  "rank.opacity",
  "rank.textColor",
  "textTags.textColor",
];

/**
 * What a new reader sees from the first day, besides the columns that ship
 * switched on. It can't ship that way: see column.pubtags.enable in prefs.js.
 */
const FIRST_COLUMNS = [
  "column.pubtags.enable",
  "column.citations.enable",
] as const;

/** Zest has never run in this profile. To be asked before its file is opened. */
async function isNew(): Promise<boolean> {
  if (getPref("migrated")) return false;
  try {
    return !!zestDB.path && !(await IOUtils.exists(zestDB.path));
  } catch {
    return false;
  }
}

/** The journal column of 1.0.9 and older, and of 1.4.5 and older. */
const OLD_RANK_FIELDS = ["sciup,sciif,sci", "sciup,sci,sciif"];

/** Preferences that changed meaning between releases, each moved over once. */
function migratePrefs() {
  for (const name of RETIRED_PREFS)
    Zotero.Prefs.clear(`${config.prefsPrefix}.${name}`, true);
  const moved = getPref("migrated") as number;
  if (moved >= 2) return;
  // one switch used to stand for everything but the annotations
  if (moved < 1 && getPref("info.enable") === false)
    setPref("reading.section", false);
  // what an older version came with is no wish for CAS; written from now on it is
  if (OLD_RANK_FIELDS.includes(displayFields().join(",").toLowerCase()))
    Zotero.Prefs.clear(`${config.prefsPrefix}.rank.fields`, true);
  setPref("migrated", 2);
}

/* ---- what is saved ---- */

/** Disk-read recovery must settle before another copy may load the config. */
let configRead: Promise<unknown> | undefined;
/** What another copy waits for; the syntheses are all written by then. */
export const filesSettled = () =>
  Promise.allSettled([configRead, syntheses.shutdown()]);

async function openFiles() {
  // Retain this exact promise: an early cache failure must not make a
  // still-running config read/recovery look settled during shutdown.
  configRead = zestConfig.init();
  await Promise.all([configRead, cache.init()]).catch((e) =>
    ztoolkit.log("[startup] config failed", e),
  );
  return () => cache.shutdown();
}

async function saveReading() {
  try {
    await readingStore.shutdown();
  } catch (e) {
    ztoolkit.log("[shutdown] store flush failed", e);
  }
  await zestDB.close();
}

/** What the reader put together in 证据综合. */
async function openSyntheses() {
  await syntheses.init();
  return saveSyntheses;
}
const saveSyntheses = () => syntheses.shutdown();

/** Also a database that could not be read has to be closed. */
async function openReading() {
  try {
    await zestDB.init();
    await readingStore.load();
    // The paper selected at startup may have rendered before its record.
    if (addon.data.alive) refreshInfoSections();
  } catch (e) {
    ztoolkit.log("[startup] db failed", e);
    Zotero.logError(e as Error);
  }
  return saveReading;
}

/* ---- what Zotero has to be told ---- */

/** Zest's own pane in Zotero's settings window. */
async function registerSettings() {
  const id = await Zotero.PreferencePanes.register({
    label: config.addonName,
    image: iconFile("favicon.png"),
    src: `${rootURI}content/preferences.xhtml`,
    pluginID: config.addonID,
  });
  if (typeof id === "string") setPrefPaneID(id);
}

/** Item-pane sections appear in the order they are registered. */
function registerPanes() {
  unregisterPanes();
  unregisterAnnotSection();
  registerReadingSection();
  registerAnnotSection();
  registerInfoSection();
}

/** the panel reads these while rendering; a change repaints the open panes */
const PANE_PREFS = [
  "reading.section",
  "annots.section",
  "info.enable",
  "info.abstract",
  "translate.service",
  "info.affiliations.autoFetch",
  "authors.order",
  "authors.given",
  "authors.initialsDot",
  "authors.selfNames",
  "authors.markLast",
  "authors.separator",
  "authors.etAl",
  "authors.omitted",
  "if.field",
  "rank.fields",
  "rank.map",
  "rank.autoFetch",
  "rank.colors",
  "rank.defaultColor",
  "status.derive",
  "textTags.match",
  "textTags.color",
  "nestedTags.linkSymbol",
  "rating.mark",
  "rating.option",
  "rating.color",
  "heat.color",
  "matrix.colorNames",
  "ai.enable",
  "ai.service",
];

/**
 * Resolve when an item tree (and its VirtualizedTable) exists, or after ~15 s.
 * A Zotero 11 window without any library tab has no tree to wait for.
 *
 * Each registerColumn() makes Zotero refresh every ItemTree instance, and an
 * instance without a rendered `tree` throws inside Zotero's notify handler
 * (observed on 10.0 at startup), which stalls the DB transaction queue.
 */
async function whenItemTreeReady(): Promise<void> {
  for (let i = 0; i < 60 && addon.data.alive; i++) {
    try {
      const win = Zotero.getMainWindow() as unknown as Window | null;
      if (win && hasLibraryViews(win) && !libraryViewCount(win)) return;
      if (win && hostsOf(win).some((host) => itemsViewOf(host)?.tree)) return;
    } catch {
      // window not ready
    }
    await Zotero.Promise.delay(250);
  }
}

async function registerColumns() {
  await whenItemTreeReady();
  if (!addon.data.alive) return;
  forgetRegistrations();
  unregisterColumns();
  registerAllColumns();
  // what is drawn in the Title column went with the columns
  eachWindow((win) => {
    if (hostsOf(win).length) installTitleDecor(win);
  });
}

/* ---- the tag tree ---- */

/**
 * the tag tree reads its prefs once, at mount — without these the
 * settings-pane checkboxes only take effect after a restart
 */
const followTagPrefs = () =>
  together(
    follow(["nestedTags.show"], () => {
      const want = isTreeShown();
      eachWindow((win) => {
        for (const host of hostsOf(win)) setTreeShown(host, want);
      });
    }),
    // which tab the pane shows is a pref like any other: Settings, the tab
    // itself and a hand-edited pref must all land the same way
    follow(["nestedTags.tab"], () => syncTagPanes()),
    follow(
      [
        "nestedTags.linkSymbol",
        "nestedTags.sort",
        // the tree parses the same match rule as the #Tags column
        "textTags.match",
        // a colour set before Zest had its own palette
        "textTags.color",
        // the tree follows Zotero's own "Display All Tags" switch
        "extensions.zotero.tagSelector.displayAllTags",
      ],
      () => refreshAllTagTrees(),
    ),
    // the tag cache keeps one list per mode, but a mode change must not
    // leave a filter running on lists computed the other way
    follow(
      [
        "nestedTags.matchChildTags",
        "extensions.zotero.tagSelector.showAutomatic",
      ],
      () => {
        clearTagCache();
        refreshAllTagTrees();
      },
    ),
    uninstallAllTagTrees,
  );

/* ---- the looks ---- */

/** The words and the looks of everything else in this window. */
export function dress(win: Window) {
  linkMessages(win);
  registerStyles(win);
  applyRootFlags(win, !!getPref("tags.hideInTitle"));
}

const followLooks = () =>
  together(
    follow(["ui.accent"], () => syncAccent()),
    follow(["tags.hideInTitle"], () =>
      eachWindow((win) => applyRootFlags(win, !!getPref("tags.hideInTitle"))),
    ),
  );

/* ---- the list ---- */

/** A part of a window that one function puts there and another takes away. */
const inWindow =
  (add: (win: Window) => void, remove: (win: Window) => void) =>
  (main: _ZoteroTypes.MainWindow) => {
    const win = main as unknown as Window;
    add(win);
    return () => remove(win);
  };

function stopLookups() {
  stopAuthorshipFetches();
  stopAbstractFetches();
  return stopAbstractTranslations();
}

export const features: readonly Feature[] = [
  {
    id: "looks",
    start: followLooks,
    window: inWindow(dress, (win) => {
      removePopups(win);
      unregisterStyles(win);
      unlinkMessages(win);
    }),
  },
  {
    id: "old settings",
    async start() {
      if (await isNew()) for (const name of FIRST_COLUMNS) setPref(name, true);
      migratePrefs();
    },
  },
  { id: "keys", start: () => void tidySecrets() },
  {
    id: "settings and cache files",
    start: openFiles,
    quit: () => cache.shutdown(),
  },
  { id: "syntheses", start: openSyntheses, quit: saveSyntheses },
  { id: "reading record", start: openReading, quit: saveReading },
  {
    id: "tracker",
    start() {
      if (getPref("tracker.enable")) readingTracker.start();
      return together(
        follow(["tracker.enable"], () => {
          if (getPref("tracker.enable")) readingTracker.start();
          else readingTracker.stop();
        }),
        follow(["tracker.sampleSeconds"], () => {
          if (readingTracker.running) readingTracker.restartTimer();
        }),
        () => readingTracker.stop(),
      );
    },
    quit: () => readingTracker.stop(),
  },
  {
    // `Zotero.Zest.api`, for Better Notes templates, Actions & Tags scripts,
    // Tools ▸ Run JavaScript and Refs. Published after the reading store has
    // loaded, so a caller never reads a half-filled record.
    id: "api",
    start() {
      addon.api = api;
      return () => {
        delete addon.api;
      };
    },
  },
  {
    id: "citations",
    start() {
      startCitations();
      return stopCitations;
    },
    quit: stopCitations,
  },
  { id: "lookups", start: () => stopLookups, quit: stopLookups },
  {
    id: "settings pane",
    registered: registerSettings,
    start: () => disposeSettings,
  },
  {
    id: "item pane",
    registered: registerPanes,
    start: () =>
      together(
        // before it is drawn again: nothing of it goes on unseen
        follow(["ai.enable"], () => aiEnabled() || forgetAIReading()),
        follow(PANE_PREFS, () => refreshInfoSections()),
        unregisterAnnotSection,
        unregisterPanes,
        forgetAIReading,
      ),
  },
  {
    id: "menus",
    registered() {
      unregisterMenus();
      registerMenus();
    },
    start: () => unregisterMenus,
  },
  {
    // an empty `readerCustomThemes` array fails the whole settings upload with
    // a 400; older Zest builds could write one when the last preset was
    // removed, so clear it before the first sync of the session
    id: "reader themes",
    start: () =>
      void repairEmptyThemeSetting().catch((e) =>
        ztoolkit.log("[reader] theme repair failed", e),
      ),
  },
  {
    id: "export",
    start() {
      installExportPatch();
      return uninstallExportPatch;
    },
  },
  {
    id: "layout menu",
    window: inWindow(installViewMenu, uninstallViewMenu),
  },
  {
    id: "layout keys",
    window: inWindow(installViewShortcuts, uninstallViewShortcuts),
  },
  {
    id: "tag tree",
    start: followTagPrefs,
    window: inWindow(installTagOptionsMenu, uninstallTagOptionsMenu),
  },
  {
    id: "reveal guard",
    start: () => uninstallAllRevealGuards,
    window: inWindow(installRevealGuard, uninstallRevealGuard),
  },
  {
    id: "sorting",
    start: () => uninstallAllSorting,
    window: inWindow(installSorting, uninstallSorting),
  },
  {
    // they are added as they load (views/libraryViews.ts)
    id: "library views",
    start: () =>
      together(
        clearItemFilters,
        clearAllLabelFilters,
        clearAllAuthorFilters,
        removeAllNotices,
        uninstallAllToolbarMenus,
      ),
    window: inWindow(
      () => undefined,
      (win) => {
        for (const host of hostsOf(win)) releaseLibraryView(host);
        uninstallTitleDecor(win);
      },
    ),
  },
  winter({
    wish: () => getString("snow-wish"),
    hint: () => getString("snow-hint"),
    menu: (win, { screenX, screenY }, off) =>
      openPopup(win, [{ label: getString("snow-off"), run: off }], {
        screenX,
        screenY,
      }),
  }),
  { id: "notes", start: () => finishNotes, quit: finishNotes },
  { id: "workbench", start: () => closeWorkbenches },
  {
    id: "rating import",
    start: () => closeAllRatingImports,
    window: inWindow(() => undefined, closeRatingImport),
    quit: closeAllRatingImports,
  },
  {
    id: "columns",
    registered: registerColumns,
    start: () =>
      together(unregisterColumns, () => {
        refreshAllRows();
      }),
  },
  {
    // after the columns, which read the tables that are here
    id: "journal tables",
    start: () =>
      together(
        startTableOffer(),
        follow(OFFER_PREFS, () => offerTables()),
      ),
  },
  {
    // after the columns, which the layouts need, and gone before them
    id: "collection layouts",
    start: startColumnSets,
    window: inWindow(() => undefined, forgetColumnSets),
  },
];

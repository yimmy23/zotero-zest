import { config } from "../package.json";
import { guard } from "./utils/guard";
import { initLocale } from "./utils/locale";
import { api } from "./api";
import { startCitations, stopCitations } from "./cite";
import {
  registerPrefsScripts,
  onPrefsCommand,
} from "./modules/preferenceScript";
import {
  registerDevEval,
  uninstallDevEval,
  installStartupConsoleProbe,
  devMark,
} from "./modules/devEval";
import { registerMenus, unregisterMenus, setPrefPaneID } from "./modules/menus";
import {
  installExportPatch,
  uninstallExportPatch,
} from "./modules/exportPatch";
import {
  registerStyles,
  unregisterStyles,
  applyRootFlags,
  syncAccent,
} from "./ui/styles";
import {
  restoreGraphPane,
  hideGraphPane,
  showGraphPane,
  isGraphVisible,
  refreshGraphPanes,
  applyGraphHeight,
  uninstallGraphPanes,
} from "./graph/pane";
import {
  installToolbarMenu,
  syncToolbarMenus,
  uninstallToolbarMenu,
  uninstallAllToolbarMenus,
} from "./ui/toolbarMenu";
import {
  installTagTree,
  uninstallTagTree,
  installTagOptionsMenu,
  uninstallTagOptionsMenu,
  uninstallAllTagTrees,
  uninstallAllTagOptionsMenus,
  syncTagPanes,
  isTreeShown,
  setTreeShown,
  refreshAllTagTrees,
} from "./tags/nestedTree";
import { clearItemFilters, clearWindowFilters } from "./views/itemFilter";
import { clearAuthorFilter, clearAllAuthorFilters } from "./authors/authorMenu";
import { clearTagCache } from "./tags/scope";
import {
  installRevealGuard,
  uninstallRevealGuard,
  uninstallAllRevealGuards,
} from "./views/reveal";
import {
  installViewMenu,
  uninstallViewMenu,
  uninstallAllViewMenus,
  installViewShortcuts,
  uninstallViewShortcuts,
  uninstallAllViewShortcuts,
} from "./views/viewGroups";
import {
  installCollectionCounts,
  uninstallCollectionCounts,
  uninstallAllCollectionCounts,
  syncCollectionCounts,
  sweepBadgesIn as sweepCollectionBadgesIn,
} from "./views/collectionCounts";
import { repairEmptyThemeSetting } from "./reader/themes";
import {
  restoreSidebar,
  showSidebar,
  hideSidebar,
  isSidebarOpen,
  syncNativeBarVisibility,
  applySidebarWidth,
  uninstallSidebars,
} from "./tabs/sidebar";
import {
  registerAnnotSection,
  unregisterAnnotSection,
} from "./panes/annotSection";
import {
  registerInfoSection,
  unregisterInfoSection,
  refreshInfoSections,
} from "./panes/infoSection";
import { closeStatsDialog } from "./panes/statsDialog";
import { closeMatrix } from "./panes/annotMatrix";
import { closeRatingImport, closeAllRatingImports } from "./panes/ratingImport";
import {
  registerSidebarSections,
  unregisterSidebarSections,
  closeSidebarSectionsForWindow,
} from "./panes/sidebarSections";
import { stopAuthorshipFetches } from "./graph/authorFetch";
import { stopAbstractFetches } from "./panes/abstractSource";
import { stopAbstractTranslations } from "./panes/abstractTranslation";
import { getPref } from "./utils/prefs";
import { zestDB } from "./core/db";
import { cache } from "./core/storage";
import { zestConfig } from "./core/config";
import {
  startDatasetSession,
  stopDatasetOperations,
  finishDatasetSession,
} from "./rank/sources/localDataset";
import { readingStore } from "./reading/store";
import { readingTracker } from "./reading/tracker";
import {
  registerAllColumns,
  unregisterAll as unregisterColumns,
  installTitleDecor,
  uninstallTitleDecor,
  refreshAllRows,
} from "./columns";
import { forgetRegistrations } from "./columns/registry";

let prefObservers: symbol[] = [];
let pluginObserver: { shutdown: (p: { id: string }) => void } | undefined;

/** Stop this copy from reacting to any later plugin-shutdown sweep. */
function stopPluginSweep() {
  if (!pluginObserver) return;
  try {
    (Zotero as any).Plugins?.removeObserver?.(pluginObserver);
  } catch {
    // Zotero may already be dismantling the observer service
  }
  pluginObserver = undefined;
}

/**
 * Preference keys that changed meaning between releases, migrated once.
 * Legacy IF heat/bar displays become percentile markers; number-only stays.
 * The older `if.progress=false` setting also keeps a bare number.
 */
function migratePrefs() {
  const P = config.prefsPrefix;
  try {
    const old = `${P}.if.progress`;
    if (Services.prefs.prefHasUserValue(old)) {
      const on = Zotero.Prefs.get(old, true);
      if (on === false && !Services.prefs.prefHasUserValue(`${P}.if.style`)) {
        Zotero.Prefs.set(`${P}.if.style`, "none", true);
      }
      Zotero.Prefs.clear(old, true);
    }
    const style = Zotero.Prefs.get(`${P}.if.style`, true);
    if (style === "heat" || style === "bar") {
      Zotero.Prefs.set(`${P}.if.style`, "percentile", true);
    }
  } catch (e) {
    ztoolkit.log("[startup] pref migration failed", e);
  }
}

/**
 * Zotero strips EVERY registration made under our plugin ID — item-tree
 * columns, item-pane sections, menus, reader listeners, the settings pane —
 * when a copy of the plugin finishes shutting down (PluginAPIBase & co. listen
 * on Zotero.Plugins). On an in-place upgrade the outgoing copy's async
 * teardown can finish AFTER this copy has already registered, which takes this
 * copy's registrations with it while every preference still says "on". Zotero
 * notifies observers in registration order, so ours runs after the sweep:
 * while this copy is alive, put everything back.
 */
function watchPluginSweep() {
  if (
    pluginObserver ||
    typeof (Zotero as any).Plugins?.addObserver !== "function"
  )
    return;
  pluginObserver = {
    shutdown: ({ id }) => {
      if (id !== config.addonID || !addon.data.alive) return;
      // let the sweep finish (observers may still be running) before re-adding
      Zotero.Promise.delay(50).then(() => {
        if (!addon.data.alive) return;
        try {
          ztoolkit.log(
            "[startup] re-registering after another copy's shutdown",
          );
          forgetRegistrations();
          unregisterColumns();
          registerAllColumns();
          unregisterInfoSection();
          unregisterAnnotSection();
          unregisterSidebarSections();
          registerInfoSection();
          registerAnnotSection();
          registerSidebarSections();
          unregisterMenus();
          registerMenus();
          // The first upgrade from an older release can still run its unowned
          // DOM cleanup. Restore the current copy after that outgoing sweep.
          for (const win of Zotero.getMainWindows()) {
            const w = win as unknown as Window;
            registerStyles(w);
            applyRootFlags(w, !!getPref("tags.hideInTitle"));
            installToolbarMenu(w);
          }
          syncTagPanes();
          syncNativeBarVisibility();
          // Older releases schedule an unconditional badge sweep at 600 ms.
          Zotero.Promise.delay(700).then(() => {
            if (addon.data.alive) syncCollectionCounts();
          });
          void Zotero.PreferencePanes.register({
            pluginID: config.addonID,
            src: rootURI + "content/preferences.xhtml",
            label: config.addonName,
            image: `chrome://${config.addonRef}/content/icons/favicon.png`,
          }).then((id) => {
            if (typeof id === "string") setPrefPaneID(id);
          });
        } catch (e) {
          ztoolkit.log("[startup] re-registration failed", e);
        }
      });
    },
  };
  (Zotero as any).Plugins.addObserver(pluginObserver);
}

async function onStartup() {
  installStartupConsoleProbe();
  await Promise.all([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);
  if (!addon.data.alive) return;
  // An outgoing copy may still be committing a local dataset. Do not load a
  // stale config snapshot or start another writer until its shutdown settles.
  await startDatasetSession();
  if (!addon.data.alive) return;

  registerDevEval();
  startCitations();
  migratePrefs();
  watchPluginSweep();

  // every startup step individually guarded: one failing registration must
  // not take the whole plugin down
  const step = (name: string, fn: () => void | Promise<void>) => {
    devMark(`step ${name} begin`);
    try {
      const r = fn();
      if (r && typeof (r as Promise<void>).catch === "function") {
        (r as Promise<void>)
          .then(() => devMark(`step ${name} done`))
          .catch((e) => fail(name, e));
      } else {
        devMark(`step ${name} done`);
      }
    } catch (e) {
      fail(name, e);
    }
  };
  const fail = (name: string, e: unknown) => {
    ztoolkit.log(`[startup] ${name} failed`, e);
    try {
      Zotero.logError(e as any);
    } catch {
      // ignore
    }
  };

  step("locale", () => initLocale());
  // config + derived-data cache: both are plain JSON files next to
  // zotero.sqlite. Steps run concurrently, so anything that READS them (the
  // columns, the tag rules) must await this promise rather than assume it
  // finished first.
  const configInit = zestConfig.init();
  // Retain this exact promise: an early cache failure must not make a
  // still-running config read/recovery look settled during shutdown.
  configSettled = configInit;
  const configReady = Promise.all([configInit, cache.init()]).catch((e) => {
    ztoolkit.log("[startup] config failed", e);
  });
  step("config", async () => {
    await configReady;
  });
  step("prefsPane", async () => {
    const id = await Zotero.PreferencePanes.register({
      pluginID: config.addonID,
      src: rootURI + "content/preferences.xhtml",
      label: config.addonName,
      image: `chrome://${config.addonRef}/content/icons/favicon.png`,
    });
    if (typeof id === "string") setPrefPaneID(id);
  });
  // storage: open DB + load the in-memory index (async; columns refresh
  // themselves when the store reports the load)
  const storeReady = (async () => {
    await zestDB.init();
    await readingStore.load();
  })();
  step("db", () => storeReady);
  startupSettled = Promise.allSettled([configReady, storeReady]);
  // Register columns only once the main item tree is mounted: each
  // registerColumn() makes Zotero refresh every ItemTree instance, and an
  // instance without a rendered `tree` throws inside Zotero's notify handler
  // (observed on 10.0 at startup), which stalls the DB transaction queue.
  step("columns", async () => {
    await configReady;
    await whenItemTreeReady();
    if (!addon.data.alive) return;
    registerAllColumns();
  });
  step("itemPane", () => {
    registerInfoSection();
    registerAnnotSection();
    registerSidebarSections();
  });
  // `Zotero.Zest.api` — the surface Better Notes templates, Actions & Tags
  // scripts and Tools ▸ Run JavaScript call. Published after the reading store
  // has loaded, so a caller never reads a half-filled record; it disappears
  // with `Zotero.Zest` on shutdown.
  step("api", async () => {
    await storeReady.catch(() => undefined);
    if (addon.data.alive) addon.api = api;
  });
  step("reader", () => {
    // an empty `readerCustomThemes` array fails the whole settings upload with
    // a 400; older Zest builds could write one when the last preset was
    // removed, so clear it before the first sync of the session
    void repairEmptyThemeSetting().catch((e) =>
      ztoolkit.log("[reader] theme repair failed", e),
    );
  });
  step("menus", () => registerMenus());
  step("exportPatch", () => installExportPatch());
  step("tracker", () => {
    if (getPref("tracker.enable")) readingTracker.start();
  });
  step("prefObservers", () => {
    const P = config.prefsPrefix;
    prefObservers.push(
      Zotero.Prefs.registerObserver(
        `${P}.tracker.enable`,
        () => {
          if (getPref("tracker.enable")) readingTracker.start();
          else readingTracker.stop();
        },
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.tracker.sampleSeconds`,
        () => readingTracker.running && readingTracker.restartTimer(),
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.collectionCounts.enable`,
        () => syncCollectionCounts(),
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.collectionCounts.mode`,
        () => syncCollectionCounts(),
        true,
      ),
      // the tab sidebar, the tag tree and the graph read their prefs once, at
      // mount — without these the settings-pane checkboxes only take effect
      // after a restart
      Zotero.Prefs.registerObserver(`${P}.ui.accent`, () => syncAccent(), true),
      ...["stats", "matrix", "graph"].map((kind) =>
        Zotero.Prefs.registerObserver(
          `${P}.sidebar.${kind}`,
          guard("sidebar preference", () => registerSidebarSections()),
          true,
        ),
      ),
      Zotero.Prefs.registerObserver(
        `${P}.tabs.sidebar`,
        () => {
          const want = !!getPref("tabs.sidebar");
          for (const win of Zotero.getMainWindows()) {
            const w = win as unknown as Window;
            if (want === isSidebarOpen(w)) continue;
            if (want) showSidebar(w);
            else hideSidebar(w, false);
          }
        },
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.tabs.hideNative`,
        () => syncNativeBarVisibility(),
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.nestedTags.show`,
        () => {
          const want = isTreeShown();
          for (const win of Zotero.getMainWindows()) {
            setTreeShown(win as unknown as Window, want);
          }
        },
        true,
      ),
      // which tab the pane shows is a pref like any other: Settings, the tab
      // itself and a hand-edited pref must all land the same way
      Zotero.Prefs.registerObserver(
        `${P}.nestedTags.tab`,
        () => syncTagPanes(),
        true,
      ),
      ...[
        `${P}.nestedTags.linkSymbol`,
        `${P}.nestedTags.sort`,
        // the tree parses the same match rule as the #Tags column
        `${P}.textTags.match`,
        // the tree follows Zotero's own "Display All Tags" switch
        "extensions.zotero.tagSelector.displayAllTags",
      ].map((p) =>
        Zotero.Prefs.registerObserver(p, () => refreshAllTagTrees(), true),
      ),
      // the tag cache keeps one list per mode, but a mode change must not
      // leave a filter running on lists computed the other way
      ...[
        `${P}.nestedTags.matchChildTags`,
        "extensions.zotero.tagSelector.showAutomatic",
      ].map((p) =>
        Zotero.Prefs.registerObserver(
          p,
          () => {
            clearTagCache();
            refreshAllTagTrees();
          },
          true,
        ),
      ),
      ...[
        "graph.mode",
        "graph.maxNodes",
        "graph.authorRoles",
        "graph.minShared",
      ].map((p) =>
        Zotero.Prefs.registerObserver(
          `${P}.${p}`,
          () => refreshGraphPanes(),
          true,
        ),
      ),
      // a height change is a resize, not a rebuild
      Zotero.Prefs.registerObserver(
        `${P}.graph.height`,
        () => applyGraphHeight(),
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.tabs.width`,
        () => applySidebarWidth(),
        true,
      ),
      // the panel reads these while rendering; a change repaints the open panes
      ...[
        "info.enable",
        "info.abstract",
        "info.affiliations.autoFetch",
        "if.field",
      ].map((p) =>
        Zotero.Prefs.registerObserver(
          `${P}.${p}`,
          () => refreshInfoSections(),
          true,
        ),
      ),
      Zotero.Prefs.registerObserver(
        `${P}.graph.visible`,
        () => {
          const want = !!getPref("graph.visible");
          for (const win of Zotero.getMainWindows()) {
            const w = win as unknown as Window;
            if (want === isGraphVisible(w)) continue;
            if (want) showGraphPane(w);
            else hideGraphPane(w, false);
          }
          syncToolbarMenus();
        },
        true,
      ),
      Zotero.Prefs.registerObserver(
        `${P}.tags.hideInTitle`,
        () => {
          for (const win of Zotero.getMainWindows()) {
            applyRootFlags(
              win as unknown as Window,
              !!getPref("tags.hideInTitle"),
            );
          }
        },
        true,
      ),
    );
  });

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );
  devMark("windows loaded");
  addon.data.initialized = true;
}

/** Resolve when the main window's item tree (and its VirtualizedTable) exists, or after ~15 s. */
async function whenItemTreeReady(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const win = Zotero.getMainWindow() as any;
      if (win?.ZoteroPane?.itemsView?.tree) return;
    } catch {
      // window not ready
    }
    await Zotero.Promise.delay(250);
  }
}

/**
 * Resolve once THIS window's panes exist (or after ~15 s).
 *
 * `onMainWindowLoad` fires while a second window is still building: its
 * `ZoteroPane.itemsView` / `collectionsView` are undefined for a moment, and
 * every binding that needs them used to bail out silently — so a second window
 * came up with no tag tree, no counts, no graph and no tab sidebar until the
 * user restarted Zotero.
 */
async function whenPaneReady(win: Window): Promise<boolean> {
  for (let i = 0; i < 60; i++) {
    if (win.closed) return false;
    try {
      const pane = (win as any).ZoteroPane;
      if (pane?.itemsView && pane?.collectionsView) return true;
    } catch {
      // still building
    }
    await Zotero.Promise.delay(250);
  }
  return !win.closed;
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  win.MozXULElement.insertFTLIfNeeded(`${config.addonRef}-addon.ftl`);
  const w = win as unknown as Window;
  registerStyles(w);
  applyRootFlags(w, !!getPref("tags.hideInTitle"));
  installTitleDecor(w);
  installViewMenu(w);
  installViewShortcuts(w);
  // everything below reads ZoteroPane's trees
  if (!(await whenPaneReady(w))) return;
  if (!addon.data.alive) return;
  installTagTree(w);
  installTagOptionsMenu(w);
  installRevealGuard(w);
  sweepCollectionBadgesIn(w);
  installCollectionCounts(w);
  restoreGraphPane(w);
  installToolbarMenu(w);
  restoreSidebar(w);
}

async function onMainWindowUnload(win: Window): Promise<void> {
  closeRatingImport(win);
  uninstallCollectionCounts(win);
  uninstallViewMenu(win);
  uninstallViewShortcuts(win);
  uninstallTagTree(win);
  uninstallTagOptionsMenu(win);
  uninstallRevealGuard(win);
  hideGraphPane(win, false);
  uninstallToolbarMenu(win);
  hideSidebar(win, false);
  closeSidebarSectionsForWindow(win);
  clearWindowFilters(win);
  clearAuthorFilter(win);
  uninstallTitleDecor(win);
  unregisterStyles(win);
}

/** lets shutdown wait for the async startup inits instead of racing them */
let startupSettled: Promise<unknown> | undefined;
/** Disk-read recovery must settle before another copy may load the config. */
let configSettled: Promise<unknown> | undefined;

async function onShutdown() {
  // first thing: nothing that is still awaiting a startup wait may install
  // anything from here on
  addon.data.alive = false;
  void stopDatasetOperations();
  try {
    stopCitations();
    stopAuthorshipFetches();
    stopAbstractFetches();
    stopAbstractTranslations();
    // …and teardown must not overlap a still-running startup init (a fast
    // disable right after enable): wait for the loads to settle, bounded so a
    // hung init can never wedge shutdown
    try {
      await Promise.race([
        startupSettled ?? Promise.resolve(),
        Zotero.Promise.delay(3000),
      ]);
    } catch {
      // allSettled never rejects; belt and braces
    }
    stopPluginSweep();
    readingTracker.stop();
    unregisterAnnotSection();
    unregisterInfoSection();
    unregisterSidebarSections();
    closeStatsDialog();
    closeMatrix();
    closeAllRatingImports();
    uninstallAllTagTrees();
    uninstallAllTagOptionsMenus();
    uninstallAllViewMenus();
    uninstallAllViewShortcuts();
    uninstallAllCollectionCounts();
    uninstallAllRevealGuards();
    clearItemFilters();
    clearAllAuthorFilters();
    uninstallGraphPanes();
    uninstallAllToolbarMenus();
    uninstallSidebars();
    uninstallExportPatch();
    unregisterMenus();
    unregisterColumns();
    uninstallDevEval();
    for (const s of prefObservers) {
      try {
        Zotero.Prefs.unregisterObserver(s);
      } catch {
        // ignore
      }
    }
    prefObservers = [];
    for (const win of Zotero.getMainWindows()) {
      unregisterStyles(win as unknown as Window);
    }
    refreshAllRows();
    try {
      await readingStore.shutdown();
    } catch (e) {
      ztoolkit.log("[shutdown] store flush failed", e);
    }
    await zestDB.close();
    await cache.shutdown();
    ztoolkit.unregisterAll();
    // Hand the name back only if we still hold it. On an upgrade the new copy
    // has already claimed `Zotero.Zest`, and deleting it here would leave the
    // RUNNING plugin without its handle: columns and the tag pane keep working
    // (the new copy installed those), but `Zotero.Zest.api` is gone and every
    // note template or script that calls it breaks until the next restart.
    // @ts-expect-error - Plugin instance is not typed
    if (Zotero[config.addonInstance] === addon) {
      // @ts-expect-error - Plugin instance is not typed
      delete Zotero[config.addonInstance];
    }
  } finally {
    await finishDatasetSession(configSettled);
  }
}

/** APP_SHUTDOWN: only persist — Zotero closes its DB right after us. */
async function onAppShutdown() {
  closeAllRatingImports();
  // APP_SHUTDOWN skips the full UI teardown, but it must still stop every
  // delayed recovery callback before closing persistence. Otherwise our own
  // Zotero.Plugins shutdown sweep schedules registrations against a closed DB
  // while Zotero is already waiting for its shutdown barrier.
  addon.data.alive = false;
  void stopDatasetOperations();
  try {
    stopCitations();
    stopAuthorshipFetches();
    stopAbstractFetches();
    stopAbstractTranslations();
    stopPluginSweep();
    try {
      await Promise.race([
        startupSettled ?? Promise.resolve(),
        Zotero.Promise.delay(3000),
      ]);
    } catch {
      // never wedge app shutdown
    }
    try {
      readingTracker.stop();
      await readingStore.shutdown();
    } catch (e) {
      ztoolkit.log("[appShutdown] flush failed", e);
    }
    await zestDB.close();
    await cache.shutdown();
  } finally {
    await finishDatasetSession(configSettled);
  }
}

async function onNotify(
  _event: string,
  _type: string,
  _ids: Array<string | number>,
  _extraData: { [key: string]: any },
) {
  // reserved (tracker and columns register their own observers)
}

async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  switch (type) {
    case "load":
      registerPrefsScripts(data.window);
      break;
    default:
      await onPrefsCommand(type, data);
      return;
  }
}

export default {
  onStartup,
  onShutdown,
  onAppShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onPrefsEvent,
};

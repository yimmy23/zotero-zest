import { config } from "../package.json";
import {
  collectionsViewOf,
  hasLibraryViews,
  hostClosed,
  hostsOf,
  isActiveHost,
  itemsViewOf,
  libraryViewCount,
  windowOf,
  type LibraryHost,
  type LibraryViewElement,
} from "./host/library";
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
  installToolbarMenu,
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
import { clearAllLabelFilters, clearLabelFilter } from "./tags/labelFilter";
import { clearTagCache } from "./tags/scope";
import { removeAllNotices, removeNotices } from "./ui/notices";
import { removePopups } from "./ui/popup";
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
import { repairEmptyThemeSetting } from "./reader/themes";
import {
  registerAnnotSection,
  unregisterAnnotSection,
} from "./panes/annotSection";
import { registerInfoSection } from "./panes/infoSection";
import { registerReadingSection } from "./panes/readingSection";
import { refreshInfoSections, unregisterPanes } from "./panes/paneState";
import { cancelSignIn } from "./ai/chatgpt";
import { forgetAIReading } from "./panes/aiReading";
import { closeWorkbenches } from "./workbench/window";
import { closeRatingImport, closeAllRatingImports } from "./panes/ratingImport";
import { stopAuthorshipFetches } from "./authors/authorFetch";
import { stopAbstractFetches } from "./panes/abstractSource";
import { stopAbstractTranslations } from "./panes/abstractTranslation";
import { getPref, setPref } from "./utils/prefs";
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

/** Settings that were dropped with the choice they stood for. */
const RETIRED_PREFS = [
  "heat.opacity",
  "if.progress",
  "if.style",
  "rank.opacity",
  "rank.textColor",
  "textTags.textColor",
];

/** Preferences that changed meaning between releases, each moved over once. */
function migratePrefs() {
  const P = config.prefsPrefix;
  try {
    for (const name of RETIRED_PREFS) Zotero.Prefs.clear(`${P}.${name}`, true);
    if ((getPref("migrated") as number) >= 1) return;
    // one switch used to stand for everything but the annotations
    if (getPref("info.enable") === false) setPref("reading.section", false);
    setPref("migrated", 1);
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
          unregisterPanes();
          unregisterAnnotSection();
          registerPanes();
          unregisterMenus();
          registerMenus();
          // The first upgrade from an older release can still run its unowned
          // DOM cleanup. Restore the current copy after that outgoing sweep.
          for (const win of Zotero.getMainWindows()) {
            const w = win as unknown as Window;
            registerStyles(w);
            applyRootFlags(w, !!getPref("tags.hideInTitle"));
            for (const host of hostsOf(w)) installToolbarMenu(host);
          }
          syncTagPanes();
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
    // The paper selected at startup may have rendered before its record.
    if (addon.data.alive) refreshInfoSections();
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
  step("itemPane", registerPanes);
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
      // the tag tree reads its prefs once, at mount — without these the settings-pane checkboxes only take effect
      // after a restart
      Zotero.Prefs.registerObserver(`${P}.ui.accent`, () => syncAccent(), true),
      Zotero.Prefs.registerObserver(
        `${P}.nestedTags.show`,
        () => {
          const want = isTreeShown();
          for (const win of Zotero.getMainWindows()) {
            for (const host of hostsOf(win as unknown as Window))
              setTreeShown(host, want);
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
        // a colour set before Zest had its own palette
        `${P}.textTags.color`,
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
      // the panel reads these while rendering; a change repaints the open panes
      ...[
        "reading.section",
        "annots.section",
        "info.enable",
        "info.abstract",
        "info.affiliations.autoFetch",
        "if.field",
        "rank.colors",
        "rank.defaultColor",
        "rating.mark",
        "rating.option",
        "rating.color",
        "heat.color",
        "matrix.colorNames",
        "ai.enable",
        "ai.service",
      ].map((p) =>
        Zotero.Prefs.registerObserver(
          `${P}.${p}`,
          () => refreshInfoSections(),
          true,
        ),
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

/**
 * Resolve when an item tree (and its VirtualizedTable) exists, or after ~15 s.
 * A Zotero 11 window without any library tab has no tree to wait for.
 */
async function whenItemTreeReady(): Promise<void> {
  for (let i = 0; i < 60; i++) {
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

/**
 * Resolve once THIS library view's trees exist (or after ~15 s).
 *
 * On Zotero 10 `onMainWindowLoad` fires while a second window is still
 * building: its `ZoteroPane.itemsView` / `collectionsView` are undefined for a
 * moment, and every binding that needs them used to bail out silently, so a
 * second window came up with no tag tree until the user restarted Zotero.
 */
async function whenViewReady(host: LibraryHost): Promise<boolean> {
  for (let i = 0; i < 60; i++) {
    if (hostClosed(host)) return false;
    try {
      if (itemsViewOf(host) && (collectionsViewOf(host) || !isActiveHost(host)))
        return true;
    } catch {
      // still building
    }
    await Zotero.Promise.delay(250);
  }
  return !hostClosed(host);
}

const windowSetup = new WeakMap<Window, Promise<void>>();

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  const w = win as unknown as Window;
  const setup = (async () => {
    win.MozXULElement.insertFTLIfNeeded(`${config.addonRef}-addon.ftl`);
    registerStyles(w);
    applyRootFlags(w, !!getPref("tags.hideInTitle"));
    installViewMenu(w);
    installViewShortcuts(w);
    installTagOptionsMenu(w);
    installRevealGuard(w);
  })();
  windowSetup.set(w, setup);
  await setup;
  // Zotero 11 announces each library view on its own; the ones that were
  // already open when the plugin started have to be picked up here.
  await Promise.all(hostsOf(w).map(bindLibraryView));
}

/** Zotero 11: a library tab finished loading (or was loaded again) */
async function onLibraryViewLoad(view: LibraryViewElement): Promise<void> {
  // The startup pass over open windows picks up everything loaded so far.
  if (!addon.data.alive) return;
  const setup = windowSetup.get(windowOf(view));
  if (!setup) return;
  await setup;
  await bindLibraryView(view);
}

/** everything Zest adds to one library view; safe to repeat */
async function bindLibraryView(host: LibraryHost): Promise<void> {
  if (!(await whenViewReady(host))) return;
  if (!addon.data.alive) return;
  installTitleDecor(windowOf(host));
  installRevealGuard(windowOf(host));
  installTagTree(host);
  installToolbarMenu(host);
}

/** Item-pane sections appear in the order they are registered. */
function registerPanes() {
  registerReadingSection();
  registerAnnotSection();
  registerInfoSection();
}

function onLibraryViewUnload(host: LibraryHost) {
  uninstallTagTree(host);
  uninstallToolbarMenu(host);
  clearLabelFilter(host);
  clearAuthorFilter(host);
  clearWindowFilters(host);
  removeNotices(host);
}

async function onMainWindowUnload(win: Window): Promise<void> {
  closeRatingImport(win);
  uninstallViewMenu(win);
  uninstallViewShortcuts(win);
  uninstallTagOptionsMenu(win);
  uninstallRevealGuard(win);
  for (const host of hostsOf(win)) onLibraryViewUnload(host);
  uninstallTitleDecor(win);
  removePopups(win);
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
    unregisterPanes();
    closeWorkbenches();
    cancelSignIn();
    forgetAIReading();
    closeAllRatingImports();
    uninstallAllTagTrees();
    uninstallAllTagOptionsMenus();
    uninstallAllViewMenus();
    uninstallAllViewShortcuts();
    uninstallAllRevealGuards();
    clearItemFilters();
    clearAllLabelFilters();
    clearAllAuthorFilters();
    removeAllNotices();
    uninstallAllToolbarMenus();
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
      removePopups(win as unknown as Window);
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
  onLibraryViewLoad,
  onLibraryViewUnload,
  onNotify,
  onPrefsEvent,
};

import { config } from "../package.json";
import { forgetRegistrations } from "./columns/registry";
import { configSettled, dress, features } from "./features";
import {
  hostsOf,
  windowOf,
  type LibraryHost,
  type LibraryViewElement,
} from "./host/library";
import { Features } from "./kit/features";
import {
  installStartupConsoleProbe,
  registerDevEval,
  uninstallDevEval,
} from "./modules/devEval";
import {
  finishDatasetSession,
  startDatasetSession,
  stopDatasetOperations,
} from "./rank/sources/localDataset";
import { openSettings } from "./settings/pane";
import { syncTagPanes } from "./tags/nestedTree";
import { installToolbarMenu } from "./ui/toolbarMenu";
import { guard } from "./utils/guard";
import { initLocale } from "./utils/locale";
import {
  bindLibraryView,
  bindLibraryViews,
  releaseLibraryView,
} from "./views/libraryViews";

/** When Zest starts and ends. What that means is in features.ts. */

/** a start that hangs must never wedge the end */
const PATIENCE = 3_000;

const zest = new Features(features, (what, error) => {
  ztoolkit.log(`[features] ${what}`, error);
  try {
    Zotero.logError(error as Error);
  } catch {
    // ignore
  }
});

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
      if (id === config.addonID && addon.data.alive) void comeBack();
    },
  };
  (Zotero as any).Plugins.addObserver(pluginObserver);
}

async function comeBack() {
  // let the sweep finish (observers may still be running) before re-adding
  await Zotero.Promise.delay(50);
  if (!addon.data.alive) return;
  ztoolkit.log("[startup] re-registering after another copy's shutdown");
  try {
    forgetRegistrations();
    await zest.registerAgain();
    if (!addon.data.alive) return;
    // The first upgrade from an older release can still run its unowned
    // DOM cleanup. Restore the current copy after that outgoing sweep.
    for (const win of Zotero.getMainWindows()) {
      const w = win as unknown as Window;
      dress(w);
      for (const host of hostsOf(w)) installToolbarMenu(host);
    }
    syncTagPanes();
  } catch (e) {
    ztoolkit.log("[startup] re-registration failed", e);
  }
}

/**
 * Zotero tells plugins that it closes only once all of them have started, and
 * those that are left it still starts while it closes. Nobody would then close
 * the reading record, and Gecko waits a minute for an open database before it
 * kills the process. So Zest also hears it from Gecko itself.
 */
const closing = (): { addBlocker: any; removeBlocker: any } =>
  ChromeUtils.importESModule("resource://gre/modules/AsyncShutdown.sys.mjs")
    .AsyncShutdown.profileBeforeChange;

async function onStartup() {
  if ((Zotero as any).closing) return;
  guard("hear of the end", () =>
    closing().addBlocker("Zest: save what is open", onAppShutdown),
  )();
  installStartupConsoleProbe();
  // the library can be read, then its window can be filled
  const { initializationPromise, unlockPromise, uiReadyPromise } = Zotero;
  await initializationPromise;
  await unlockPromise;
  await uiReadyPromise;
  if (!addon.data.alive) return;
  // An outgoing copy may still be committing a local dataset. Do not load a
  // stale config snapshot or start another writer until its shutdown settles.
  await startDatasetSession();
  if (!addon.data.alive) return;

  registerDevEval();
  // every feature below has words
  initLocale();
  watchPluginSweep();
  const started = zest.start();
  // windows that opened before Zest did; Zotero announces the later ones
  await Promise.all(Zotero.getMainWindows().map(onMainWindowLoad));
  if (await started) addon.data.initialized = true;
}

const dressed = new WeakSet<Window>();

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  const w = win as unknown as Window;
  zest.openWindow(win);
  dressed.add(w);
  await bindLibraryViews(w);
}

async function onMainWindowUnload(win: Window): Promise<void> {
  zest.closeWindow(win as unknown as _ZoteroTypes.MainWindow);
}

/** Zotero 11: a library tab finished loading (or was loaded again) */
async function onLibraryViewLoad(view: LibraryViewElement): Promise<void> {
  // The startup pass over open windows picks up everything loaded so far.
  if (addon.data.alive && dressed.has(windowOf(view)))
    await bindLibraryView(view);
}

const onLibraryViewUnload = (host: LibraryHost) => releaseLibraryView(host);

async function onShutdown() {
  guard("no longer hear of the end", () =>
    closing().removeBlocker(onAppShutdown),
  )();
  // first thing: nothing that is still awaiting a startup wait may install
  // anything from here on
  addon.data.alive = false;
  void stopDatasetOperations();
  try {
    stopPluginSweep();
    await zest.end(Zotero.Promise.delay(PATIENCE));
    uninstallDevEval();
    // Hand the name back only if we still hold it. On an upgrade the new copy
    // has already claimed `Zotero.Zest`, and deleting it here would leave the
    // RUNNING plugin without its handle: columns and the tag pane keep working
    // (the new copy installed those), but `Zotero.Zest.api` is gone and every
    // note template or script that calls it breaks until the next restart.
    const shared = Zotero as any;
    if (shared[config.addonInstance] === addon)
      delete shared[config.addonInstance];
  } finally {
    await finishDatasetSession(configSettled());
  }
}

/** longest wait for Zotero's own files; most often a fifth of a second does */
const ZOTERO_FILES = 1_000;

/**
 * Soon after it starts, Zotero updates its translators and styles. Ended
 * halfway, it finds its database closed and opens an error dialog while it
 * closes, which can crash it on Linux. Zotero waits for its plugins before it
 * closes the database, so Zest gives that update a moment to finish.
 */
const zoteroFilesUpdated = () =>
  Promise.race([
    Promise.resolve((Zotero as any).Schema?.schemaUpdatePromise).catch(
      () => undefined,
    ),
    Zotero.Promise.delay(ZOTERO_FILES),
  ]);

let quitting: Promise<void> | undefined;

/**
 * APP_SHUTDOWN: only persist — Zotero closes its DB right after us. Zotero
 * and Gecko both say it; once is enough.
 */
const onAppShutdown = () =>
  (quitting ??= (async () => {
    // APP_SHUTDOWN skips the full UI teardown, but it must still stop every
    // delayed recovery callback before closing persistence. Otherwise our own
    // Zotero.Plugins shutdown sweep schedules registrations against a closed
    // DB while Zotero is already waiting for its shutdown barrier.
    addon.data.alive = false;
    void stopDatasetOperations();
    try {
      stopPluginSweep();
      await zest.quit(Zotero.Promise.delay(PATIENCE));
    } finally {
      await finishDatasetSession(configSettled());
    }
    // all of Zest's own is saved by now
    await zoteroFilesUpdated();
  })());

/** Zotero has put preferences.xhtml into its settings window. */
function onSettingsLoad(window: Window) {
  openSettings(window);
}

export default {
  onStartup,
  onShutdown,
  onAppShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onLibraryViewLoad,
  onLibraryViewUnload,
  onSettingsLoad,
};

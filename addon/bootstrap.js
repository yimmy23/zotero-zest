/**
 * Most of this code is from Zotero team's official Make It Red example[1]
 * or the Zotero 7 documentation[2].
 * [1] https://github.com/zotero/make-it-red
 * [2] https://www.zotero.org/support/dev/zotero_7_for_developers
 */

var chromeHandle;
/**
 * This copy's own addon object. Every hook below goes through it rather than
 * through `Zotero.__addonInstance__`: during an in-place upgrade two copies of
 * the plugin overlap, the global may already belong to the incoming copy, and
 * the outgoing copy's shutdown must tear down ITSELF, not the newcomer.
 */
var addonInstance;

function install(data, reason) {}

async function startup({ id, version, resourceURI, rootURI }, reason) {
  var aomStartup = Components.classes[
    "@mozilla.org/addons/addon-manager-startup;1"
  ].getService(Components.interfaces.amIAddonManagerStartup);
  var manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = aomStartup.registerChrome(manifestURI, [
    ["content", "__addonRef__", rootURI + "content/"],
  ]);

  /**
   * Global variables for plugin code.
   * The `_globalThis` is the global root variable of the plugin sandbox environment
   * and all child variables assigned to it is globally accessible.
   * See `src/index.ts` for details.
   */
  const ctx = { rootURI };
  ctx._globalThis = ctx;

  Services.scriptloader.loadSubScript(
    `${rootURI}/content/scripts/__addonRef__.js`,
    ctx,
  );
  addonInstance = ctx.addon || Zotero.__addonInstance__;
  await addonInstance.hooks.onStartup();
}

async function onMainWindowLoad({ window }, reason) {
  await addonInstance?.hooks.onMainWindowLoad(window);
}

async function onMainWindowUnload({ window }, reason) {
  await addonInstance?.hooks.onMainWindowUnload(window);
}

// Zotero 11: a window can hold several library views, or none
async function onLibraryViewLoad({ libraryView }) {
  await addonInstance?.hooks.onLibraryViewLoad?.(libraryView);
}

async function onLibraryViewUnload({ libraryView }) {
  await addonInstance?.hooks.onLibraryViewUnload?.(libraryView);
}

async function shutdown({ id, version, resourceURI, rootURI }, reason) {
  if (reason === APP_SHUTDOWN) {
    // Zotero awaits plugin shutdown before closing its own DB: flush and
    // close the plugin database here, skip the UI teardown.
    await addonInstance?.hooks.onAppShutdown?.();
    return;
  }

  await addonInstance?.hooks.onShutdown();

  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = null;
  }
}

async function uninstall(data, reason) {}

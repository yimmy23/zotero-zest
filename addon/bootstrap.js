/* Zotero calls the functions below by name. They only load Zest's bundle and
 * pass each event on to it; the work is in src/hooks.ts.
 *
 * `zest` is this copy's own object. The functions go through it rather than
 * through `Zotero.__addonInstance__`: during an in-place upgrade two copies of
 * the plugin overlap, the global may already belong to the incoming copy, and
 * the outgoing copy's shutdown must tear down ITSELF, not the newcomer.
 */
var zest = null;
/** Makes chrome://__addonRef__/content/ point at our files until destructed. */
var chromeURLs = null;

function install() {}

function uninstall() {}

async function startup({ rootURI }) {
  const { classes, interfaces } = Components;
  const registry = classes[
    "@mozilla.org/addons/addon-manager-startup;1"
  ].getService(interfaces.amIAddonManagerStartup);
  chromeURLs = registry.registerChrome(
    Services.io.newURI(`${rootURI}manifest.json`),
    [["content", "__addonRef__", `${rootURI}content/`]],
  );

  // What the bundle finds as its globals, typed in typings/global.d.ts.
  const scope = { rootURI };
  scope.zestScope = scope;
  const bundle = `${rootURI}content/scripts/__addonRef__.js`;
  Services.scriptloader.loadSubScript(bundle, scope);

  zest = scope.addon;
  await zest.hooks.onStartup();
}

async function shutdown(_plugin, reason) {
  // Zotero awaits plugin shutdown before closing its own DB: flush and
  // close the plugin database here, skip the UI teardown.
  if (reason === APP_SHUTDOWN) return zest?.hooks.onAppShutdown();

  await zest?.hooks.onShutdown();
  chromeURLs?.destruct();
  chromeURLs = null;
}

function onMainWindowLoad({ window }) {
  return zest?.hooks.onMainWindowLoad(window);
}

function onMainWindowUnload({ window }) {
  return zest?.hooks.onMainWindowUnload(window);
}

// Zotero 11: a window can hold several library views, or none
function onLibraryViewLoad({ libraryView }) {
  return zest?.hooks.onLibraryViewLoad(libraryView);
}

function onLibraryViewUnload({ libraryView }) {
  return zest?.hooks.onLibraryViewUnload(libraryView);
}

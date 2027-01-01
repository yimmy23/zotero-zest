/* Installed only in the gate's fresh synthetic profile. GATE is supplied at
 * packaging time. There is no listener and no external script loader. */
function install() {}
function uninstall() {}
function shutdown() {}
function startup() {
  void runGate();
}

async function runGate() {
  await Zotero.initializationPromise;
  if (
    PathUtils.profileDir !== GATE.profile ||
    Zotero.DataDirectory.dir !== GATE.data
  )
    throw Error("Refusing to operate outside the generated test profile");

  const { AddonManager } = ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs",
  );
  const { setTimeout } = ChromeUtils.importESModule(
    "resource://gre/modules/Timer.sys.mjs",
  );
  const step = await IOUtils.readUTF8(GATE.root + "/step");
  if (step === "early") return endEarly();
  const out = { step, host: Zotero.version };
  try {
    const plugin = await AddonManager.getAddonByID(GATE.addon);
    if (plugin?.version !== GATE.version || plugin.temporarilyInstalled)
      throw Error("Expected permanent candidate");
    if (step === "enable") await plugin.enable();
    if (plugin.isActive) {
      // The addon constructor exposes an empty API until the store loads.
      for (let i = 0; i < 200; ++i) {
        if (Zotero.Zest?.data?.initialized && Zotero.Zest.api?.version) break;
        await Zotero.Promise.delay(50);
      }
      if (
        !Zotero.Zest?.data?.initialized ||
        Zotero.Zest?.data?.env !== "production" ||
        Zotero.Zest.api?.version !== GATE.version
      )
        throw Error("Production API unavailable");
    }
    await Zotero.Promise.delay(900);
    const host = Zotero.getMainWindow();
    const libraryID = Zotero.Libraries.userLibraryID;
    const title = "Zest startup regression fixture";
    let item = (await Zotero.Items.getAll(libraryID, true)).find(
      (i) => i.isRegularItem() && i.getField("title") === title,
    );
    if (step === "fresh" && !item) {
      item = new Zotero.Item("journalArticle");
      item.libraryID = libraryID;
      item.setField("title", title);
      await item.saveTx();
    }
    if (step === "disable") await plugin.disable();
    await Zotero.Promise.delay(300);
    out.active = plugin.isActive;
    out.unlocked =
      !Zotero.locked &&
      host.document.getElementById("zotero-pane-overlay")?.hidden;
    if (out.unlocked) {
      await host.ZoteroPane.selectItem(item.id);
      out.selected = host.ZoteroPane.getSelectedItems().some(
        (i) => i.id === item.id,
      );
    }
    out.library = libraryID;
    out.item = item.key;
    out.seconds = Zotero.Zest?.api?.readingSeconds(item) ?? null;
  } catch (error) {
    out.error = String(error);
  }
  // Zotero updates its own translators after it starts. Ended halfway, it opens
  // an error dialog while it closes, which can crash it on Linux.
  await Promise.race([
    Zotero.Schema.schemaUpdatePromise.catch(() => {}),
    Zotero.Promise.delay(45000),
  ]);
  await IOUtils.writeJSON(GATE.root + "/result-" + step + ".json", out);
  setTimeout(
    () =>
      Services.startup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit),
    250,
  );
}

/** Ends Zotero while it still loads its own translators. */
function endEarly() {
  const real = Zotero.debug;
  Zotero.debug = function (message) {
    if (String(message).includes("Initializing translators")) {
      Zotero.debug = real;
      real.call(this, "[gate] ended early");
      Services.tm.dispatchToMainThread(() =>
        Services.startup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit),
      );
    }
    return real.apply(this, arguments);
  };
}

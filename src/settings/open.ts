import { showSettingsGroup, type SettingsGroup } from "./pane";

/** the pane id that PreferencePanes.register gave, set from hooks */
let paneID = "";
export function setPrefPaneID(id: string) {
  paneID = id;
}

/** Zotero's settings at Zest's pane, at one group of it if that matters. */
export function openZestPreferences(group?: SettingsGroup) {
  try {
    if (group) showSettingsGroup(group);
    (Zotero.Utilities.Internal as any).openPreferences(paneID || undefined);
  } catch (e) {
    ztoolkit.log("[settings] opening failed", e);
  }
}

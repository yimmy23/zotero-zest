import { config } from "../../package.json";
import {
  hostElement,
  siblingID,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { getString } from "../utils/locale";
import { guard } from "../utils/guard";
import { openWorkbench } from "../workbench/window";
import {
  openZestPreferences,
  refreshJournalsFor,
  selectedRegularItems,
} from "../modules/menus";
import {
  applyLayout,
  layoutName,
  LAYOUTS,
  type LayoutID,
} from "../views/viewGroups";
import { isTreeShown, toggleTagTree } from "../tags/nestedTree";
import { getPref, setPref } from "../utils/prefs";

/**
 * The Zest button in Zotero's item toolbar.
 *
 * Everything Zest opens as a window or a panel used to live in Tools ▸ Zest,
 * which is three clicks away from the item list where you actually are. The
 * button drops a short menu: reading statistics, annotation matrix, the
 * recommended column layout, settings.
 *
 * The icon is the 20px line mark, drawn in Zotero's own toolbar idiom (1.25
 * stroke, `context-fill`) so it inherits the toolbar's colour in both themes
 * instead of sitting there as the one coloured thing in the row.
 *
 * It is a plain XUL toolbarbutton with a menupopup child, so keyboard access,
 * theming and the popup arrow are Zotero's, not ours.
 */

const BUTTON_ID = `${config.addonRef}-tb-menu`;
const buttons = new Map<LibraryHost, Element>();

function addItem(
  doc: Document,
  popup: Element,
  label: string,
  onCommand: () => void,
  opts: { checked?: boolean } = {},
) {
  const item = doc.createXULElement("menuitem");
  item.setAttribute("label", label);
  if (opts.checked !== undefined) {
    item.setAttribute("type", "checkbox");
    if (opts.checked) item.setAttribute("checked", "true");
  }
  item.addEventListener("command", guard("zest menu", onCommand));
  popup.appendChild(item);
  return item;
}

export function installToolbarMenu(host: LibraryHost) {
  if (toolbarMenuInstalled(host)) return;
  const win = windowOf(host);
  const doc = win.document;
  const toolbar = hostElement(host, "zotero-items-toolbar");
  if (!toolbar) {
    ztoolkit.log("[toolbar] item toolbar not found — no Zest button");
    return;
  }
  const id = siblingID(BUTTON_ID, toolbar, "zotero-items-toolbar");
  doc.getElementById(id)?.remove(); // leftover from a hot reload

  const button = doc.createXULElement("toolbarbutton");
  button.id = id;
  button.className = `zotero-tb-button ${BUTTON_ID}`;
  button.setAttribute("type", "menu");
  // Zotero's own menu buttons in this toolbar carry the drop marker; without it
  // the Zest button is the one that does not look clickable-into
  button.setAttribute("wantdropmarker", "true");
  // 20px like Zotero's own item-toolbar icons; the colour comes from
  // `-moz-context-properties` in our stylesheet, not from the file
  button.setAttribute(
    "image",
    `chrome://${config.addonRef}/content/icons/20/zest.svg`,
  );
  button.setAttribute("tooltiptext", config.addonName);

  const popup = doc.createXULElement("menupopup");
  popup.id = `${id}-popup`;
  // rebuilt on every open: checkbox states and labels have to be
  // current, and the menu is small enough that rebuilding is free
  popup.addEventListener(
    "popupshowing",
    guard("zest menu build", () => {
      popup.textContent = "";
      addItem(doc, popup, getString("menu-workbench", "label"), () =>
        openWorkbench(win, undefined, host),
      );
      addItem(doc, popup, getString("menu-matrix", "label"), () =>
        openWorkbench(win, "synthesis", host),
      );
      addItem(doc, popup, getString("menu-stats", "label"), () =>
        openWorkbench(win, "stats", host),
      );
      popup.appendChild(doc.createXULElement("menuseparator"));
      const layouts = doc.createXULElement("menu");
      layouts.setAttribute("label", getString("menu-layout", "label"));
      const layoutPopup = doc.createXULElement("menupopup");
      layouts.appendChild(layoutPopup);
      for (const id of Object.keys(LAYOUTS) as LayoutID[])
        addItem(doc, layoutPopup, layoutName(id), () => applyLayout(host, id));
      popup.appendChild(layouts);
      addItem(
        doc,
        popup,
        getString("menu-tagtree", "label"),
        () => toggleTagTree(host),
        { checked: isTreeShown() },
      );
      popup.appendChild(doc.createXULElement("menuseparator"));
      // A one-off refresh must not opt the user into future lookups.
      const refresh = addItem(
        doc,
        popup,
        getString("rank-menu-refresh", "label"),
        () => {
          void refreshJournalsFor(selectedRegularItems(win)).catch((error) =>
            ztoolkit.log("[toolbar] journal refresh failed", error),
          );
        },
      );
      if (!selectedRegularItems(win).length)
        refresh.setAttribute("disabled", "true");
      addItem(
        doc,
        popup,
        getString("menu-rank-fetch", "label"),
        () => setPref("rank.autoFetch", !getPref("rank.autoFetch")),
        { checked: !!getPref("rank.autoFetch") },
      );
      addItem(doc, popup, getString("menu-settings", "label"), () =>
        openZestPreferences(),
      );
    }),
  );
  button.appendChild(popup);

  // before the spacer, so it stays with the item buttons rather than drifting
  // over to the search box
  const spacer = toolbar.querySelector("spacer");
  toolbar.insertBefore(button, spacer);
  buttons.set(host, button);
}

export function uninstallToolbarMenu(host: LibraryHost) {
  const button = buttons.get(host);
  buttons.delete(host);
  try {
    button?.remove();
    // The id may now belong to the incoming plugin copy. Only remove the
    // node this copy created, even when it has already been detached.
  } catch {
    // window gone
  }
}

export function uninstallAllToolbarMenus() {
  for (const host of [...buttons.keys()]) uninstallToolbarMenu(host);
}

/** exported for the probe */
export function toolbarMenuInstalled(host: LibraryHost): boolean {
  const button = buttons.get(host);
  return (
    !!button?.isConnected &&
    windowOf(host).document.getElementById(button.id) === button
  );
}

import { config } from "../../package.json";
import {
  hostElement,
  siblingID,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { refreshDataFor } from "../modules/bulk";
import { selectedRegularItems } from "../modules/menus";
import { openZestPreferences } from "../settings/open";
import { isTreeShown, toggleTagTree } from "../tags/nestedTree";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import {
  layoutName,
  LAYOUTS,
  layoutViewID,
  type LayoutID,
} from "../views/layouts";
import { canApplyViews, currentView, switchLayout } from "../views/viewGroups";
import { refsPages } from "../links/refs";
import { openWorkbench } from "../workbench/window";
import { iconFile, menuIcon } from "./icons";
import { fillPopup, type MenuLines } from "./popup";

/**
 * The Zest button in Zotero's item toolbar: the pages of the workbench, the
 * three column layouts, the tag tree and the settings, one click away from the
 * item list.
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

function lines(host: LibraryHost): MenuLines {
  const win = windowOf(host);
  const current = currentView(host);
  return [
    ...(
      [
        ["reading", "workbench-reading", "book"],
        ["works", "works-title", "works"],
        ["synthesis", "matrix-title", "grid"],
      ] as const
    ).map(([page, label, icon]) => ({
      label: getString(label),
      image: menuIcon(icon),
      run: () => openWorkbench(win, page, host),
    })),
    ...refsPages().map(({ id, title, icon }) => ({
      label: title,
      image: icon,
      run: () => openWorkbench(win, id, host),
    })),
    "separator",
    { label: getString("menu-layout"), disabled: true },
    ...(Object.keys(LAYOUTS) as LayoutID[]).map((id) => ({
      label: layoutName(id),
      type: "radio" as const,
      checked: current === layoutViewID(id),
      disabled: !canApplyViews(host),
      run: () => switchLayout(host, id),
    })),
    "separator",
    {
      label: getString("menu-tagtree", "label"),
      type: "checkbox",
      checked: isTreeShown(),
      run: () => toggleTagTree(host),
    },
    {
      label: getString("menu-refresh-selected"),
      image: menuIcon("refresh"),
      disabled: !selectedRegularItems(win).length,
      run: () => refreshDataFor(selectedRegularItems(win)),
    },
    "separator",
    {
      label: getString("menu-settings", "label"),
      image: menuIcon("settings"),
      run: () => openZestPreferences(),
    },
  ];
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
  button.setAttribute("image", iconFile("20/zest.svg"));
  button.setAttribute("tooltiptext", config.addonName);

  const popup = doc.createXULElement("menupopup");
  popup.id = `${id}-popup`;
  // rebuilt on every open: ticks and labels have to be current, and the menu
  // is small enough that rebuilding is free
  popup.addEventListener(
    "popupshowing",
    guard("zest menu build", () => fillPopup(popup, lines(host))),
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

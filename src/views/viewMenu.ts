import { config } from "../../package.json";
import { hasBaseID, hostOfNode, type LibraryHost } from "../host/library";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { LAYOUTS, layoutName, layoutViewID, type LayoutID } from "./layouts";
import {
  addView,
  applyView,
  currentView,
  dropView,
  hasPreviousLayout,
  restorePreviousLayout,
  switchLayout,
  switchView,
  updateView,
  views,
} from "./viewGroups";

/** The layouts in the menus of the column picker. */

const listeners = new Map<Window, (ev: Event) => void>();
const menuNodes = new Map<Window, Set<Element>>();

/**
 * Add a "Zest views" submenu to both column pickers (header right-click and
 * View ▸ Columns) by listening for `popupshowing` — Zotero fills those popups
 * before opening them and throws them away afterwards, so appending needs no
 * patch and leaves nothing behind.
 */
export function installViewMenu(win: Window) {
  if (listeners.has(win)) return;
  const handler = guard("view menu", (ev: Event) => {
    const target = ev.target as any;
    if (!target?.id && !target?.parentElement?.id) return;
    const isPicker = hasBaseID(target, "zotero-column-picker");
    const isMenubar = target.parentElement?.id === "column-picker-submenu";
    if (!isPicker && !isMenubar) return;
    let nodes = menuNodes.get(win);
    if (!nodes) {
      nodes = new Set();
      menuNodes.set(win, nodes);
    }
    const existing = target.querySelector?.(`#${config.addonRef}-views-menu`);
    if (existing && nodes.has(existing)) return;
    existing?.remove();
    // Zotero recreates these popups; retain only currently mounted menus.
    for (const node of nodes) if (!node.isConnected) nodes.delete(node);
    const host = hostOfNode(win, target);
    if (!host) return;
    const menu = buildMenu(win, host);
    target.appendChild(menu);
    nodes.add(menu);
  });
  win.document.addEventListener("popupshowing", handler);
  listeners.set(win, handler);
}

export function uninstallViewMenu(win: Window) {
  const handler = listeners.get(win);
  try {
    if (handler) win.document.removeEventListener("popupshowing", handler);
    for (const menu of menuNodes.get(win) ?? []) menu.remove();
    menuNodes.delete(win);
  } catch {
    // window gone
  }
  listeners.delete(win);
}

function buildMenu(win: Window, host: LibraryHost): Element {
  const doc = win.document;
  const menu = doc.createXULElement("menu");
  menu.id = `${config.addonRef}-views-menu`;
  menu.setAttribute("label", getString("views-menu"));
  const popup = doc.createXULElement("menupopup");
  menu.appendChild(popup);

  const current = currentView(host);
  for (const id of Object.keys(LAYOUTS) as LayoutID[]) {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", layoutName(id));
    mi.setAttribute("type", "radio");
    if (current === layoutViewID(id)) mi.setAttribute("checked", "true");
    mi.addEventListener(
      "command",
      guard("apply layout", () => void switchLayout(host, id)),
    );
    popup.appendChild(mi);
  }
  popup.appendChild(doc.createXULElement("menuseparator"));

  const list = views();
  for (const view of list) {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", view.name);
    mi.setAttribute("type", "radio");
    if (current === view.id) mi.setAttribute("checked", "true");
    mi.addEventListener(
      "command",
      guard(
        "apply view",
        () => void switchView(view.name, () => applyView(host, view), host),
      ),
    );
    popup.appendChild(mi);
  }
  if (!list.length) {
    const empty = doc.createXULElement("menuitem");
    empty.setAttribute("label", getString("views-empty"));
    empty.setAttribute("disabled", "true");
    popup.appendChild(empty);
  }
  popup.appendChild(doc.createXULElement("menuseparator"));

  const add = doc.createXULElement("menuitem");
  add.setAttribute("label", getString("views-add"));
  add.addEventListener(
    "command",
    guard("add view", () => {
      const out = { value: getString("views-untitled") };
      const ok = Services.prompt.prompt(
        win as any,
        getString("views-add"),
        getString("views-add-label"),
        out,
        null as any,
        { value: false },
      );
      if (ok) addView(host, out.value);
    }),
  );
  popup.appendChild(add);

  if (list.length) {
    const update = doc.createXULElement("menu");
    update.setAttribute("label", getString("views-update"));
    const updatePopup = doc.createXULElement("menupopup");
    update.appendChild(updatePopup);
    for (const view of list) {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", view.name);
      mi.addEventListener(
        "command",
        guard("update view", () => updateView(host, view.id)),
      );
      updatePopup.appendChild(mi);
    }
    popup.appendChild(update);

    const del = doc.createXULElement("menu");
    del.setAttribute("label", getString("views-delete"));
    const delPopup = doc.createXULElement("menupopup");
    del.appendChild(delPopup);
    for (const view of list) {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", view.name);
      mi.addEventListener(
        "command",
        guard("delete view", () => dropView(view)),
      );
      delPopup.appendChild(mi);
    }
    popup.appendChild(del);
  }

  if (hasPreviousLayout(host)) {
    popup.appendChild(doc.createXULElement("menuseparator"));
    const undo = doc.createXULElement("menuitem");
    undo.setAttribute("label", getString("views-restore"));
    undo.addEventListener(
      "command",
      guard("restore layout", () => void restorePreviousLayout(host)),
    );
    popup.appendChild(undo);
  }
  return menu;
}

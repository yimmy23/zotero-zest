import { config } from "../../package.json";
import { hasBaseID, hostOfNode } from "../host/library";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { isTreeShown, toggleTagTree } from "./nestedTree";

/**
 * Switching to Zotero's tag selector used to be a trapdoor: the button that
 * did it lives inside the tree, so once the tree was gone the only way back
 * was Tools ▸ Zest. Both directions now live in the widget you are actually
 * looking at — the tree's own button on the way out, and a checkbox in
 * Zotero's tag-selector options menu (the ≡ under its filter box) on the way
 * back.
 *
 * That menu is a static XUL popup in zoteroPane.xhtml, NOT part of the tag
 * selector's React tree, so appending to it on `popupshowing` is safe and
 * leaves nothing behind — the same technique as the column-picker submenu.
 */
const OPTIONS_MENU_ID = "tag-selector-view-settings-menu";
const TOGGLE_ITEM_ID = `${config.addonRef}-tagtree-toggle`;
const optionsListeners = new Map<Window, (ev: Event) => void>();
const optionsItems = new WeakMap<Window, Set<Element>>();

export function installTagOptionsMenu(win: Window) {
  if (optionsListeners.has(win)) return;
  const handler = guard("tag options menu", (ev: Event) => {
    const popup = ev.target as Element | null;
    if (!popup || !hasBaseID(popup, OPTIONS_MENU_ID)) return;
    const host = hostOfNode(win, popup);
    if (!host) return;
    const doc = win.document;
    let items = optionsItems.get(win);
    if (!items) optionsItems.set(win, (items = new Set()));
    let item = popup.querySelector(`#${TOGGLE_ITEM_ID}`);
    if (item && !items.has(item)) {
      item.remove();
      item = null;
    }
    if (!item) {
      item = doc.createXULElement("menuitem");
      item.id = TOGGLE_ITEM_ID;
      items.add(item);
      item.setAttribute("type", "checkbox");
      item.setAttribute("label", getString("tags-tree-toggle", "label"));
      item.addEventListener(
        "command",
        guard("tag tree toggle", () => toggleTagTree(host)),
      );
      // with the other "what does this pane show" options, not next to the
      // destructive "delete automatic tags"
      const before = [...popup.children].find((node) =>
        hasBaseID(node, "show-automatic"),
      );
      if (before) {
        popup.insertBefore(item, before);
      } else {
        popup.appendChild(item);
      }
    }
    // Zotero 11 reads the attribute's presence, so "false" would count as on
    if (isTreeShown()) item.setAttribute("checked", "true");
    else item.removeAttribute("checked");
  });
  win.document.addEventListener("popupshowing", handler);
  optionsListeners.set(win, handler);
}

export function uninstallTagOptionsMenu(win: Window) {
  const handler = optionsListeners.get(win);
  optionsListeners.delete(win);
  try {
    if (handler) win.document.removeEventListener("popupshowing", handler);
    for (const item of optionsItems.get(win) ?? []) item.remove();
    optionsItems.delete(win);
  } catch {
    // window gone
  }
}

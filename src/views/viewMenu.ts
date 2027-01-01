import { config } from "../../package.json";
import { zestConfig } from "../core/config";
import {
  hasBaseID,
  hostOfNode,
  selectedRowsOf,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { openZestPreferences } from "../settings/open";
import { fillPopup, type MenuLines } from "../ui/popup";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { hasColumnSets } from "./columnSets";
import { assignedTo, placeName, placeOf } from "./places";
import {
  addView,
  assignLayout,
  canApplyViews,
  changedLayout,
  currentView,
  hasPreviousLayout,
  layouts,
  restorePreviousLayout,
  saveInto,
  switchTo,
} from "./viewGroups";

/** The layouts in the menus: of the column picker, and of Zest's button. */

const listeners = new Map<Window, (ev: Event) => void>();
const menuNodes = new Map<Window, Set<Element>>();

/**
 * Add a "Zest layouts" submenu to both column pickers (header right-click and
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
    const menu = win.document.createXULElement("menu");
    menu.id = `${config.addonRef}-views-menu`;
    menu.setAttribute("label", getString("views-menu"));
    const popup = win.document.createXULElement("menupopup");
    fillPopup(popup, layoutLines(host));
    menu.appendChild(popup);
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

/** Everything about layouts, for the two menus that offer them. */
export function layoutLines(host: LibraryHost): MenuLines {
  const win = windowOf(host);
  const current = currentView(host);
  const changed = changedLayout(host);
  const disabled = !canApplyViews(host);
  return [
    ...layouts().map(({ id, name }) => ({
      label: name,
      type: "radio" as const,
      checked: current === id,
      disabled,
      run: () => switchTo(host, id),
    })),
    "separator",
    ...(changed
      ? [
          {
            label: getString("views-save", { args: { name: changed.name } }),
            run: () => saveInto(host, changed.id),
          },
        ]
      : []),
    {
      label: getString("views-add"),
      disabled,
      run: () => askForName(win, host),
    },
    ...(hasPreviousLayout(host)
      ? [
          {
            label: getString("views-restore"),
            run: () => restorePreviousLayout(host),
          },
        ]
      : []),
    "separator",
    ...collectionLine(host),
    {
      label: getString("views-manage"),
      run: () => openZestPreferences("list"),
    },
  ];
}

export function askForName(win: Window, host: LibraryHost) {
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
}

/** The layout of the collection or library that is selected. */
function collectionLine(host: LibraryHost): MenuLines {
  const rows = selectedRowsOf(host);
  const place = rows.length === 1 ? placeOf(rows[0]) : undefined;
  if (!place || !hasColumnSets(host)) return [];
  const name = String(rows[0].getName?.() ?? rows[0].ref.name);
  const all = zestConfig.get().collectionLayouts;
  const own = all.find((one) => one.place === place)?.layout;
  const above = assignedTo(rows, all, place);
  const aboveName = above && placeName(above.place);
  const line = (label: string, layout?: string) => ({
    label,
    type: "radio" as const,
    checked: own === layout,
    run: () => assignLayout(host, place, name, layout),
  });
  return [
    {
      label: getString("views-place", { args: { place: name } }),
      menu: [
        line(
          aboveName
            ? getString("views-place-above", { args: { place: aboveName } })
            : getString("views-place-none"),
        ),
        "separator",
        ...layouts().map((one) => line(one.name, one.id)),
      ],
    },
  ];
}

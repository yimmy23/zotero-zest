import { config } from "../../package.json";
import { getRating } from "../columns/rating";
import { activeHost } from "../host/library";
import { openNotesFor } from "../panes/notesForm";
import { paneShown } from "../panes/paneState";
import { resumePaper } from "../reading/resume";
import {
  effectiveStatus,
  getReadStatus,
  READ_STATUSES,
} from "../reading/status";
import { readingStore } from "../reading/store";
import { isTreeShown, toggleTagTree } from "../tags/nestedTree";
import { hueSwatch } from "../ui/hues";
import { menuIcon } from "../ui/icons";
import { statusSwatch } from "../ui/marks";
import { guard } from "../utils/guard";
import { hasReadableAttachment } from "../utils/items";
import { getLocaleID } from "../utils/locale";
import { openWorkbench } from "../workbench/window";
import {
  clearReadingData,
  refreshDataFor,
  setRatingForAll,
  setStatusForAll,
} from "./bulk";

/**
 * Menus via the official `Zotero.MenuManager`:
 *  - item context menu ▸ Zest: what one does with the chosen papers
 *  - Tools ▸ Zest: the workbench, the tag tree and the settings
 */

const registered: string[] = [];

/** the pane id returned by PreferencePanes.register (set from hooks) */
export let prefPaneID = "";
export function setPrefPaneID(id: string) {
  prefPaneID = id;
}
export function openZestPreferences() {
  try {
    (Zotero.Utilities.Internal as any).openPreferences(prefPaneID || undefined);
  } catch (e) {
    ztoolkit.log("[menus] openPreferences failed", e);
  }
}

function regularItems(context: any): Zotero.Item[] {
  return ((context?.items || []) as any[]).filter(
    (i) => i instanceof Zotero.Item && i.isRegularItem(),
  );
}

/** Never borrow another library window's selection for the toolbar command. */
export function selectedRegularItems(win: Window): Zotero.Item[] {
  if (win.closed || !addon.data.alive) return [];
  try {
    const items = (win as any).ZoteroPane?.getSelectedItems?.();
    return Array.isArray(items) ? regularItems({ items }) : [];
  } catch (error) {
    ztoolkit.log("[menus] selection unavailable", error);
    return [];
  }
}

type LabelID = Parameters<typeof getLocaleID>[0];

interface Entry {
  /** a picture that brings its own colours */
  icon?: string;
  run(papers: Zotero.Item[], win: Window): unknown;
  /** left out of the menu when it can't apply to this many papers */
  fits?(papers: Zotero.Item[]): boolean;
  enabled?(papers: Zotero.Item[]): boolean;
  /** ticked, as what the papers have now */
  checked?(papers: Zotero.Item[]): boolean;
}

const separator = { menuType: "separator" };

function entry(
  label: LabelID,
  { icon, run, fits, enabled, checked }: Entry,
): object {
  return {
    menuType: "menuitem",
    l10nID: getLocaleID(label),
    ...(icon && { icon }),
    onShowing: guard("menu state", (_event: Event, context: any) => {
      const papers = regularItems(context);
      if (fits) context.setVisible?.(fits(papers));
      if (enabled) context.setEnabled?.(enabled(papers));
      const element = checked && (context.menuElem as Element | undefined);
      if (!element) return;
      element.setAttribute("type", "radio");
      if (checked(papers)) element.setAttribute("checked", "true");
      else element.removeAttribute("checked");
    }),
    onCommand: guard("menu command", (_event: Event, context: any) =>
      run(
        regularItems(context),
        context?.menuElem?.ownerDocument?.defaultView ??
          Zotero.getMainWindow(),
      ),
    ),
  };
}

const one = (papers: Zotero.Item[]) => papers.length === 1;
const several = (papers: Zotero.Item[]) => papers.length > 1;
const editable = (papers: Zotero.Item[]) =>
  papers.some((item) => item.isEditable());

const statusMenu = () => [
  ...READ_STATUSES.map((status) =>
    entry(`status-menu-${status.toLowerCase().replace(/\s+/g, "-")}` as any, {
      icon: statusSwatch(status),
      run: (papers) => setStatusForAll(papers, status),
      enabled: editable,
      checked: (papers) =>
        papers.every((item) => effectiveStatus(item).status === status),
    }),
  ),
  separator,
  entry("status-menu-clear", {
    run: (papers) => setStatusForAll(papers, null),
    enabled: (papers) =>
      editable(papers) && papers.some((item) => !!getReadStatus(item)),
  }),
];

const ratingMenu = () => [
  ...[5, 4, 3, 2, 1].map((stars) =>
    entry(`rating-menu-${stars}` as any, {
      run: (papers) => setRatingForAll(papers, stars),
      enabled: editable,
      checked: (papers) => papers.every((item) => getRating(item) === stars),
    }),
  ),
  separator,
  entry("rating-menu-clear", {
    run: (papers) => setRatingForAll(papers, 0),
    enabled: (papers) =>
      editable(papers) && papers.some((item) => !!getRating(item)),
  }),
];

const submenu = (label: LabelID, icon: string, menus: object[]) => ({
  menuType: "submenu",
  l10nID: getLocaleID(label),
  icon,
  menus,
});

const itemMenu = () => [
  entry("menu-resume", {
    icon: menuIcon("open"),
    run: ([paper]) => resumePaper(paper),
    fits: one,
    enabled: ([paper]) => hasReadableAttachment(paper),
  }),
  entry("menu-notes", {
    icon: menuIcon("note"),
    run: ([paper], win) => openNotesFor(win, paper),
    fits: one,
    enabled: (papers) => editable(papers) && paneShown("reading"),
  }),
  entry("menu-compare", {
    icon: menuIcon("grid"),
    run: (_papers, win) =>
      openWorkbench(win, "synthesis", activeHost(win), "selected"),
    fits: several,
  }),
  entry("menu-works", {
    icon: menuIcon("works"),
    run: (_papers, win) =>
      openWorkbench(win, "works", activeHost(win), "selected"),
    fits: several,
  }),
  separator,
  submenu("menu-status", statusSwatch("Read"), statusMenu()),
  submenu("menu-rating", hueSwatch("gold", "star"), ratingMenu()),
  separator,
  entry("menu-refresh", { icon: menuIcon("refresh"), run: refreshDataFor }),
  entry("menu-clear-reading", {
    icon: menuIcon("trash"),
    run: clearReadingData,
    enabled: (papers) =>
      papers.some((item) => !!readingStore.getForItem(item)),
  }),
];

const toolsMenu = () => [
  entry("menu-workbench", {
    icon: menuIcon("book"),
    run: (_papers, win) => openWorkbench(win),
  }),
  entry("menu-tagtree", {
    icon: menuIcon("tag"),
    run: (_papers, win) => {
      const host = activeHost(win);
      if (host) toggleTagTree(host);
    },
    checked: isTreeShown,
  }),
  separator,
  entry("menu-settings", { icon: menuIcon("settings"), run: openZestPreferences }),
];

export function registerMenus() {
  const manager = (Zotero as any).MenuManager;
  if (!manager?.registerMenu) {
    ztoolkit.log("[menus] MenuManager unavailable");
    return;
  }
  const add = (name: string, target: string, menus: object[], extra = {}) => {
    const id = manager.registerMenu({
      menuID: `${config.addonRef}-${name}-menu`,
      pluginID: config.addonID,
      target,
      menus: [
        {
          menuType: "submenu",
          l10nID: getLocaleID("menu-root"),
          icon: `chrome://${config.addonRef}/content/icons/menu.svg`,
          menus,
          ...extra,
        },
      ],
    });
    if (id) registered.push(id);
  };
  add("item", "main/library/item", itemMenu(), {
    onShowing: (_event: Event, context: any) =>
      context.setVisible?.(regularItems(context).length > 0),
  });
  add("tools", "main/menubar/tools", toolsMenu());
}

export function unregisterMenus() {
  const manager = (Zotero as any).MenuManager;
  for (const id of registered.splice(0)) {
    try {
      manager?.unregisterMenu?.(id);
    } catch (e) {
      ztoolkit.log("[menus] unregister failed", e);
    }
  }
}

import { config } from "../../package.json";
import { activeHost } from "../host/library";
import { openNotesFor } from "../panes/notesForm";
import { paneShown } from "../panes/paneState";
import { showSettingsGroup, type SettingsGroup } from "../settings/pane";
import { isTreeShown, toggleTagTree } from "../tags/nestedTree";
import { menuIcon } from "../ui/icons";
import { guard } from "../utils/guard";
import { getLocaleID } from "../utils/locale";
import { openWorkbench } from "../workbench/window";
import {
  paperCommands,
  type PaperCommand,
  type PaperCommands,
} from "./paperMenu";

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
/** Zotero's settings at Zest's pane, at one group of it if that matters. */
export function openZestPreferences(group?: SettingsGroup) {
  try {
    if (group) showSettingsGroup(group);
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

/** The commands as Zotero's MenuManager wants them. */
const native = (commands: PaperCommands): object[] =>
  commands.map((command) =>
    command === "separator" ? { menuType: "separator" } : entry(command),
  );

function entry(command: PaperCommand): object {
  const { label, image, run, fits, enabled, checked, menu } = command;
  const common = { l10nID: getLocaleID(label), ...(image && { icon: image }) };
  if (menu) return { menuType: "submenu", ...common, menus: native(menu) };
  return {
    menuType: "menuitem",
    ...common,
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
      run?.(
        regularItems(context),
        context?.menuElem?.ownerDocument?.defaultView ?? Zotero.getMainWindow(),
      ),
    ),
  };
}

const itemMenu = () =>
  paperCommands({
    notes: (paper, win) => openNotesFor(win, paper),
    hasNotes: () => paneShown("reading"),
    compare: (win) =>
      openWorkbench(win, "synthesis", activeHost(win), "selected"),
    works: (win) => openWorkbench(win, "works", activeHost(win), "selected"),
  });

const toolsMenu = (): PaperCommands => [
  {
    label: "menu-workbench",
    image: menuIcon("book"),
    run: (_papers, win) => openWorkbench(win),
  },
  {
    label: "menu-tagtree",
    image: menuIcon("tag"),
    run: (_papers, win) => {
      const host = activeHost(win);
      if (host) toggleTagTree(host);
    },
    checked: isTreeShown,
  },
  "separator",
  {
    label: "menu-settings",
    image: menuIcon("settings"),
    run: () => openZestPreferences(),
  },
];

export function registerMenus() {
  const manager = (Zotero as any).MenuManager;
  if (!manager?.registerMenu) {
    ztoolkit.log("[menus] MenuManager unavailable");
    return;
  }
  const add = (
    name: string,
    target: string,
    commands: PaperCommands,
    extra = {},
  ) => {
    const id = manager.registerMenu({
      menuID: `${config.addonRef}-${name}-menu`,
      pluginID: config.addonID,
      target,
      menus: [
        {
          menuType: "submenu",
          l10nID: getLocaleID("menu-root"),
          icon: `chrome://${config.addonRef}/content/icons/menu.svg`,
          menus: native(commands),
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

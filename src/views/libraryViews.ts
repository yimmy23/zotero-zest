import { clearAuthorFilter } from "../authors/authorMenu";
import { installTitleDecor } from "../columns";
import { installSorting } from "../columns/sorting";
import {
  collectionsViewOf,
  hostClosed,
  hostsOf,
  isActiveHost,
  itemsViewOf,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { offerTables } from "../modules/journalTables";
import { clearLabelFilter } from "../tags/labelFilter";
import { installTagTree, uninstallTagTree } from "../tags/nestedTree";
import { removeNotices } from "../ui/notices";
import { installToolbarMenu, uninstallToolbarMenu } from "../ui/toolbarMenu";
import { useColumnSets } from "./columnSets";
import { clearWindowFilters } from "./itemFilter";
import { installRevealGuard } from "./reveal";

/** What Zest adds to each library view, of which Zotero 11 can have several. */

/**
 * Resolve once THIS library view's trees exist (or after ~15 s).
 *
 * On Zotero 10 `onMainWindowLoad` fires while a second window is still
 * building: its `ZoteroPane.itemsView` / `collectionsView` are undefined for a
 * moment, and every binding that needs them used to bail out silently, so a
 * second window came up with no tag tree until the user restarted Zotero.
 */
async function whenViewReady(host: LibraryHost): Promise<boolean> {
  for (let i = 0; i < 60; i++) {
    if (!addon.data.alive || hostClosed(host)) return false;
    try {
      if (itemsViewOf(host) && (collectionsViewOf(host) || !isActiveHost(host)))
        return true;
    } catch {
      // still building
    }
    await Zotero.Promise.delay(250);
  }
  return !hostClosed(host);
}

/** everything Zest adds to one library view; safe to repeat */
export async function bindLibraryView(host: LibraryHost): Promise<void> {
  if (!(await whenViewReady(host))) return;
  if (!addon.data.alive) return;
  installTitleDecor(windowOf(host));
  installRevealGuard(windowOf(host));
  installSorting(windowOf(host));
  installTagTree(host);
  installToolbarMenu(host);
  offerTables([host]);
  await useColumnSets(host);
}

export function releaseLibraryView(host: LibraryHost) {
  uninstallTagTree(host);
  uninstallToolbarMenu(host);
  clearLabelFilter(host);
  clearAuthorFilter(host);
  clearWindowFilters(host);
  removeNotices(host);
}

/**
 * Zotero 11 announces each library view on its own; the ones that were
 * already open when the plugin started have to be picked up here.
 */
export const bindLibraryViews = (win: Window) =>
  Promise.all(hostsOf(win).map(bindLibraryView));

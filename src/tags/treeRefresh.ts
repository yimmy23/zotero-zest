import { config } from "../../package.json";
import {
  collectionsViewOf,
  isActiveHost,
  itemsViewOf,
  type LibraryHost,
} from "../host/library";
import { listen } from "../utils/listen";
import { getPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { parseTagRule } from "./match";
import { linkSymbol } from "./rules";
import {
  collectTagScope,
  invalidateTagCache,
  selectedLibraryID,
} from "./scope";
import { buildTagTree, tagNamesOf, type TagNode } from "./tree";
import { render } from "./treeRows";
import { applyTagFilter, clearSelection } from "./treeSelection";
import {
  emitSelectionChange,
  ownsNative,
  sortMode,
  states,
  treeActive,
} from "./treeState";

/** When the tags of a library view are read again, and reading them. */

export function scheduleRefresh(host: LibraryHost, delay = 300) {
  const state = states.get(host);
  if (!state || !ownsNative(state)) return;
  // Invalidate on the event, not 300ms later when its debounce runs. An old
  // collection's async scope must not paint in the meantime (or after a
  // quick native → tree round trip).
  if (refreshing.has(host))
    refreshGeneration.set(host, (refreshGeneration.get(host) ?? 0) + 1);
  if (state.refreshTimer) clearTimeout(state.refreshTimer);
  state.refreshTimer = undefined;
  if (!treeActive()) return;
  if (!isActiveHost(host)) {
    // a library tab in the background catches up when it is selected
    state.stale = true;
    return;
  }
  state.stale = false;
  state.refreshTimer = setTimeout(() => {
    state.refreshTimer = undefined;
    void refreshTagTree(host);
  }, delay);
}

export function refreshAllTagTrees() {
  for (const host of states.keys()) scheduleRefresh(host);
}

/** another library tab came to the front: let it catch up */
function refreshStaleTrees() {
  for (const [host, state] of states)
    if (state.stale && isActiveHost(host)) scheduleRefresh(host, 0);
  emitSelectionChange();
}

/** one full-library pass at a time, per window (a sync fires bursts) */
const refreshing = new Map<LibraryHost, Promise<void>>();

const refreshGeneration = new Map<LibraryHost, number>();

/** What is under way for it is of no use any more. */
export function forgetRefresh(host: LibraryHost) {
  refreshing.delete(host);
  refreshGeneration.delete(host);
}

export async function refreshTagTree(host: LibraryHost): Promise<void> {
  const inFlight = refreshing.get(host);
  if (inFlight) {
    // a pass is already walking the library; mark it stale and let it re-run
    // once, instead of starting a second walk beside it
    refreshGeneration.set(host, (refreshGeneration.get(host) ?? 0) + 1);
    return inFlight;
  }
  const state = states.get(host);
  if (state?.refreshTimer) {
    clearTimeout(state.refreshTimer);
    state.refreshTimer = undefined;
  }
  refreshGeneration.set(host, 0);
  const run = runTagTreeRefresh(host).finally(() => {
    // An old window/copy's promise must not remove a newer pass's lock.
    if (refreshing.get(host) !== run) return;
    refreshing.delete(host);
    const pending = refreshGeneration.get(host) ?? 0;
    if (pending > 0 && !states.get(host)?.refreshTimer) {
      refreshGeneration.set(host, 0);
      void refreshTagTree(host);
    }
  });
  refreshing.set(host, run);
  return run;
}

async function runTagTreeRefresh(host: LibraryHost) {
  const state = states.get(host);
  if (!state || !treeActive() || !ownsNative(state)) return;
  if (!isActiveHost(host)) {
    state.stale = true;
    return;
  }
  const libraryID = selectedLibraryID(host);
  const leftView = () => {
    if (isActiveHost(host)) return false;
    state.stale = true;
    return true;
  };
  const cancelled = () =>
    states.get(host) !== state ||
    !treeActive() ||
    !ownsNative(state) ||
    leftView() ||
    selectedLibraryID(host) !== libraryID ||
    (refreshGeneration.get(host) ?? 0) > 0;
  try {
    if (state.libraryID !== libraryID) {
      clearSelection(host);
      state.collapsed.clear();
      state.nodes = [];
      state.branches.clear();
      state.focusPath = undefined;
      state.libraryID = libraryID;
    }
    state.loading = true;
    state.failed = false;
    render(state);
    const rows: Zotero.Item[] = (itemsViewOf(host)?.getSortedItems?.() ??
      []) as Zotero.Item[];
    const viewItems = rows.filter(
      (i) => i instanceof Zotero.Item && !i.isAnnotation?.(),
    );
    const scope = await collectTagScope(libraryID, viewItems, cancelled);
    if (cancelled()) return;
    const { mode, descending } = sortMode();
    state.libraryID = libraryID;
    state.inView = scope.inView;
    state.nodes = buildTagTree(scope.inputs, {
      linkSymbol: linkSymbol(),
      sort: mode,
      descending,
      matcher: parseTagRule(getPref("textTags.match") as string),
    });
    state.branches.clear();
    const indexBranch = (node: TagNode): Set<string> => {
      // A single post-order pass per snapshot. Subsequent selections, search
      // and expansion reuse these sets rather than re-walking each branch.
      const names = new Set(tagNamesOf(node));
      for (const child of node.children)
        for (const name of indexBranch(child)) names.add(name);
      state.branches.set(node.name, {
        node,
        names,
        inView: [...names].some((n) => state.inView.has(n)),
      });
      return names;
    };
    for (const node of state.nodes) indexBranch(node);
    for (const path of state.collapsed.keys())
      if (!state.branches.has(path)) state.collapsed.delete(path);
    for (const path of state.selection.keys()) {
      const branch = state.branches.get(path);
      if (branch) state.selection.set(path, branch.names);
      else state.selection.delete(path);
    }
    state.loading = false;
    applyTagFilter(state);
    render(state);
  } catch (e) {
    if (cancelled()) return;
    ztoolkit.log("[tags] refresh failed", e);
    state.loading = false;
    state.failed = true;
    render(state);
  }
}

export function watchLibrary(host: LibraryHost) {
  const state = states.get(host);
  if (!state) return;
  try {
    const bind = (target: any, name: string) => {
      const off = listen(target, `tag tree ${name}`, () =>
        scheduleRefresh(host),
      );
      if (off) state.viewListeners.push(off);
    };
    bind(itemsViewOf(host)?.onRefresh, "onRefresh");
    bind(collectionsViewOf(host)?.onSelect, "onSelect");
  } catch (e) {
    ztoolkit.log("[tags] view listeners unavailable", e);
  }
}

let notifierID: string | undefined;

export function startNotifier() {
  if (notifierID) return;
  notifierID = Zotero.Notifier.registerObserver(
    {
      notify: (event: string, type: string, ids: Array<string | number>) => {
        if (type === "tab") {
          // ZoteroPane.libraryView follows the selection, so look afterwards
          if (event === "select") setTimeout(refreshStaleTrees, 0);
          return;
        }
        // `setting` fires for every synced setting — including the reader's
        // lastPageIndex on each page turn — so only react to tag colours
        if (type === "setting") {
          if (ids.some((id) => String(id).endsWith("/tagColors"))) {
            refreshAllTagTrees();
          }
          return;
        }
        if (
          type === "tag" ||
          type === "item-tag" ||
          type === "item" ||
          type === "collection-item"
        ) {
          // a renamed or deleted tag can touch any item; an item-tag event
          // names the items it touched
          invalidateTagCache(
            type === "item-tag" || type === "item" ? ids : undefined,
          );
          refreshAllTagTrees();
        }
      },
    },
    ["tag", "item-tag", "item", "setting", "collection-item", "tab"],
    `${config.addonRef}-tagtree`,
    101,
  );
}

export function stopNotifier() {
  if (!notifierID) return;
  try {
    Zotero.Notifier.unregisterObserver(notifierID);
  } catch {
    // ignore
  }
  notifierID = undefined;
}

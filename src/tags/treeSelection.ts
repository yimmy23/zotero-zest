import type { LibraryHost } from "../host/library";
import { refreshItemView, setItemFilter } from "../views/itemFilter";
import { compileTagBranches } from "./branchFilter";
import { LabelNotice } from "./filterNotice";
import { linkSymbol } from "./rules";
import { cachedTags, matchChildTags, selectedLibraryID } from "./scope";
import type { TagNode } from "./tree";
import { render } from "./treeRows";
import {
  branchSelection,
  emitSelectionChange,
  onScreen,
  states,
  treeActive,
  type TreeState,
} from "./treeState";

/**
 * Picking branches, and the list that follows.
 *
 * Filtering does NOT use `setFilter('tags', …)`: that ANDs exact tag names,
 * so a parent node ("everything under #Method") can never be expressed. We
 * push a predicate into our own getItems pipeline instead (see
 * views/itemFilter.ts): OR inside a branch, AND between selected branches.
 */

export function toggleNode(
  state: TreeState,
  node: TagNode,
  realNames: Set<string>,
) {
  // another library was chosen, and its tags aren't here yet
  if (selectedLibraryID(state.host) !== state.libraryID) return;
  if (state.selection.has(node.name)) state.selection.delete(node.name);
  else state.selection.set(node.name, realNames);
  applyTagFilter(state);
  render(state);
}

/**
 * Pick or drop a branch from outside the tree (a label in the item list).
 * False when the tree isn't there to show it.
 */
export function toggleBranch(host: LibraryHost, path: string): boolean {
  const state = states.get(host);
  if (!state || !treeActive() || !onScreen(state)) return false;
  const branch = state.branches.get(path);
  if (!branch) return false;
  const link = linkSymbol();
  for (
    let at = path.lastIndexOf(link);
    at > 0;
    at = path.lastIndexOf(link, at - 1)
  )
    state.collapsed.set(path.slice(0, at), false);
  toggleNode(state, branch.node, branch.names);
  state.rowByPath.get(path)?.row.scrollIntoView?.({ block: "nearest" });
  return true;
}

export function clearSelection(host: LibraryHost) {
  const state = states.get(host);
  if (!state) return;
  if (!state.selection.size) {
    // No phantom refresh when the normal preference observer calls us twice.
    if (state.filterKey) applyTagFilter(state);
    return;
  }
  state.selection.clear();
  applyTagFilter(state);
  render(state);
}

export function applyTagFilter(state: TreeState) {
  const selection = branchSelection(state);
  const withChildren = matchChildTags();
  const showAutomatic =
    Zotero.Prefs.get("extensions.zotero.tagSelector.showAutomatic", true) !==
    false;
  const key = selection.branches.length
    ? JSON.stringify([state.libraryID, withChildren, showAutomatic, selection])
    : "";
  if (key === state.filterKey) return;
  state.filterKey = key;
  emitSelectionChange();
  if (!selection.branches.length) {
    state.notice?.end();
    state.notice = undefined;
    setItemFilter(state.host, "tags", null);
    void refreshItemView(state.host);
    return;
  }
  const matches = compileTagBranches(selection);
  const ok = setItemFilter(state.host, "tags", (items) => {
    // the tag cache is NOT cleared here: this predicate runs on every refresh
    // of the item list, and rebuilding every item's tag list each time made
    // typing in the quick search walk the whole library. The notifier drops
    // the entries that actually changed.
    return items.filter((item) => {
      try {
        const tags = cachedTags(item, withChildren, showAutomatic);
        return matches(tags);
      } catch {
        return true; // never hide an item because of our own error
      }
    });
  });
  if (!ok) {
    ztoolkit.log("[tags] filtering unavailable on this Zotero build");
    return;
  }
  const { host } = state;
  state.notice ??= new LabelNotice(host, "branches", () =>
    clearSelection(host),
  );
  void state.notice.apply(selection.branches.map(({ path }) => path));
}

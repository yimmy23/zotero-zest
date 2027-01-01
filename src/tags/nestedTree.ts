import { config } from "../../package.json";
import {
  hostClosed,
  hostElement,
  siblingID,
  tagSelectorOf,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { icon, iconButton, type IconName } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { canFilter, setItemFilter } from "../views/itemFilter";
import { clearTagCache } from "./scope";
import { walk } from "./tree";
import {
  installPaneTabbing,
  installTreeKeys,
  removePaneTabbing,
} from "./treeKeys";
import {
  forgetRefresh,
  refreshTagTree,
  scheduleRefresh,
  startNotifier,
  stopNotifier,
  watchLibrary,
} from "./treeRefresh";
import { render, syncControls } from "./treeRows";
import { clearSelection, toggleNode } from "./treeSelection";
import {
  claimNative,
  isTreeShown,
  ownsNative,
  releaseNative,
  SORTS,
  states,
  tagPaneMode,
  treeActive,
  type TagPaneMode,
  type TreeState,
} from "./treeState";

export { refreshAllTagTrees, refreshTagTree } from "./treeRefresh";
export { clearSelection, toggleBranch } from "./treeSelection";
export {
  isTreeShown,
  onTagSelectionChange,
  selectedTagBranches,
  selectedTagNames,
  sortMode,
  tagPaneMode,
  type TagPaneMode,
} from "./treeState";

/**
 * Nested tag tree — our own view of the tag selector: putting it there and
 * taking it away. Its rows, keys, data and selection are in tree*.ts.
 *
 * Mounting (this is the load-bearing detail): the tree is a SIBLING inside
 * `#zotero-tag-selector-container`, never a child of `#zotero-tag-selector`.
 * React 18 clears its container's textContent on the first commit after a
 * remount, so anything placed inside the React root dies the next time the
 * tag selector is collapsed and reopened. The native root is only ever
 * hidden, never removed — Zotero queries it globally in a few places.
 */

const TREE_ID = `${config.addonRef}-tag-tree`;

/**
 * Re-apply the pane layout in every window, and refetch.
 *
 * Both halves are load-bearing. The tree stops rebuilding while it is off
 * screen (see `treeActive`), so whatever puts it back on screen has to fetch —
 * and that can be a tab click, the toolbar menu, the Settings pane or a
 * hand-edited pref, which is why the work lives here rather than in the
 * setters. `scheduleRefresh` no-ops when the tree is not showing, so calling
 * it unconditionally costs nothing.
 */
export function syncTagPanes() {
  for (const w of states.keys()) {
    // Preference observers and tab clicks must have the same hand-back path.
    if (!treeActive()) clearSelection(w);
    applyVisibility(w);
    scheduleRefresh(w, 0);
  }
}

export function setTagPaneMode(_host: LibraryHost, mode: TagPaneMode) {
  setPref("nestedTags.tab", mode);
  syncTagPanes();
}

/** windows we are still waiting on (the tag selector mounts asynchronously) */
const pendingInstalls = new Map<LibraryHost, number>();

export function installTagTree(host: LibraryHost) {
  if (states.has(host)) return;
  const container = hostElement(host, "zotero-tag-selector-container");
  const native = hostElement(host, "zotero-tag-selector");
  if (!container || !native) {
    // The tag selector is created after the pane and may be collapsed at
    // startup; retry for a while instead of silently never appearing. The
    // counter must survive the retries (deleting it inside the callback made
    // the cap unreachable and the chain retried forever), and a closed or
    // torn-down window (its pendingInstalls entry cleared) ends the chain.
    const attempts = pendingInstalls.get(host) ?? 0;
    if (attempts < 40 && !hostClosed(host)) {
      pendingInstalls.set(host, attempts + 1);
      setTimeout(() => {
        if (pendingInstalls.has(host) && !hostClosed(host))
          installTagTree(host);
      }, 500);
    } else {
      pendingInstalls.delete(host);
    }
    return;
  }
  pendingInstalls.delete(host);
  const doc = windowOf(host).document;
  const nativeElement = native;
  const treeID = siblingID(TREE_ID, native, "zotero-tag-selector");
  const previousTree = doc.getElementById(treeID);
  // A pre-ownership tree hid this selector itself; its native hand-back
  // state was visible. Modern claims already carry the true original value.
  const wasHidden = previousTree ? false : nativeElement.hidden;
  claimNative(nativeElement, () => {
    nativeElement.hidden = wasHidden;
    if (!wasHidden) remeasureNativeTags(host);
  });

  // leftover from an in-place upgrade: the outgoing copy's tree may still be
  // mounted here until its own shutdown runs
  previousTree?.remove();

  const root = doc.createElement("div");
  root.id = treeID;
  root.className = "zest-tagtree";

  const bar = doc.createElement("div");
  bar.className = "zest-tagtree-bar";

  const mkButton = (
    cls: string,
    name: IconName,
    tip: string,
    fn: () => void,
  ) => {
    const b = iconButton(doc, name, tip, `zest-btn ${cls}`);
    b.type = "button";
    b.addEventListener("click", guard("tag tree button", fn));
    return b;
  };

  // Keep switching/actions separate from search: the native sidebar can be
  // just 200px wide. One crowded row leaves only a few characters to type in.
  const tabs = new Map<TagPaneMode, HTMLElement>();
  const tabStrip = doc.createElement("div");
  tabStrip.className = "zest-seg zest-tagtree-tabs";
  tabStrip.setAttribute("role", "tablist");
  tabStrip.setAttribute("aria-label", getString("tags-view-label"));
  for (const [mode, key] of [
    ["tree", "tags-tab-tree"],
    ["native", "tags-tab-all"],
  ] as const) {
    const tab = doc.createElement("button");
    tab.type = "button";
    tab.className = "zest-tagtree-tab";
    tab.textContent = getString(key);
    tab.setAttribute("role", "tab");
    tab.addEventListener(
      "click",
      guard("tag pane tab", () => setTagPaneMode(host, mode)),
    );
    tabStrip.appendChild(tab);
    tabs.set(mode, tab);
  }
  // roving tabindex (applyVisibility parks the inactive tab at -1) means Tab
  // alone can never reach the other view — the arrows have to be the way
  // across, as in the WAI-ARIA tabs pattern the tree rows already follow
  tabStrip.addEventListener(
    "keydown",
    guard("tag pane tabs", (ev: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
      ev.preventDefault();
      const next: TagPaneMode =
        ev.key === "Home"
          ? "tree"
          : ev.key === "End"
            ? "native"
            : tagPaneMode() === "tree"
              ? "native"
              : "tree";
      setTagPaneMode(host, next);
      tabs.get(next)?.focus();
    }),
  );
  bar.appendChild(tabStrip);

  const treeOnly: HTMLElement[] = [];
  const addTreeOnly = <T extends HTMLElement>(el: T): T => {
    treeOnly.push(el);
    bar.appendChild(el);
    return el;
  };

  addTreeOnly(
    mkButton("zest-sort", "sort", getString("tags-sort-tip"), () =>
      cycleSort(host),
    ),
  );
  addTreeOnly(
    mkButton("zest-collapse", "collapse", getString("tags-collapse-tip"), () =>
      toggleAll(host),
    ),
  );
  const search = doc.createElement("input");
  search.className = "zest-tagtree-search";
  search.type = "search";
  search.placeholder = getString("tags-search-placeholder");
  search.setAttribute("aria-label", getString("tags-search-placeholder"));
  const searchBar = doc.createElement("div");
  searchBar.className = "zest-tagtree-searchbar";
  searchBar.appendChild(icon(doc, "search", 14));
  searchBar.appendChild(search);
  const resetSearch = mkButton(
    "zest-search-clear",
    "close",
    getString("tags-search-clear"),
    () => {
      search.value = "";
      updateSearch();
      search.focus();
    },
  );
  resetSearch.hidden = true;
  searchBar.appendChild(resetSearch);
  treeOnly.push(searchBar);
  const updateSearch = () => {
    if (states.get(host) !== state) return;
    if (state.searchTimer) clearTimeout(state.searchTimer);
    state.searchTimer = undefined;
    state.query = search.value.trim().toLowerCase();
    resetSearch.hidden = !search.value;
    if (!treeActive()) return;
    render(state);
    return state.tabStop;
  };
  search.addEventListener(
    "input",
    guard("tag search", () => {
      if (states.get(host) !== state) return;
      if (state.searchTimer) clearTimeout(state.searchTimer);
      resetSearch.hidden = !search.value;
      state.searchTimer = setTimeout(updateSearch, 150);
    }),
  );
  search.addEventListener(
    "keydown",
    guard("tag search keys", (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && search.value) {
        ev.preventDefault();
        search.value = "";
        updateSearch();
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        updateSearch()?.focus();
      }
    }),
  );
  const body = doc.createElement("div");
  body.className = "zest-tagtree-body";
  installTreeKeys(host, body);
  installPaneTabbing(host);
  const scroller = doc.createElement("div");
  scroller.className = "zest-tagtree-scroll";
  scroller.appendChild(body);
  treeOnly.push(scroller);

  root.appendChild(bar);
  root.appendChild(searchBar);
  root.appendChild(scroller);
  // above the native selector: the tab row has to head the pane in both
  // modes, and our root is still a sibling, never inside the React root
  container.insertBefore(root, native);

  const state: TreeState = {
    host,
    root,
    native: nativeElement,
    body,
    selection: new Map(),
    collapsed: new Map(),
    nodes: [],
    rows: [],
    rowByPath: new Map(),
    query: "",
    inView: new Set(),
    libraryID: 1,
    branches: new Map(),
    filterKey: "",
    loading: false,
    failed: false,
    tabs,
    treeOnly,
    on: {
      pick: (node, names) => toggleNode(state, node, names),
      changed: () => scheduleRefresh(host, 100),
      retry: () => void refreshTagTree(host),
    },
    viewListeners: [],
  };
  states.set(host, state);
  applyVisibility(host);
  watchLibrary(host);
  startNotifier();
  scheduleRefresh(host, 0);
}

export function uninstallTagTree(host: LibraryHost) {
  // a window may be torn down while still waiting for its tag selector —
  // clearing the entry stops the pending retry chain
  pendingInstalls.delete(host);
  const state = states.get(host);
  if (!state) return;
  states.delete(host);
  forgetRefresh(host);
  if (state.refreshTimer) clearTimeout(state.refreshTimer);
  if (state.searchTimer) clearTimeout(state.searchTimer);
  for (const off of state.viewListeners) off();
  state.viewListeners.length = 0;
  state.rows.length = 0;
  state.rowByPath.clear();
  state.tabStop = undefined;
  try {
    state.root.remove();
  } catch {
    // window closing
  }
  try {
    releaseNative(state);
  } catch {
    // window closing
  }
  removePaneTabbing(host);
  state.notice?.end();
  setItemFilter(host, "tags", null);
  if (!states.size) stopNotifier();
}

export function uninstallAllTagTrees() {
  pendingInstalls.clear();
  for (const host of [...states.keys()]) uninstallTagTree(host);
  // nothing left to filter, so the cached tag lists are dead weight
  clearTagCache();
}

/** switch between Zotero's tag selector and ours */
export function setTreeShown(host: LibraryHost, shown: boolean) {
  setPref("nestedTags.show", shown);
  // the tree may not be mounted yet (collapsed selector at startup)
  if (shown && !states.has(host)) installTagTree(host);
  if (!shown) clearSelection(host);
  syncTagPanes();
}

export function toggleTagTree(host: LibraryHost) {
  setTreeShown(host, !isTreeShown());
}

/**
 * Make Zotero re-measure its tag widths after we hand the pane back.
 *
 * Zotero sizes each tag from a hidden `div` it appends **inside**
 * `#zotero-tag-selector` (`containers/tagSelectorContainer.js`: `divMeasure`),
 * and on a HiDPI screen emoji tags — plus the first few coloured ones — are
 * measured through that div rather than through canvas, because canvas is off
 * by enough to show. While the element carries our `hidden` attribute its
 * `clientWidth` is 0, so every tag measured in that state gets width 0 and the
 * value is cached; switching back to Zotero's tab then paints those tags on
 * top of each other. Measured on 10.0: "⭐" is 0px hidden, 13px shown.
 *
 * `handleUIPropertiesChange` is Zotero's own cache-clearing path (it is what
 * runs when the UI font or pixel density changes), so we reuse it instead of
 * reaching into the width maps. The selector is a React PureComponent: if
 * its size and UI properties have not changed, clearing those maps does not
 * trigger a render. Force that render so the visible tags get fresh widths.
 */
function remeasureNativeTags(host: LibraryHost) {
  // one tick: the attribute is off, but let the pane get its layout back
  // before Zotero reads clientWidth out of it
  windowOf(host).setTimeout(() => {
    try {
      if (hostClosed(host)) return;
      // A new copy may have taken over and hidden the native selector again.
      const native = hostElement(host, "zotero-tag-selector");
      if (
        !native?.isConnected ||
        native.hidden ||
        native.clientWidth <= 0 ||
        native.clientHeight <= 0
      )
        return;
      // Zotero can remount its React selector between scheduling and layout.
      const selector = tagSelectorOf(host);
      if (!selector) return;
      if (typeof selector.handleUIPropertiesChange === "function") {
        selector.handleUIPropertiesChange({});
      }
      if (typeof selector.handleResize === "function") selector.handleResize();
      if (typeof selector.forceUpdate === "function") selector.forceUpdate();
    } catch (e) {
      ztoolkit.log("[tags] native tag re-measure failed", e);
    }
  }, 0);
}

function applyVisibility(host: LibraryHost) {
  const state = states.get(host);
  if (!state || !ownsNative(state)) return;
  const on = isTreeShown();
  const tree = on && tagPaneMode() === "tree";
  const native = hostElement(host, "zotero-tag-selector");
  // master off → the pane is Zotero's, tab strip and all
  const wasHidden = !!native?.hidden;
  if (native) native.hidden = tree;
  if (native && wasHidden && !tree) remeasureNativeTags(host);
  state.root.hidden = !on;
  // on the native tab our root is just the tab row: it must not eat the
  // height the tag list needs
  state.root.classList.toggle("zest-tagtree-baronly", on && !tree);
  state.body.hidden = !tree;
  for (const el of state.treeOnly) el.hidden = !tree;
  if (!tree && state.searchTimer) {
    clearTimeout(state.searchTimer);
    state.searchTimer = undefined;
    const search = state.root.querySelector<HTMLInputElement>(
      ".zest-tagtree-search",
    );
    state.query = search?.value.trim().toLowerCase() || "";
  }
  for (const [mode, tab] of state.tabs) {
    const active = on && tagPaneMode() === mode;
    tab.classList.toggle("selected", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
    tab.tabIndex = active ? 0 : -1;
  }
}

function cycleSort(host: LibraryHost) {
  const cur = String(getPref("nestedTags.sort") || "az");
  const i = SORTS.indexOf(cur as (typeof SORTS)[number]);
  const next = SORTS[(i + 1) % SORTS.length];
  // the nestedTags.sort pref observer (features.ts) refreshes every tree
  setPref("nestedTags.sort", next);
  const state = states.get(host);
  if (state) syncControls(state);
}

function toggleAll(host: LibraryHost) {
  const state = states.get(host);
  if (!state) return;
  let anyOpen = false;
  walk(state.nodes, (n) => {
    if (n.children.length && state.collapsed.get(n.name) === false) {
      anyOpen = true;
    }
  });
  walk(state.nodes, (n) => {
    if (n.children.length) state.collapsed.set(n.name, anyOpen);
  });
  render(state);
}

export function tagFilteringSupported(): boolean {
  return canFilter();
}

import type { LibraryHost } from "../host/library";
import { createDOMOwnership } from "../utils/domOwnership";
import { getPref } from "../utils/prefs";
import type { TagBranchSelection } from "./branchFilter";
import type { LabelNotice } from "./filterNotice";
import { linkSymbol } from "./rules";
import type { TagNode, TagSortMode } from "./tree";

/** What the nested tag tree of each library view knows. */

/** What a row sets off; the parts that draw know nothing of those that act. */
export interface TreeActions {
  pick(node: TagNode, names: Set<string>): void;
  /** the tags were changed from here */
  changed(): void;
  retry(): void;
}

export interface TreeState {
  host: LibraryHost;
  root: HTMLElement;
  native: HTMLElement;
  body: HTMLElement;
  /** display path → real tag names in that branch */
  selection: Map<string, Set<string>>;
  collapsed: Map<string, boolean>;
  nodes: TagNode[];
  query: string;
  inView: Set<string>;
  libraryID: number;
  /** Branch metadata is computed once per snapshot, not for every row click. */
  branches: Map<string, { node: TagNode; names: Set<string>; inView: boolean }>;
  filterKey: string;
  loading: boolean;
  failed: boolean;
  /** says above the list which branches are picked */
  notice?: LabelNotice;
  /** changed while another library tab was in front */
  stale?: boolean;
  refreshTimer?: number;
  searchTimer?: number;
  /** Rebuilt with the visible rows so keyboard navigation never scans the DOM. */
  rows: HTMLElement[];
  rowByPath: Map<
    string,
    { row: HTMLElement; index: number; parent?: HTMLElement }
  >;
  tabStop?: HTMLElement;
  /** display path of the row that owns the tab stop (roving tabindex) */
  focusPath?: string;
  /** the two tab buttons, keyed by mode */
  tabs: Map<TagPaneMode, HTMLElement>;
  /** bar controls that only make sense on the nested tab */
  treeOnly: HTMLElement[];
  on: TreeActions;
  /** listeners we added to Zotero's views, so they can be removed again */
  viewListeners: Array<() => void>;
}

export const states = new Map<LibraryHost, TreeState>();
const ownership = createDOMOwnership();
const NATIVE_VISIBILITY = "hidden:zest-native-tags";

/** Zotero's own selector is hidden by one copy of Zest at a time. */
export const claimNative = (native: HTMLElement, back: () => void) =>
  ownership.claim(native, NATIVE_VISIBILITY, back);
export const ownsNative = ({ native }: TreeState) =>
  ownership.owns(native, NATIVE_VISIBILITY);
export const releaseNative = ({ native }: TreeState) =>
  ownership.release(native, NATIVE_VISIBILITY);

export const SORTS = ["az", "za", "freq-desc", "freq-asc"] as const;

export function sortMode(): { mode: TagSortMode; descending: boolean } {
  switch (String(getPref("nestedTags.sort") || "az")) {
    case "za":
      return { mode: "name", descending: true };
    case "freq-asc":
      return { mode: "count", descending: true }; // count sorts desc by default
    case "freq-desc":
      return { mode: "count", descending: false };
    default:
      return { mode: "name", descending: false };
  }
}

export function isTreeShown(): boolean {
  return !!getPref("nestedTags.show");
}

/**
 * Which view the tag pane is showing. This is a TAB, not an on/off switch:
 * both views live in the pane at once, so reaching Zotero's flat tag list no
 * longer means turning Zest's off (and then hunting for the way back).
 *
 * `nestedTags.show` is still the master switch — off means the tag pane is
 * exactly what Zotero ships, tab strip included.
 */
export type TagPaneMode = "tree" | "native";

export function tagPaneMode(): TagPaneMode {
  return getPref("nestedTags.tab") === "native" ? "native" : "tree";
}

/**
 * The tree only has to hold data while it is on screen. Refreshing it behind
 * the "All" tab walks every item in the view and re-queries the library's
 * tags to fill a `hidden` element — the most expensive no-op in the plugin,
 * and it would fire on every collection change, tag edit and sync burst.
 * `syncTagPanes` refetches on the way back in, so nothing arrives stale.
 */
export function treeActive(): boolean {
  return isTreeShown() && tagPaneMode() === "tree";
}

/** the tag pane can be folded away with the tree still in it */
export const onScreen = ({ root }: TreeState) =>
  !root.hidden &&
  root.isConnected &&
  !root.closest('[collapsed]:not([collapsed="false"])');

/**
 * Listeners for "the selected tags changed" (the annotation cards subscribe).
 * A callback registry rather than an import keeps this module free of a cycle
 * with panes/annotSection — circular imports in the bundled IIFE evaluate in
 * an unpredictable order and can blow up at load time.
 */
const selectionListeners = new Set<() => void>();

export function onTagSelectionChange(fn: () => void): () => void {
  selectionListeners.add(fn);
  return () => selectionListeners.delete(fn);
}

export function emitSelectionChange() {
  for (const fn of selectionListeners) {
    try {
      fn();
    } catch (e) {
      ztoolkit.log("[tags] selection listener failed", e);
    }
  }
}

export function branchSelection(state?: TreeState): TagBranchSelection {
  return {
    branches: [...(state?.selection ?? [])].map(([path, names]) => ({
      path,
      names: [...names].sort(),
      color: state!.branches.get(path)?.node.color,
    })),
    linkSymbol: linkSymbol(),
    matchRule: String(getPref("textTags.match") || "#"),
  };
}

/** Snapshot for this window only; no window means no selection. The caller
 * can compile a predicate without losing branch grouping or display mapping. */
export function selectedTagBranches(host?: LibraryHost): TagBranchSelection {
  return branchSelection(host ? states.get(host) : undefined);
}

/** Flattened raw names for diagnostics/compatibility, not a filter contract. */
export function selectedTagNames(host?: LibraryHost): string[] {
  const state = host ? states.get(host) : [...states.values()][0];
  if (!state) return [];
  const out = new Set<string>();
  for (const names of state.selection.values()) {
    for (const n of names) out.add(n);
  }
  return [...out];
}

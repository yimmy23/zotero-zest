import { zestConfig } from "../core/config";
import {
  activeHost,
  hostsOf,
  itemsViewOf,
  libraryInFront,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { createWrapGuard } from "../utils/wrap";
import {
  canSetColumns,
  dropImpossibleWidths,
  keepsColumns,
  layoutFor,
  listWidth,
  origin,
  prefsFor,
  redrawColumns,
  restoreOrigin,
  savedLayout,
  storeColumns,
  type ColumnPrefs,
} from "./columnPrefs";
import { assignedTo } from "./places";

/**
 * Collections with a layout of their own.
 *
 * Zotero keeps the columns of feeds and of "Recently Read" apart from all
 * others: before it loads what was selected, it calls `setId` of the item
 * tree, and that ID names the set of columns. A collection that was given a
 * layout gets a set of its own in the same way. So the columns are there
 * before the list is, what the reader changes in one place stays there, and
 * the columns of all other collections are never touched: without Zest they
 * are simply what Zotero uses everywhere.
 *
 * A new set is filled from its layout, and follows it until the columns are
 * changed by hand.
 */

const COMMON = "item-tree-main-default";
/** Zotero renames every other ending when it starts */
const setID = (place: string) =>
  `item-tree-main-zest-${place.replace("/", "-")}-default`;

const assigned = (tree: any) =>
  assignedTo(
    tree?.collectionTreeRows ?? [],
    zestConfig.get().collectionLayouts,
  );

/** What the columns in front of the reader belong to; nothing: to all. */
export function ownSet(host: LibraryHost) {
  const tree = itemsViewOf(host);
  const one = tree && assigned(tree);
  return one && String(tree.prefsId ?? tree.id).startsWith(setID(one.place))
    ? one
    : undefined;
}

/** the set that the columns are kept in */
export const setOf = (tree: any): string =>
  String(tree?.prefsId ?? tree?.id ?? "");

/* ---------- which set ---------- */

const wraps = createWrapGuard("__zestColumnSets");
const patched = new Map<Window, { proto: any; wrapped: any }>();
/** one change of the set after the other, ours and Zotero's */
const turns = new WeakMap<object, Promise<unknown>>();
let on = false;

/** sets whose save was taken back while another one was in front */
const kept = new Map<string, ColumnPrefs>();
export const keepColumns = (set: string, before: ColumnPrefs) =>
  void kept.set(set, before);

/** Fill a set that is new, or whose layout is another one now. */
function fill(tree: any, layout: string): boolean {
  const before = kept.get(setOf(tree));
  if (before) restoreOrigin(tree, before);
  kept.delete(setOf(tree));
  const now = origin(tree);
  if (now?.layout === layout && (now.changed || !now.outdated)) return false;
  // what Zotero has just read for this set
  const columns = tree._getColumns();
  if (!savedLayout(layout) && !listWidth(tree)) return false;
  const view = layoutFor(tree, layout, columns);
  if (!view) return false;
  storeColumns(tree, prefsFor(tree, view, columns), view);
  // as setId does it: the sort has to be known before the list is there
  tree._sortedColumn = null;
  tree._getColumns();
  return true;
}

function wrap(win: Window, tree: any): boolean {
  if (patched.has(win)) return true;
  const proto = Object.getPrototypeOf(tree);
  if (
    typeof proto?.setId !== "function" ||
    typeof tree._getColumns !== "function"
  )
    return false;
  const original = wraps.stripStale(proto.setId);
  const wrapped = function (this: any, id: string) {
    const change = async () => {
      // `refresh` asked, and a feed was selected meanwhile
      const group = this.collectionTreeRows?.[0]?.visibilityGroup;
      if (id === COMMON && group && group !== "default") return false;
      let one: ReturnType<typeof assigned>;
      try {
        if (on && id === COMMON && keepsColumns(this)) one = assigned(this);
      } catch (e) {
        ztoolkit.log("[views] no set for this collection", e);
      }
      const changed = await original.call(this, one ? setID(one.place) : id);
      try {
        // a changed set is sorted anew, like another one
        if (one && fill(this, one.layout)) return true;
      } catch (e) {
        ztoolkit.log("[views] a set could not be filled", e);
      }
      return changed;
    };
    const turn = (turns.get(this) ?? Promise.resolve()).then(change, change);
    turns.set(this, turn);
    return turn;
  };
  wraps.mark(wrapped, original);
  proto.setId = wrapped;
  patched.set(win, { proto, wrapped });
  return true;
}

function unwrap(win: Window) {
  const patch = patched.get(win);
  patched.delete(win);
  if (!patch) return;
  const { proto, wrapped } = patch;
  // with another wrapper on top ours stays, and passes everything through
  if (proto.setId !== wrapped) return;
  const original = wrapped.__zestOriginal;
  if (original === Object.getPrototypeOf(proto)?.setId) delete proto.setId;
  else proto.setId = original;
}

/** Whether a collection can have columns of its own in this Zotero. */
export const hasColumnSets = (host: LibraryHost): boolean =>
  on && patched.has(windowOf(host));

/* ---------- when something else than the selection changes ---------- */

const redraws = new WeakMap<object, Promise<void>>();

/** Ask again which set it is, and show that one. */
async function refresh(host: LibraryHost) {
  const tree = itemsViewOf(host);
  // not one of Zotero's own sets, and not before it has one
  if (!tree?.collectionTreeRows?.length || !canSetColumns(tree)) {
    // the first list is still on its way
    tree?.onRefresh?.addListener?.(() => void useColumnSets(host), true);
    return;
  }
  if (
    !setOf(tree).startsWith("item-tree-main-") ||
    !setOf(tree).endsWith("-default")
  )
    return;
  const changed = await tree.setId(COMMON);
  if (dropImpossibleWidths(tree) || changed)
    redraws.set(tree, redrawColumns(tree));
  // another one may have asked at the same time, and is still drawing
  await redraws.get(tree);
}

/**
 * The list in front, in case what was given to its collection is not what it
 * shows. Others follow when they come to the front: Zotero 11 saves only the
 * columns of the one that can be seen.
 */
export async function useColumnSets(host?: LibraryHost) {
  if (!on || !host) return;
  const win = windowOf(host);
  const tree = itemsViewOf(host);
  if (!tree || !wrap(win, tree)) return;
  if (activeHost(win) !== host || !libraryInFront(win)) return;
  try {
    await refresh(host);
  } catch (e) {
    ztoolkit.log("[views] the columns could not be changed", e);
  }
}

const allWindows = () => Zotero.getMainWindows() as unknown as Window[];
/** one window after the other: Zotero 10 rewrites the whole file for each */
const inFront = async () => {
  for (const win of allWindows()) await useColumnSets(activeHost(win));
};

/** how long the end waits for the columns */
const PATIENCE = 2000;

/** Started after the columns of Zest are registered, or they would be missing. */
export function startColumnSets() {
  on = true;
  void inFront();
  const unlisten = zestConfig.onChange(() => void inFront());
  const tabs = Zotero.Notifier.registerObserver(
    {
      notify: (event: string) => {
        if (event === "select") void inFront();
      },
    },
    ["tab"],
  );
  return async () => {
    unlisten();
    Zotero.Notifier.unregisterObserver(tabs);
    on = false;
    // without Zest every collection has the columns of all
    const back = (async () => {
      for (const host of [...patched.keys()]
        .filter((win) => !win.closed)
        .flatMap(hostsOf))
        await refresh(host).catch((e) =>
          ztoolkit.log("[views] the common columns are not back", e),
        );
    })();
    await Promise.race([back, Zotero.Promise.delay(PATIENCE)]);
    for (const win of [...patched.keys()]) unwrap(win);
    wraps.retire();
  };
}

/** The window is going away, and its item trees with it. */
export const forgetColumnSets = (win: Window) => {
  if (addon.data.alive) patched.delete(win);
};

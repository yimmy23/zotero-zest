import { config } from "../../package.json";
import {
  BUILT_IN_LAYOUTS,
  ConfigStore,
  newId,
  zestConfig,
  type CollectionLayout,
  type ViewGroup,
} from "../core/config";
import { allHosts, itemsViewOf, type LibraryHost } from "../host/library";
import { say } from "../ui/say";
import { undoAction } from "../ui/undo";
import { getString, listed } from "../utils/locale";
import {
  canSetColumns,
  copyColumns,
  headerOf,
  layoutFor,
  listWidth,
  liveColumns,
  origin,
  prefsFor,
  redrawColumns,
  restoreColumns,
  restoreOrigin,
  savedLayout,
  showColumns,
  storeColumns,
  type ColumnPrefs,
} from "./columnPrefs";
import { keepColumns, ownSet, setOf, useColumnSets } from "./columnSets";
import {
  builtIn,
  dataKeyOf,
  LAYOUTS,
  layoutName,
  layoutViewID,
  type LayoutID,
} from "./layouts";
import { placeName, type Place } from "./places";

/**
 * Column layouts: which columns are shown, their order, their widths and the
 * sort, under a name. Zest comes with three, and the reader can change those
 * and add others. A library or a collection can be given one (columnSets.ts).
 *
 * The columns are only ever changed when the reader asks for it: they are
 * Zotero's own state, not ours.
 */

export interface Layout {
  id: string;
  name: string;
  /** one of Zest's three */
  builtIn?: LayoutID;
  /** as the reader saved it; none for one of Zest's that is as it came */
  saved?: ViewGroup;
}

/** The reader's own. */
export const views = (): ViewGroup[] =>
  zestConfig
    .get()
    .viewGroups.filter((view) => !BUILT_IN_LAYOUTS.includes(view.id));

/** Zest's three, then the reader's own. */
export const layouts = (): Layout[] => [
  ...(Object.keys(LAYOUTS) as LayoutID[]).map((id) => ({
    id: layoutViewID(id),
    name: layoutName(id),
    builtIn: id,
    saved: savedLayout(layoutViewID(id)),
  })),
  ...views().map((saved) => ({ id: saved.id, name: saved.name, saved })),
];

const nameOf = (id: string): string =>
  layouts().find((one) => one.id === id)?.name ?? "";

export const canApplyViews = (host: LibraryHost): boolean =>
  canSetColumns(itemsViewOf(host));

/** snapshot of what the item tree looks like right now */
export function captureView(host: LibraryHost, name: string): ViewGroup | null {
  const tree = itemsViewOf(host);
  const cols = liveColumns(tree);
  if (!cols.length) return null;
  let sortField: string | undefined;
  let sortDirection: number | undefined;
  try {
    sortField = tree?.getSortField?.();
    const dir = tree?.getSortDirection?.();
    if (dir === 1 || dir === -1) sortDirection = dir;
  } catch {
    // sorting unavailable (feeds)
  }
  return {
    id: newId("vg"),
    name: name.trim().slice(0, 80) || getString("views-untitled"),
    columns: cols.map((c, i) => ({
      dataKey: c.dataKey,
      width: c.fixedWidth
        ? undefined
        : Math.round(Number(c.width) || 0) || undefined,
      hidden: !!c.hidden,
      ordinal: typeof c.ordinal === "number" ? c.ordinal : i,
    })),
    sortField,
    sortDirection,
  };
}

/* ---------- what the list has now ---------- */

function signature(view: ViewGroup): string {
  const columns = view.columns.map((col, index) => ({
    dataKey: col.dataKey,
    hidden: !!col.hidden,
    ordinal: typeof col.ordinal === "number" ? col.ordinal : index,
    width: Math.round(Number(col.width) || 0) || undefined,
  }));
  columns.sort(
    (a, b) => a.ordinal - b.ordinal || a.dataKey.localeCompare(b.dataKey),
  );
  return JSON.stringify([
    columns,
    view.sortField || null,
    view.sortField ? (view.sortDirection ?? 1) : null,
  ]);
}

/** The layout the list has now, ours or a saved one, while nobody changed it. */
export function currentView(host: LibraryHost): string | undefined {
  const from = origin(itemsViewOf(host));
  if (from && !from.changed && !from.outdated) return from.layout;
  // the same columns, but set by hand
  const now = captureView(host, "");
  const same = now && signature(now);
  return zestConfig.get().viewGroups.find((view) => signature(view) === same)
    ?.id;
}

/** The layout that was applied last, when its columns were changed since. */
export function changedLayout(host: LibraryHost): Layout | undefined {
  const from = origin(itemsViewOf(host));
  if (!from?.changed || currentView(host)) return undefined;
  return layouts().find(({ id }) => id === from.layout);
}

/* ---------- changing the columns ---------- */

/** the line that says which layout it is now */
const NOTICE = "views";

interface Before {
  /** the columns of one collection are no way back for another one */
  set: string;
  prefs: ColumnPrefs;
  /** the layout that the collection had */
  given?: string;
}
/** the columns before the last change, so they can be brought back */
const previous = new WeakMap<LibraryHost, Before>();

const before = (host: LibraryHost): Before => {
  const tree = itemsViewOf(host);
  const prefs = copyColumns(tree);
  return { set: setOf(tree), prefs, given: ownSet(host)?.layout };
};

export const hasPreviousLayout = (host: LibraryHost): boolean =>
  previous.has(host) && previous.get(host)?.set === setOf(itemsViewOf(host));

export async function applyView(
  host: LibraryHost,
  view: ViewGroup,
  /** what to return to, when the caller already changed the columns itself */
  old?: Before,
): Promise<boolean> {
  const tree = itemsViewOf(host);
  if (!canSetColumns(tree)) {
    ztoolkit.log("[views] apply unavailable on this Zotero build");
    return false;
  }
  // remember where we came from (one level of undo)
  previous.set(host, old ?? before(host));
  try {
    storeColumns(tree, prefsFor(tree, view), view);
    keepFor(host, view.id);
    await showColumns(tree);
    return true;
  } catch (e) {
    ztoolkit.log("[views] apply failed", e);
    return false;
  }
}

export async function restorePreviousLayout(
  host: LibraryHost,
): Promise<boolean> {
  const tree = itemsViewOf(host);
  const old = previous.get(host);
  if (!old || !hasPreviousLayout(host) || !canSetColumns(tree)) return false;
  previous.set(host, before(host));
  try {
    restoreColumns(tree, old.prefs);
    if (old.given) keepFor(host, old.given);
    await showColumns(tree);
    return true;
  } catch (e) {
    ztoolkit.log("[views] restoring failed", e);
    return false;
  }
}

/**
 * In a collection with a layout of its own, that is the one it has now. Said
 * as soon as the columns are stored, or they would be changed back.
 */
function keepFor(host: LibraryHost, layout: string) {
  const own = ownSet(host);
  if (own && own.layout !== layout && (builtIn(layout) || savedLayout(layout)))
    give(own.place, layout);
}

/**
 * Wait until the item tree's column model actually contains `dataKeys`.
 *
 * Enabling a column writes a pref; `ItemTreeManager` then re-registers through
 * a DB transaction and a notifier queue, so the model is NOT live on the next
 * tick. `applyView` writes column prefs only for LIVE columns, so applying too
 * early drops the widths, the ordinals and the undo snapshot for exactly the
 * columns that were just turned on — the "you have to click it twice" bug.
 */
async function waitForColumns(
  host: LibraryHost,
  dataKeys: string[],
  timeoutMs = 4000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const live = new Set(liveColumns(itemsViewOf(host)).map((c) => c.dataKey));
    if (dataKeys.every((k) => live.has(k))) return true;
    if (Date.now() >= deadline) {
      ztoolkit.log("[views] columns did not go live in time", dataKeys);
      return false;
    }
    await Zotero.Promise.delay(50);
  }
}

const SEEDED = `${config.prefsPrefix}.layout.seeded`;

/**
 * Most Zest columns ship off, so an untouched profile has nothing to lay out
 * and the action quietly produced a five-column layout — the "where is the
 * journal-tag column?" report. The FIRST use of a layout turns on the columns
 * they need; after that the user's switches are theirs.
 *
 * This used to ask `prefHasUserValue` instead, which cannot work here: Gecko
 * drops the user value when a pref is set back to its default, so unticking
 * a default-off column in Settings leaves no trace and the next apply would
 * have switched it straight back on.
 */
async function needColumns(host: LibraryHost, id?: LayoutID) {
  const all = Object.values(LAYOUTS).flatMap((l) => l.columns);
  const first = !Zotero.Prefs.get(SEEDED, true);
  if (first) {
    for (const key of new Set(all)) {
      if (dataKeyOf(key)) continue;
      Zotero.Prefs.set(
        `${config.prefsPrefix}.column.${key}.enable`,
        true,
        true,
      );
    }
    Zotero.Prefs.set(SEEDED, true, true);
  }
  // registration itself is synchronous; going LIVE in the tree is not
  await waitForColumns(
    host,
    (id ? LAYOUTS[id].columns : all).map(dataKeyOf).filter(Boolean) as string[],
  );
  return first;
}

/** Apply one of Zest's three, as it came or as the reader changed it. */
export async function applyLayout(
  host: LibraryHost,
  id: LayoutID,
): Promise<boolean> {
  const tree = itemsViewOf(host);
  if (!canSetColumns(tree)) return false;
  // The way back has to predate new columns, or "restore" brings back a
  // layout with them already in it and the native ones squeezed by them.
  const old = before(host);
  // measured before the new columns are there: for a moment they are too many
  // and push the list wider than it is
  const available = listWidth(tree);
  await needColumns(host, id);
  const view = layoutFor(tree, layoutViewID(id), undefined, available);
  return !!view && applyView(host, view, old);
}

/** Zest's or the reader's own. */
export async function chooseLayout(
  host: LibraryHost,
  id: string,
): Promise<boolean> {
  const own = builtIn(id);
  if (own) return applyLayout(host, own);
  const view = savedLayout(id);
  return !!view && applyView(host, view);
}

/** Columns of a layout that the list had no room for, by their headers. */
function leftOut(host: LibraryHost, id: string): string[] {
  const own = builtIn(id);
  if (!own || savedLayout(id)) return [];
  const columns = liveColumns(itemsViewOf(host));
  const hidden = new Set(
    columns.filter((column) => column.hidden).map((column) => column.dataKey),
  );
  return LAYOUTS[own].columns
    .filter((key) => hidden.has(dataKeyOf(key) ?? ""))
    .map((key) => headerOf(columns, key))
    .filter(Boolean);
}

/** From a menu: change the columns, and offer the way back. */
export async function switchTo(host: LibraryHost, id: string) {
  if (!(await chooseLayout(host, id))) return;
  const name = nameOf(id);
  const columns = leftOut(host, id);
  say(NOTICE, {
    kind: "done",
    text: columns.length
      ? getString("views-switched-narrow", {
          args: { name, columns: listed(columns) },
        })
      : getString("views-switched", { args: { name } }),
    timeout: 8000,
    action: {
      label: getString("views-restore"),
      icon: "undo",
      run: async () => {
        if (await restorePreviousLayout(host)) return;
        say(NOTICE, {
          kind: "info",
          text: getString("views-restore-elsewhere"),
          timeout: 6000,
        });
      },
    },
  });
}

export const switchLayout = (host: LibraryHost, id: LayoutID) =>
  switchTo(host, layoutViewID(id));

/* ---------- changing the layouts ---------- */

/** Say what was done, and take exactly that back on request. */
function done(text: string, undo: () => void) {
  say(NOTICE, {
    kind: "done",
    text,
    timeout: 12_000,
    action: undoAction(NOTICE, { undo: async () => undo() }),
  });
}

function put(view: ViewGroup) {
  zestConfig.update(({ viewGroups }) => {
    const at = viewGroups.findIndex(({ id }) => id === view.id);
    if (at < 0) viewGroups.push(view);
    else viewGroups[at] = view;
  });
}

/** From now on the columns on screen count as this layout. */
function adopt(host: LibraryHost, view: ViewGroup) {
  const tree = itemsViewOf(host);
  storeColumns(tree, copyColumns(tree), view);
  keepFor(host, view.id);
}

/** Save the columns on screen in a layout there is, one of Zest's as well. */
export function saveInto(host: LibraryHost, id: string): boolean {
  const layout = layouts().find((one) => one.id === id);
  const now = captureView(host, layout?.name ?? "");
  if (!layout || !now || !canApplyViews(host)) return false;
  const tree = itemsViewOf(host);
  const old = before(host);
  put({ ...now, id });
  adopt(host, savedLayout(id)!);
  done(getString("views-saved", { args: { name: layout.name } }), () => {
    // the columns stay, and are a change of the layout again
    if (setOf(tree) === old.set && canSetColumns(tree)) {
      restoreOrigin(tree, old.prefs);
      if (old.given) keepFor(host, old.given);
    } else keepColumns(old.set, old.prefs);
    if (layout.saved) put(layout.saved);
    else forget(id);
  });
  return true;
}

/** "New layout", or "New layout 2": a name that is taken means that layout. */
export function freeName(): string {
  const taken = new Set(layouts().map((one) => one.name));
  const untitled = getString("views-untitled");
  let name = untitled;
  for (let i = 2; taken.has(name); i++) name = `${untitled} ${i}`;
  return name;
}

/**
 * Save the columns on screen under a name. One that is taken is the name of
 * the layout that is meant.
 */
export function addView(host: LibraryHost, name: string): ViewGroup | null {
  const view = captureView(host, name.trim() || freeName());
  if (!view || !canApplyViews(host)) return null;
  const same = layouts().find((one) => one.name === view.name);
  if (same)
    return saveInto(host, same.id) ? (savedLayout(same.id) ?? null) : null;
  const most = ConfigStore.LIMITS.viewGroups;
  if (views().length >= most) {
    say(NOTICE, {
      kind: "error",
      text: getString("views-full", { args: { count: most } }),
    });
    return null;
  }
  put(view);
  adopt(host, savedLayout(view.id)!);
  say(NOTICE, {
    kind: "done",
    text: getString("views-added", { args: { name: view.name } }),
    timeout: 8000,
  });
  return view;
}

const forget = (id: string) =>
  zestConfig.update((draft) => {
    draft.viewGroups = draft.viewGroups.filter((view) => view.id !== id);
  });

/**
 * Delete a layout, or give one of Zest's the columns back that it came with.
 * Gone at once, and back in its place with one click, also where it was used.
 */
export function dropView(id: string) {
  const name = nameOf(id);
  const { viewGroups, collectionLayouts } = zestConfig.get();
  const at = viewGroups.findIndex((view) => view.id === id);
  if (at < 0) return;
  const view = viewGroups[at];
  const used = collectionLayouts.filter(({ layout }) => layout === id);
  forget(id);
  done(
    getString(builtIn(id) ? "views-reset" : "views-deleted", {
      args: { name },
    }),
    () =>
      zestConfig.update((draft) => {
        if (draft.viewGroups.some((one) => one.id === id)) return;
        draft.viewGroups.splice(at, 0, view);
        for (const one of used)
          if (!draft.collectionLayouts.some(({ place }) => place === one.place))
            draft.collectionLayouts.push(one);
      }),
  );
}

export function renameView(id: string, name: string) {
  // a name stands for one layout, see `addView`
  if (layouts().some((one) => one.id !== id && one.name === name.trim()))
    return;
  zestConfig.update((draft) => {
    const v = draft.viewGroups.find((g) => g.id === id);
    if (v) v.name = name.trim().slice(0, 80) || v.name;
  });
}

/* ---------- a layout for one collection ---------- */

const given = (place: Place): string | undefined =>
  zestConfig.get().collectionLayouts.find((one) => one.place === place)?.layout;

function give(place: Place, layout: string | undefined) {
  zestConfig.update((draft) => {
    const all: CollectionLayout[] = draft.collectionLayouts;
    const at = all.findIndex((one) => one.place === place);
    if (at >= 0) all.splice(at, 1, ...(layout ? [{ place, layout }] : []));
    else if (layout) all.push({ place, layout });
  });
}

/** Give a collection a layout, or none. */
export async function assignLayout(
  host: LibraryHost,
  place: Place,
  name: string,
  layout: string | undefined,
) {
  const old = given(place);
  if (!old && !layout) return;
  // what it has already is changed like any columns
  if (old && layout && ownSet(host)?.place === place)
    return switchTo(host, layout);
  if (!old && layout) {
    const most = ConfigStore.LIMITS.collectionLayouts;
    if (zestConfig.get().collectionLayouts.length >= most) {
      say(NOTICE, {
        kind: "error",
        text: getString("views-places-full", { args: { count: most } }),
      });
      return;
    }
    // new columns are for this collection, not for all the others, in any window
    const lists = allHosts()
      .map(itemsViewOf)
      .filter(canSetColumns)
      .map((tree) => ({ tree, set: setOf(tree), columns: copyColumns(tree) }));
    if (await needColumns(host))
      for (const { tree, set, columns } of lists)
        if (setOf(tree) === set) {
          restoreColumns(tree, columns);
          await redrawColumns(tree);
        }
  }
  give(place, layout);
  await useColumnSets(host);
  // it had this layout before, and was changed by hand then
  if (layout && ownSet(host)?.place === place && changedLayout(host))
    await chooseLayout(host, layout);
  const columns =
    layout && ownSet(host)?.place === place ? leftOut(host, layout) : [];
  done(
    layout
      ? getString(columns.length ? "views-given-narrow" : "views-given", {
          args: {
            place: name,
            name: nameOf(layout),
            ...(columns.length && { columns: listed(columns) }),
          },
        })
      : getString("views-ungiven", { args: { place: name } }),
    () => give(place, old),
  );
}

/** Every collection with a layout of its own; no name: it isn't here. */
export const assignments = () =>
  zestConfig.get().collectionLayouts.map(({ place, layout }) => ({
    place,
    name: placeName(place),
    layout: nameOf(layout),
  }));

export function unassign(place: Place, name: string) {
  const old = given(place);
  give(place, undefined);
  done(getString("views-ungiven", { args: { place: name } }), () =>
    give(place, old),
  );
}

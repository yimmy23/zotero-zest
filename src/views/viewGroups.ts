import { hostElement, itemsViewOf, type LibraryHost } from "../host/library";
import { config } from "../../package.json";
import { getString, listed } from "../utils/locale";
import { say } from "../ui/say";
import { undoAction } from "../ui/undo";
import {
  zestConfig,
  newId,
  type ViewGroup,
  type ViewGroupColumn,
} from "../core/config";
import {
  dataKeyOf,
  LAYOUTS,
  layoutName,
  layoutViewID,
  NATIVE_COLUMNS,
  recommendedRanges,
  recommendedWidths,
  type LayoutID,
} from "./layouts";

/**
 * View groups — named column layouts ("Screening", "Writing", "Grant") that
 * remember which columns are shown, their order, their widths and the sort.
 *
 * Zotero has no API for this. Column state lives in `treePrefs.json` in the
 * profile and is written through four private ItemTree methods that still
 * exist in 9.0.6 and 10.0. Everything below is feature-detected, and when the
 * probe fails the views can still be managed — only "apply" is unavailable.
 *
 * Three Zotero 10 details this code depends on:
 *   - `_getColumnPrefs()` returns `{}` on a profile where the user never
 *     resized or sorted, so every entry must be created before it is written;
 *   - `_storeColumnPrefs()` no longer updates the live column model, so an
 *     explicit `_resetColumns()` is required afterwards;
 *   - `_resetColumns()` no longer re-sorts, so `sort()` must be called too.
 *
 * We only ever write when the user explicitly applies a view: this is Zotero's
 * own state, not ours.
 */

interface ColumnLike {
  dataKey: string;
  /** ours is the text itself, Zotero's own the name of one */
  label?: string;
  width?: number;
  hidden?: boolean;
  ordinal?: number;
  fixedWidth?: boolean;
  sortDirection?: number;
}

function itemsView(host: LibraryHost): any {
  return itemsViewOf(host);
}

/** feature probe — all four private hooks plus the live column model */
export function canApplyViews(host: LibraryHost): boolean {
  const iv = itemsView(host);
  return !!(
    iv &&
    typeof iv._getColumnPrefs === "function" &&
    typeof iv._storeColumnPrefs === "function" &&
    typeof iv._resetColumns === "function" &&
    liveColumns(host).length
  );
}

function liveColumns(host: LibraryHost): ColumnLike[] {
  const iv = itemsView(host);
  try {
    const cols = iv?.tree?._columns;
    const arr =
      typeof cols?.getAsArray === "function" ? cols.getAsArray() : iv?._columns;
    return Array.isArray(arr) ? (arr as ColumnLike[]) : [];
  } catch (e) {
    ztoolkit.log("[views] cannot read columns", e);
    return [];
  }
}

/** snapshot of what the item tree looks like right now */
export function captureView(host: LibraryHost, name: string): ViewGroup | null {
  const cols = liveColumns(host);
  if (!cols.length) return null;
  const iv = itemsView(host);
  let sortField: string | undefined;
  let sortDirection: number | undefined;
  try {
    sortField = iv?.getSortField?.();
    const dir = iv?.getSortDirection?.();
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

export function addView(host: LibraryHost, name: string): ViewGroup | null {
  const view = captureView(host, name);
  if (!view) return null;
  zestConfig.update((draft) => {
    draft.viewGroups.push(view);
  });
  return view;
}

export function updateView(host: LibraryHost, id: string): boolean {
  const fresh = captureView(host, "");
  if (!fresh) return false;
  let ok = false;
  zestConfig.update((draft) => {
    const target = draft.viewGroups.find((v) => v.id === id);
    if (!target) return;
    target.columns = fresh.columns;
    target.sortField = fresh.sortField;
    target.sortDirection = fresh.sortDirection;
    ok = true;
  });
  return ok;
}

export function removeView(id: string) {
  zestConfig.update((draft) => {
    draft.viewGroups = draft.viewGroups.filter((v) => v.id !== id);
  });
}

/** Gone at once, and back in its place with one click. */
export function dropView(view: ViewGroup) {
  const at = views().findIndex(({ id }) => id === view.id);
  removeView(view.id);
  say(NOTICE, {
    kind: "done",
    text: getString("views-deleted", { args: { name: view.name } }),
    timeout: 12_000,
    action: undoAction(NOTICE, {
      undo: async () =>
        zestConfig.update((draft) => {
          if (!draft.viewGroups.some(({ id }) => id === view.id))
            draft.viewGroups.splice(at, 0, view);
        }),
    }),
  });
}

export function renameView(id: string, name: string) {
  zestConfig.update((draft) => {
    const v = draft.viewGroups.find((g) => g.id === id);
    if (v) v.name = name.trim().slice(0, 80) || v.name;
  });
}

export function moveView(id: string, delta: number) {
  zestConfig.update((draft) => {
    const i = draft.viewGroups.findIndex((v) => v.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= draft.viewGroups.length) return;
    const [item] = draft.viewGroups.splice(i, 1);
    draft.viewGroups.splice(j, 0, item);
  });
}

/** the line that says which layout it is now */
const NOTICE = "views";

/** the layout the user had before the last apply, so it can be restored */
const previous = new WeakMap<LibraryHost, ViewGroup>();
/** Actual host state after apply may differ from saved widths (fixed/flex
 * columns, unavailable plugins). Retain identity only while that state holds. */
const applied = new WeakMap<LibraryHost, { id: string; signature: string }>();

function layoutSignature(view: ViewGroup): string {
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

export function hasPreviousLayout(host: LibraryHost): boolean {
  return previous.has(host);
}

export async function applyView(
  host: LibraryHost,
  view: ViewGroup,
  /** what to return to, when the caller already changed the columns itself */
  before?: ViewGroup | null,
): Promise<boolean> {
  const iv = itemsView(host);
  if (!canApplyViews(host)) {
    ztoolkit.log("[views] apply unavailable on this Zotero build");
    return false;
  }
  // remember where we came from (one level of undo)
  const snapshot = before ?? captureView(host, getString("views-previous"));
  if (snapshot) previous.set(host, snapshot);
  applied.delete(host);

  try {
    const wanted = new Map(view.columns.map((c) => [c.dataKey, c]));
    const prefs = iv._getColumnPrefs() || {};
    const cols = liveColumns(host);
    for (const col of cols) {
      // Zotero 10 hands back {} on a fresh profile — create the entry first
      const entry = (prefs[col.dataKey] ??= { dataKey: col.dataKey });
      const target = wanted.get(col.dataKey);
      entry.hidden = !target || !!target.hidden;
      if (target) {
        if (typeof target.ordinal === "number") entry.ordinal = target.ordinal;
        if (!col.fixedWidth) {
          if (target.width) entry.width = target.width;
          // An unsized column was sharing the leftover space. Keeping a width
          // from another layout would make "restore" leave that one behind.
          else delete entry.width;
        }
      }
      if (view.sortField && col.dataKey === view.sortField) {
        entry.sortDirection = view.sortDirection ?? 1;
      } else {
        delete entry.sortDirection;
      }
    }
    iv._storeColumnPrefs(prefs);
    if (typeof iv._writeColumnPrefsToFile === "function") {
      await iv._writeColumnPrefsToFile(true);
    }
    // Zotero 10: storing does not touch the live model any more
    await iv._resetColumns?.();
    if (typeof iv.sort === "function") await iv.sort();
    iv.tree?.invalidate?.();
    const current = captureView(host, "");
    if (current)
      applied.set(host, { id: view.id, signature: layoutSignature(current) });
    return true;
  } catch (e) {
    ztoolkit.log("[views] apply failed", e);
    return false;
  }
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
    const live = new Set(liveColumns(host).map((c) => c.dataKey));
    if (dataKeys.every((k) => live.has(k))) return true;
    if (Date.now() >= deadline) {
      ztoolkit.log("[views] columns did not go live in time", dataKeys);
      return false;
    }
    await Zotero.Promise.delay(50);
  }
}

/** Zotero's text can be made larger, and then the columns have to be wider. */
function textScale(list: Element): number {
  try {
    const { fontSize } = list.ownerDocument!.defaultView!.getComputedStyle(
      list,
    ) as any;
    return Math.min(2, Math.max(1, parseFloat(fontSize) / 13)) || 1;
  } catch {
    return 1;
  }
}

/** What is written above a column; empty where that can't be told. */
function headerOf(host: LibraryHost, key: string): string {
  const dataKey = dataKeyOf(key);
  const label = liveColumns(host).find((one) => one.dataKey === dataKey)?.label;
  if (!label || !NATIVE_COLUMNS.has(key)) return label ?? "";
  try {
    const text = Zotero.getString(label as any);
    return text === label && /^[\w-]+\.[\w.-]+$/.test(text) ? "" : text;
  } catch {
    return "";
  }
}

/** Columns of a layout that the list had no room for, by their headers. */
function leftOut(host: LibraryHost, id: LayoutID): string[] {
  const hidden = new Set(
    liveColumns(host)
      .filter((column) => column.hidden)
      .map((column) => column.dataKey),
  );
  return LAYOUTS[id].columns
    .filter((key) => hidden.has(dataKeyOf(key) ?? ""))
    .map((key) => headerOf(host, key))
    .filter(Boolean);
}

/**
 * Apply one of Zest's own layouts. It goes through applyView, so the previous
 * layout is one undo away (column header menu ▸ Zest views).
 */
export async function applyLayout(
  host: LibraryHost,
  id: LayoutID,
): Promise<boolean> {
  const layout = LAYOUTS[id];
  const wanted = layout.columns;
  // Most Zest columns ship off, so an untouched profile has nothing to lay out
  // and the action quietly produced a five-column layout — the "where is the
  // journal-tag column?" report. The FIRST apply turns on the columns it needs;
  // after that the user's switches are theirs.
  //
  // This used to ask `prefHasUserValue` instead, which cannot work here: Gecko
  // drops the user value when a pref is set back to its default, so unticking
  // a default-off column in Settings leaves no trace and the next apply would
  // have switched it straight back on.
  // The undo snapshot has to predate that, or "restore" brings back a layout
  // with the new columns already in it and the native ones squeezed by them.
  const before = captureView(host, getString("views-previous"));
  // measured before the new columns are there: for a moment they are too many
  // and push the list wider than it is
  const list = hostElement(host, "zotero-items-tree");
  const available = Number(list?.clientWidth);
  const seededPref = `${config.prefsPrefix}.layout.seeded`;
  if (!Zotero.Prefs.get(seededPref, true)) {
    const all = Object.values(LAYOUTS).flatMap((l) => l.columns);
    for (const key of new Set(all)) {
      if (dataKeyOf(key)) continue;
      Zotero.Prefs.set(
        `${config.prefsPrefix}.column.${key}.enable`,
        true,
        true,
      );
    }
    Zotero.Prefs.set(seededPref, true, true);
  }
  // registration itself is synchronous; going LIVE in the tree is not
  await waitForColumns(host, wanted.map(dataKeyOf).filter(Boolean) as string[]);
  // a column the user turned off in Settings is simply not in the layout
  const enabled = wanted.filter(dataKeyOf);
  // an unmeasurable list (collapsed pane) keeps whatever widths there are
  const widths =
    available > 0
      ? recommendedWidths(enabled, available, {
          sorted: layout.sortField,
          scale: textScale(list!),
          header: (key) => headerOf(host, key),
        })
      : undefined;
  const sized = recommendedRanges();
  const present = enabled.filter(
    (key) => !widths || key in widths || !(key in sized),
  );
  const current = new Map(liveColumns(host).map((c) => [c.dataKey, c.width]));
  const columns: ViewGroupColumn[] = present.map((key, ordinal) => {
    const dataKey = dataKeyOf(key)!;
    const width = widths
      ? widths[key]
      : Math.round(Number(current.get(dataKey)) || 0) || undefined;
    return { dataKey, ordinal, ...(width ? { width } : {}) };
  });
  // a column that is switched off cannot be sorted by
  const sortField = dataKeyOf(layout.sortField);
  const sort = sortField
    ? { sortField, sortDirection: layout.sortDirection }
    : { sortField: "dateAdded", sortDirection: -1 };
  return applyView(
    host,
    {
      id: layoutViewID(id),
      name: layoutName(id),
      columns,
      ...sort,
    },
    before,
  );
}

/** From a menu: change the columns, and offer the way back. */
export async function switchView(
  name: string,
  change: () => Promise<boolean>,
  host: LibraryHost,
  missing: () => string[] = () => [],
) {
  if (!(await change())) return;
  const columns = missing();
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
      run: () => void restorePreviousLayout(host),
    },
  });
}

export const switchLayout = (host: LibraryHost, id: LayoutID) =>
  switchView(
    layoutName(id),
    () => applyLayout(host, id),
    host,
    () => leftOut(host, id),
  );

export async function restorePreviousLayout(
  host: LibraryHost,
): Promise<boolean> {
  const layout = previous.get(host);
  if (!layout) return false;
  const ok = await applyView(host, layout);
  // applyView overwrote `previous` with the layout we just left
  return ok;
}

export function views(): ViewGroup[] {
  return [...zestConfig.get().viewGroups];
}

/** The layout the list has now, ours or a saved one, while nobody changed it. */
export function currentView(host: LibraryHost): string | undefined {
  const current = captureView(host, "");
  if (!current) return undefined;
  const signature = layoutSignature(current);
  const last = applied.get(host);
  if (last?.signature === signature) return last.id;
  // Sorting, resizing, hiding or reordering by hand invalidates the remembered
  // identity. A complete saved layout can still be recognized after reload.
  applied.delete(host);
  return views().find((view) => layoutSignature(view) === signature)?.id;
}

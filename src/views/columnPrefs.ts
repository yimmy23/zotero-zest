import { zestConfig, type ViewGroup } from "../core/config";
import {
  builtIn,
  dataKeyOf,
  LAYOUTS,
  NATIVE_COLUMNS,
  recommendedRanges,
  recommendedWidths,
} from "./layouts";

/**
 * The columns of one item tree, and the preferences Zotero keeps them in.
 *
 * Zotero has no API for this. Column state lives in `treePrefs.json` in the
 * profile and is written through private ItemTree methods that exist in 10
 * and 11; `canSetColumns` asks for them.
 *
 * Three details this code depends on:
 *   - `_getColumnPrefs()` returns `{}` on a profile where the user never
 *     resized or sorted, and Zotero remembers a sort only for a column that
 *     has an entry, so every column gets one;
 *   - `_storeColumnPrefs()` doesn't update the live column model, so an
 *     explicit `_resetColumns()` is required afterwards;
 *   - `_resetColumns()` doesn't sort, so `sort()` must be called too.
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

/**
 * An entry of ours between those of the columns, which Zotero keeps and never
 * looks at: which layout the columns came from, and what both were then.
 */
const MARK = "zest-layout";
interface Mark {
  layout: string;
  /** the layout itself, see `versionOf` */
  from: string;
  /** the columns right after it was applied */
  as: string;
}
export type ColumnPrefs = Record<string, any>;

/** feature probe — the private hooks plus the live column model */
export const keepsColumns = (tree: any): boolean =>
  !!tree &&
  typeof tree._getColumnPrefs === "function" &&
  typeof tree._storeColumnPrefs === "function" &&
  typeof tree._resetColumns === "function";
export const canSetColumns = (tree: any): boolean =>
  keepsColumns(tree) && liveColumns(tree).length > 0;

export function liveColumns(tree: any): ColumnLike[] {
  try {
    const cols = tree?.tree?._columns;
    const arr =
      typeof cols?.getAsArray === "function"
        ? cols.getAsArray()
        : tree?._columns;
    return Array.isArray(arr) ? (arr as ColumnLike[]) : [];
  } catch (e) {
    ztoolkit.log("[views] cannot read columns", e);
    return [];
  }
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function hash(value: unknown): string {
  let h = 5381;
  for (const char of JSON.stringify(value))
    h = (Math.imul(33, h) ^ char.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

function fingerprint(prefs: ColumnPrefs): string {
  return hash(
    Object.keys(prefs)
      .filter((key) => key !== MARK)
      .sort()
      .map((key) => {
        const { hidden, ordinal, width, sortDirection } = prefs[key] ?? {};
        return [
          key,
          !!hidden,
          ordinal ?? null,
          Math.round(Number(width) || 0),
          sortDirection || 0,
        ];
      }),
  );
}

/** A layout as it is saved: one's own, or one of Zest's that was changed. */
export const savedLayout = (id: string): ViewGroup | undefined =>
  zestConfig.get().viewGroups.find((view) => view.id === id);

/**
 * Tells one state of a layout from another. Zest's own have the same one for
 * good: a new version of Zest is no reason to move anybody's columns.
 */
function versionOf(layout: ViewGroup | string): string | undefined {
  const saved = typeof layout === "string" ? savedLayout(layout) : layout;
  if (saved) return hash([saved.columns, saved.sortField, saved.sortDirection]);
  return builtIn(layout as string) ? "zest" : undefined;
}

const markOf = (tree: any): Mark | undefined => {
  const mark = tree?._getColumnPrefs?.()?.[MARK];
  return typeof mark?.layout === "string" ? mark : undefined;
};

/** Which layout the columns came from, and whether they still are like it. */
export function origin(tree: any) {
  const mark = markOf(tree);
  return (
    mark && {
      layout: mark.layout,
      /** the columns were changed by hand since */
      changed: fingerprint(tree._getColumnPrefs()) !== mark.as,
      /** the layout was changed or deleted since */
      outdated: versionOf(mark.layout) !== mark.from,
    }
  );
}

/** Store them without drawing anything yet. */
export function storeColumns(tree: any, prefs: ColumnPrefs, from?: ViewGroup) {
  delete prefs[MARK];
  if (from?.id)
    prefs[MARK] = {
      layout: from.id,
      // one that only was applied, like Zest's own, isn't saved anywhere
      from: (savedLayout(from.id) && versionOf(from)) || "zest",
      as: fingerprint(prefs),
    } satisfies Mark;
  tree._storeColumnPrefs(prefs);
}

/** Zotero stores and keeps the columns, now show them. */
export async function showColumns(tree: any) {
  if (typeof tree._writeColumnPrefsToFile === "function")
    await tree._writeColumnPrefsToFile(true);
  await redrawColumns(tree);
}

export async function redrawColumns(tree: any) {
  await tree._resetColumns();
  if (typeof tree.sort === "function") await tree.sort();
  tree.tree?.invalidate?.();
}

/**
 * How wide a column is, to be kept; nothing while that can't be told. In a
 * list too full for its columns, those without a stored width came out below
 * zero, and kept like that the title stayed at 30px for good.
 */
export const widthOf = (column: ColumnLike): number | undefined => {
  const width = Math.round(Number(column.width));
  return !column.fixedWidth && width > 0 ? width : undefined;
};

/** Zest 2.1.0 and older kept such widths. Returns whether there were any. */
export function dropImpossibleWidths(tree: any): boolean {
  const prefs: ColumnPrefs = tree._getColumnPrefs() ?? {};
  const broken = Object.values(prefs).filter(
    (one) => one && typeof one === "object" && Number(one.width) < 0,
  );
  for (const one of broken) delete one.width;
  if (broken.length) tree._storeColumnPrefs(prefs);
  return broken.length > 0;
}

/** Everything that is needed to bring these very columns back. */
export function copyColumns(tree: any): ColumnPrefs {
  const prefs = copy(tree._getColumnPrefs() ?? {});
  for (const column of liveColumns(tree)) {
    const { dataKey, hidden, ordinal, sortDirection } = column;
    const width = widthOf(column);
    prefs[dataKey] ??= { hidden: !!hidden, ordinal, width, sortDirection };
  }
  // until a header is clicked, Zotero sorts without saying so in the prefs
  const sorted = prefs[tree.getSortField?.()];
  if (sorted && !Object.values<any>(prefs).some((one) => one?.sortDirection))
    sorted.sortDirection = tree.getSortDirection();
  return prefs;
}

/** Bring them back. What did not exist then is hidden. */
export function restoreColumns(tree: any, before: ColumnPrefs) {
  const prefs = copy(before);
  for (const { dataKey, ordinal } of liveColumns(tree))
    prefs[dataKey] ??= { hidden: true, ordinal };
  tree._storeColumnPrefs(prefs);
}

/** The columns stay, and come from what they came from then. */
export function restoreOrigin(tree: any, before: ColumnPrefs) {
  const { [MARK]: _now, ...prefs } = copyColumns(tree);
  if (before[MARK]) prefs[MARK] = before[MARK];
  tree._storeColumnPrefs(prefs);
}

/** The preferences that show a layout, of the columns there are. */
export function prefsFor(
  tree: any,
  view: Pick<ViewGroup, "columns" | "sortField" | "sortDirection">,
  columns = liveColumns(tree),
): ColumnPrefs {
  const wanted = new Map(view.columns.map((c) => [c.dataKey, c]));
  const prefs: ColumnPrefs = copy(tree._getColumnPrefs() ?? {});
  for (const col of columns) {
    const entry = (prefs[col.dataKey] ??= { dataKey: col.dataKey });
    const target = wanted.get(col.dataKey);
    entry.hidden = !target || !!target.hidden;
    entry.ordinal = target?.ordinal ?? entry.ordinal ?? col.ordinal;
    if (!target || col.fixedWidth) continue;
    if (target.width) entry.width = target.width;
    // An unsized column was sharing the leftover space. Keeping a width
    // from another layout would make "restore" leave that one behind.
    else delete entry.width;
  }
  for (const [key, entry] of Object.entries(prefs)) {
    if (!entry || typeof entry !== "object") continue;
    if (key === view.sortField) entry.sortDirection = view.sortDirection ?? 1;
    else delete entry.sortDirection;
  }
  return prefs;
}

/* ---------- Zest's own three, fitted to the list ---------- */

/**
 * How wide the list is; 0 while it can't be seen. Zotero 11 lets many columns
 * push it wider than the window, and the item pane out of it: that much isn't
 * there, and is gone again once the columns fit.
 */
export function listWidth(tree: any): number {
  const list: Element | undefined = tree?.domEl;
  const width = Number(list?.clientWidth) || 0;
  const panes = list?.closest?.("#zotero-layout-switcher");
  const win = list?.ownerDocument?.defaultView;
  if (!width || !panes || !win) return width;
  const { left, right } = panes.getBoundingClientRect();
  const beyond = Math.max(0, right - win.innerWidth, -left);
  return Math.max(0, width - Math.ceil(beyond));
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
export function headerOf(columns: ColumnLike[], key: string): string {
  const dataKey = dataKeyOf(key);
  const label = columns.find((one) => one.dataKey === dataKey)?.label;
  if (!label || !NATIVE_COLUMNS.has(key)) return label ?? "";
  try {
    const text = Zotero.getString(label as any);
    return text === label && /^[\w-]+\.[\w.-]+$/.test(text) ? "" : text;
  } catch {
    return "";
  }
}

/** A layout with its columns as they are to be in this list. */
export function layoutFor(
  tree: any,
  id: string,
  columns = liveColumns(tree),
  available = listWidth(tree),
): ViewGroup | undefined {
  const saved = savedLayout(id);
  const own = builtIn(id);
  if (saved || !own) return saved;
  const layout = LAYOUTS[own];
  // a column the user turned off in Settings is simply not in the layout
  const enabled = layout.columns.filter(dataKeyOf);
  // an unmeasurable list (collapsed pane) keeps whatever widths there are
  const widths =
    available > 0
      ? recommendedWidths(enabled, available, {
          sorted: layout.sortField,
          scale: tree.domEl ? textScale(tree.domEl) : 1,
          header: (key) => headerOf(columns, key),
        })
      : undefined;
  const sized = recommendedRanges();
  const present = enabled.filter(
    (key) => !widths || key in widths || !(key in sized),
  );
  const now = new Map(columns.map((c) => [c.dataKey, widthOf(c)]));
  // a column that is switched off cannot be sorted by
  const sortField = dataKeyOf(layout.sortField);
  return {
    id,
    name: id,
    columns: present.map((key, ordinal) => {
      const dataKey = dataKeyOf(key)!;
      const width = widths ? widths[key] : now.get(dataKey);
      return { dataKey, ordinal, ...(width ? { width } : {}) };
    }),
    sortField: sortField ?? "dateAdded",
    sortDirection: sortField ? layout.sortDirection : -1,
  };
}

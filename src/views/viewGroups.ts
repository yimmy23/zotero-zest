import {
  activeHost,
  hasBaseID,
  hostElement,
  hostOfNode,
  itemsViewOf,
  type LibraryHost,
} from "../host/library";
import { config } from "../../package.json";
import { getString, listed } from "../utils/locale";
import { registeredDataKey } from "../columns/registry";
import { READ_STATUSES, statusLabel } from "../reading/status";
import { say } from "../ui/say";
import { undoAction } from "../ui/undo";
import { guard } from "../utils/guard";
import {
  zestConfig,
  newId,
  type ViewGroup,
  type ViewGroupColumn,
} from "../core/config";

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

export type LayoutID = "triage" | "reading" | "review";

/**
 * One layout per moment of reading: choosing what to read, reading, and going
 * back to what was read. Only column content and order are prescribed: widths
 * are fitted to the list when a layout is applied (see `recommendedWidths`) and
 * are the user's to change afterwards. Semantic keys only; Zotero's escaped
 * plugin dataKeys are resolved on apply.
 */
export const LAYOUTS: Readonly<
  Record<
    LayoutID,
    { columns: readonly string[]; sortField: string; sortDirection: 1 | -1 }
  >
> = {
  triage: {
    columns: [
      "title",
      "year",
      "authors",
      "publicationTitle",
      "pubtags",
      "if",
      "citations",
      "status",
      "dateAdded",
      "hasAttachment",
    ],
    sortField: "dateAdded",
    sortDirection: -1,
  },
  reading: {
    columns: [
      "title",
      "reading",
      "status",
      "rating",
      "authors",
      "year",
      "hasAttachment",
    ],
    sortField: "reading",
    sortDirection: -1,
  },
  review: {
    columns: [
      "title",
      "remark",
      "rating",
      "status",
      "authors",
      "year",
      "publicationTitle",
      "citations",
      "hasAttachment",
    ],
    sortField: "rating",
    sortDirection: -1,
  },
};
const LAYOUT_NAMES = {
  triage: "views-layout-triage",
  reading: "views-layout-reading",
  review: "views-layout-review",
} as const;

export function layoutName(id: LayoutID): string {
  return getString(LAYOUT_NAMES[id]);
}

/** what one of our own layouts is remembered as once it is applied */
export const layoutViewID = (id: LayoutID) => `zest-${id}`;

/** Zotero's own columns; the others are ours and are found in the registry. */
const NATIVE_COLUMNS = new Set([
  "title",
  "year",
  "publicationTitle",
  "dateAdded",
  "hasAttachment",
]);
/** Never hardcode our dataKeys: Zotero escapes them. */
const dataKeyOf = (key: string): string | undefined =>
  NATIVE_COLUMNS.has(key) ? key : registeredDataKey(key);

/**
 * [narrowest that still says something, comfortable] px per recommended column
 * except the title, cell padding included, for 13px text.
 */
const RECOMMENDED_WIDTHS: Record<string, readonly [number, number]> = {
  remark: [110, 180],
  year: [48, 56],
  authors: [80, 140],
  reading: [58, 90],
  rating: [78, 94],
  publicationTitle: [96, 150],
  pubtags: [84, 130],
  if: [48, 66],
  citations: [50, 64],
  dateAdded: [84, 110],
};
const CELL_PADDING = 16;
const SORT_ARROW = 18;

/** Room a few words take, in px: a guess that rather gives too much. */
const textWidth = (text: string, latin = 6.6) =>
  Math.ceil(
    [...text].reduce((sum, char) => sum + (char > "\u2e80" ? 13 : latin), 0),
  );

/** The status is a dot and a word, and the word is as long as the language. */
function statusWidth(): readonly [number, number] {
  const low =
    Math.max(
      ...READ_STATUSES.map((status) => textWidth(statusLabel(status), 6.3)),
    ) + 34;
  return [low, low + 20];
}

interface ListFacts {
  /** the column the list is sorted by, whose header has an arrow as well */
  sorted?: string;
  /** how much larger than 13px the text is */
  scale?: number;
  /** what is written above a column */
  header?: (key: string) => string;
}

/** The ranges above, none of them too narrow for its own header. */
function recommendedRanges({
  sorted,
  scale = 1,
  header = () => "",
}: ListFacts = {}): typeof RECOMMENDED_WIDTHS {
  return Object.fromEntries(
    Object.entries({ ...RECOMMENDED_WIDTHS, status: statusWidth() }).map(
      ([key, [narrow, wide]]) => {
        const above =
          textWidth(header(key)) +
          CELL_PADDING +
          (key === sorted ? SORT_ARROW : 0);
        const low = Math.max(narrow, above) * scale;
        return [key, [low, Math.max(low, wide * scale)] as const];
      },
    ),
  );
}

/** left out of a list too narrow for everything, first one first */
const NARROW_LIST_DROPS = [
  "publicationTitle",
  "if",
  "citations",
  "pubtags",
  "remark",
  "rating",
  "reading",
  "dateAdded",
];
/** [in a narrow list, in one of a 1280px window] */
const TITLE_MIN_WIDTH = [180, 246] as const;
const TITLE_SHARE = 0.365;
/** attachment icon column, cell padding and the scrollbar */
const LIST_CHROME_WIDTH = 48;

/**
 * Widths for the recommended columns inside a list of `available` px. A column
 * that is missing from the result does not fit and stays hidden.
 *
 * Zotero's own columns have no stored width until the user drags one, so they
 * only share what the fixed-width plugin columns leave over. Thirteen columns
 * leave nothing in an ordinary window and the title collapsed to 30px. The
 * title is therefore served first; then a column is either wide enough to be
 * read, header included, or not there. Only the authors give way after that.
 */
export function recommendedWidths(
  keys: readonly string[],
  available: number,
  facts?: ListFacts,
): Record<string, number> {
  const room = Math.max(0, available - LIST_CHROME_WIDTH);
  const range = recommendedRanges(facts);
  let others = keys.filter((key) => key in range);
  const sum = (at: 0 | 1) =>
    others.reduce((total, key) => total + range[key][at], 0);
  const [narrow, wide] = TITLE_MIN_WIDTH;
  const share = Math.round(room * TITLE_SHARE);
  const titleMin = Math.min(wide, Math.max(narrow, share));
  for (const key of NARROW_LIST_DROPS) {
    if (titleMin + sum(0) <= room) break;
    others = others.filter((other) => other !== key);
  }
  const [least, most] = [sum(0), sum(1)];
  const title = Math.max(titleMin, Math.min(share, room - least));
  const left = Math.max(0, room - title);
  const grow =
    most > least
      ? Math.min(1, Math.max(0, (left - least) / (most - least)))
      : 0;
  const widths: Record<string, number> = {};
  let used = 0;
  for (const key of others) {
    const [low, high] = range[key];
    const short = key === "authors" ? Math.max(0, least - left) : 0;
    widths[key] = Math.max(20, Math.floor(low + (high - low) * grow - short));
    used += widths[key];
  }
  if (keys.includes("title")) widths.title = Math.max(title, room - used);
  return widths;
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
  const list = hostElement(host, "zotero-items-tree");
  const available = Number(list?.clientWidth);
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
async function switchView(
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

/* ------------------------------------------------------------------ */
/* column-picker menu integration                                      */
/* ------------------------------------------------------------------ */

const listeners = new Map<Window, (ev: Event) => void>();
const menuNodes = new Map<Window, Set<Element>>();

/**
 * Add a "Zest views" submenu to both column pickers (header right-click and
 * View ▸ Columns) by listening for `popupshowing` — Zotero fills those popups
 * before opening them and throws them away afterwards, so appending needs no
 * patch and leaves nothing behind.
 */
export function installViewMenu(win: Window) {
  if (listeners.has(win)) return;
  const handler = guard("view menu", (ev: Event) => {
    const target = ev.target as any;
    if (!target?.id && !target?.parentElement?.id) return;
    const isPicker = hasBaseID(target, "zotero-column-picker");
    const isMenubar = target.parentElement?.id === "column-picker-submenu";
    if (!isPicker && !isMenubar) return;
    let nodes = menuNodes.get(win);
    if (!nodes) {
      nodes = new Set();
      menuNodes.set(win, nodes);
    }
    const existing = target.querySelector?.(`#${config.addonRef}-views-menu`);
    if (existing && nodes.has(existing)) return;
    existing?.remove();
    // Zotero recreates these popups; retain only currently mounted menus.
    for (const node of nodes) if (!node.isConnected) nodes.delete(node);
    const host = hostOfNode(win, target);
    if (!host) return;
    const menu = buildMenu(win, host);
    target.appendChild(menu);
    nodes.add(menu);
  });
  win.document.addEventListener("popupshowing", handler);
  listeners.set(win, handler);
}

export function uninstallViewMenu(win: Window) {
  const handler = listeners.get(win);
  try {
    if (handler) win.document.removeEventListener("popupshowing", handler);
    for (const menu of menuNodes.get(win) ?? []) menu.remove();
    menuNodes.delete(win);
  } catch {
    // window gone
  }
  listeners.delete(win);
}

export function uninstallAllViewMenus() {
  for (const win of [...listeners.keys()]) uninstallViewMenu(win);
}

function buildMenu(win: Window, host: LibraryHost): Element {
  const doc = win.document;
  const menu = doc.createXULElement("menu");
  menu.id = `${config.addonRef}-views-menu`;
  menu.setAttribute("label", getString("views-menu"));
  const popup = doc.createXULElement("menupopup");
  menu.appendChild(popup);

  const current = currentView(host);
  for (const id of Object.keys(LAYOUTS) as LayoutID[]) {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", layoutName(id));
    mi.setAttribute("type", "radio");
    if (current === layoutViewID(id)) mi.setAttribute("checked", "true");
    mi.addEventListener(
      "command",
      guard("apply layout", () => void switchLayout(host, id)),
    );
    popup.appendChild(mi);
  }
  popup.appendChild(doc.createXULElement("menuseparator"));

  const list = views();
  for (const view of list) {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", view.name);
    mi.setAttribute("type", "radio");
    if (current === view.id) mi.setAttribute("checked", "true");
    mi.addEventListener(
      "command",
      guard(
        "apply view",
        () => void switchView(view.name, () => applyView(host, view), host),
      ),
    );
    popup.appendChild(mi);
  }
  if (!list.length) {
    const empty = doc.createXULElement("menuitem");
    empty.setAttribute("label", getString("views-empty"));
    empty.setAttribute("disabled", "true");
    popup.appendChild(empty);
  }
  popup.appendChild(doc.createXULElement("menuseparator"));

  const add = doc.createXULElement("menuitem");
  add.setAttribute("label", getString("views-add"));
  add.addEventListener(
    "command",
    guard("add view", () => {
      const out = { value: getString("views-untitled") };
      const ok = Services.prompt.prompt(
        win as any,
        getString("views-add"),
        getString("views-add-label"),
        out,
        null as any,
        { value: false },
      );
      if (ok) addView(host, out.value);
    }),
  );
  popup.appendChild(add);

  if (list.length) {
    const update = doc.createXULElement("menu");
    update.setAttribute("label", getString("views-update"));
    const updatePopup = doc.createXULElement("menupopup");
    update.appendChild(updatePopup);
    for (const view of list) {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", view.name);
      mi.addEventListener(
        "command",
        guard("update view", () => updateView(host, view.id)),
      );
      updatePopup.appendChild(mi);
    }
    popup.appendChild(update);

    const del = doc.createXULElement("menu");
    del.setAttribute("label", getString("views-delete"));
    const delPopup = doc.createXULElement("menupopup");
    del.appendChild(delPopup);
    for (const view of list) {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", view.name);
      mi.addEventListener(
        "command",
        guard("delete view", () => dropView(view)),
      );
      delPopup.appendChild(mi);
    }
    popup.appendChild(del);
  }

  if (hasPreviousLayout(host)) {
    popup.appendChild(doc.createXULElement("menuseparator"));
    const undo = doc.createXULElement("menuitem");
    undo.setAttribute("label", getString("views-restore"));
    undo.addEventListener(
      "command",
      guard("restore layout", () => void restorePreviousLayout(host)),
    );
    popup.appendChild(undo);
  }
  return menu;
}

/* ------------------------------------------------------------------ */
/* keyboard: Alt+, / Alt+. cycle views                                  */
/* ------------------------------------------------------------------ */

const keyHandlers = new Map<Window, (ev: KeyboardEvent) => void>();

export function installViewShortcuts(win: Window) {
  if (keyHandlers.has(win)) return;
  const handler = guard("view shortcut", (ev: KeyboardEvent) => {
    if (!ev.altKey || ev.ctrlKey || ev.metaKey) return;
    // ignore while typing
    const target = ev.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || target?.isContentEditable)
      return;
    if (ev.key === "," || ev.code === "Comma") {
      cycleActiveView(win, -1);
      ev.preventDefault();
    } else if (ev.key === "." || ev.code === "Period") {
      cycleActiveView(win, 1);
      ev.preventDefault();
    }
  });
  win.addEventListener("keydown", handler, true);
  keyHandlers.set(win, handler);
}

export function uninstallViewShortcuts(win: Window) {
  const handler = keyHandlers.get(win);
  if (!handler) return;
  try {
    win.removeEventListener("keydown", handler, true);
  } catch {
    // window gone
  }
  keyHandlers.delete(win);
}

export function uninstallAllViewShortcuts() {
  for (const win of [...keyHandlers.keys()]) uninstallViewShortcuts(win);
}

function cycleActiveView(win: Window, delta: number) {
  const host = activeHost(win);
  if (host) void cycleView(host, delta);
}

/** Alt+, / Alt+. cycle through the saved views */
export async function cycleView(host: LibraryHost, delta: number) {
  const list = views();
  if (!list.length) return;
  const index = currentIndex(list, host);
  const nextIndex =
    index < 0
      ? delta < 0
        ? list.length - 1
        : 0
      : (index + delta + list.length) % list.length;
  await applyView(host, list[nextIndex]);
}

const currentIndex = (list: ViewGroup[], host: LibraryHost): number => {
  const current = currentView(host);
  return list.findIndex(({ id }) => id === current);
};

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

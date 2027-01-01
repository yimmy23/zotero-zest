/**
 * The one place that knows how Zotero lays out its library views.
 *
 * Zotero 10 has one library view per main window. Zotero 11 has any number,
 * including none, each inside its own `<library-view>` element with its own
 * collections list, item list and tag selector. Only the first one keeps the
 * plain element IDs; the others carry their tab's ID as a suffix, and every
 * element also has its base ID as a class.
 *
 * Per-view features are keyed by a `LibraryHost`: the window itself on
 * Zotero 10, the `<library-view>` element on Zotero 11. The rest of Zest uses
 * these helpers instead of asking `ZoteroPane` or `getElementById` directly,
 * because both answer for one view only.
 *
 * https://www.zotero.org/support/dev/zotero_11_for_developers
 */

export interface LibraryViewElement extends HTMLElement {
  loaded?: boolean;
  itemsView?: any;
  collectionsView?: any;
  tagSelector?: any;
  getElement(id: string): HTMLElement | null;
}

export type LibraryHost = Window | LibraryViewElement;

function isView(host: LibraryHost): host is LibraryViewElement {
  return typeof (host as LibraryViewElement)?.getElement === "function";
}

/** true on Zotero versions with several library views per window */
export function hasLibraryViews(win: Window): boolean {
  const pane = (win as any)?.ZoteroPane;
  return !!pane && "libraryViews" in pane;
}

export function windowOf(host: LibraryHost): Window {
  return isView(host) ? (host.ownerDocument!.defaultView as Window) : host;
}

/** the view's tab was closed or unloaded, or its window is gone */
export function hostClosed(host: LibraryHost): boolean {
  if (!isView(host)) return !!host.closed;
  const win = windowOf(host);
  return !win || win.closed || !host.isConnected || host.loaded === false;
}

/** library views in this window, loaded or not */
export function libraryViewCount(win: Window): number {
  return Array.from((win as any).ZoteroPane?.libraryViews || []).length;
}

/** every library view of this window that has finished loading */
export function hostsOf(win: Window): LibraryHost[] {
  if (!hasLibraryViews(win)) return [win];
  const views = (win as any).ZoteroPane.libraryViews;
  return (Array.from(views || []) as LibraryViewElement[]).filter(
    (view) => isView(view) && view.loaded !== false,
  );
}

export function allHosts(): LibraryHost[] {
  return (Zotero.getMainWindows() as unknown as Window[]).flatMap(hostsOf);
}

/** the view the user is in, or was in last when a document tab is open */
export function activeHost(win: Window): LibraryHost | undefined {
  if (!hasLibraryViews(win)) return win;
  const view = (win as any).ZoteroPane.libraryView;
  return view && isView(view) ? view : undefined;
}

/** false while a PDF or a note is open in front of the item list */
export function libraryInFront(win: Window): boolean {
  const type = (win as any).Zotero_Tabs?.selectedType;
  return !type || String(type).startsWith("library");
}

export function isActiveHost(host: LibraryHost): boolean {
  if (!isView(host)) return true;
  const win = windowOf(host);
  return !!win && activeHost(win) === host;
}

/** A view answers for itself. `ZoteroPane` answers for the active view only. */
function part(host: LibraryHost, name: string): any {
  if (isView(host) && (host as any)[name]) return (host as any)[name];
  if (!isActiveHost(host)) return undefined;
  return (windowOf(host) as any)?.ZoteroPane?.[name];
}

export const itemsViewOf = (host?: LibraryHost) =>
  host && part(host, "itemsView");
export const collectionsViewOf = (host?: LibraryHost) =>
  host && part(host, "collectionsView");
export const tagSelectorOf = (host?: LibraryHost) =>
  host && part(host, "tagSelector");

/**
 * What is selected in this view's collections list. Zotero 10 and 11 allow
 * several rows, so the singular `collectionTreeRow` no longer exists.
 */
export function selectedRowsOf(host?: LibraryHost): any[] {
  const rows = itemsViewOf(host)?.collectionTreeRows;
  if (Array.isArray(rows) && rows.length) return rows;
  if (!host || !isActiveHost(host)) return [];
  return (windowOf(host) as any)?.ZoteroPane?.getCollectionTreeRows?.() ?? [];
}

/** the selected collection, when it is the only thing selected */
export function selectedCollectionOf(
  host?: LibraryHost,
): Zotero.Collection | undefined {
  const rows = selectedRowsOf(host);
  return rows.length === 1 && rows[0].isCollection?.()
    ? rows[0].ref
    : undefined;
}

/** one of Zotero's own elements, looked up by its base ID inside this view */
export function hostElement(host: LibraryHost, id: string): HTMLElement | null {
  return isView(host)
    ? host.getElement(id)
    : ((host.document?.getElementById?.(id) as HTMLElement | null) ?? null);
}

/** an ID for our own node beside `native`, unique across the window's views */
export function siblingID(
  base: string,
  native: Element,
  nativeBase: string,
): string {
  return native.id?.startsWith(nativeBase)
    ? base + native.id.slice(nativeBase.length)
    : base;
}

export function selectorFor(id: string): string {
  return `:is(#${id}, .${id})`;
}

export function hasBaseID(node: Element | null, id: string): boolean {
  return !!node && (node.id === id || !!node.classList?.contains?.(id));
}

/** is this node part of the view (always true with one view per window) */
export function hostContains(host: LibraryHost, node: Node | null): boolean {
  return !isView(host) || (!!node && host.contains(node));
}

/** the view a node of the page belongs to, else the active one */
export function hostOfNode(
  win: Window,
  node: Element | null,
): LibraryHost | undefined {
  if (!hasLibraryViews(win)) return win;
  const view = node?.closest?.("library-view") as LibraryViewElement | null;
  return view && isView(view) ? view : activeHost(win);
}

/** the view that owns a collections tree, for hooks that only see the tree */
export function hostOfCollectionsView(
  win: Window,
  tree: unknown,
): LibraryHost | undefined {
  const hosts = hostsOf(win);
  if (!hasLibraryViews(win)) return hosts[0];
  const dom = (tree as any)?.domEl as Node | undefined;
  return (
    hosts.find((host) => collectionsViewOf(host) === tree) ??
    // a background view whose collections tree is not reachable by name
    (dom ? hosts.find((host) => hostContains(host, dom)) : undefined)
  );
}

/* ------------------------------------------------------------------ */
/* the tree that is drawing right now                                   */

/**
 * Zotero hands a column's renderCell a document and a row number, not the
 * tree. With several trees in one document the number alone is ambiguous, so
 * the Title hook, which does see the tree, records it for the call.
 */
const drawing: any[] = [];

export function whileDrawing<T>(tree: unknown, draw: () => T): T {
  drawing.push(tree);
  try {
    return draw();
  } finally {
    drawing.pop();
  }
}

export function drawingItemsView(win: Window | null): any {
  const tree = drawing[drawing.length - 1];
  if (tree) return tree;
  return win ? itemsViewOf(activeHost(win)) : undefined;
}

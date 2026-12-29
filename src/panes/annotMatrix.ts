import { config } from "../../package.json";
import {
  activeHost,
  itemsViewOf,
  selectedCollectionOf,
  type LibraryHost,
} from "../host/library";
import type { FluentMessageId } from "../../typings/i10n";
import { getString } from "../utils/locale";
import { colorNames } from "../annots/colorNames";
import { canCreateNote, createNoteFrom, sameLibrary } from "../annots/toNote";
import { getPref, setPref } from "../utils/prefs";
import { guard } from "../utils/guard";
import { newSession, stopSession, type AISession } from "../ai/card";
import { aiEnabled } from "../ai/service";
import { buildComparison, type Compared } from "./aiSynthesis";
import { groupByPaper, renderGrid } from "./synthesisGrid";
import { USE_LABELS } from "./useLabels";
import { listen } from "../utils/listen";
import { openAttachmentAt } from "../utils/items";
import { iconLabelButton, type IconName } from "../ui/icons";
import { matrixCSS } from "./matrixStyles";
import { mountMatrixPresets } from "./matrixPresets";
import { annotationID as identity, createPicking } from "./matrixPicking";
import { collectMatrixAsync } from "../annots/matrixSource";
import { annotationActionButton, annotationCopyText } from "../annots/actions";
import {
  emptyFilters,
  filterRows,
  formatExport,
  toCSV,
  toMarkdown,
  type Filters,
  type MatrixRow,
} from "../annots/matrixModel";

export { collectMatrix } from "../annots/matrixSource";
export { matchesQuery, toCSV, toMarkdown } from "../annots/matrixModel";

const PAGE_SIZE = 100;
const PAPERS_PER_PAGE = 25;
// These are Zotero.Notifier's data-changing events. UI-only redraw/index
// notifications do not change the annotation snapshot.
const MATRIX_INVALIDATION_EVENTS = new Set([
  "add",
  "modify",
  "delete",
  "move",
  "remove",
  "refresh",
  "trash",
]);
const HOST_URL = `chrome://${config.addonRef}/content/panel.xhtml`;
type Scope = "view" | "selected";
export interface MatrixSource {
  getItems(scope: Scope): Zotero.Item[];
  allowViewScope?: boolean;
  selectedLabel?: FluentMessageId;
}
interface MatrixState {
  win: Window;
  host: Window;
  library: () => LibraryHost | undefined;
  source?: MatrixSource;
  active: boolean;
  dirty: boolean;
  pendingPaint: boolean;
  rows: MatrixRow[];
  filters: Filters;
  scope: Scope;
  scopeChanged: boolean;
  layout: "papers" | "list";
  comparison?: AISession<Compared>;
  page: number;
  generation: number;
  revision: number;
  dependencies: Set<string>;
  feedback: number;
  timer: number;
  refreshTimer?: number;
  notifierID?: string;
  viewListeners: Array<() => void>;
  disposed: boolean;
  loading: boolean;
  unload?: EventListener;
  refresh?: () => Promise<void>;
  repaint?: () => void;
}
// The clipboard is shared across every open workbench.
let clipboardRevision = 0;

function label(id: FluentMessageId, args?: Record<string, string | number>) {
  return args ? getString(id, { args }) : getString(id);
}

/** Invalidate the in-flight scan, pending feedback and both timers. */
function cancelPending(state: MatrixState) {
  state.generation++;
  state.feedback++;
  state.win.clearTimeout(state.timer);
  if (state.refreshTimer !== undefined) {
    state.win.clearTimeout(state.refreshTimer);
    state.refreshTimer = undefined;
  }
}

function dispose(state: MatrixState) {
  if (state.disposed) return;
  state.disposed = true;
  if (state.comparison) stopSession(state.comparison);
  cancelPending(state);
  if (state.notifierID !== undefined) {
    try {
      (Zotero as any).Notifier?.unregisterObserver?.(state.notifierID);
    } catch {
      // The host may be closing; disposal is still complete.
    }
    state.notifierID = undefined;
  }
  for (const off of state.viewListeners.splice(0)) off();
  if (state.unload) state.win.removeEventListener("unload", state.unload);
  state.rows = [];
}

function createState(
  win: Window,
  host: Window,
  library: () => LibraryHost | undefined,
  source?: MatrixSource,
): MatrixState {
  return {
    win,
    host,
    library,
    source,
    active: true,
    dirty: true,
    pendingPaint: false,
    rows: [],
    filters: emptyFilters(),
    scope: source ? "selected" : "view",
    scopeChanged: false,
    layout: getPref("matrix.layout") === "papers" ? "papers" : "list",
    page: 0,
    generation: 0,
    revision: 0,
    dependencies: new Set(),
    feedback: 0,
    timer: 0,
    viewListeners: [],
    disposed: false,
    loading: false,
  };
}

function queueRefresh(state: MatrixState) {
  if (
    state.disposed ||
    !state.active ||
    state.loading ||
    state.refreshTimer !== undefined
  )
    return;
  state.refreshTimer = state.win.setTimeout(() => {
    state.refreshTimer = undefined;
    if (state.disposed || !state.active || state.loading || !state.dirty)
      return;
    void state.refresh?.();
  }, 0);
}

function markDirty(state: MatrixState) {
  if (state.disposed) return;
  const settled = !state.dirty;
  state.dirty = true;
  state.revision++;
  // Invalidate synchronously: a click can arrive before the coalesced scan.
  if (settled && state.active) state.repaint?.();
  queueRefresh(state);
}

function setActive(state: MatrixState, active: boolean) {
  if (state.disposed || state.active === active) return;
  state.active = active;
  if (!active) {
    cancelPending(state);
    // An interrupted scan must be retried; a settled snapshot is reusable.
    state.dirty ||= state.loading;
    state.loading = false;
  } else if (state.dirty) void state.refresh?.();
  else if (state.pendingPaint) state.repaint?.();
}

function dependencyID(value: unknown): string | undefined {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : undefined;
}

function sourceDependencyIDs(
  items: Zotero.Item[],
  rows: MatrixRow[] = [],
): Set<string> {
  const ids = new Set<string>();
  for (const item of items) {
    const id = dependencyID(item?.id);
    if (id) ids.add(id);
    try {
      // Include trashed children: restoring one emits a child-only modify
      // notification, while the normal source walk intentionally omits it.
      const attachments = item?.isRegularItem?.()
        ? item.getAttachments(true)
        : [];
      if (Array.isArray(attachments)) {
        for (const attachmentID of attachments) {
          const attachment = dependencyID(attachmentID);
          if (attachment) ids.add(attachment);
        }
      }
    } catch {
      // A stale source row must not prevent the matrix from loading.
    }
  }
  for (const row of rows) {
    const owner = dependencyID(row.itemID);
    const attachment = dependencyID(row.attachment?.id);
    const annotation = dependencyID(row.annotation?.id);
    if (owner) ids.add(owner);
    if (attachment) ids.add(attachment);
    if (annotation) ids.add(annotation);
  }
  return ids;
}

function notifierItemIDs(
  type: string,
  ids: unknown,
): { values: Set<string>; unknown: boolean } {
  const values = new Set<string>();
  if (!Array.isArray(ids) || !ids.length) return { values, unknown: true };
  let unknown = false;
  for (const raw of ids) {
    const value =
      type === "item-tag" ? String(raw).split("-", 1)[0] : String(raw);
    const id = dependencyID(value);
    if (id) values.add(id);
    else unknown = true;
  }
  return { values, unknown };
}

function hasScopedParent(
  state: MatrixState,
  ids: Set<string>,
): boolean | undefined {
  const items = (Zotero as any).Items;
  const get = items?.get;
  if (typeof get !== "function") return undefined;
  for (const value of ids) {
    let current = value;
    for (let depth = 0; depth <= 2; depth++) {
      if (state.dependencies.has(current)) return true;
      let item: any;
      let itemID: string | undefined;
      let parentID: string | undefined;
      try {
        item = get.call(items, Number(current));
        if (!item) return undefined;
        itemID = dependencyID(item.id);
        parentID = dependencyID(item.parentItemID);
      } catch {
        return undefined;
      }
      if (!itemID) return undefined;
      if (itemID && state.dependencies.has(itemID)) return true;
      if (!parentID || parentID === current) break;
      current = parentID;
    }
  }
  return false;
}

function affectsMatrix(
  state: MatrixState,
  event: string,
  type: string,
  ids: unknown,
): boolean {
  const parsed = notifierItemIDs(type, ids);
  if ([...parsed.values].some((id) => state.dependencies.has(id))) return true;
  // Adds/deletes/moves can describe a newly created or already unloaded
  // annotation, whose ID is not in the settled snapshot. Unknown ranges
  // therefore invalidate conservatively; unrelated modifies stay cheap.
  if (parsed.unknown) return true;
  // While the first/next scan is still building its dependency set, a new or
  // reparented annotation may not be listed yet. A conservative rerun here
  // prevents that event from being lost without looking up the item.
  if (state.loading) return true;
  if (
    event === "modify" &&
    type === "item" &&
    hasScopedParent(state, parsed.values) !== false
  )
    return true;
  if (type === "item-tag") return false;
  return event !== "modify";
}

function watchItems(state: MatrixState) {
  if (state.notifierID !== undefined) return;
  const notifier = (Zotero as any).Notifier;
  if (
    typeof notifier?.registerObserver !== "function" ||
    typeof notifier?.unregisterObserver !== "function"
  )
    return;
  try {
    state.notifierID = notifier.registerObserver(
      {
        notify: (event: string, type: string, ids: unknown) => {
          if (
            (type !== "item" && type !== "item-tag") ||
            !MATRIX_INVALIDATION_EVENTS.has(event)
          )
            return;
          // Hidden frames do not need scope filtering: keep the callback
          // cheap and let resume perform one conservative refresh.
          if (!state.active) {
            markDirty(state);
            return;
          }
          if (affectsMatrix(state, event, type, ids)) markDirty(state);
        },
      },
      ["item", "item-tag"],
      `${config.addonRef}-matrix`,
      60,
    );
  } catch (e) {
    ztoolkit.log("[matrix] notifier unavailable", e);
  }
}

function watchMatrix(state: MatrixState) {
  watchItems(state);
  // The library view behind the page can change, so subscribe afresh.
  for (const off of state.viewListeners.splice(0)) off();
  try {
    // Read lazily: a reader source must never inspect the hidden library.
    const view = () => itemsViewOf(state.library());
    // Zotero settles before these fire, and markDirty coalesces a burst into
    // one scan; hidden matrices only become dirty.
    const follow = (target: unknown, name: string, scope: Scope) => {
      const off = listen(target, name, () => {
        if (state.scope !== scope) return;
        state.scopeChanged = true;
        markDirty(state);
      });
      if (off) state.viewListeners.push(off);
    };
    // Search/tag/collection refreshes may leave the selected item unchanged.
    // Reader sources are fixed to their current document, not the library.
    if (!state.source || state.source.allowViewScope)
      follow(view()?.onRefresh, "matrix view refresh", "view");
    // A source pins "selected" to its own item (its owner pushes changes itself);
    // only the plain library matrix reads the live selection.
    if (!state.source) follow(view()?.onSelect, "matrix selection", "selected");
  } catch (e) {
    ztoolkit.log("[matrix] view listener unavailable", e);
  }
}

/**
 * The annotation matrix as a page of the workbench, inside its own iframe.
 * Without a source it reads the library view the workbench belongs to.
 */
export function mountMatrix(
  win: Window,
  host: Window,
  source?: MatrixSource,
  library: () => LibraryHost | undefined = () => activeHost(host),
) {
  if (win === host || win.location.href !== HOST_URL || !win.document.body)
    throw new Error("Matrix embedding requires a loaded panel iframe");
  const state = createState(win, host, library, source);
  state.unload = () => dispose(state);
  win.addEventListener("unload", state.unload, { once: true });
  renderState(state, win.document.body);
  return {
    refresh() {
      if (state.disposed) return;
      state.scopeChanged = true;
      // The workbench may now belong to another library view.
      watchMatrix(state);
      markDirty(state);
      if (state.active && !state.loading) void state.refresh?.();
    },
    setActive(active: boolean) {
      setActive(state, active);
    },
    dispose: () => dispose(state),
  };
}

const TYPE_LABELS: Record<string, FluentMessageId> = {
  highlight: "matrix-type-highlight",
  underline: "matrix-type-underline",
  note: "matrix-type-note",
  text: "matrix-type-text",
  image: "matrix-type-image",
  ink: "matrix-type-ink",
};
function typeLabel(type: string) {
  return label(TYPE_LABELS[type] || "matrix-col-text");
}
/** A stable shell; filtering only replaces the bounded list, never the inputs. */
function renderState(state: MatrixState, body: HTMLElement) {
  const win = state.win;
  state.feedback++;
  win.clearTimeout(state.timer);
  state.generation++;
  const doc = win.document;
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = "",
    text = "",
  ) => {
    const node = doc.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const button = (
    id: FluentMessageId,
    cls: string,
    action: () => void,
    name?: IconName,
    args?: Record<string, string | number>,
  ) => {
    const b = name
      ? iconLabelButton(doc, name, label(id, args), `zest-flat-btn ${cls}`)
      : el("button", `zest-flat-btn ${cls}`, label(id, args));
    b.type = "button";
    b.addEventListener(
      "click",
      guard(`matrix ${id}`, () => {
        if (state.active && !state.disposed) action();
      }),
    );
    return b;
  };
  doc.title = label("matrix-title");
  body.textContent = "";
  const style = el("style");
  style.textContent = matrixCSS();
  const root = el("main", "zest-matrix");
  body.append(style, root);
  const header = el("header", "zest-matrix-header");
  const heading = el("div", "zest-matrix-heading");
  heading.append(
    el("h1", "", label("matrix-title")),
    el("p", "zest-matrix-subtitle", label("matrix-subtitle")),
  );
  const actions = el("div", "zest-matrix-actions");
  const refresh = button(
    "matrix-refresh",
    "zest-matrix-refresh",
    () => void reload(),
    "refresh",
  );
  const exports = el("details", "zest-matrix-export");
  const exportSummary = el("summary", "zest-flat-btn", label("matrix-export"));
  const exportMenu = el("div", "zest-matrix-export-menu");
  const exportHint = el("p", "zest-matrix-export-hint");
  exportHint.id = "matrix-export-hint";
  exportSummary.setAttribute("aria-describedby", exportHint.id);
  exports.addEventListener(
    "toggle",
    guard("matrix export menu", () => {
      if (exports.open && current() && state.pendingPaint) updateResults();
      else if (current() && picking.active) syncSummary();
    }),
  );
  const copyMD = button(
    "matrix-copy-md",
    "zest-matrix-copy-md",
    () => void output("copy"),
    "copy",
  );
  const csv = button(
    "matrix-export-csv",
    "zest-matrix-export-csv",
    () => void output("csv"),
    "download",
  );
  const md = button(
    "matrix-export-md",
    "zest-matrix-export-md",
    () => void output("md"),
    "download",
  );
  const picking = createPicking(doc, () => {
    if (!exporting) status.textContent = "";
    grid?.syncNumbers();
    syncSummary();
  });
  picking.toggle.addEventListener(
    "click",
    guard("matrix selection", () => {
      if (!current()) return;
      if (state.pendingPaint) updateResults();
      picking.setActive(!picking.active);
      status.textContent = "";
      exports.open = false;
      paint();
    }),
  );
  exportMenu.append(exportHint, picking.preview, copyMD, md, csv);
  exports.append(exportSummary, exportMenu);
  const noteButton = button(
    "synthesis-note",
    "zest-matrix-note",
    () => void makeNote([...picking.rows]),
  );
  noteButton.title = label("synthesis-note-tip");
  noteButton.hidden = !canCreateNote();
  actions.append(refresh, exports, noteButton);
  header.append(heading, actions);
  root.append(header);

  const tools = el("section", "zest-matrix-tools");
  tools.setAttribute("aria-label", label("matrix-filters"));
  const bar = el("div", "zest-matrix-bar");
  const scope = el("select", "zest-flat-select zest-matrix-scope");
  scope.setAttribute("aria-label", label("matrix-scope"));
  const allowViewScope = !state.source || !!state.source.allowViewScope;
  const scopeOptions = [
    ...(allowViewScope ? [["view", label("matrix-scope-view")]] : []),
    ["selected", label(state.source?.selectedLabel || "matrix-scope-selected")],
  ];
  for (const [value, text] of scopeOptions) {
    const option = el("option", "", text);
    option.value = value;
    scope.append(option);
  }
  scope.disabled = !allowViewScope;
  scope.value = state.scope;
  scope.addEventListener(
    "change",
    guard("matrix scope", () => {
      if (!state.active || state.disposed) return;
      anchor = undefined;
      state.page = 0;
      list.textContent = "";
      state.scope =
        allowViewScope && scope.value === "view" ? "view" : "selected";
      state.scopeChanged = true;
      void reload();
    }),
  );
  const search = el("input", "zest-matrix-search zest-flat-input");
  search.type = "search";
  search.placeholder = label("matrix-search-placeholder");
  search.setAttribute("aria-label", label("matrix-search-placeholder"));
  search.setAttribute("aria-describedby", "matrix-search-help");
  search.value = state.filters.query;
  const submitSearch = guard("matrix search", (event: Event) => {
    if (
      !state.active ||
      state.disposed ||
      (event as InputEvent).isComposing ||
      state.filters.query === search.value
    )
      return;
    state.filters.query = search.value;
    state.page = 0;
    state.pendingPaint = true;
    win.clearTimeout(state.timer);
    if (!current()) return;
    if (exports.open) {
      updateResults();
      return;
    }
    count.textContent = exportHint.textContent = label("matrix-filtering");
    exportSummary.textContent = label("matrix-export");
    const generation = state.generation;
    state.timer = win.setTimeout(() => {
      if (state.active && generation === state.generation) updateResults();
    }, 140);
  });
  search.addEventListener("input", submitSearch);
  search.addEventListener("compositionend", submitSearch);
  const filterToggle = button(
    "matrix-filters",
    "zest-matrix-filter-toggle",
    () => {
      filterPanel.hidden = !filterPanel.hidden;
      filterToggle.setAttribute("aria-expanded", String(!filterPanel.hidden));
      for (const key of optionSearch.keys())
        if (isLarge(key)) renderOptions(key);
      syncApplied();
    },
    "sort",
  );
  filterToggle.setAttribute("aria-expanded", "false");
  filterToggle.setAttribute("aria-controls", "matrix-filters");
  bar.append(scope, search, filterToggle);
  const filterPanel = el("div", "zest-matrix-filters");
  filterPanel.id = "matrix-filters";
  filterPanel.hidden = true;
  type Choice = "item" | "type" | "color" | "tag" | "use";
  const selects = new Map<Choice, HTMLSelectElement>();
  const optionSearch = new Map<Choice, HTMLInputElement>();
  for (const [key, id] of [
    ["item", "matrix-col-item"],
    ["type", "matrix-type"],
    ["color", "matrix-color"],
    ["tag", "matrix-col-tags"],
    ["use", "notes-use"],
  ] as const) {
    const field = el("div", "zest-matrix-field");
    const select = el("select", `zest-flat-select zest-matrix-${key}`);
    const caption = el("label", "", label(id));
    select.id = "matrix-select-" + key;
    caption.htmlFor = select.id;
    field.append(caption);
    if (key === "item" || key === "tag") {
      const input = el("input", "zest-flat-input zest-matrix-find-" + key);
      input.type = "search";
      input.hidden = true;
      input.placeholder = label(
        key === "item" ? "matrix-find-item" : "matrix-find-tag",
      );
      input.setAttribute("aria-label", input.placeholder);
      input.setAttribute("aria-controls", select.id);
      const searchOptions = guard("matrix options", (event: Event) => {
        if (current() && !(event as InputEvent).isComposing) renderOptions(key);
      });
      input.addEventListener("input", searchOptions);
      input.addEventListener("compositionend", searchOptions);
      optionSearch.set(key, input);
      field.append(input);
    }
    select.setAttribute("aria-label", label(id));
    selects.set(key, select);
    select.addEventListener(
      "change",
      guard(`matrix filter ${key}`, () => {
        if (!state.active || state.disposed) return;
        state.filters[key] = select.value;
        updateResults();
      }),
    );
    field.append(select);
    filterPanel.append(field);
  }
  const searchHelp = el(
    "p",
    "zest-matrix-search-help",
    label("matrix-search-help"),
  );
  searchHelp.id = "matrix-search-help";
  filterPanel.append(searchHelp);
  tools.append(bar, filterPanel);
  root.append(tools);

  const resultsBar = el("div", "zest-matrix-results-bar");
  const count = el("span", "zest-matrix-count");
  count.setAttribute("role", "status");
  const retry = button("workbench-retry", "zest-matrix-retry", () => {
    void reload();
    search.focus();
  });
  const commentsLabel = el("label", "zest-matrix-comments-label");
  const comments = el("input", "zest-matrix-comments");
  comments.type = "checkbox";
  comments.checked = state.filters.commentsOnly;
  comments.addEventListener(
    "change",
    guard("matrix comments", () => {
      if (!state.active || state.disposed) return;
      state.filters.commentsOnly = comments.checked;
      updateResults();
    }),
  );
  commentsLabel.append(comments, el("span", "", label("matrix-comments-only")));
  const sort = el("select", "zest-flat-select zest-matrix-sort");
  sort.setAttribute("aria-label", label("matrix-sort"));
  for (const [value, id] of [
    ["source", "matrix-sort-source"],
    ["title", "matrix-sort-title"],
  ] as const) {
    const option = el("option", "", label(id));
    option.value = value;
    sort.append(option);
  }
  sort.value = state.filters.sort;
  sort.addEventListener(
    "change",
    guard("matrix sort", () => {
      if (!state.active || state.disposed) return;
      state.filters.sort = sort.value as Filters["sort"];
      updateResults();
    }),
  );
  const reset = button("matrix-reset", "zest-matrix-reset", () => {
    state.filters = emptyFilters();
    search.value = "";
    comments.checked = false;
    sort.value = "source";
    for (const [key, input] of optionSearch) {
      input.value = "";
      if (isLarge(key)) renderOptions(key);
    }
    for (const select of selects.values()) select.value = "";
    updateResults();
    search.focus();
  });
  const sortField = el("label", "zest-matrix-field", label("matrix-sort"));
  sortField.append(sort);
  filterPanel.append(sortField, commentsLabel);
  const presets = el("div", "zest-matrix-presets");
  filterPanel.append(presets);
  mountMatrixPresets(
    presets,
    () => state.filters,
    (preset) => {
      if (!current()) return;
      Object.assign(state.filters, preset);
      comments.checked = preset.commentsOnly;
      sort.value = preset.sort;
      for (const input of optionSearch.values()) input.value = "";
      syncOptions();
      updateResults();
    },
  );
  const cancelExport = button(
    "matrix-cancel-export",
    "zest-matrix-cancel-export",
    () => {
      cancelRequested = true;
      cancelExport.hidden = true;
      status.textContent = label("matrix-cancelled");
      exportSummary.focus();
    },
  );
  cancelExport.hidden = true;
  const layouts = el("div", "zest-matrix-layouts");
  layouts.setAttribute("role", "group");
  layouts.setAttribute("aria-label", label("synthesis-layout"));
  const layoutButtons = (["papers", "list"] as const).map((layout) => {
    const choice = button(
      `synthesis-layout-${layout}`,
      "zest-matrix-layout",
      () => {
        if (state.layout === layout) return;
        state.layout = layout;
        setPref("matrix.layout", layout);
        state.page = 0;
        anchor = place = undefined;
        // Picks survive the switch; without any, the list starts unticked.
        if (layout === "list" && !picking.count) picking.setActive(false);
        paint();
      },
    );
    layouts.append(choice);
    return [layout, choice] as const;
  });
  resultsBar.append(count, reset, picking.toggle, cancelExport, layouts);
  const applied = el("div", "zest-matrix-applied");
  root.append(resultsBar, applied);
  const status = el("p", "zest-matrix-status");
  status.setAttribute("role", "status");
  root.append(status);
  // One comparison per page, kept while its rows come and go.
  const comparison = newSession<Compared>();
  state.comparison = comparison;
  const ai = el("section", "zest-matrix-ai");
  ai.setAttribute("aria-label", label("ai-compare"));
  ai.append(
    buildComparison(doc, comparison, {
      picked: () => (current() ? picking.rows : []),
      open: (row, source) => {
        if (current() && source.isConnected) void navigate(row, source);
      },
      save: (text, rows) => makeNote(rows, text),
    }),
  );
  root.append(ai);
  const list = el("section", "zest-matrix-list");
  list.setAttribute("aria-label", label("matrix-col-text"));
  root.append(list);
  const pager = el("nav", "zest-matrix-pager");
  pager.setAttribute("aria-label", label("matrix-pagination"));
  const range = el("span", "zest-matrix-range");
  const prev = button("matrix-previous", "zest-matrix-previous", () =>
    turnPage(-1),
  );
  const next = button("matrix-next", "zest-matrix-next", () => turnPage(1));
  pager.append(range, prev, next);
  root.append(pager);
  let visible: MatrixRow[] = [];
  let grid: ReturnType<typeof renderGrid> | undefined;
  /** where the side-by-side view was before a refresh emptied it */
  let place: { page: number; top: number; left: number } | undefined;
  let previousScope: Scope | undefined;
  let previousItems: Set<number | Zotero.Item> | undefined;
  let exporting = false;
  let progressText: string | undefined;
  let cancelRequested = false;
  let loadFailed = false;
  let incomplete = false;
  const pageSize = PAGE_SIZE;
  const papersView = () => state.layout === "papers";
  let anchor:
    | {
        id: string;
        index: number;
        offset: number;
        atTop: boolean;
        focus: Element | null;
        button: number;
        expanded: Set<string>;
      }
    | undefined;

  function rememberPosition() {
    if (papersView()) {
      if (grid && !state.pendingPaint)
        place ??= {
          page: state.page,
          top: list.scrollTop,
          left: list.scrollLeft,
        };
      return;
    }
    if (anchor || state.pendingPaint) return;
    const nodes = [...list.querySelectorAll<HTMLElement>(".zest-matrix-row")];
    if (!nodes.length) return;
    const first = state.page * pageSize;
    const focused = doc.activeElement;
    const top = list.getBoundingClientRect?.().top ?? 0;
    let parent = focused;
    while (parent && parent.parentElement !== list)
      parent = parent.parentElement;
    const focusRow = nodes.findIndex((n) => n === parent);
    const i =
      focusRow >= 0
        ? focusRow
        : Math.max(
            0,
            nodes.findIndex(
              (n) => (n.getBoundingClientRect?.().bottom ?? 0) > top,
            ),
          );
    const row = visible[first + i];
    if (!row) return;
    anchor = {
      id: identity(row),
      index: first + i,
      offset: (nodes[i].getBoundingClientRect?.().top ?? 0) - top,
      atTop: !list.scrollTop,
      focus: focused,
      button: [...nodes[i].querySelectorAll("button")].findIndex(
        (b) => b === focused,
      ),
      expanded: new Set(
        nodes
          .filter((n) => n.querySelector('[aria-expanded="true"]'))
          .map((n) => n.getAttribute("data-annotation")!),
      ),
    };
  }
  function restorePosition(exact: number) {
    const saved = anchor;
    anchor = undefined;
    if (!saved || !visible.length) return;
    const index = exact < 0 ? Math.min(saved.index, visible.length - 1) : exact;
    if (exact < 0 && !status.textContent)
      status.textContent = label("matrix-position-moved");
    const node =
      list.querySelectorAll<HTMLElement>(".zest-matrix-row")[index % pageSize];
    if (!node) return;
    // Avoid forcing a full layout of the new page to restore a zero offset.
    if (node.getBoundingClientRect && !(saved.atTop && index === saved.index))
      list.scrollTop +=
        node.getBoundingClientRect().top -
        list.getBoundingClientRect().top -
        saved.offset;
    // Don't steal focus if the user moved it while the replacement was loading.
    if (
      saved.button >= 0 &&
      (!doc.activeElement ||
        doc.activeElement === doc.body ||
        doc.activeElement === saved.focus)
    ) {
      const button =
        exact >= 0 && node.querySelectorAll("button")[saved.button];
      if (button) button.focus({ preventScroll: true });
      else focusResults();
    }
  }
  function current() {
    return (
      !state.disposed &&
      state.active &&
      !state.dirty &&
      !state.loading &&
      !loadFailed &&
      root.isConnected
    );
  }

  /** Beside each other, passages can always be ticked; none means all. */
  function pickedOnly() {
    return picking.active && (state.layout === "list" || !!picking.count);
  }
  function matchesForExport() {
    return pickedOnly() ? picking.rows : visible;
  }
  function syncSummary() {
    const length = matchesForExport().length;
    if (incomplete && current()) {
      count.textContent = picking.count
        ? label("matrix-partial-picked", { count: picking.count })
        : label("matrix-partial", { shown: visible.length });
    }
    exportSummary.textContent =
      !current() || incomplete
        ? label("matrix-export")
        : label(pickedOnly() ? "matrix-pick-export" : "matrix-export-count", {
            count: length,
          });
    if (!current() || incomplete || !pickedOnly()) {
      picking.preview.hidden = true;
      picking.preview.textContent = "";
    }
    exportHint.textContent = !current()
      ? label(loadFailed ? "matrix-unavailable" : "matrix-loading")
      : incomplete
        ? label("matrix-partial-hint")
        : pickedOnly()
          ? picking.summarize(visible, exports.open)
          : label("matrix-export-hint", { count: length });
    syncActions();
  }
  function syncActions() {
    if (!exporting) {
      cancelExport.hidden = true;
      // A hidden window defers DOM writes until the next active paint.
      if (progressText && status.textContent === progressText)
        status.textContent = "";
      progressText = undefined;
    }
    csv.disabled =
      md.disabled =
      copyMD.disabled =
        !current() || incomplete || exporting || !matchesForExport().length;
    noteButton.disabled = !current() || exporting || !picking.count;
    picking.toggle.disabled =
      !current() || exporting || (!picking.active && !visible.length);
  }

  const titles = new Map<Choice, Map<string, string>>();
  function choiceLabel(key: Choice) {
    const value = state.filters[key];
    return titles.get(key)?.get(value) || value;
  }
  function syncApplied() {
    applied.textContent = "";
    const keys: (Choice | "commentsOnly")[] = [
      ...selects.keys(),
      "commentsOnly",
    ];
    const active = keys.filter((key) => state.filters[key]);
    applied.hidden = !filterPanel.hidden || !active.length;
    if (applied.hidden) return;
    for (const key of active.slice(0, 2)) {
      const text =
        key === "commentsOnly"
          ? label("matrix-comments-only")
          : choiceLabel(key);
      const chip = button(
        "matrix-remove-filter",
        "zest-matrix-remove-filter",
        () => {
          if (key === "commentsOnly")
            comments.checked = state.filters.commentsOnly = false;
          else selects.get(key)!.value = state.filters[key] = "";
          updateResults();
          filterToggle.focus();
        },
        undefined,
        { filter: text },
      );
      chip.title = chip.textContent || "";
      chip.setAttribute("aria-label", chip.title);
      chip.textContent = "";
      chip.append(el("span", "", text), doc.createTextNode(" ×"));
      applied.append(chip);
    }
    if (active.length > 2) {
      const more = button(
        "matrix-more-filters",
        "zest-matrix-more-filters",
        () => {
          filterToggle.click();
          filterToggle.focus();
        },
        undefined,
        { count: active.length - 2 },
      );
      applied.append(more);
    }
  }

  const missing = new Set<Choice>();
  function isLarge(key: Choice) {
    return optionSearch.has(key) && (titles.get(key)?.size ?? 0) > 200;
  }
  function renderOptions(key: Choice) {
    const all = {
      item: "matrix-all-items",
      type: "matrix-all-types",
      color: "matrix-all-colors",
      tag: "matrix-all-tags",
      use: "matrix-all-uses",
    } as const;
    const select = selects.get(key)!;
    const input = optionSearch.get(key);
    const deferred = isLarge(key) && filterPanel.hidden;
    if (input) input.hidden = !isLarge(key);
    const needle =
      input && !input.hidden ? input.value.trim().toLowerCase() : "";
    const options = titles.get(key)!;
    const selected = state.filters[key];
    const fragment = doc.createDocumentFragment();
    const add = (value: string, title: string) => {
      const option = el("option", "", title);
      option.value = value;
      fragment.append(option);
    };
    add("", label(all[key]));
    if (state.rows.length) {
      if (deferred) {
        if (selected) add(selected, choiceLabel(key));
      } else
        for (const [value, title] of options) {
          if (
            value !== selected &&
            needle &&
            !title.toLowerCase().includes(needle)
          )
            continue;
          add(
            value,
            value === selected && missing.has(key)
              ? label("matrix-missing-filter", { filter: title })
              : title,
          );
        }
    }
    select.textContent = "";
    select.append(fragment);
    select.value = selected;
  }
  function syncOptions() {
    const options: Record<Choice, Map<string, string>> = {
      item: new Map(),
      type: new Map(),
      color: new Map(),
      tag: new Map(),
      use: new Map(),
    };
    const nameOf = colorNames();
    for (const row of state.rows) {
      if (!options.item.has(row.itemIdentity))
        options.item.set(
          row.itemIdentity,
          row.itemTitle || label("matrix-untitled"),
        );
      if (row.type && !options.type.has(row.type))
        options.type.set(row.type, typeLabel(row.type));
      if (row.color && !options.color.has(row.color))
        options.color.set(row.color, nameOf(row.color));
      for (const tag of row.tags) options.tag.set(tag, tag);
      if (row.use) options.use.set(row.use, label(USE_LABELS[row.use]));
    }
    options.tag = new Map(
      [...options.tag.keys()].sort().map((tag) => [tag, tag]),
    );
    const removed: string[] = [];
    missing.clear();
    for (const key of selects.keys()) {
      const choices = options[key];
      const previous = state.filters[key];
      if (previous && !choices.has(previous)) {
        const name = choiceLabel(key);
        if (state.scopeChanged && !incomplete) {
          removed.push(name);
          state.filters[key] = "";
        } else {
          // A deleted mark or tag within one scope must not silently expand
          // the export. Keep an explicit, removable zero-match condition.
          choices.set(previous, name);
          missing.add(key);
        }
      }
      titles.set(key, choices);
      if (state.scopeChanged && optionSearch.has(key))
        optionSearch.get(key)!.value = "";
      renderOptions(key);
    }
    if (removed.length)
      status.textContent = label("matrix-removed-filters", {
        filters: removed.join(" · "),
      });
  }

  function updateResults(restore = false) {
    win.clearTimeout(state.timer);
    if (state.disposed || !state.active) return;
    state.pendingPaint = false;
    if (!restore) anchor = place = undefined;
    visible = filterRows(state.rows, state.filters);
    const index = anchor
      ? visible.findIndex((row) => identity(row) === anchor!.id)
      : -1;
    state.page = anchor
      ? Math.floor((index < 0 ? anchor.index : index) / pageSize)
      : (place?.page ?? 0);
    paint();
    if (place && papersView()) {
      list.scrollTop = place.top;
      list.scrollLeft = place.left;
    }
    place = undefined;
    // A temporarily unreadable anchor may return on retry. Only a complete
    // scan can tell us to fall back to a neighbour and announce the move.
    if (restore && !loadFailed && (!incomplete || index >= 0))
      restorePosition(index);
  }
  function paint() {
    if (state.disposed || !state.active) return;
    const busy = state.dirty || state.loading;
    if (busy) rememberPosition();
    const f = state.filters;
    const active = [
      f.item,
      f.type,
      f.color,
      f.tag,
      f.use,
      f.commentsOnly,
    ].filter(Boolean).length;
    const filterText = filterToggle.querySelector("span");
    if (filterText)
      filterText.textContent =
        label("matrix-filters") + (active ? ` · ${active}` : "");
    reset.hidden = !(
      active ||
      f.query ||
      f.commentsOnly ||
      f.sort !== "source"
    );
    syncApplied();
    count.textContent = busy
      ? label("matrix-loading")
      : loadFailed || incomplete
        ? ""
        : label("matrix-count", {
            shown: visible.length,
            total: state.rows.length,
          });
    if (incomplete && !busy) resultsBar.append(retry);
    else retry.remove();
    syncSummary();
    refresh.disabled = busy;
    presets.hidden = busy || loadFailed;
    sort.disabled = busy || state.rows.length < 2;
    for (const [key, select] of selects)
      select.disabled =
        busy || loadFailed || !state.rows.length || !titles.get(key)?.size;
    for (const input of optionSearch.values())
      input.disabled = busy || loadFailed;
    list.setAttribute("aria-busy", String(busy));
    list.textContent = "";
    grid = undefined;
    for (const [layout, choice] of layoutButtons)
      choice.setAttribute("aria-pressed", String(state.layout === layout));
    if (papersView() && !busy && !picking.active) {
      picking.setActive(true);
      syncSummary();
    }
    picking.toggle.hidden = papersView();
    ai.hidden = !papersView() || !aiEnabled();
    const papers = papersView() ? groupByPaper(visible) : [];
    const size = papersView() ? PAPERS_PER_PAGE : pageSize;
    const total = papersView() ? papers.length : visible.length;
    const pages = Math.max(1, Math.ceil(total / size));
    state.page = Math.max(0, Math.min(state.page, pages - 1));
    const start = state.page * size;
    if (busy || !visible.length) {
      const empty = el("div", "zest-matrix-empty");
      empty.append(
        el(
          "h2",
          "",
          label(
            busy
              ? "matrix-loading"
              : loadFailed || incomplete
                ? "matrix-unavailable"
                : state.rows.length
                  ? "matrix-empty-filter"
                  : "matrix-empty",
          ),
        ),
      );
      if (loadFailed && !busy) empty.append(retry);
      else if (incomplete && !busy)
        empty.append(el("p", "", label("matrix-partial-hint")));
      else if (!busy)
        empty.append(
          el(
            "p",
            "",
            label(
              state.rows.length
                ? "matrix-empty-filter-hint"
                : allowViewScope
                  ? "matrix-empty-hint"
                  : "matrix-empty-current-hint",
            ),
          ),
        );
      list.append(empty);
    } else if (papersView()) {
      grid = renderGrid(doc, papers.slice(start, start + size), {
        colors: visible.map((row) => row.color),
        picking,
        typeLabel,
        open: (row, source) => {
          if (current() && source.isConnected) void navigate(row, source);
        },
        locate: (row) => void locate(row),
        renamed: () => {
          syncOptions();
          paint();
        },
      });
      list.append(grid.node);
    } else {
      const fragment = doc.createDocumentFragment();
      let previous: MatrixRow | undefined;
      for (const row of visible.slice(start, start + pageSize)) {
        fragment.append(renderRow(row, sameSource(previous, row)));
        previous = row;
      }
      list.append(fragment);
    }
    pager.hidden = busy || !visible.length;
    range.textContent = label(
      papersView() ? "synthesis-range" : "matrix-range",
      {
        start: total ? start + 1 : 0,
        end: Math.min(start + size, total),
        total,
      },
    );
    prev.disabled = state.page === 0;
    next.disabled = state.page + 1 >= pages;
  }
  function turnPage(delta: number) {
    anchor = undefined;
    state.page += delta;
    paint();
    list.scrollTop = 0;
    // The invoking button may become disabled at the boundary.
    focusResults();
  }
  function focusResults() {
    list.tabIndex = -1;
    list.focus({ preventScroll: true });
  }

  /** the paper is named once per run of its annotations, not on each of them */
  function sameSource(previous: MatrixRow | undefined, row: MatrixRow) {
    return (
      previous?.itemIdentity === row.itemIdentity &&
      previous.attachmentTitle === row.attachmentTitle
    );
  }

  function renderRow(row: MatrixRow, continued = false) {
    const article = el(
      "article",
      `zest-matrix-row${continued ? " zest-matrix-continued" : ""}`,
    );
    article.setAttribute(
      "aria-label",
      row.itemTitle || label("matrix-untitled"),
    );
    article.dataset.annotation = identity(row);
    const source = el("div", "zest-matrix-source");
    const title = button("matrix-col-item", "zest-matrix-item-title", () => {
      state.filters.item = row.itemIdentity;
      if (isLarge("item")) renderOptions("item");
      selects.get("item")!.value = row.itemIdentity;
      updateResults();
      focusResults();
    });
    title.textContent = row.itemTitle || label("matrix-untitled");
    title.title = `${label("matrix-filter-item")} · ${title.textContent}`;
    if (!continued) source.append(title);
    if (
      !continued &&
      row.attachmentTitle &&
      row.attachmentTitle !== row.itemTitle
    )
      source.append(el("p", "zest-matrix-attachment", row.attachmentTitle));
    const content = el("div", "zest-matrix-content");
    const meta = el("div", "zest-matrix-meta");
    picking.addControl(meta, row);
    const type = el("span", "zest-matrix-type", typeLabel(row.type));
    if (/^#[\da-f]{6}$/i.test(row.color))
      type.style.setProperty("--annotation-color", row.color);
    meta.append(type);
    if (row.page)
      meta.append(
        el(
          "span",
          "zest-matrix-page",
          label("matrix-page", { page: row.page }),
        ),
      );
    content.append(meta);
    const text = el("p", "zest-matrix-text");
    const comment = el("div", "zest-matrix-comment");
    const commentText = el("p");
    const hasText = !!row.text.trim();
    const hasComment = !!row.comment.trim();
    if (hasText) content.append(text);
    if (hasComment) {
      comment.append(
        el("span", "zest-matrix-comment-label", label("matrix-comment")),
        commentText,
      );
      content.append(comment);
    }
    if (!hasText && !hasComment)
      content.append(el("p", "zest-matrix-no-text", label("matrix-no-text")));
    let expanded = anchor?.expanded.has(identity(row)) ?? false;
    const long = row.text.length > 650 || row.comment.length > 650;
    const expand = button("matrix-expand", "zest-matrix-expand", () => {
      expanded = !expanded;
      paintText();
    });
    function paintText() {
      const preview = (value: string) =>
        !expanded && value.length > 650 ? `${value.slice(0, 650)}…` : value;
      text.textContent = preview(row.text);
      commentText.textContent = preview(row.comment);
      expand.textContent = label(
        expanded ? "matrix-collapse" : "matrix-expand",
      );
      expand.setAttribute("aria-expanded", String(expanded));
    }
    paintText();
    if (long) content.append(expand);
    const foot = el("div", "zest-matrix-row-foot");
    const tags = el("div", "zest-matrix-tags");
    for (const tag of row.tags) {
      const tagButton = button(
        "matrix-col-tags",
        "zest-matrix-tag-chip",
        () => {
          state.filters.tag = tag;
          if (isLarge("tag")) renderOptions("tag");
          selects.get("tag")!.value = tag;
          updateResults();
          focusResults();
        },
      );
      tagButton.textContent = tag;
      tagButton.title = label("matrix-filter-tag", { tag });
      tags.append(tagButton);
    }
    const rowActions = el("div", "zest-matrix-row-actions");
    const copy = annotationActionButton(
      doc,
      "copy",
      "zest-flat-btn zest-matrix-copy",
    );
    copy.addEventListener("click", () => {
      if (!current() || !copy.isConnected) return;
      state.feedback++;
      try {
        Zotero.Utilities.Internal.copyTextToClipboard(annotationCopyText(row));
        clipboardRevision++;
        status.textContent = label("matrix-copied");
        const copyLabel = copy.querySelector("span");
        if (copyLabel) copyLabel.textContent = label("matrix-copied");
      } catch (e) {
        report("matrix-copy-failed", e);
      }
    });
    copy.disabled = !hasText && !hasComment && !row.sourceURL;
    const open = annotationActionButton(
      doc,
      "open",
      "zest-flat-btn zest-matrix-open",
    );
    open.addEventListener("click", () => {
      if (current() && open.isConnected) void navigate(row, open);
    });
    rowActions.append(copy, open);
    foot.append(tags, rowActions);
    content.append(foot);
    article.append(source, content);
    return article;
  }

  async function locate(row: MatrixRow) {
    const feedback = ++state.feedback;
    try {
      const pane = (state.host as any).ZoteroPane;
      if (state.host.closed || (await pane?.selectItem?.(row.itemID)) === false)
        throw new Error("Item unavailable");
      state.host.focus();
    } catch (e) {
      report("stats-resume-unavailable", e, feedback);
    }
  }

  // Saving a note refreshes the library view, before or after its outcome is
  // known. Neither scan may drop the only sign of what happened.
  let noteStatus = { text: "", until: 0 };
  const sayNote = (text: string) => {
    if (!state.active || state.disposed) return;
    noteStatus = { text, until: Date.now() + 5000 };
    status.textContent = text;
  };
  async function makeNote(rows: MatrixRow[], lead = ""): Promise<boolean> {
    if (!current() || exporting || !rows.length) return false;
    state.feedback++;
    if (!sameLibrary(rows)) {
      status.textContent = label("synthesis-note-libraries");
      return false;
    }
    status.textContent = "";
    exporting = true;
    syncActions();
    try {
      const note = await createNoteFrom(
        rows,
        selectedCollectionOf(state.library()),
        lead,
      );
      if (state.disposed) return true;
      sayNote(label("synthesis-note-made", { count: rows.length }));
      await (state.host as any).ZoteroPane?.selectItem?.(note.id);
      if (!state.host.closed) state.host.focus();
      return true;
    } catch (e) {
      report("synthesis-note-failed", e);
      sayNote(label("synthesis-note-failed"));
      return false;
    } finally {
      exporting = false;
      if (state.active && !state.disposed) syncActions();
      else if (!state.disposed) state.pendingPaint = true;
    }
  }

  async function navigate(row: MatrixRow, button: HTMLButtonElement) {
    const feedback = ++state.feedback;
    status.textContent = "";
    button.disabled = true;
    try {
      const opened = await openAttachmentAt(row.attachment, {
        annotationID: row.key,
      });
      if (opened === false) throw new Error("Attachment unavailable");
    } catch (e) {
      report("matrix-open-failed", e, feedback);
    } finally {
      if (!state.disposed) {
        if (state.active) button.disabled = false;
        else state.pendingPaint = true;
      }
    }
  }
  function report(id: FluentMessageId, e: unknown, feedback = state.feedback) {
    ztoolkit.log(`[matrix] ${id}`, e);
    if (state.active && !state.disposed && feedback === state.feedback)
      status.textContent = label(id);
  }

  // The filtered array is replaced, never mutated. Hold on to the array
  // confirmed by this click even if a file picker outlives the current view.
  async function output(action: "copy" | "csv" | "md") {
    if (!current() || incomplete || exporting) return;
    if (state.pendingPaint) updateResults();
    const snapshot = matchesForExport();
    if (!snapshot.length) return;
    exports.open = false;
    exportSummary.focus();
    const feedback = ++state.feedback;
    const generation = state.generation;
    status.textContent = "";
    exporting = true;
    cancelRequested = false;
    syncActions();
    const copying = action === "copy";
    const clipboard = copying ? ++clipboardRevision : undefined;
    const cancelled = () =>
      cancelRequested ||
      state.disposed ||
      !root.isConnected ||
      (copying &&
        (clipboard !== clipboardRevision ||
          !current() ||
          generation !== state.generation));
    try {
      const kind = action === "csv" ? "csv" : "md";
      let path: string | undefined;
      if (!copying) {
        const FilePicker = ztoolkit.FilePicker as any;
        path = await new FilePicker(
          label("matrix-title"),
          "save",
          kind === "csv" ? [["CSV", "*.csv"]] : [["Markdown", "*.md"]],
          kind === "csv" ? "annotations.csv" : "annotations.md",
        ).open();
        if (!path || cancelled()) return;
      }
      const labels = {
        comment: label("matrix-comment"),
        page: label("matrix-col-page"),
        tags: label("matrix-col-tags"),
        source: label("matrix-open"),
      };
      let text: string | undefined;
      if (snapshot.length >= 3000) {
        if (state.active) {
          cancelExport.hidden = false;
          if (feedback === state.feedback) {
            progressText = label("matrix-exporting", {
              count: snapshot.length,
            });
            status.textContent = progressText;
          }
        }
        await Zotero.Promise.delay(0);
        if (cancelled()) return;
        text = await formatExport(snapshot, kind, labels, cancelled);
        if (cancelled() || text === undefined) return;
      } else
        text = kind === "csv" ? toCSV(snapshot) : toMarkdown(snapshot, labels);
      if (state.active) cancelExport.hidden = true;
      if (copying) Zotero.Utilities.Internal.copyTextToClipboard(text);
      else if (path) await Zotero.File.putContentsAsync(path, text);
      if (state.active && !state.disposed && feedback === state.feedback)
        status.textContent = label(
          copying ? "matrix-copied-md" : "matrix-exported",
          { count: snapshot.length },
        );
    } catch (e) {
      report(
        copying ? "matrix-copy-failed" : "matrix-export-failed",
        e,
        feedback,
      );
    } finally {
      exporting = false;
      if (state.active && !state.disposed) {
        cancelExport.hidden = true;
        syncActions();
      } else if (!state.disposed) state.pendingPaint = true;
    }
  }
  async function reload() {
    if (state.disposed) return;
    state.dirty = true;
    if (!state.active) return;
    cancelPending(state);
    const generation = state.generation;
    const revision = state.revision;
    const cancelled = () =>
      state.disposed ||
      !state.active ||
      win.closed ||
      generation !== state.generation;
    state.loading = true;
    loadFailed = false;
    incomplete = false;
    rememberPosition();
    status.textContent = Date.now() < noteStatus.until ? noteStatus.text : "";
    paint();
    try {
      if (state.host.closed) throw new Error("Source library window closed");
      let items: Zotero.Item[] | undefined;
      if (state.source) items = state.source.getItems(state.scope);
      else {
        const view = itemsViewOf(state.library());
        items =
          state.scope === "selected"
            ? view?.getSelectedItems?.()
            : view?.getSortedItems?.();
      }
      if (!Array.isArray(items)) throw new Error("Source view unavailable");
      // A library sort or redraw also fires onRefresh. Compare the actual
      // sources, not their order, before resetting filters or picks.
      const sources = new Set(items.map((item) => item?.id ?? item));
      // Capture source identities before the async walk so a refresh emitted
      // during that walk can still be matched without a callback lookup. This
      // includes attachments with no annotations in the current snapshot.
      const dependencies = sourceDependencyIDs(items);
      for (const id of dependencies) state.dependencies.add(id);
      let partial = false;
      const rows = await collectMatrixAsync(
        items,
        () => cancelled() || revision !== state.revision,
        () => {
          partial = true;
        },
      );
      if (cancelled()) return;
      if (state.revision !== revision) {
        // Do not publish a snapshot built before the notifier event. Keep the
        // loading shell visible and immediately merge one replacement scan.
        state.loading = false;
        state.dirty = true;
        void state.refresh?.();
        return;
      }
      state.rows = rows;
      incomplete = partial;
      if (
        state.scopeChanged &&
        previousScope === state.scope &&
        previousItems &&
        previousItems.size === sources.size &&
        [...sources].every((id) => previousItems!.has(id))
      ) {
        state.scopeChanged = false;
      }
      // A passive library refresh can change membership without the user
      // leaving pick mode. Only a deliberate range switch clears all picks.
      if (previousScope !== state.scope && picking.active) {
        exports.open = false;
        picking.setActive(false);
      }
      previousScope = state.scope;
      previousItems = sources;
      if (state.scopeChanged && state.scope === "selected") anchor = undefined;
      // Add row-level IDs without walking source attachments a second time.
      for (const id of sourceDependencyIDs([], rows)) dependencies.add(id);
      state.dependencies = dependencies;
      const lost = picking.reconcile(rows, !incomplete);
      if (lost) status.textContent = label("matrix-pick-lost", { count: lost });
      syncOptions();
      state.scopeChanged = false;
    } catch (e) {
      if (cancelled()) return;
      if (state.revision !== revision) {
        state.loading = false;
        state.dirty = true;
        void state.refresh?.();
        return;
      }
      // Do not present a previous scope's snapshot as the newly requested scope.
      state.rows = [];
      loadFailed = true;
      // A read error says nothing about the available filter values. Keep
      // their labels and selections disabled until a successful retry.
      report("matrix-load-failed", e);
    }
    if (cancelled()) return;
    state.loading = false;
    state.dirty = false;
    updateResults(true);
  }
  state.refresh = reload;
  state.repaint = () => {
    if (state.disposed || !state.active) return;
    state.pendingPaint = false;
    if (!state.dirty) visible = filterRows(state.rows, state.filters);
    paint();
  };
  // Cmd/Ctrl+F focuses only this window's search, without changing the library.
  root.addEventListener("keydown", (e) => {
    if (!state.active || state.disposed) return;
    const event = e as KeyboardEvent;
    if (event.isComposing) return;
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      event.key.toLowerCase() === "f"
    ) {
      event.preventDefault();
      search.focus();
      search.select();
    } else if (event.key === "Escape" && exports.open) {
      exports.open = false;
      exportSummary.focus();
      event.preventDefault();
    }
  });
  watchMatrix(state);
  void reload();
}

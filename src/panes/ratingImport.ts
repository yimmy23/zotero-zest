import { config } from "../../package.json";
import type { FluentMessageId } from "../../typings/i10n";
import { dialogThemeCSS } from "../ui/dialogTheme";
import { getString } from "../utils/locale";
import {
  collectRatingImportPreview,
  commitRatingImport,
  type RatingImportPreview,
  type RatingImportRow,
} from "../rating/tagImport";

const HOST_URL = `chrome://${config.addonRef}/content/panel.xhtml`;
const PAGE_SIZE = 50;

type ImportState = {
  owner: Window;
  win: Window;
  preview: RatingImportPreview;
  page: number;
  disposed: boolean;
  committing: boolean;
  load?: () => void;
  unload?: () => void;
  ownerUnload?: () => void;
};

const states = new Map<Window, ImportState>();

function label(id: FluentMessageId, args?: Record<string, number | string>) {
  return args ? getString(id, { args }) : getString(id);
}

function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls = "",
  text?: string,
) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function dispose(state: ImportState) {
  if (state.disposed) return;
  state.disposed = true;
  state.win.removeEventListener("load", state.load!);
  state.win.removeEventListener("unload", state.unload!);
  state.owner.removeEventListener("unload", state.ownerUnload!);
  if (states.get(state.owner) === state) states.delete(state.owner);
}

function outcome(row: RatingImportRow): string {
  const id = `rating-import-outcome-${row.status}` as FluentMessageId;
  return row.status === "ready"
    ? label(id, { rating: row.candidateRating || 0 })
    : label(id);
}

function css() {
  return `${dialogThemeCSS()}
    html, body { height: 100%; overflow: hidden; }
    .zest-rating-import { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: 100%; }
    .zest-rating-import-head { padding: 10px 14px 9px; border-bottom: 1px solid var(--zest-line); color: var(--fill-secondary); }
    .zest-rating-import-head > h1 { margin: 0; color: var(--fill-primary); font-size: 1.077rem; font-weight: 600; }
    .zest-rating-import-head > p { margin: 2px 0 0; }
    .zest-rating-import-list { padding: 0 9px 8px; overflow: auto; }
    .zest-rating-import table { width: 100%; border-collapse: collapse; }
    .zest-rating-import th { position: sticky; top: 0; height: 26px; padding: 0 6px; background-color: var(--material-background); box-shadow: inset 0 -1px var(--zest-line); color: var(--fill-secondary); font-size: .923rem; font-weight: 400; text-align: start; white-space: nowrap; }
    .zest-rating-import td { padding: 5px 6px; overflow-wrap: anywhere; text-align: start; vertical-align: top; }
    .zest-rating-import td:not(:first-child) { color: var(--fill-secondary); white-space: nowrap; }
    .zest-rating-import td:first-child { border-radius: 5px 0 0 5px; }
    .zest-rating-import td:last-child { border-radius: 0 5px 5px 0; }
    .zest-rating-import tbody > tr:nth-child(odd) { background-color: color-mix(in srgb, var(--fill-quinary) 60%, transparent); }
    .zest-rating-import td.zest-rating-tags { color: var(--zest-gold); }
    .zest-rating-import td.zest-rating-ready { color: var(--fill-primary); }
    .zest-rating-import td.zest-rating-failed { color: var(--zest-error); }
    .zest-rating-import-footer { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 14px 8px; border-top: 1px solid var(--zest-line); color: var(--fill-secondary); }
    .zest-rating-import-actions { display: flex; gap: 6px; margin-inline-start: auto; }
  `;
}

function render(state: ImportState) {
  const { win } = state;
  const body = win.document.body;
  if (state.disposed || win.closed || !body) return;
  const doc = win.document;
  doc.title = label("rating-import-title");
  body.textContent = "";
  body.append(element(doc, "style", "", css()));
  const root = element(doc, "main", "zest-rating-import");
  const head = element(doc, "header", "zest-rating-import-head");
  head.append(
    element(doc, "h1", "", label("rating-import-title")),
    element(doc, "p", "", label("rating-import-subtitle")),
    element(
      doc,
      "p",
      "zest-rating-import-status",
      label("rating-import-summary", {
        total: state.preview.total,
        eligible: state.preview.eligible,
        skipped: state.preview.skipped,
      }),
    ),
  );
  root.append(head);
  if (!state.preview.rows.length) {
    head.lastElementChild!.textContent = label("rating-import-empty");
    body.append(root);
    return;
  }
  const table = element(doc, "table");
  const heading = element(doc, "thead");
  const headRow = element(doc, "tr");
  for (const id of [
    "rating-import-col-title",
    "rating-import-col-existing",
    "rating-import-col-tags",
    "rating-import-col-outcome",
  ] as FluentMessageId[])
    headRow.append(element(doc, "th", "", label(id)));
  heading.append(headRow);
  table.append(heading);
  const tableBody = element(doc, "tbody");
  const pages = Math.max(1, Math.ceil(state.preview.rows.length / PAGE_SIZE));
  state.page = Math.max(0, Math.min(state.page, pages - 1));
  const start = state.page * PAGE_SIZE;
  for (const row of state.preview.rows.slice(start, start + PAGE_SIZE)) {
    const tr = element(doc, "tr");
    tr.append(
      element(doc, "td", "", row.title),
      element(
        doc,
        "td",
        "",
        row.existingRating ? String(row.existingRating) : "",
      ),
      element(
        doc,
        "td",
        "zest-rating-tags",
        row.tagCandidates.join(" · "),
      ),
      element(
        doc,
        "td",
        row.status === "ready" || row.status === "failed"
          ? `zest-rating-${row.status}`
          : "",
        outcome(row),
      ),
    );
    tableBody.append(tr);
  }
  table.append(tableBody);
  const list = element(doc, "div", "zest-rating-import-list");
  list.append(table);
  const footer = element(doc, "footer", "zest-rating-import-footer");
  const previous = element(
    doc,
    "button",
    "zest-btn",
    label("rating-import-previous"),
  );
  previous.disabled = state.page === 0 || state.committing;
  previous.addEventListener("click", () => {
    if (!state.disposed && state.page) {
      state.page--;
      render(state);
    }
  });
  const next = element(doc, "button", "zest-btn", label("rating-import-next"));
  next.disabled = state.page >= pages - 1 || state.committing;
  next.addEventListener("click", () => {
    if (!state.disposed && state.page < pages - 1) {
      state.page++;
      render(state);
    }
  });
  // one page needs no buttons to turn it
  if (pages > 1)
    footer.append(
      previous,
      next,
      element(
        doc,
        "span",
        "",
        label("rating-import-range", {
          start: start + 1,
          end: Math.min(start + PAGE_SIZE, state.preview.rows.length),
          total: state.preview.rows.length,
        }),
      ),
    );
  const actions = element(doc, "div", "zest-rating-import-actions");
  const cancel = element(
    doc,
    "button",
    "zest-btn zest-btn-fill",
    label("rating-import-cancel"),
  );
  cancel.addEventListener("click", () => closeRatingImport(state.owner));
  const confirm = element(
    doc,
    "button",
    "zest-btn zest-btn-primary",
    state.committing
      ? label("rating-import-working")
      : label("rating-import-confirm", { count: state.preview.eligible }),
  );
  confirm.disabled = state.committing || !state.preview.eligible;
  confirm.addEventListener("click", async () => {
    if (state.disposed || state.committing) return;
    state.committing = true;
    render(state);
    const result = await commitRatingImport(state.preview, {
      isCancelled: () =>
        !addon.data.alive ||
        state.disposed ||
        state.win.closed ||
        state.owner.closed,
      onProgress: () => {
        // Do not replace DOM while a click is being dispatched; the final
        // snapshot is enough feedback and keeps disposal checks simple.
      },
    });
    if (state.disposed || state.win.closed) return;
    state.committing = false;
    state.preview.eligible = state.preview.rows.filter(
      (row) => row.status === "ready" && row.candidateRating,
    ).length;
    state.preview.skipped = state.preview.total - state.preview.eligible;
    render(state);
    const feedback = doc.querySelector<HTMLElement>(
      ".zest-rating-import-status",
    );
    if (feedback)
      feedback.textContent = label("rating-import-result", {
        imported: result.imported,
        skipped: result.skipped,
        failed: result.failed,
      });
  });
  actions.append(cancel, confirm);
  footer.append(actions);
  root.append(list, footer);
  body.append(root);
}

/** Open one reviewed import dialog per owning Zotero window. */
export function openRatingImport(host: Window, items: Zotero.Item[]) {
  const present = states.get(host);
  if (present && !present.disposed && !present.win.closed) {
    present.win.focus();
    return;
  }
  if (present) dispose(present);
  if (!host?.openDialog) return;
  const win = host.openDialog(
    HOST_URL,
    "zest-rating-import",
    "chrome,centerscreen,resizable,width=860,height=600",
  ) as Window | null;
  if (!win) return;
  const state: ImportState = {
    owner: host,
    win,
    preview: collectRatingImportPreview(items),
    page: 0,
    disposed: false,
    committing: false,
  };
  // what will be imported comes first
  const ready = ({ status }: RatingImportRow) => Number(status === "ready");
  state.preview.rows.sort((a, b) => ready(b) - ready(a));
  states.set(host, state);
  state.unload = () => {
    // Ignore the initial about:blank navigation, but also clean up if the
    // dialog is closed while its real document is still loading.
    if (state.win.closed || state.win.location.href === HOST_URL)
      dispose(state);
  };
  state.ownerUnload = () => closeRatingImport(host);
  win.addEventListener("unload", state.unload!);
  host.addEventListener("unload", state.ownerUnload!, { once: true });
  state.load = () => {
    if (
      state.disposed ||
      state.win.closed ||
      state.win.location.href !== HOST_URL
    )
      return;
    win.removeEventListener("load", state.load!);
    render(state);
  };
  if (win.document.readyState === "complete" && win.location.href === HOST_URL)
    state.load();
  else win.addEventListener("load", state.load);
}

export function closeRatingImport(host?: Window) {
  if (!host) return closeAllRatingImports();
  const state = states.get(host);
  if (!state) return;
  dispose(state);
  try {
    state.win.close();
  } catch {
    /* The host is already closing. */
  }
}

export function closeAllRatingImports() {
  for (const state of [...states.values()]) closeRatingImport(state.owner);
}

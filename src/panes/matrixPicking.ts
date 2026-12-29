import type { MatrixRow } from "../annots/matrixModel";
import { getString } from "../utils/locale";
import { guard } from "../utils/guard";

export function annotationID(row: MatrixRow) {
  return row.itemIdentity.split("/")[0] + "/" + row.key;
}

/** Match Markdown's first-seen paper order in the preview and CSV as well. */
function groupPicks(picks: MatrixRow[]) {
  const groups = new Map<string, MatrixRow[]>();
  for (const row of picks) {
    const group = groups.get(row.itemIdentity);
    if (group) group.push(row);
    else groups.set(row.itemIdentity, [row]);
  }
  return [...groups.values()].flat();
}

/** Picks belong to this view. Rebind identities to each fresh snapshot. */
export function createPicking(doc: Document, changed: () => void) {
  const keys = new Set<string>();
  let active = false;
  let rows: MatrixRow[] = [];
  const preview = doc.createElement("ol");
  preview.className = "zest-matrix-pick-preview";
  preview.hidden = true;
  const toggle = doc.createElement("button");
  toggle.className = "zest-flat-btn zest-matrix-pick";
  toggle.type = "button";
  function setActive(value: boolean) {
    active = value;
    if (!active) {
      keys.clear();
      rows = [];
    }
    toggle.textContent = getString(active ? "matrix-end-pick" : "matrix-pick");
    toggle.setAttribute("aria-pressed", String(active));
  }
  setActive(false);

  return {
    preview,
    toggle,
    get active() {
      return active;
    },
    get count() {
      return keys.size;
    },
    get rows() {
      return rows;
    },
    setActive,
    /** Reconcile removed marks without broadening a selection to all results. */
    reconcile(snapshot: MatrixRow[], complete: boolean) {
      const size = keys.size;
      if (size) {
        const available = new Map<string, MatrixRow>();
        for (const row of snapshot) {
          const key = annotationID(row);
          if (keys.has(key)) available.set(key, row);
        }
        const next: MatrixRow[] = [];
        for (const key of keys) {
          const row = available.get(key);
          if (row) next.push(row);
          // Only a complete scan can confirm removal. Never retain stale rows.
          else if (complete) keys.delete(key);
        }
        rows = groupPicks(next);
      }
      return size - keys.size;
    },
    summarize(visible: MatrixRow[], showPreview: boolean) {
      preview.hidden = !showPreview || !rows.length;
      preview.textContent = "";
      if (!rows.length) return getString("matrix-pick-start");
      const hidden =
        rows.length -
        visible.reduce((n, row) => n + Number(keys.has(annotationID(row))), 0);
      if (showPreview) {
        for (const row of rows) {
          const li = doc.createElement("li");
          li.textContent = [
            row.itemTitle || getString("matrix-untitled"),
            row.page && getString("matrix-page", { args: { page: row.page } }),
            getString(
              row.sourceURL ? "matrix-pick-link" : "matrix-pick-no-link",
            ),
          ]
            .filter(Boolean)
            .join(" · ");
          preview.append(li);
        }
      }
      return getString("matrix-pick-hint", {
        args: { count: rows.length, hidden },
      });
    },
    /** 1-based place in the exported text; 0 when not ticked */
    numberOf(row: MatrixRow) {
      const id = annotationID(row);
      return keys.has(id)
        ? rows.findIndex((entry) => annotationID(entry) === id) + 1
        : 0;
    },
    addControl(meta: HTMLElement, row: MatrixRow, compact = false) {
      if (!active) return;
      const id = annotationID(row);
      const field = doc.createElement("label");
      const input = doc.createElement("input");
      input.type = "checkbox";
      input.checked = keys.has(id);
      input.className = "zest-matrix-pick-row";
      const text = getString("matrix-pick-row");
      input.setAttribute(
        "aria-label",
        [text, row.itemTitle, row.page].filter(Boolean).join(" · "),
      );
      input.addEventListener(
        "change",
        guard("matrix pick", () => {
          if (!active || !input.isConnected) return;
          if (input.checked && !keys.has(id)) {
            keys.add(id);
            rows = groupPicks([...rows, row]);
          } else if (!input.checked) {
            keys.delete(id);
            rows = rows.filter((entry) => annotationID(entry) !== id);
          }
          changed();
        }),
      );
      if (compact) field.title = text;
      field.append(input, ...(compact ? [] : [doc.createTextNode(text)]));
      meta.append(field);
    },
  };
}

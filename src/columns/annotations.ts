import { getPref } from "../utils/prefs";
import { getString } from "../utils/locale";
import {
  requestSummary,
  getSummary,
  type AnnotSummary,
} from "../annots/density";
import { hueClass, hueOf } from "../ui/hues";
import { annotationCells } from "../ui/marks";
import { makeCell, numKey, rowItem, type ColumnSpec } from "./registry";

/**
 * "Annotations" column — how much of a paper you actually marked up.
 *
 * Three styles, each with the count beside it:
 *   bar    where in the paper they are, squares like the page heat
 *   stack  one bar split by annotation colour
 *   circle one dot per annotation colour, most used first
 *
 * The column is OFF by default: a library with thousands of annotated PDFs
 * pays for the first sort, and most people do not need it in the list.
 */

/** Shares of the colours, which are drawn in Zest's shade of each. */
function hueShares(sum: AnnotSummary) {
  const shares = new Map<string, number>();
  for (const { color, count } of sum.colors) {
    const name = hueClass(hueOf(color) ?? "gray");
    shares.set(name, (shares.get(name) ?? 0) + count);
  }
  return [...shares];
}

function renderStack(doc: Document, sum: AnnotSummary): Element | null {
  if (!sum.colors.length) return null;
  const stack = doc.createElement("span");
  stack.className = "zest-annot-stack";
  for (const [name, count] of hueShares(sum)) {
    const part = doc.createElement("span");
    part.className = name;
    part.style.flexGrow = String(count);
    stack.appendChild(part);
  }
  return stack;
}

function renderCircles(doc: Document, sum: AnnotSummary): Element | null {
  if (!sum.colors.length) return null;
  const wrap = doc.createElement("span");
  wrap.className = "zest-annot-dots";
  for (const [name, count] of hueShares(sum).slice(0, 6)) {
    const dot = doc.createElement("span");
    dot.className = `zest-dot ${name}`;
    dot.title = String(count);
    wrap.appendChild(dot);
  }
  return wrap;
}

/** Where in the paper the annotations are, or which colours they have. */
export function annotMark(doc: Document, sum: AnnotSummary): Element | null {
  switch (getPref("annots.style")) {
    case "stack":
      return renderStack(doc, sum);
    case "circle":
      return renderCircles(doc, sum);
    default:
      return annotationCells(doc, sum.histogram);
  }
}

export function annotationsColumn(): ColumnSpec {
  return {
    key: "annots",
    label: getString("column-annots"),
    width: 90,
    enabledPref: "extensions.zotero.zest.column.annots.enable",
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      const sum = requestSummary(item);
      if (!sum) return "";
      return sum.count ? numKey(sum.count) : "";
    },
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "annots");
      if (!data) return cell;
      const item = rowItem(doc, index);
      const sum = item ? getSummary(item.id) : undefined;
      if (!sum || !sum.count) return cell;
      textSpan.textContent = String(sum.count);
      const mark = annotMark(doc, sum);
      if (mark) cell.insertBefore(mark, textSpan);
      cell.title = getString("annots-cell-tip", {
        args: { count: sum.count, chars: sum.chars },
      });
      return cell;
    },
  };
}

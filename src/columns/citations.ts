import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { citationOf, isStale } from "../cite";
import { hasIdentifier } from "../cite/sources";
import { itemIsEditable } from "../utils/items";
import { makeCell, numKey, rowItem, type ColumnSpec } from "./registry";
import { linkToCitations } from "./within";

/** Nobody has been asked about this paper yet: say how that is done. */
function emptyCell(cell: HTMLElement, item: Zotero.Item | null): HTMLElement {
  if (!item?.isRegularItem() || !hasIdentifier(item) || !itemIsEditable(item))
    return cell;
  cell.title = getString("citations-empty-tip");
  cell.setAttribute("aria-label", cell.title);
  return cell;
}

/**
 * "Citations" column — reads the count straight out of Extra, so it is exact,
 * synced, and needs no cache. Stale counts (older than the threshold) are
 * shown dimmed rather than hidden: an old number is still information.
 */
export function citationsColumn(): ColumnSpec {
  return {
    key: "citations",
    label: getString("column-citations"),
    width: 80,
    enabledPref: `extensions.zotero.${config.addonRef}.column.citations.enable`,
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      const info = citationOf(item);
      // a fetched 0 is a real answer ("nobody has cited it yet") — only an
      // item with no citation line at all is blank
      return info ? numKey(info.count, 8, true) : "";
    },
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "citations");
      if (!data) return emptyCell(cell, rowItem(doc, index));
      const item = rowItem(doc, index);
      const info = item ? citationOf(item) : undefined;
      if (!info) return cell;
      textSpan.textContent = String(info.count);
      if (item && isStale(item)) textSpan.classList.add("zest-stale");
      if (info.count) linkToCitations(textSpan, doc, index);
      cell.title = getString("citations-cell-tip", {
        args: {
          count: info.count,
          source: info.source || "?",
          date: info.date || "—",
        },
      });
      return cell;
    },
  };
}

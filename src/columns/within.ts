import { config } from "../../package.json";
import { openInRefs } from "../links/open";
import { refsShows } from "../links/refs";
import { withinOf } from "../links/within";
import { getString } from "../utils/locale";
import {
  isPlainClick,
  makeCell,
  numKey,
  rowItem,
  type ColumnSpec,
} from "./registry";

/**
 * 库内被引 / "Cited here": how many papers of this library cite the paper, as
 * far as Refs has read their references. There only while Refs can count.
 */
export function withinColumn(): ColumnSpec {
  return {
    key: "within",
    label: getString("column-within"),
    width: 76,
    enabledPref: `extensions.zotero.${config.addonRef}.column.within.enable`,
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      const count = withinOf(item)?.count;
      // none of those that were read is an answer; nothing read is not
      return numKey(count, 8, true);
    },
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "within");
      const item = data ? rowItem(doc, index) : null;
      const within = item ? withinOf(item) : undefined;
      if (!item || typeof within?.count !== "number") return cell;
      const { count, read } = within;
      textSpan.textContent = String(count);
      cell.title = getString("within-cell-tip", { args: { count, read } });
      if (count) linkToCitations(textSpan, doc, index);
      else textSpan.classList.add("zest-none");
      return cell;
    },
  };
}

/**
 * The number leads to the papers that cite this one, in Refs. Zotero selects
 * on mousedown and draws the row anew, so the click is taken on mouseup, as
 * for the status dot. A click with a modifier stays Zotero's.
 */
export function linkToCitations(
  number: HTMLElement,
  doc: Document,
  index: number,
) {
  if (!refsShows()) return;
  number.classList.add("zest-cell-link");
  for (const type of ["mousedown", "dblclick"])
    number.addEventListener(type, (event: Event) => {
      if (isPlainClick(event as MouseEvent)) event.stopPropagation();
    });
  number.addEventListener("mouseup", (event: Event) => {
    if (!isPlainClick(event as MouseEvent)) return;
    event.stopPropagation();
    const item = rowItem(doc, index);
    if (item)
      void openInRefs(
        { itemID: item.id, list: "citations" },
        doc.defaultView ?? undefined,
      );
  });
}

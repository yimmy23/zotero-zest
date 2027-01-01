import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { durationText, shortDuration } from "../reading/duration";
import {
  pagesSeen,
  pagesSeenText,
  readingStore,
  type ItemReading,
} from "../reading/store";
import { pageHeat } from "../ui/marks";
import { makeCell, numKey, rowItem, type ColumnSpec } from "./registry";
import { isTrackedItem } from "../utils/items";

/**
 * "Reading" column: how long a paper was read and where in it the time went.
 * `reading.look` says how it is drawn:
 *   grid   the time, then squares in two lines
 *   row    squares in one line
 *   curve  a curve over the pages
 *   time   the time alone
 * The column sorts by the time; its tooltip names the time and the pages.
 */

/** Fills a cell; false when there are no pages to draw or to name. */
export function drawReading(
  cell: HTMLElement,
  text: HTMLElement,
  rec: ItemReading,
): boolean {
  const look = getPref("reading.look");
  const shape = look === "row" || look === "curve" ? look : "grid";
  text.textContent = shortDuration(rec.total);
  const heat = pageHeat(cell.ownerDocument!, rec, shape);
  if (!heat || look === "time") return !!heat;
  cell.classList.add(`zest-reading-${shape}`);
  cell.append(heat);
  if (shape !== "grid") text.classList.add("zest-visually-hidden");
  return true;
}

export function readingColumn(): ColumnSpec {
  return {
    key: "reading",
    label: getString("column-reading"),
    width: 96,
    enabledPref: "extensions.zotero.zest.column.reading.enable",
    dataProvider: (item) => {
      if (!isTrackedItem(item)) return "";
      const rec = readingStore.getForItem(item);
      return rec ? numKey(rec.total) : "";
    },
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "reading");
      if (!(Number(data) > 0)) return cell;
      const item = rowItem(doc, index);
      const rec = item && readingStore.getForItem(item);
      // time without pages: a snapshot, an old import
      if (!rec || !drawReading(cell, textSpan, rec)) {
        textSpan.textContent = shortDuration(Number(data));
        return cell;
      }
      const tip = getString("reading-cell-tip", {
        args: {
          time: durationText(rec.total),
          read: pagesSeen(rec, 1),
          pages: rec.pages ? ` / ${rec.pages}` : "",
        },
      });
      const pages = pagesSeenText(rec);
      cell.title = pages
        ? `${tip}\n${getString("reading-cell-pages", { args: { pages } })}`
        : tip;
      return cell;
    },
  };
}

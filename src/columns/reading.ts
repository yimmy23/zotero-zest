import { getString } from "../utils/locale";
import { durationText } from "../reading/duration";
import { readingStore, pagesSeen, type ItemReading } from "../reading/store";
import { pageBars } from "../ui/marks";
import { makeCell, numKey, rowItem, type ColumnSpec } from "./registry";
import { isTrackedItem } from "../utils/items";

/**
 * "Reading" column: where in the paper the time went, one bar per stretch of
 * pages. The time itself is what the column sorts by and what its tooltip says.
 */

/** What the bars of a paper say in words. */
export const readingTip = (rec: ItemReading) =>
  getString("reading-cell-tip", {
    args: {
      time: durationText(rec.total),
      read: pagesSeen(rec, 1),
      pages: rec.pages ? ` / ${rec.pages}` : "",
    },
  });

export function readingColumn(): ColumnSpec {
  return {
    key: "reading",
    label: getString("column-reading"),
    width: 90,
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
      const time = durationText(Number(data));
      const bars = rec && pageBars(doc, rec);
      textSpan.textContent = time;
      if (!bars) return cell; // time without pages: a snapshot, an old import
      cell.insertBefore(bars, textSpan);
      textSpan.classList.add("zest-visually-hidden");
      cell.title = readingTip(rec);
      return cell;
    },
  };
}

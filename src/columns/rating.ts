import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { chosenHue } from "../ui/accent";
import { setHue } from "../ui/hues";
import { getExtraLine, setExtraLine } from "../utils/extra";
import { makeCell, rowItem, isPlainClick, type ColumnSpec } from "./registry";

/**
 * "Rating" column — 1–5 stars in Extra. Reads `Rating:` and the legacy
 * zotero-style `rate:` line; writes back to whichever key the item already
 * has (default `Rating`). Hover preview is pure CSS (:has). Click star k to
 * set k; click the star the rating ends on to take the rating away.
 */

/** read both spellings; write the one the pref says (default `rate`, the
 *  zotero-style key most existing libraries already carry) unless the item
 *  already has the other one (upsert keeps the existing key) */
export const RATING_KEYS = ["rate", "Rating"];

export type RatingDisplayMode = "column" | "title" | "both";

/** Unknown/legacy values keep the original column-only presentation. */
export function ratingDisplayMode(): RatingDisplayMode {
  const mode = getPref("rating.display");
  return mode === "title" || mode === "both" ? mode : "column";
}

/** The master list switch gates both non-editing list presentations. */
export function ratingListDisplayEnabled(): boolean {
  return getPref("column.rating.enable") !== false;
}

export function ratingTitleDisplayEnabled(): boolean {
  const mode = ratingDisplayMode();
  return ratingListDisplayEnabled() && (mode === "title" || mode === "both");
}

export function ratingWriteKeys(): string[] {
  const k =
    (getPref("rating.extraKey") as string) === "Rating" ? "Rating" : "rate";
  return k === "rate" ? ["rate", "Rating"] : ["Rating", "rate"];
}

export function getRating(item: Zotero.Item): number {
  const v = getExtraLine(item, RATING_KEYS)?.value;
  // A partial number (e.g. "3.5" or "3 notes") is user text, not a rating.
  return v && /^[1-5]$/.test(v.trim()) ? Number(v.trim()) : 0;
}

export async function setRating(item: Zotero.Item, n: number): Promise<void> {
  if (!item.isRegularItem()) return;
  await setExtraLine(
    item,
    ratingWriteKeys(),
    n >= 1 && n <= 5 ? String(n) : null,
  );
}

/** Five stars, the first `n` of them given. */
export function drawStars(doc: Document, n: number) {
  const box = doc.createElement("span");
  box.className = "zest-stars";
  setHue(box, chosenHue("rating.color"));
  const mark = (getPref("rating.mark") as string) || "★";
  const option = (getPref("rating.option") as string) || mark;
  const stars = [1, 2, 3, 4, 5].map((k) => {
    const star = doc.createElement("span");
    star.className = `zest-star${k <= n ? " on" : ""}`;
    star.textContent = k <= n ? mark : option;
    star.dataset.value = String(k);
    box.appendChild(star);
    return star;
  });
  return { box, stars };
}

export function ratingColumn(): ColumnSpec {
  return {
    key: "rating",
    label: getString("column-rating"),
    width: 100,
    enabledPref: "extensions.zotero.zest.column.rating.enable",
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      const n = getRating(item);
      return n ? String(n) : "";
    },
    renderCell: (index, data, column, _first, doc) => {
      const n = data ? Number(data) : 0;
      const { cell, textSpan } = makeCell(doc, column, "rating");
      const paper = rowItem(doc, index);
      if (paper && !paper.isRegularItem()) return cell;
      const { box, stars } = drawStars(doc, n);
      const fixed = !!paper && !paper.isEditable();
      if (fixed) box.classList.add("zest-stars-fixed");
      else box.title = getString("rating-tip");
      for (const [i, star] of fixed ? [] : stars.entries()) {
        const k = i + 1;
        for (const t of ["mousedown", "mouseup", "dblclick"]) {
          star.addEventListener(t, (ev: Event) => {
            // a modified click is a selection gesture — let Zotero have it
            if (isPlainClick(ev as unknown as MouseEvent)) ev.stopPropagation();
          });
        }
        star.addEventListener("click", (ev) => {
          if (!isPlainClick(ev as unknown as MouseEvent)) return;
          ev.stopPropagation();
          const item = rowItem(doc, index);
          if (!item || !item.isEditable()) return;
          const cur = getRating(item);
          void setRating(item, cur === k ? 0 : k);
        });
      }
      cell.insertBefore(box, textSpan);
      // sortable text kept invisible for accessibility / type-to-find
      textSpan.textContent = n ? String(n) : "";
      textSpan.classList.add("zest-visually-hidden");
      return cell;
    },
  };
}

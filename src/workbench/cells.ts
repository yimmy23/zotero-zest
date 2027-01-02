import { getRating } from "../columns/rating";
import { setRatingForAll } from "../modules/bulk";
import { addDays, isoDay } from "../reading/statistics";
import { effectiveStatus, statusLabel } from "../reading/status";
import { openStatusMenu } from "../reading/statusMenu";
import type { ItemReading } from "../reading/store";
import { chosenHue } from "../ui/accent";
import { setHue } from "../ui/hues";
import { statusDot } from "../ui/marks";
import { guard } from "../utils/guard";
import { itemIsEditable } from "../utils/items";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { armed } from "./table";

/**
 * Cells that look and work the same on every page. As in the item list, a mark
 * does something only in the row that is already selected: the first click
 * anywhere just chooses the paper.
 */

export function statusCell(
  node: HTMLElement,
  item: Zotero.Item,
  record?: ItemReading,
  /** the word beside the dot, where status is one fact among others */
  named = false,
) {
  const doc = node.ownerDocument!;
  const { status } = effectiveStatus(item);
  const dot = statusDot(doc, status, record);
  const name = status ? statusLabel(status) : getString("info-status-none");
  const word = named && status ? name : "";
  if (!item.isRegularItem() || !itemIsEditable(item)) {
    dot.title = name;
    node.append(dot, word);
    return;
  }
  const button = doc.createElement("button");
  button.type = "button";
  button.tabIndex = -1;
  button.className = "zest-cell-status";
  button.title = name;
  button.setAttribute("aria-haspopup", "menu");
  button.append(dot, word);
  button.addEventListener(
    "click",
    guard("workbench status", (event: Event) => {
      if (armed(event))
        openStatusMenu(doc.defaultView!, [item], { anchor: button });
    }),
  );
  node.append(button);
}

/**
 * What a full bar stands for: nine in ten stay within it. Measured against
 * the largest, one work that everybody cites leaves all others with a dot.
 */
export function fullBar(quantities: number[]): number {
  const sorted = [...quantities].sort((a, b) => a - b);
  return Math.max(1, sorted[Math.ceil((sorted.length - 1) * 0.9)] ?? 1);
}

/** A quantity beside its number, against the large ones in the list. */
export function barCell(node: HTMLElement, share: number, text: string) {
  const track = node.ownerDocument!.createElement("span");
  track.className = "zest-cell-bar";
  track.style.setProperty(
    "--zest-bar",
    `${Math.round(Math.min(1, share) * 100)}%`,
  );
  node.classList.add("zest-cell-quiet");
  node.append(track, text);
}

export function starsCell(node: HTMLElement, item: Zotero.Item) {
  if (!item.isRegularItem()) return;
  const doc = node.ownerDocument!;
  const rating = getRating(item);
  const mark = (getPref("rating.mark") as string) || "★";
  const option = (getPref("rating.option") as string) || mark;
  const stars = doc.createElement("span");
  stars.className = "zest-cell-stars";
  setHue(stars, chosenHue("rating.color"));
  for (let i = 1; i <= 5; i++) {
    const star = doc.createElement("span");
    star.dataset.star = String(i);
    if (i <= rating) star.className = "on";
    star.textContent = i <= rating ? mark : option;
    stars.append(star);
  }
  if (rating) stars.setAttribute("aria-label", `${rating} / 5`);
  if (itemIsEditable(item))
    stars.addEventListener(
      "click",
      guard("workbench rating", (event: Event) => {
        const star = (event.target as Element).closest(
          "[data-star]",
        ) as HTMLElement | null;
        if (!star || !armed(event)) return;
        const n = Number(star.dataset.star);
        return setRatingForAll([item], n === rating ? 0 : n);
      }),
    );
  node.append(stars);
}

/**
 * 今天, 昨天, 12-27, 2025-12-27: a date no longer than it needs to be. Without
 * a year it is the last day of that name, also in January.
 */
export function dayText(seconds: number, now = new Date()): string {
  if (!(seconds > 0)) return "";
  const day = isoDay(new Date(seconds * 1000));
  const today = isoDay(now);
  if (day === today) return getString("day-today");
  if (day === isoDay(addDays(now, -1))) return getString("day-yesterday");
  return day > isoDay(addDays(now, -330)) && day < today ? day.slice(5) : day;
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/;

/** "Jr" is no name, and "JR" are initials */
const SUFFIX = /^(?:[JS]r\.?|I{2,3}|IV)$/;
const INITIALS = /^(?:\p{Lu}[.-]*){1,3}$/u;

/**
 * "Roy S. Herbst" → "Herbst", and as references print it: "de Boer RA" →
 * "de Boer". A name written in characters stays whole.
 */
export function familyName(name: string): string {
  // "F. Stephen Hodi, Jr.": what stands behind this comma is no given name
  name = name.replace(/,\s*(?:[JS]r\.?|I{2,3}|IV)\s*$/, "");
  const [family, given] = name.split(",");
  if (given || CJK.test(name)) return family.trim();
  const words = name.trim().split(/\s+/);
  if (words.length > 2 && SUFFIX.test(words.at(-1)!)) words.pop();
  if (words.length < 2 || INITIALS.test(words[0])) return words.pop() ?? "";
  const last = words.findLastIndex((word) => !INITIALS.test(word));
  return last < words.length - 1
    ? words.slice(0, last + 1).join(" ")
    : words[last];
}

/** "Gandhi 2018", "王伟 2015": enough to know which paper it is. */
export function authorYear(item: Zotero.Item): string {
  try {
    const creators = item.getCreators();
    const type = Zotero.CreatorTypes.getPrimaryIDForType(item.itemTypeID);
    const first =
      creators.find(({ creatorTypeID }) => creatorTypeID === type) ??
      creators[0];
    const name = !first
      ? ""
      : CJK.test(first.lastName)
        ? `${first.lastName}${first.firstName}`
        : first.lastName || first.firstName;
    return [name, item.getField("year")].filter(Boolean).join(" ");
  } catch {
    // an attachment has neither
    return "";
  }
}

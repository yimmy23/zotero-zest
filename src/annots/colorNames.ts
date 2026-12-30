import { HUE_NAMES } from "../ui/hueNames";
import { hueOf, type Hue } from "../ui/hues";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";

/**
 * What each annotation colour stands for, in the reader's own words. A colour
 * without a name is called by its hue.
 */

/** the reader's palette, in Zotero's order */
export const ANNOTATION_COLORS = [
  "#ffd400",
  "#ff6666",
  "#5fb236",
  "#2ea8e5",
  "#a28ae5",
  "#e56eee",
  "#f19837",
  "#aaaaaa",
];
const MAX_NAME = 40;

function names(): Record<string, string> {
  try {
    const value = JSON.parse(String(getPref("matrix.colorNames") || "{}"));
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : {};
  } catch {
    return {};
  }
}

/** What the reader called this colour, if anything. */
export const ownColorName = (color: string): string => {
  const name = names()[color];
  return typeof name === "string" ? name : "";
};

/** Names for one repaint: the preference is parsed once, not per mark. */
function colorNames(): (color: string) => string {
  const own = names();
  return (color) => {
    const name = own[color];
    if (typeof name === "string" && name) return name;
    const hue = hueOf(color);
    return hue ? getString(HUE_NAMES[hue]) : getString("matrix-color-none");
  };
}

/** An empty name goes back to the colour's own. */
export function nameColors(colors: Iterable<string>, name: string) {
  const own = names();
  const next = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  for (const color of colors)
    if (next) own[color] = next;
    else delete own[color];
  setPref("matrix.colorNames", JSON.stringify(own));
}

/** Zotero's palette order first, then other colours as they appear. */
function sortColors(colors: Iterable<string>): string[] {
  const rank = (color: string) => {
    const at = ANNOTATION_COLORS.indexOf(color);
    return at < 0 ? ANNOTATION_COLORS.length + (color ? 0 : 1) : at;
  };
  return [...new Set(colors)].sort((a, b) => rank(a) - rank(b));
}

/** One label above the annotations: what a colour stands for, and how often. */
export interface ColorGroup {
  name: string;
  hue: Hue;
  count: number;
  /** as they are in the library; "" for marks without one */
  colors: string[];
}

/**
 * The labels of these annotations, in palette order. Two shades of one hue, or
 * two colours given one name, are one label.
 */
export function groupColors(marks: Iterable<{ color: string }>): ColorGroup[] {
  const nameOf = colorNames();
  const count = new Map<string, number>();
  for (const { color } of marks) count.set(color, (count.get(color) ?? 0) + 1);
  const groups = new Map<string, ColorGroup>();
  for (const color of sortColors(count.keys())) {
    const name = nameOf(color);
    let group = groups.get(name);
    if (!group)
      groups.set(
        name,
        (group = { name, hue: hueOf(color) ?? "gray", count: 0, colors: [] }),
      );
    group.count += count.get(color)!;
    group.colors.push(color);
  }
  return [...groups.values()];
}

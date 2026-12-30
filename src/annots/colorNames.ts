import { HUE_NAMES } from "../ui/hueNames";
import { hueOf } from "../ui/hues";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";

/**
 * What each annotation colour stands for, in the reader's own words. A colour
 * without a name is called by its hue.
 */

/** the reader's palette, in Zotero's order */
const ORDER = [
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

/** Names for one repaint: the preference is parsed once, not per cell. */
export function colorNames(): (color: string) => string {
  const own = names();
  return (color) => {
    const name = own[color];
    if (typeof name === "string" && name) return name;
    const hue = hueOf(color);
    return hue ? getString(HUE_NAMES[hue]) : getString("matrix-color-none");
  };
}

/** An empty name goes back to the colour's own. */
export function nameColor(color: string, name: string) {
  const own = names();
  const next = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  if (next) own[color] = next;
  else delete own[color];
  setPref("matrix.colorNames", JSON.stringify(own));
}

/** Zotero's palette order first, then other colours as they appear. */
export function sortColors(colors: Iterable<string>): string[] {
  const rank = (color: string) => {
    const at = ORDER.indexOf(color);
    return at < 0 ? ORDER.length + (color ? 0 : 1) : at;
  };
  return [...new Set(colors)].sort((a, b) => rank(a) - rank(b));
}

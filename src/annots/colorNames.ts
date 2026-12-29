import type { FluentMessageId } from "../../typings/i10n";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";

/**
 * What each annotation colour stands for, in the reader's own words. Colours
 * without a name keep Zotero's colour name.
 */

const COLOR_LABELS: Record<string, FluentMessageId> = {
  "#ffd400": "matrix-color-yellow",
  "#ff6666": "matrix-color-red",
  "#5fb236": "matrix-color-green",
  "#2ea8e5": "matrix-color-blue",
  "#a28ae5": "matrix-color-purple",
  "#e56eee": "matrix-color-magenta",
  "#f19837": "matrix-color-orange",
  "#aaaaaa": "matrix-color-gray",
};
const ORDER = Object.keys(COLOR_LABELS);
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
    return COLOR_LABELS[color]
      ? getString(COLOR_LABELS[color])
      : color || getString("matrix-color-none");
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

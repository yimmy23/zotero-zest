import { getPref } from "../utils/prefs";
import { hueOf, type Hue } from "./hues";

/** used until the preference is read */
export const ACCENT_FALLBACK = "#3b6fd8";

/** the accent the user picked, or the blue Zest ships with */
export function accentColor(): string {
  const raw = String(getPref("ui.accent") || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : ACCENT_FALLBACK;
}

/**
 * A colour the reader set before Zest had one palette: still theirs, drawn as
 * the nearest hue. The shipped blue, and an accent pushed onto the preference
 * from Settings, were never a choice of their own.
 */
export function chosenHue(
  pref: "heat.color" | "textTags.color" | "rating.color" | "annots.color",
): Hue | undefined {
  const color = String(getPref(pref) || "")
    .trim()
    .toLowerCase();
  if (color === ACCENT_FALLBACK || color === accentColor().toLowerCase())
    return undefined;
  return hueOf(color);
}

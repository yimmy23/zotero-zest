import { getPref } from "../utils/prefs";

/** used until the preference is read */
export const ACCENT_FALLBACK = "#3b6fd8";

/** the accent the user picked, or the blue Zest ships with */
export function accentColor(): string {
  const raw = String(getPref("ui.accent") || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : ACCENT_FALLBACK;
}

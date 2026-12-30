/**
 * Zest colour defaults: one blue, close to Zotero's own accent, for heat and
 * accents alike. On a selected row, which is blue as well, the stylesheet
 * draws these marks in the row's text colour (see ui/styles.ts).
 *
 * The reading heat map follows the GitHub / Codex contribution-graph model:
 * four discrete intensity steps instead of a continuous ramp, painted with
 * alpha over the row background so selection, hover and dark mode keep
 * compositing correctly.
 *
 * Keep in sync with addon/prefs.js (these are the code-side fallbacks for the
 * same defaults).
 */

/** heat strip / title wash base colour */
export const HEAT_COLOR_DEFAULT = "#3B6FD8";
export const HEAT_OPACITY_DEFAULT = 0.62;

/** GitHub-style discrete steps, relative to the user's opacity; the top step
 *  stops short of 1 so even the hottest page stays translucent */
export const HEAT_LEVELS = [0.18, 0.36, 0.6, 0.88] as const;

/** #Tags badge colour when a tag has no Zotero colour (painted at 0.16 alpha) */
export const BADGE_COLOR_DEFAULT = "#3B6FD8";

/**
 * Chart and medal colours of the statistics page.
 */
export const READING_STATS_PALETTE = {
  light: { blue: "#536B9D", violet: "#897299", bronze: "#967345" },
  dark: { blue: "#9AAFE0", violet: "#B9A1CC", bronze: "#D4B381" },
} as const;

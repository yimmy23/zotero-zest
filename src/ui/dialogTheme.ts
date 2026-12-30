import { accentColor } from "./accent";
import { CONTROLS_CSS } from "./controls";
import { ICON_CSS } from "./icons";
import { MARKS_CSS } from "./marks";
import { NOTICE_CSS } from "./notices";

/**
 * Colours, type and controls for windows outside Zotero's stylesheet: the
 * workbench, its pages and the rating import. Zotero's variable names are
 * used, so everything drawn in the main window looks the same here.
 *
 * 1rem is Zotero's font size: 14, 12 and 11.5px are 1.077, .923 and .885rem.
 */
export function dialogThemeCSS(): string {
  const accent = accentColor();
  return `
    :root { color-scheme: light dark; --zotero-font-size: 13px; font-size: var(--zotero-font-size); --zest-control-radius: 5px; --color-focus-border: AccentColor; --material-sidepane: var(--material-background);
      --material-background: #fff; --zest-side: #f2f2f2; --zest-line: rgb(0 0 0 / .09); --zest-shadow: 0 8px 28px rgb(0 0 0 / .18), 0 0 0 .5px rgb(0 0 0 / .16);
      --fill-primary: rgb(0 0 0 / .88); --fill-secondary: rgb(0 0 0 / .58); --fill-tertiary: rgb(0 0 0 / .4); --fill-quarternary: rgb(0 0 0 / .1); --fill-quinary: rgb(0 0 0 / .05);
      --zest-accent: ${accent}; }
    @media (prefers-color-scheme: dark) { :root {
      --material-background: #1e1e1e; --zest-side: #292929; --zest-line: rgb(255 255 255 / .1); --zest-shadow: 0 8px 28px rgb(0 0 0 / .55), 0 0 0 .5px rgb(255 255 255 / .18);
      --fill-primary: rgb(255 255 255 / .9); --fill-secondary: rgb(255 255 255 / .6); --fill-tertiary: rgb(255 255 255 / .42); --fill-quarternary: rgb(255 255 255 / .14); --fill-quinary: rgb(255 255 255 / .07);
      --zest-accent: color-mix(in srgb, ${accent} 62%, #fff); } }
    :root { --zest-accent-strong: color-mix(in srgb, var(--zest-accent) 76%, var(--fill-primary)); --zest-accent-wash: color-mix(in srgb, var(--zest-accent) 14%, transparent);
      --zest-on-accent: lab(from var(--zest-accent) calc((62 - l) * 100) 0 0); }

    * { box-sizing: border-box; }
    body { margin: 0; background-color: var(--material-background); color: var(--fill-primary); font: 1rem/1.45 system-ui, sans-serif; font-variant-numeric: tabular-nums; }
    [hidden] { display: none !important; }
    input[type="checkbox"] { width: 14px; height: 14px; margin: 0; accent-color: var(--zest-accent); }
    :focus-visible { outline: 2px solid var(--color-focus-border); outline-offset: 0; }
    ${CONTROLS_CSS} ${ICON_CSS} ${MARKS_CSS} ${NOTICE_CSS}
  `;
}

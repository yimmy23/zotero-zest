import { READING_STATS_PALETTE } from "./palette";
import { DIALOG_CONTROLS_CSS } from "./dialogControls";
import { accentColor } from "./accent";

/**
 * Shared tokens for the workbench and its pages, outside Zotero's stylesheet.
 * Zotero's own variable names are defined as well, so that the item-pane
 * sections look the same inside the workbench as they do in the main window.
 */
export function dialogThemeCSS(): string {
  const { light, dark } = READING_STATS_PALETTE;
  return `
    ${DIALOG_CONTROLS_CSS}
    :root { --zest-focus:AccentColor; }
    /* Keep rem sizing independent of the native chrome stylesheet's font. */
    :root { font-size:calc(var(--zest-body-font,14px) * 8 / 7); color-scheme:light dark; --zotero-font-size:13px; --zest-control-radius:5px;
      --zest-side:#f2f2f2; --zest-bg:#ffffff; --zest-surface:#ffffff; --zest-fg:rgba(0,0,0,.88); --zest-muted:rgba(0,0,0,.58); --zest-faint:rgba(0,0,0,.4); --zest-line:rgba(0,0,0,.1); --zest-fill:rgba(0,0,0,.05); --zest-selected:rgba(0,0,0,.09); --zest-shadow:0 6px 24px rgba(0,0,0,.18); --zest-tint:24%;
      --zest-stats-blue:${light.blue}; --zest-stats-violet:${light.violet}; --zest-stats-bronze:${light.bronze}; --accent-yellow:#d9982f; }
    @media(prefers-color-scheme:dark) { :root { --zest-side:#303030; --zest-bg:#1e1e1e; --zest-surface:#1e1e1e; --zest-fg:rgba(255,255,255,.9); --zest-muted:rgba(255,255,255,.6); --zest-faint:rgba(255,255,255,.42); --zest-line:rgba(255,255,255,.12); --zest-fill:rgba(255,255,255,.07); --zest-selected:rgba(255,255,255,.13); --zest-shadow:0 6px 24px rgba(0,0,0,.5); --zest-tint:32%; --zest-stats-blue:${dark.blue}; --zest-stats-violet:${dark.violet}; --zest-stats-bronze:${dark.bronze}; --accent-yellow:#e0a748; } }
    :root { --zest-accent:${accentColor()}; }
    @media(prefers-color-scheme:dark) { :root { --zest-accent:color-mix(in srgb,${accentColor()} 62%,#fff); } }
    :root { --zest-accent-strong:color-mix(in srgb,var(--zest-accent) 76%,var(--zest-fg)); --zest-accent-wash:color-mix(in srgb,var(--zest-accent) 14%,transparent); --zest-on-accent:lab(from var(--zest-accent) calc((62 - l) * 100) 0 0);
      --fill-primary:var(--zest-fg); --fill-secondary:var(--zest-muted); --fill-tertiary:var(--zest-faint); --fill-quarternary:var(--zest-selected); --fill-quinary:var(--zest-fill); --material-background:var(--zest-surface); --color-focus-border:var(--zest-focus); }
  `;
}

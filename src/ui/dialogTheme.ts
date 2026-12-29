import { READING_STATS_PALETTE } from "./palette";
import { DIALOG_CONTROLS_CSS } from "./dialogControls";

/** Shared tokens for standalone reading windows, outside Zotero's stylesheet. */
export function dialogThemeCSS(): string {
  const { light, dark } = READING_STATS_PALETTE;
  return `
    ${DIALOG_CONTROLS_CSS}
    :root { --zest-focus:AccentColor; }
    /* Keep rem sizing independent of the native chrome stylesheet's font. */
    :root { font-size:calc(var(--zest-body-font,14px) * 8 / 7); color-scheme:light dark; --zest-bg:#f2f2f2; --zest-surface:#ffffff; --zest-fg:rgba(0,0,0,.85); --zest-muted:rgba(0,0,0,.55); --zest-line:rgba(0,0,0,.15); --zest-fill:#e6e6e6; --zest-shadow:0 2px 8px #00000004,0 12px 28px #00000003; --zest-stats-blue:${light.blue}; --zest-stats-violet:${light.violet}; --zest-stats-bronze:${light.bronze}; --zest-accent:var(--zest-stats-blue); --zest-on-accent:#fff; }
    @media(prefers-color-scheme:dark) { :root { --zest-bg:#303030; --zest-surface:#1e1e1e; --zest-fg:rgba(255,255,255,.9); --zest-muted:rgba(255,255,255,.55); --zest-line:rgba(255,255,255,.18); --zest-fill:#3c3c3c; --zest-shadow:0 4px 20px #00000014; --zest-stats-blue:${dark.blue}; --zest-stats-violet:${dark.violet}; --zest-stats-bronze:${dark.bronze}; --zest-on-accent:#1b1b1b; } }
  `;
}

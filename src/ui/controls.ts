/**
 * One set of controls for every Zest surface: the item list, the tag tree, the
 * item pane and the workbench. Controls are 24px high. A button has no ground
 * until the pointer is on it, and a screen has at most one filled button.
 *
 * Sizes follow Zotero's font size. Only Zotero's own variables are used;
 * dialogTheme.ts defines them for windows without Zotero's stylesheet.
 */
export const CONTROLS_CSS = `
    .zest-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px; flex: 0 0 auto; box-sizing: border-box; min-width: 24px; min-height: 24px; max-width: 100%;
      margin: 0; padding: 1px 7px; border: 0; border-radius: var(--zest-control-radius); background-color: transparent; box-shadow: none; color: var(--fill-secondary);
      font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .962); font-weight: 400; line-height: 1.3; cursor: default; }
    .zest-btn:has(> .zest-icon:only-child) { padding-inline: 4px; }
    .zest-btn:not(:disabled):hover { background-color: var(--fill-quinary); color: var(--fill-primary); }
    .zest-btn:not(:disabled):is(:active, [aria-pressed="true"], [aria-expanded="true"]) { background-color: var(--fill-quarternary); color: var(--fill-primary); }
    .zest-btn:disabled { opacity: .45; }
    .zest-btn.zest-btn-fill { padding-inline: 10px; background-color: var(--fill-quinary); color: var(--fill-primary); }
    .zest-btn.zest-btn-fill:not(:disabled):hover { background-color: var(--fill-quarternary); }
    .zest-btn.zest-btn-primary { padding-inline: 11px; background-color: var(--zest-accent); color: var(--zest-on-accent); font-weight: 600; }
    .zest-btn.zest-btn-primary:not(:disabled):is(:hover, :active) { background-color: color-mix(in srgb, var(--zest-accent) 88%, #000); color: var(--zest-on-accent); }
    .zest-link { appearance: none; margin: 0; padding: 0; border: 0; border-radius: 2px; background-color: transparent; box-shadow: none; color: var(--zest-accent-strong); font: inherit; text-align: start; cursor: default; }
    .zest-link:hover { text-decoration: underline; text-underline-offset: 2px; }

    .zest-field, .zest-select { appearance: none; box-sizing: border-box; min-width: 0; max-width: 100%; min-height: 24px; margin: 0; padding: 1px 7px; border: 0; border-radius: var(--zest-control-radius);
      background-color: var(--fill-quinary); box-shadow: none; color: var(--fill-primary); font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .962); line-height: 1.45; }
    .zest-field::placeholder { color: var(--fill-secondary); opacity: 1; }
    .zest-field:disabled, .zest-select:disabled { opacity: .45; }
    .zest-select { padding-inline-end: 22px; background-repeat: no-repeat; background-size: 4px 4px; background-position: right 11px center, right 7px center;
      background-image: linear-gradient(45deg, transparent 50%, var(--fill-secondary) 50%), linear-gradient(135deg, var(--fill-secondary) 50%, transparent 50%); }

    .zest-seg { display: inline-flex; flex: 0 1 auto; box-sizing: border-box; min-width: 0; padding: 2px; border-radius: 6px; background-color: var(--fill-quinary); }
    .zest-seg > button { appearance: none; flex: 0 1 auto; min-width: 0; height: 20px; margin: 0; padding: 0 9px; border: 0; border-radius: 4px; background-color: transparent; box-shadow: none;
      color: var(--fill-secondary); font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .923); line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: default; }
    .zest-seg > button:hover { color: var(--fill-primary); }
    .zest-seg > button:is([aria-pressed="true"], [aria-selected="true"]) { background-color: var(--material-background, #fff); box-shadow: 0 0 0 .5px var(--fill-quarternary), 0 1px 1px rgb(0 0 0 / .06); color: var(--fill-primary); }
    @media (prefers-color-scheme: dark) { .zest-seg > button:is([aria-pressed="true"], [aria-selected="true"]) { background-color: var(--fill-quarternary); } }

    :is(.zest-btn, .zest-link, .zest-field, .zest-select, .zest-seg > button):focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 0; }
    .zest-field:focus-visible { outline-offset: -1px; }
    .zest-visually-hidden { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

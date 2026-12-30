/** Works on Zotero's own colours in a pane and on the dialog tokens in a page. */
export const AI_CSS = `
    .zest-ai { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; min-width: 0; }
    .zest-ai p { margin: 0; }
    .zest-ai-btn { appearance: none; display: inline-flex; align-items: center; gap: 4px; min-height: 22px; margin: 0; padding: 1px 6px; border: 0; border-radius: var(--zest-control-radius, 5px); background-color: transparent; box-shadow: none; color: var(--fill-secondary); font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .923); line-height: 1.4; }
    .zest-ai-btn:hover:not(:disabled) { background-color: var(--fill-quinary); color: var(--fill-primary); }
    .zest-ai-btn:disabled { opacity: .5; }
    .zest-ai :is(button, summary, textarea):focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 0; }
    .zest-ai-primary:not(:disabled) { padding-inline: 10px; background-color: var(--zest-accent); color: var(--zest-on-accent); font-weight: 600; }
    .zest-ai-primary:hover:not(:disabled) { background-color: color-mix(in srgb, var(--zest-accent) 88%, #000); color: var(--zest-on-accent); }
    .zest-ai-confirm { width: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 7px 9px; border-radius: 6px; background-color: var(--fill-quinary); }
    .zest-ai-lead { font-weight: 600; }
    .zest-ai-note, .zest-ai-status, .zest-ai-tag { color: var(--fill-secondary); font-size: .92em; }
    .zest-ai-status:empty { display: none; }
    .zest-ai-preview { width: 100%; }
    .zest-ai-preview pre { max-height: 220px; overflow: auto; margin: 4px 0 0; padding: 6px 8px; border-radius: 5px; background-color: var(--material-background); font-size: .85em; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
    .zest-ai-reply { width: 100%; box-sizing: border-box; margin: 0; resize: vertical; padding: 4px 7px; border: 1px solid var(--fill-quarternary); border-radius: 5px; background-color: var(--material-background); color: inherit; font: inherit; }
    .zest-ai-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 4px; width: 100%; }
    .zest-ai-result { width: 100%; display: flex; flex-direction: column; gap: 5px; }
    .zest-ai-result ol, .zest-ai-result ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 7px; }
    .zest-ai-quote { overflow-wrap: anywhere; user-select: text; line-height: 1.5; }
    .zest-ai-link { appearance: none; margin: 0; padding: 0; border: 0; background: none; font: inherit; color: var(--zest-accent-strong, var(--zest-accent)); text-align: start; }
    .zest-ai-sources { display: flex; flex-wrap: wrap; gap: 2px 8px; }
    .zest-ai-link:hover { text-decoration: underline; }
`;

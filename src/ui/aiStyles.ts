/** Works on Zotero's own colours in a pane and on the dialog tokens in a page. */
export const AI_CSS = `
    .zest-ai { --zest-ai-line: var(--zest-line, var(--fill-quinary)); --zest-ai-muted: var(--zest-muted, var(--fill-secondary)); --zest-ai-fill: var(--zest-fill, var(--fill-quinary)); display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0; }
    .zest-ai p { margin: 0; }
    .zest-ai-btn { appearance: none; margin: 0; padding: 3px 10px; border: 1px solid var(--zest-ai-line); border-radius: 6px; background: transparent; color: inherit; font: inherit; }
    .zest-ai-btn:hover:not(:disabled) { background: var(--zest-ai-fill); }
    .zest-ai-btn:disabled { opacity: .5; }
    .zest-ai-btn:focus-visible { outline: 2px solid AccentColor; outline-offset: 1px; }
    .zest-ai-primary:not(:disabled) { background: var(--zest-accent); border-color: transparent; color: var(--zest-on-accent); }
    .zest-ai-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--zest-accent) 88%, #000); }
    .zest-ai-confirm { width: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 12px; border: 1px solid var(--zest-ai-line); border-radius: 8px; }
    .zest-ai-lead { font-weight: 600; }
    .zest-ai-note, .zest-ai-status, .zest-ai-tag { color: var(--zest-ai-muted); font-size: .92em; }
    .zest-ai-status:empty { display: none; }
    .zest-ai-preview { width: 100%; }
    .zest-ai-preview pre { max-height: 220px; overflow: auto; margin: 6px 0 0; padding: 8px; border-radius: 6px; background: var(--zest-ai-fill); font-size: .85em; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
    .zest-ai-reply { width: 100%; box-sizing: border-box; resize: vertical; padding: 6px 8px; border: 1px solid var(--zest-ai-line); border-radius: 6px; background: transparent; color: inherit; font: inherit; }
    .zest-ai-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; width: 100%; }
    .zest-ai-result { width: 100%; display: flex; flex-direction: column; gap: 8px; }
    .zest-ai-result ol, .zest-ai-result ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
    .zest-ai-quote { overflow-wrap: anywhere; user-select: text; line-height: 1.5; }
    .zest-ai-link { appearance: none; margin: 0; padding: 0; border: 0; background: none; font: inherit; color: var(--zest-accent-strong, var(--zest-accent)); text-align: start; }
    .zest-ai-sources { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 3px; }
    .zest-ai-link:hover { text-decoration: underline; }
`;

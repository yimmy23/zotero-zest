/** Works on Zotero's own colours in a pane and on the dialog tokens in a page. */
export const AI_CSS = `
    .zest-ai { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; min-width: 0; }
    .zest-ai[hidden], .zest-ai-status:empty { display: none; }
    .zest-ai p { margin: 0; }
    .zest-ai-run { margin-inline-start: -7px; }
    .zest-ai-confirm, .zest-ai-result { box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: 5px; width: 100%; }
    .zest-ai-confirm { padding: 8px 10px; border-radius: 6px; background-color: var(--fill-quinary); }
    .zest-ai-lead { font-weight: 600; }
    .zest-ai-note, .zest-ai-status, .zest-ai-tag { color: var(--fill-secondary); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .zest-ai-preview, .zest-ai-reply { width: 100%; }
    .zest-ai-preview pre { max-height: 220px; margin: 4px 0 0; overflow: auto; font-size: .85em; white-space: pre-wrap; overflow-wrap: anywhere; -moz-user-select: text; user-select: text; }
    .zest-ai-reply { resize: vertical; }
    .zest-ai-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; width: 100%; }
    .zest-ai-result :is(ol, ul) { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
    .zest-ai-quote { overflow-wrap: anywhere; }
    .zest-ai-sources { display: flex; flex-wrap: wrap; gap: 2px 10px; }
`;

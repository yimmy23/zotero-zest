/** Works on Zotero's own colours in a pane and on the dialog tokens in a page. */
export const AI_CSS = `
    .zest-ai { min-width: 0; outline: none; }
    .zest-ai[hidden] { display: none; }
    .zest-ai p { margin: 0; }
    .zest-ai-run { margin-inline-start: -7px; }
    .zest-ai-drawn, .zest-ai-result { box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: 5px; width: 100%; min-width: 0; }
    .zest-ai-note, .zest-ai-status, .zest-ai-tag { color: var(--zest-note); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .zest-ai-result :is(ol, ul) { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
    .zest-ai-quote { overflow-wrap: anywhere; }
    .zest-ai-sources { display: flex; flex-wrap: wrap; gap: 2px 10px; }

    /* the line: who gets what, how far it is, how it ended */
    .zest-ai-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; box-sizing: border-box; width: 100%; min-height: 32px; padding: 4px 6px 4px 10px; border-radius: 7px;
      background-color: var(--fill-quinary); color: var(--fill-primary); font-size: calc(var(--zotero-font-size, 13px) * .962); line-height: 1.4; }
    .zest-ai-bar > .zest-icon { color: var(--zest-note); }
    .zest-ai-words { flex: 1 1 8em; min-width: 0; overflow-wrap: anywhere; }
    .zest-ai-bar:not(.zest-ai-bar-confirm) > .zest-ai-words { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; }
    .zest-ai-bar-confirm > .zest-ai-words { flex-basis: min(15em, 100% - 24px); }
    .zest-ai-text { font-variant-numeric: tabular-nums; }
    .zest-ai-bar-error, .zest-ai-bar-error > .zest-icon, .zest-ai-wrong { color: var(--zest-error); }
    .zest-ai-actions { display: flex; align-items: center; gap: 2px; margin-inline-start: auto; }
    /* gray also where words that do something are blue */
    .zest-ai-bar .zest-ai-actions > .zest-btn:not(.zest-btn-primary, .zest-btn-fill, :hover) { color: var(--zest-note) !important; }
    .zest-ai-trouble, .zest-ai-preview { flex: 1 0 100%; min-width: 0; }
    .zest-ai-preview pre { box-sizing: border-box; max-height: 220px; margin: 4px 0 2px; overflow: auto; font-size: .9em; white-space: pre-wrap; overflow-wrap: anywhere; -moz-user-select: text; user-select: text; }

    .zest-ai-model { appearance: none; display: inline-flex; align-items: center; gap: 4px; max-width: 100%; margin: 0 0 0 -6px; padding: 1px 5px 1px 6px; border: 0; border-radius: 7px; background-color: transparent; box-shadow: none; color: var(--fill-primary); font: inherit; cursor: default; }
    .zest-ai-model > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-ai-model > strong { flex: none; font-weight: 600; }
    .zest-ai-model > .zest-icon { opacity: .6; transform: rotate(90deg); }
    .zest-ai-model:is(:hover, [aria-expanded="true"]) { background-color: var(--fill-quarternary); }
    .zest-ai-menu { position: fixed; inset: auto; box-sizing: border-box; min-width: 15em; max-width: min(24em, 100vw - 12px); margin: 0; padding: 5px; border: 0; border-radius: 12px; overflow: auto;
      background-color: color-mix(in srgb, var(--material-background) 96%, var(--fill-primary)); box-shadow: 0 8px 28px rgb(0 0 0 / .2), 0 0 0 .5px var(--fill-tertiary); color: var(--fill-primary); font-size: calc(var(--zotero-font-size, 13px) * .962); line-height: 1.5; }
    .zest-ai-menu p { display: flex; justify-content: space-between; gap: 12px; padding: 5px 8px 1px; color: var(--zest-note); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .zest-ai-menu > div + div:last-child { margin-top: 5px; padding-top: 5px; border-top: 1px solid var(--fill-quarternary); }
    .zest-ai-choice { appearance: none; display: flex; align-items: center; gap: 6px; width: 100%; margin: 0; padding: 3px 8px; border: 0; border-radius: 7px; background-color: transparent; box-shadow: none; color: inherit; font: inherit; text-align: start; cursor: default; }
    .zest-ai-choice > .zest-icon { visibility: hidden; }
    .zest-ai-choice[aria-checked="true"] { font-weight: 600; }
    .zest-ai-choice[aria-checked="true"] > .zest-icon { visibility: visible; }
    .zest-ai-choice > span { min-width: 0; overflow-wrap: anywhere; }
    .zest-ai-choice > .zest-ai-note { flex: none; margin-inline-start: auto; font-weight: 400; }
    .zest-ai-choice:is(:hover, :focus) { outline: none; background-color: var(--fill-quarternary); }
    :is(.zest-ai-model, .zest-ai-preview pre):focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 0; }
    .zest-ai-bar:focus { outline: none; }
`;

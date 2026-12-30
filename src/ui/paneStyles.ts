/**
 * The three item-pane sections. The workbench shows the same sections beside
 * its lists, so only variables that exist in both documents are used here
 * (dialogTheme.ts defines Zotero's names for the workbench).
 *
 * One rhythm throughout: 22–25px controls, label–value lines with a 5em label
 * column, a hairline between groups, and no boxes inside the section.
 */
export const PANE_CSS = `
    .zest-info, .zest-annot-cards { --zest-small: calc(var(--zotero-font-size, 13px) * .9);
      display: flex; flex-direction: column; min-width: 0; padding: 2px 8px 10px; line-height: 1.45; }
    .zest-info { gap: 8px; }
    :is(.zest-info, .zest-annot-cards) :is(button, summary) { border-radius: var(--zest-control-radius); }
    /* Zotero keeps the body laid out while a section closes. */
    collapsible-section:not([open]) > [data-type="body"].zest-info,
    collapsible-section:not([open]) > [data-type="body"].zest-annot-cards { padding-block: 0; }
    .zest-info .zest-info-copyable, .zest-info button.zest-info-author,
    .zest-annot-text, .zest-annot-comment { -moz-user-select: text; user-select: text; }
    .zest-info .zest-info-copyable:not(button) { cursor: text; }

    /* groups */
    .zest-info-card { min-width: 0; }
    .zest-info-card + .zest-info-card { border-top: 1px solid var(--fill-quinary); padding-top: 8px; }
    .zest-info-workspace { display: flex; flex-direction: column; gap: 3px; }
    .zest-info-bibliography { display: flex; flex-direction: column; gap: 4px; }

    /* label and value */
    .zest-info-row { display: grid; grid-template-columns: 5em minmax(0, 1fr); align-items: start; gap: 0 6px; min-width: 0; }
    .zest-info-key { min-width: 0; padding-top: 3px; color: var(--fill-secondary); font-size: var(--zest-small); line-height: 1.45; overflow-wrap: anywhere; }
    .zest-info-value { min-width: 0; padding-top: 2px; overflow-wrap: anywhere; }
    .zest-info-feedback { display: block; color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-feedback:empty { display: none; }
    .zest-info-line-feedback { grid-column: 2; padding-inline-start: 5px; }

    /* one button, one text field */
    .zest-info-btn, .zest-annotation-action, .zest-affiliations-fetch, .zest-abstract-fetch, .zest-info-text-toggle {
      appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 22px; min-width: 22px;
      margin: 0; padding: 1px 6px; border: 0; background-color: transparent; color: var(--fill-secondary); box-shadow: none;
      font: inherit; font-size: var(--zest-small); line-height: 1.4; cursor: default;
    }
    .zest-info :is(.zest-info-btn, .zest-affiliations-fetch, .zest-abstract-fetch, .zest-info-text-toggle):not(:disabled):hover,
    .zest-annot-cards :is(.zest-annotation-action, .zest-info-text-toggle):not(:disabled):hover { background-color: var(--fill-quinary); color: var(--fill-primary); }
    .zest-info :is(button, textarea):disabled, .zest-annot-cards button:disabled { opacity: .5; cursor: default; }
    .zest-info .zest-info-primary, .zest-info .zest-info-notes-use[aria-pressed=true] { background-color: var(--zest-accent); color: var(--zest-on-accent); }
    .zest-info .zest-info-primary { padding-inline: 10px; font-weight: 600; }
    .zest-info :is(.zest-info-primary, .zest-info-notes-use[aria-pressed=true]):not(:disabled):hover { background-color: color-mix(in srgb, var(--zest-accent) 88%, #000); color: var(--zest-on-accent); }
    .zest-info :is(button, textarea, summary):focus-visible, .zest-info:focus-visible, .zest-annot-cards button:focus-visible {
      outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: 0; }
    /* reads as text until it is used; as tall as what it holds */
    .zest-info-grow { display: grid; min-width: 0; }
    .zest-info-grow::after { content: attr(data-value) " "; visibility: hidden; white-space: pre-wrap; }
    .zest-info-grow > .zest-info-input, .zest-info-grow::after { grid-area: 1 / 1; box-sizing: border-box; min-width: 0; min-height: 24px; max-height: 14em;
      margin: 0; padding: 2px 5px; border: 0; font: inherit; line-height: 1.45; overflow-wrap: anywhere; }
    .zest-info-input { width: 100%; resize: none; overflow: auto; border-radius: var(--zest-control-radius); background-color: transparent; color: var(--fill-primary); }
    .zest-info-input::placeholder { color: var(--fill-tertiary); opacity: 1; }
    .zest-info-input:not(:disabled):hover, .zest-info-notes.open .zest-info-input { background-color: var(--fill-quinary); }
    .zest-info-input:focus { background-color: var(--fill-quinary); outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: -1px; }

    /* 阅读 */
    .zest-info-state { display: flex; align-items: center; flex-wrap: wrap; gap: 0 6px; min-height: 25px; }
    .zest-info-state > .zest-info-value { padding: 0; font-variant-numeric: tabular-nums; color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-status { max-width: 100%; margin-inline-start: -6px !important; color: var(--fill-primary); text-align: start; }
    .zest-info-status .zest-status-dot { flex: none; }
    .zest-info-stars { display: inline-flex; flex: 0 0 auto; margin-inline-start: auto; white-space: nowrap; }
    .zest-info-stars.disabled { opacity: .7; }
    .zest-info-author, .zest-info-star, .zest-info-heat-seg { appearance: none; margin: 0; padding: 0; min-width: 0; border: 0; background: transparent; font: inherit; color: inherit; }
    .zest-info-star { padding: 2px 1px; color: var(--fill-quarternary); }
    .zest-info-star.on { color: var(--zest-star-color, var(--accent-yellow)); }
    .zest-info-heat { display: flex; align-items: flex-end; height: 26px; gap: 1px; margin-bottom: 2px; }
    .zest-info-heat-seg { flex: 1 1 0; height: 100%; display: flex; align-items: flex-end; }
    .zest-info .zest-info-heat-seg { border-radius: 1px; }
    .zest-info-heat-seg::before { content: ""; display: block; width: 100%; height: var(--zest-heat, 8%); border-radius: 1px 1px 0 0; background-color: var(--zest-heat-color, var(--fill-quinary)); }
    .zest-info-heat-seg:hover { background-color: var(--fill-quinary); }
    .zest-info-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin-inline-start: -6px; }
    .zest-info-tools > .zest-ai:has(.zest-ai-confirm, .zest-ai-result, .zest-ai-actions) { flex: 1 0 100%; margin-inline-start: 6px; }
    .zest-info-notes { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .zest-info-notes.open { gap: 6px; margin-top: 4px; padding-top: 7px; border-top: 1px solid var(--fill-quinary); }
    .zest-info-notes-title { font-weight: 600; }
    .zest-info-notes-hint { margin: -6px 0 0; color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-notes-field { display: flex; flex-direction: column; gap: 2px; margin: 0; }
    .zest-info-notes-label { color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-notes .zest-info-row > .zest-info-value { padding-inline-start: 5px; }
    .zest-info-notes-uses, .zest-info-notes-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; }
    .zest-info-notes-uses > .zest-info-notes-label { margin-inline-end: 4px; }
    .zest-info-notes-actions { justify-content: flex-end; }
    .zest-info-notes-actions > .zest-info-feedback { flex: 1 1 8em; }
    .zest-info-citedby { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
    .zest-info-citedby-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .zest-info-citedby .zest-info-notes-title { font-weight: inherit; color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-citedby-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
    .zest-info-citedby-text { overflow-wrap: anywhere; }
    .zest-info-citedby-source { appearance: none; margin: 0; padding: 0; border: 0; background: transparent; font: inherit; font-size: var(--zest-small); color: var(--fill-secondary); text-align: start; white-space: normal; overflow-wrap: anywhere; }
    button.zest-info-citedby-source:hover { color: var(--zest-accent-strong); text-decoration: underline; }

    /* 判断依据 */
    .zest-info-heading { display: block; }
    .zest-info-heading > .zest-info-key { display: none; }
    .zest-info-title { display: block; padding: 0; font-weight: 600; line-height: 1.4; font-size: 1.04em; }
    .zest-info-title .zest-info-original { font-weight: 400; color: var(--fill-secondary); margin-top: 2px; font-size: .94em; }
    /* nothing to cite with yet: no line for it */
    .zest-info-citation-key:has(.zest-info-placeholder) { display: none; }
    .zest-info-citation-key-controls { display: grid; grid-template-columns: minmax(0, auto) auto; justify-content: start; align-items: center; gap: 2px; padding: 0; }
    .zest-info-citation-key-value { padding: 0; font-family: monospace; font-size: var(--zest-small); }
    .zest-info-citation-key-value.zest-info-placeholder { font-family: inherit; color: var(--fill-secondary); }
    .zest-info-citation-key-message { grid-column: 1 / -1; color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-metadata { grid-template-columns: 5em minmax(0, 1fr); }
    .zest-info-metadata > .zest-info-metadata-toggle { grid-column: 2; justify-self: start; margin-inline-start: -6px; }
    .zest-info-author-entry { display: inline-flex; align-items: baseline; max-width: 100%; vertical-align: top; }
    .zest-info-author-separator { white-space: pre; }
    .zest-info-author-role { flex-shrink: 0; margin-inline-start: 3px; font-size: .8em; color: var(--fill-secondary); white-space: nowrap; }
    .zest-info-author-entry[hidden], .zest-info-institutions > li[hidden] { display: none; }
    .zest-info-author { max-width: 100%; text-align: start; white-space: normal; overflow-wrap: anywhere; }
    .zest-info-author:hover { text-decoration: underline; text-underline-offset: 3px; }
    .zest-info-authors .zest-author-self { font-weight: 600; }
    .zest-info-authors .zest-author-mark { color: var(--fill-secondary); }
    .zest-info-institutions { margin: 0; padding: 0; list-style: none; font-size: .95em; }
    .zest-info-institutions > li { margin: 0; }
    .zest-info-institutions > li + li { margin-top: 2px; }
    .zest-info-institution-roles { display: inline-flex; flex-wrap: wrap; gap: 5px; margin-inline-start: 5px; vertical-align: baseline; }
    .zest-info-institution-role { font-size: .84em; color: var(--fill-secondary); white-space: nowrap; }
    .zest-affiliations-fetch { margin-inline-start: -6px; }
    .zest-info-venue { display: flex; flex-direction: column; gap: 3px; }
    .zest-info-ranks { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; min-width: 0; }
    .zest-info-ranks > .zest-rank-badge { flex: 0 0 auto; max-width: 100%; }
    .zest-info-citation-count { font-variant-numeric: tabular-nums; font-weight: 600; margin-inline-end: 6px; }
    .zest-info-provenance { color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-info-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 0 4px; padding: 0; min-height: 24px; }
    .zest-info-controls > .zest-info-value { padding: 0; }
    .zest-info-citation-feedback { flex: 1 0 100%; }

    /* journal detail */
    .zest-info-jcr { min-width: 0; font-size: var(--zest-small); overflow-wrap: anywhere; }
    .zest-info-jcr > .zest-info-jcr-summary { display: flex; align-items: center; gap: 6px; min-height: 22px; list-style: none; color: var(--fill-secondary); }
    .zest-info-jcr > .zest-info-jcr-summary::marker { content: ""; }
    .zest-info-jcr > .zest-info-jcr-summary::after { content: ""; flex: 0 0 auto; width: .4em; height: .4em;
      border-inline-end: 1.3px solid currentColor; border-bottom: 1.3px solid currentColor; transform: rotate(-45deg); }
    .zest-info-jcr[open] > .zest-info-jcr-summary::after { transform: rotate(45deg); margin-top: -3px; }
    .zest-info-jcr-categories { list-style: none; padding: 0; margin: 0; display: grid; gap: 5px; }
    .zest-info-jcr-values { display: flex; flex-wrap: wrap; gap: 0 14px; margin: 0; }
    .zest-info-jcr-values > div { display: flex; align-items: baseline; gap: 5px; min-width: 0; }
    .zest-info-jcr-label { margin: 0; color: var(--fill-secondary); }
    .zest-info-jcr-number { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
    .zest-info-jcr-total { color: var(--fill-secondary); font-weight: 400; }

    /* abstract */
    .zest-info-abstract > summary { color: var(--fill-secondary); font-size: var(--zest-small); min-height: 22px; line-height: 22px; }
    .zest-info-abstract-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin-inline-start: -6px; }
    .zest-info-abstract-source { margin-inline: 6px 2px; color: var(--fill-secondary); font-size: var(--zest-small); overflow-wrap: anywhere; }
    .zest-info-abstract-text { max-width: 72ch; margin-top: 3px; white-space: normal; line-height: 1.6; overflow-wrap: anywhere; }
    .zest-info-abstract-text p { margin: 0 0 .5em; }
    .zest-info-abstract-text p:last-child { margin-bottom: 0; }
    .zest-info-abstract-text p > span { white-space: pre-wrap; }
    .zest-info-abstract-text ul, .zest-info-abstract-text ol { margin: 0 0 .5em; padding-inline-start: 1.7em; }
    .zest-info-abstract-text li { margin-block: .15em; white-space: pre-wrap; }
    .zest-info-abstract-text strong { font-weight: 600; }
    .zest-info-abstract-text code { font-size: .95em; }
    .zest-info-abstract-preview { max-height: 14em; overflow: hidden; mask-image: linear-gradient(to bottom, black calc(100% - 2em), transparent); }
    .zest-info-abstract-expand { margin-inline-start: -6px; }
    .zest-info-abstract-heading { display: inline; margin-inline-end: .4em; font-weight: 600; }

    /* links out */
    .zest-info-open { display: block; }
    .zest-info-open > .zest-info-key { display: none; }
    .zest-info-links { display: flex; flex-wrap: wrap; gap: 0 9px; min-width: 0; }
    .zest-info-link { appearance: none; min-height: 22px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--zest-accent-strong); font: inherit; font-size: var(--zest-small); white-space: nowrap; }
    .zest-info-link:hover { text-decoration: underline; text-underline-offset: 3px; }

    /* 标注: the passage on its own colour, its page and actions on one line */
    .zest-annot-cards { gap: 0; }
    .zest-annot-filters { display: flex; flex-wrap: wrap; gap: 3px; margin-bottom: 3px; }
    .zest-annot-chip, .zest-annot-tag { padding: 0 5px; border-radius: 4px; background-color: var(--fill-quinary); color: var(--fill-secondary); font-size: calc(var(--zotero-font-size, 13px) * .846); }
    .zest-annot-card { padding: 4px 0 5px; min-width: 0; cursor: default; }
    .zest-annot-card + .zest-annot-card { border-top: 1px solid var(--fill-quinary); }
    .zest-annot-head { display: flex; align-items: center; gap: 0; min-height: 22px; margin-inline-end: -4px; }
    .zest-annot-where { flex: 1 1 auto; min-width: 0; color: var(--fill-secondary); font-size: var(--zest-small); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .zest-annot-where::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-inline-end: 6px; border-radius: 2px; background-color: var(--zest-annotation-color, var(--fill-tertiary)); }
    .zest-annot-actions { display: flex; align-items: center; flex: none; }
    .zest-annot-actions .zest-annotation-action { padding: 1px 4px; }
    .zest-annot-actions .zest-annotation-action > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .zest-annot-action-status { color: var(--fill-secondary); font-size: var(--zest-small); }
    .zest-annot-action-status:empty { display: none; }
    .zest-annot-text { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
    .zest-annot-text > span { padding: 1px 2px; margin-inline-start: -2px; border-radius: 2px; box-decoration-break: clone;
      background-color: color-mix(in srgb, var(--zest-annotation-color, transparent) 24%, transparent); }
    @media (prefers-color-scheme: dark) {
      .zest-annot-text > span { background-color: color-mix(in srgb, var(--zest-annotation-color, transparent) 32%, transparent); }
    }
    .zest-annot-clamped :is(.zest-annot-text, .zest-annot-comment) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; overflow: hidden; }
    .zest-annot-comment { margin-top: 2px; color: var(--fill-secondary); white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--zest-small); }
    .zest-annot-tags { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; }
    .zest-annot-expand { margin-inline-start: -6px; }
    .zest-annot-empty { color: var(--fill-secondary); padding: 4px 0; font-size: var(--zest-small); }
`;

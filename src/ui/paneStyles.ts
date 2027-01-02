/**
 * The three item-pane sections. The workbench shows the same sections beside
 * its lists, so only variables that exist in both documents are used here
 * (dialogTheme.ts defines Zotero's names for the workbench).
 *
 * One rhythm throughout: labels and values share one grid, a line is 23px, and
 * nothing inside a section has a box or a rule of its own. Buttons that belong
 * to one passage show when the pointer or the keyboard is on it.
 */
export const PANE_CSS = `
    .zest-info { --zest-text: var(--zotero-font-size, 13px); --zest-small: calc(var(--zest-text) * .923); --zest-gap: 5px; --zest-pad: 2px; --zest-tall: 24px;
      display: grid; grid-template-columns: minmax(4.3em, max-content) minmax(0, 1fr); gap: var(--zest-gap) 8px; min-width: 0; padding: 2px 8px 10px; line-height: 1.45; font-variant-numeric: tabular-nums; }
    /* Zotero's own choice under View > Density */
    :root[zoteroUIDensity="compact"] .zest-info { --zest-gap: 3px; --zest-pad: 1px; --zest-tall: 22px; }
    .zest-info > * { grid-column: 1 / -1; min-width: 0; }
    /* Zotero keeps the body laid out while a section closes. */
    collapsible-section:not([open]) > [data-type="body"].zest-info { padding-block: 0; }
    .zest-info [hidden] { display: none; }
    .zest-info :is(.zest-info-copyable, .zest-info-author, .zest-ai-quote) { -moz-user-select: text; user-select: text; }
    .zest-info .zest-info-copyable:not(button) { cursor: text; }
    .zest-info button { cursor: default; }
    .zest-info :is(button, textarea, summary):focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 0; border-radius: 3px; }
    .zest-info .zest-btn:focus-visible { border-radius: var(--zest-control-radius); }

    /* label and value */
    .zest-info-row { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; align-items: start; min-width: 0; }
    /* only labels in the first column: it is as wide as what stands in it */
    .zest-info-row > * + * { grid-column: 2; }
    .zest-info-key { padding-block: var(--zest-pad); color: var(--zest-note); font-size: var(--zest-small); line-height: calc(var(--zest-text) * 1.45); }
    .zest-info-value { min-width: 0; padding-block: var(--zest-pad); overflow-wrap: anywhere; }
    .zest-info-row > .zest-badge { justify-self: start; align-self: center; }
    .zest-info-feedback { color: var(--zest-note); font-size: var(--zest-small); }
    .zest-info-feedback:empty { display: none; }
    .zest-info-line-feedback { grid-column: 2; }
    :is(.zest-info-line-feedback, .zest-info-rating-feedback), .zest-info-line-feedback > .zest-link { color: var(--zest-error); }
    .zest-info-line-feedback > .zest-link { text-decoration: underline; text-underline-offset: 2px; }

    /* 阅读 */
    .zest-info-heat { display: flex; flex-wrap: wrap; margin: 2px -1.5px; }
    .zest-info .zest-info-heat-seg { appearance: none; flex: 0 0 auto; width: 15px; height: 15px; margin: 0; padding: 1.5px; border: 0; border-radius: 4px; background-color: transparent; }
    .zest-info-heat-seg::before { content: ""; display: block; height: 100%; border-radius: 2.5px; background-color: var(--fill-quarternary); }
    .zest-info-heat-seg.zest-heat-read::before { background-color: var(--zest-mark, var(--zest-accent)); }
    .zest-info-heat-seg.zest-level-1::before { opacity: .3; }
    .zest-info-heat-seg.zest-level-2::before { opacity: .5; }
    .zest-info-heat-seg.zest-level-3::before { opacity: .75; }
    .zest-info-heat-seg:hover { background-color: var(--fill-quarternary); }
    .zest-info-heat-seg.zest-heat-last { box-shadow: inset 0 0 0 1px var(--fill-primary); }
    .zest-info-state { display: flex; align-items: center; gap: 0 6px; min-height: var(--zest-tall); }
    .zest-info-state > .zest-info-value { flex: 0 1 auto; padding: 0; overflow: hidden; color: var(--zest-note); font-size: var(--zest-small); text-overflow: ellipsis; white-space: nowrap; }
    .zest-info-status { gap: 6px; margin-inline-start: -7px; color: var(--fill-primary); font-size: var(--zest-text); }
    .zest-info-status.zest-status-auto-text { color: var(--zest-note); }
    .zest-info-stars { display: inline-flex; flex: 0 0 auto; margin-inline-start: auto; }
    .zest-info-stars.disabled { opacity: .6; }
    .zest-info-star { appearance: none; margin: 0; padding: 3px 1px; border: 0; background-color: transparent; color: var(--fill-quarternary); font: inherit; line-height: 1.2; }
    .zest-info-star.on, .zest-info-stars:not(.disabled):hover .zest-info-star:is(:hover, :has(~ .zest-info-star:hover)) { color: var(--zest-mark, var(--zest-gold)); }
    .zest-info-stars:not(.disabled):hover .zest-info-star:hover ~ .zest-info-star { color: var(--fill-quarternary); }

    /* what is written here reads as text until it is used, and is as tall as it needs */
    .zest-info-kept, .zest-info-notes { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
    .zest-info-kept, .zest-info-notes:not(.open) { row-gap: 0; }
    .zest-info-grow { display: grid; min-width: 0; margin-inline: -6px 0; }
    .zest-info-grow::after { content: attr(data-value) " "; visibility: hidden; white-space: pre-wrap; }
    .zest-info-grow > .zest-info-input, .zest-info-grow::after { grid-area: 1 / 1; box-sizing: border-box; min-width: 0; max-height: 14em; margin: 0; padding: var(--zest-pad) 6px; border: 0; font: inherit; line-height: 1.45; overflow-wrap: anywhere; }
    .zest-info-input { appearance: none; width: 100%; resize: none; overflow: auto; background-color: transparent; color: var(--fill-primary); }
    .zest-info .zest-info-input { border-radius: var(--zest-control-radius); }
    .zest-info-input::placeholder { color: var(--zest-note); opacity: 1; }
    .zest-info-input:not(:disabled):is(:hover, :focus), .open .zest-info-input { background-color: var(--fill-quinary); }
    /* the form of 研读札记: fields to write in, so with air around them */
    .zest-info-notes.open { row-gap: 6px; margin-block: 3px 1px; }
    .open > .zest-info-row > .zest-info-grow { min-height: calc(var(--zest-text) * 2.9 + 8px); }
    .open .zest-info-grow > .zest-info-input, .open .zest-info-grow::after { padding-block: 4px; }
    .open > .zest-info-row > .zest-info-key { padding-block: 4px; }
    .zest-info-notes-hint { grid-column: 2; margin: 0; color: var(--zest-note); font-size: var(--zest-small); }
    .zest-info-notes-uses { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 23px; }
    .zest-info-notes > .zest-ai { grid-column: 2; }
    .zest-info-notes-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; }

    /* 标注: the page in the colour of the mark, the passage, the comment */
    .zest-annot-cards { row-gap: 0; }
    .zest-annot-filters { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
    .zest-annot-card { position: relative; padding: calc(var(--zest-pad) + 2px) 0; line-height: 1.55; overflow-wrap: anywhere; }
    .zest-annot-card:is(:hover, :focus-within) { margin-inline: -6px; padding-inline: 6px; border-radius: 5px; background-color: var(--fill-quinary); }
    .zest-annot-text, .zest-annot-comment { white-space: pre-wrap; }
    .zest-annot-silent { color: var(--zest-note); }
    .zest-annot-comment { margin-top: 1px; color: var(--zest-note); font-size: calc(var(--zest-text) * .962); }
    .zest-annot-clamped :is(.zest-annot-text, .zest-annot-comment) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; overflow: hidden; }
    .zest-annot-clamped > .zest-annot-comment:has(> .zest-annot-expand) { display: block; }
    .zest-annot-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-block: 3px 2px; }
    .zest-annot-page, .zest-annot-expand { appearance: none; margin: 0; padding: 0; border: 0; background-color: transparent; color: var(--zest-note); font: inherit; font-size: var(--zest-small); white-space: nowrap; }
    :is(.zest-annot-page, .zest-annot-expand):hover { color: var(--zest-accent-strong); text-decoration: underline; text-underline-offset: 2px; }
    .zest-annot-comment > .zest-annot-expand { margin-inline-start: 6px; }
    /* where a passage is from, in the colour of its mark */
    .zest-annot-source, .zest-annot-source:hover { color: var(--zest-ink, var(--fill-primary)); font-size: .962em; font-weight: 600; }
    .zest-annot-source { margin-inline-end: .3em; }
    /* over the end of the first line, on the ground the card has at that moment */
    .zest-annot-actions { position: absolute; inset-block-start: 3px; inset-inline-end: 3px; display: flex; align-items: center; border-radius: 5px; opacity: 0; pointer-events: none;
      background: linear-gradient(var(--fill-quinary), var(--fill-quinary)), var(--material-sidepane, var(--material-background)); }
    .zest-annot-card:is(:hover, :focus-within) .zest-annot-actions { opacity: 1; pointer-events: auto; }
    .zest-annot-actions .zest-btn { min-width: 22px; min-height: 22px; padding: 0 3px; }
    .zest-annot-pick[aria-pressed="true"] { color: var(--zest-accent-strong); }
    .zest-annot-action-status { padding-inline: 5px 2px; color: var(--zest-note); font-size: var(--zest-small); }
    .zest-annot-action-status:empty { display: none; }
    .zest-annot-rest { justify-self: start; grid-column: 1 / -1; margin-inline-start: 3px; }
    .zest-annot-empty { padding-block: 2px; color: var(--zest-note); }

    /* 判断依据 */
    /* a word that does something looks like one, as on the card of Refs */
    .zest-info .zest-btn:enabled:not(.zest-btn-fill):not(.zest-btn-primary):not(:has(> .zest-icon)) { color: var(--zest-accent-strong); }
    .zest-info-title { margin: 0; font-size: calc(var(--zest-text) * 1.077); font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; text-wrap: balance; }
    .zest-info-original { margin-top: -3px; color: var(--zest-note); font-size: calc(var(--zest-text) * .962); overflow-wrap: anywhere; }
    .zest-info-venue { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--zest-note); }
    .zest-info-ranks { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
    .zest-info-venue-name { min-width: 0; overflow-wrap: anywhere; }
    .zest-info-figures { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 14px; }
    .zest-info-figure { color: var(--zest-note); font-size: var(--zest-small); white-space: nowrap; }
    .zest-info-figure > b { margin-inline-end: 4px; color: var(--fill-primary); font-size: calc(var(--zest-text) * 1.154); font-weight: 650; }
    .zest-info-figure > .zest-info-none { color: var(--fill-tertiary); font-weight: 400; }
    .zest-info-missing { color: var(--zest-note); }
    .zest-info-missing > .zest-link { margin-inline-start: 6px; }

    .zest-info-metadata > .zest-info-metadata-toggle { justify-self: start; }
    .zest-info-metadata-toggle, .zest-affiliations-fetch { font-size: var(--zest-small); }
    .zest-info-authors .zest-info-metadata-toggle { white-space: nowrap; }
    .zest-info-author-entry { display: inline-flex; align-items: baseline; max-width: 100%; vertical-align: top; }
    .zest-info-author-separator { white-space: pre; }
    .zest-info-author { appearance: none; max-width: 100%; margin: 0; padding: 0; border: 0; background-color: transparent; color: inherit; font: inherit; text-align: start; overflow-wrap: anywhere; }
    .zest-info-author:hover { text-decoration: underline; text-underline-offset: 2px; }
    .zest-info-author-role { margin-inline-start: 4px; }
    .zest-info-author-role, .zest-info-institution-role { flex-shrink: 0; color: var(--zest-note); font-size: calc(var(--zest-text) * .885); white-space: nowrap; }
    .zest-info-authors .zest-author-self { font-weight: 600; }
    .zest-info-authors .zest-author-mark { color: var(--zest-note); }
    .zest-info-institutions { margin: 0; padding: 0; list-style: none; }
    .zest-affiliations-fetch:disabled { color: var(--zest-note); text-decoration: none; }
    .zest-info-citation-key-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 0 2px; padding: 0; }
    .zest-info-citation-key-value { font-family: ui-monospace, monospace; font-size: var(--zest-small); }
    .zest-info-citation-key-message { color: var(--zest-note); font-size: var(--zest-small); }

    /* what unfolds */
    .zest-info summary { display: flex; align-items: center; gap: 5px; width: fit-content; min-height: var(--zest-tall); list-style: none; color: var(--zest-note); font-size: var(--zest-small); }
    .zest-info summary:hover { color: var(--fill-primary); }
    .zest-info summary::after { content: ""; box-sizing: border-box; width: .42em; height: .42em; margin-inline-start: 1px; border: solid currentColor; border-width: 0 1.2px 1.2px 0; transform: rotate(-45deg); }
    .zest-info :is(details[open] > summary)::after { transform: translateY(-20%) rotate(45deg); }
    .zest-info-jcr-categories { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 1px 14px; margin: 0; padding: 0; list-style: none; font-size: var(--zest-small); }
    .zest-info-jcr-category, .zest-info-jcr-values { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; align-items: end; margin: 0; }
    .zest-info-jcr-values { grid-column: 2 / -1; }
    .zest-info-jcr-values > div { text-align: end; }
    .zest-info-jcr-label { color: var(--zest-note); }
    /* one heading above the numbers, not one for every subject */
    .zest-info-jcr-category + .zest-info-jcr-category .zest-info-jcr-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .zest-info-jcr-number { margin: 0; }
    .zest-info-jcr-total { color: var(--zest-note); }
    .zest-info-abstract { position: relative; }
    .zest-info-abstract-label { display: flex; align-items: center; min-height: var(--zest-tall); color: var(--zest-note); font-size: var(--zest-small); }
    .zest-info-abstract-actions { position: absolute; inset-block-start: 0; inset-inline-end: -7px; display: flex; align-items: center; max-width: calc(100% - 5em); }
    .zest-info-abstract-source { min-width: 0; padding-inline-end: 4px; overflow: hidden; color: var(--zest-note); font-size: var(--zest-small); text-overflow: ellipsis; white-space: nowrap; }
    .zest-info-abstract-progress { display: flex; flex-wrap: wrap; align-items: center; column-gap: 11px; font-variant-numeric: tabular-nums; }
    .zest-info-abstract-progress > .zest-btn { margin-inline-start: -7px; }
    .zest-info-abstract-progress > [hidden] { display: none; }
    .zest-info-abstract-text { max-width: 72ch; margin-top: 2px; line-height: 1.6; overflow-wrap: anywhere; }
    .zest-info-abstract-text :is(p, ul, ol) { margin: 0 0 .5em; }
    .zest-info-abstract-text > :last-child { margin-bottom: 0; }
    .zest-info-abstract-text :is(p > span, li) { white-space: pre-wrap; }
    .zest-info-abstract-text :is(ul, ol) { padding-inline-start: 1.7em; }
    .zest-info-abstract-text strong, .zest-info-abstract-heading { font-weight: 600; }
    .zest-info-abstract-heading { margin-inline-end: .4em; }
    .zest-info-abstract-preview { max-height: 14em; overflow: hidden; mask-image: linear-gradient(to bottom, #000 calc(100% - 2em), transparent); }
    .zest-info-abstract-expand { margin-inline-start: -7px; }
    .zest-info-links { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: calc(var(--zest-text) * .962); }
    .zest-info-citedby { display: flex; flex-direction: column; gap: 4px; }
    .zest-info-citedby-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: var(--zest-tall); margin-inline-end: -7px; }
    .zest-info-notes-title { color: var(--zest-note); font-size: var(--zest-small); }
    .zest-info-citedby-list { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; overflow-wrap: anywhere; }
    .zest-info-citedby-source { appearance: none; margin: 0; padding: 0; border: 0; background-color: transparent; color: var(--zest-note); font: inherit; font-size: var(--zest-small); text-align: start; }
    button.zest-info-citedby-source:hover { color: var(--zest-accent-strong); text-decoration: underline; text-underline-offset: 2px; }
    .zest-info-citedby > .zest-btn { align-self: start; margin-inline-start: -7px; }

    /* the same sections in the workbench, under a header like Zotero's */
    .zest-pane-head { display: flex; align-items: center; gap: 2px; min-height: 24px; padding-inline: 8px 3px; }
    .zest-pane-head:empty { display: none; }
    .zest-pane-head > .zest-icon { margin-inline-end: 4px; color: var(--zest-mark); }
    .zest-pane-head > h2 { margin: 0; font-size: 1em; font-weight: 600; }
    .zest-pane-count { flex: 1; min-width: 0; padding-inline-start: 5px; overflow: hidden; color: var(--zest-note); font-size: calc(var(--zotero-font-size, 13px) * .923); text-overflow: ellipsis; white-space: nowrap; }
`;

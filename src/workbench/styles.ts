import { AI_CSS } from "../ui/aiStyles";
import { dialogThemeCSS } from "../ui/dialogTheme";
import { PANE_CSS } from "../ui/paneStyles";

/** The window around the pages: the sidebar, on Zotero's own chrome grey. */
export function workbenchCSS(): string {
  return `${dialogThemeCSS()}
    html, body { height: 100%; overflow: hidden; }
    /* as wide as the names of the pages; long names of collections are cut */
    .zest-workbench { display: grid; grid-template-columns: minmax(13rem, max-content) minmax(0, 1fr); height: 100%; }
    .zest-wb-side { display: flex; flex-direction: column; min-height: 0; padding: 7px 6px 0; border-inline-end: 1px solid var(--zest-line); background-color: var(--zest-side); -moz-user-select: none; user-select: none; }
    .zest-wb-tabs { display: grid; flex: none; }
    .zest-wb-nav { appearance: none; display: flex; align-items: center; gap: 7px; width: 100%; min-height: 26px; margin: 0; padding: 0 7px; border: 0; border-radius: 5px; background-color: transparent; color: var(--fill-primary); font: inherit; text-align: start; cursor: default; }
    .zest-wb-nav > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-wb-nav > .zest-icon { color: var(--zest-note); }
    .zest-wb-guest { width: 15px; height: 15px; -moz-context-properties: stroke; stroke: currentColor; }
    .zest-wb-nav > .zest-dot { margin-inline: 3.5px; }
    .zest-wb-nav:hover { background-color: var(--fill-quinary); }
    .zest-wb-nav:focus-visible { outline-offset: -2px; }
    .zest-wb-nav[data-scope] { padding-inline-start: calc(7px + var(--zest-level, 0) * 16px); }
    .zest-wb-nav[aria-pressed="true"] { background-color: var(--fill-quarternary); }
    .zest-wb-tab[aria-selected="true"] { background-color: var(--zest-accent-wash); color: var(--zest-accent-strong); font-weight: 600; }
    .zest-wb-tab[aria-selected="true"] > .zest-icon { color: inherit; }
    /* room for the bold name, so that nothing moves when a page is chosen */
    .zest-wb-tab > span::after { content: attr(data-name); display: block; height: 0; overflow: hidden; font-weight: 600; visibility: hidden; }
    .zest-wb-scopes { contain: inline-size; flex: 1; min-height: 0; margin-inline-end: -6px; padding: 0 6px 8px 0; overflow-y: auto; }
    .zest-wb-scopes > h2 { margin: 13px 7px 3px; color: var(--zest-note); font-size: .885rem; font-weight: 600; }

    .zest-wb-pages { position: relative; min-width: 0; }
    /* Hidden pages keep their layout, so scroll positions survive a switch. */
    .zest-wb-page { position: absolute; inset: 0; }
    .zest-wb-page[aria-hidden="true"] { visibility: hidden; }
    .zest-wb-frame { display: block; width: 100%; height: 100%; border: 0; }
    .zest-wb-message { position: absolute; inset-inline: 0; top: 0; display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 0 14px; color: var(--zest-note); }
    @media (max-width: 760px) { .zest-workbench { grid-template-columns: minmax(10rem, max-content) minmax(0, 1fr); } }
  `;
}

/** What the pages share: bar, list and the column on the right. */
export function pageCSS(): string {
  return `${dialogThemeCSS()} ${PANE_CSS} ${AI_CSS}
    :root { --zest-row: 28px; }
    :root[zoteroUIDensity="compact"] { --zest-row: 24px; }
    html, body { height: 100%; overflow: hidden; }
    .zest-page { display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 24.3rem; height: 100%; }
    .zest-page-bar { grid-column: 1 / -1; display: flex; align-items: center; gap: 2px; min-width: 0; min-height: 38px; padding: 0 8px 0 14px; border-bottom: 1px solid var(--zest-line); -moz-user-select: none; user-select: none; }
    .zest-page-bar > h1 { flex: none; margin: 0 7px 0 0; font-size: 1.077rem; font-weight: 600; white-space: nowrap; }
    .zest-page-scope { flex: 0 1 auto; min-width: 2.5em; overflow: hidden; color: var(--zest-note); text-overflow: ellipsis; white-space: nowrap; }
    .zest-page-scope:empty { display: none; }
    .zest-page-tools { display: flex; flex: none; align-items: center; gap: 2px; }
    .zest-page-tools-end { margin-inline-start: auto; }
    .zest-page-separator { flex: none; width: 1px; height: 16px; margin: 0 8px; background-color: var(--zest-line); }
    .zest-page-note { margin: 0; color: var(--zest-note); font-size: .923rem; }
    .zest-page-tools > .zest-page-note { margin-inline-end: 6px; white-space: nowrap; }
    .zest-page-tools > .zest-btn.zest-btn-offer:not(:disabled) { color: var(--zest-accent-strong); }
    .zest-page-search { position: relative; flex: none; width: 11.5rem; margin-inline-start: 4px; }
    .zest-page-search > .zest-field { width: 100%; padding-inline: 25px 22px; }
    .zest-page-search > .zest-field:placeholder-shown { padding-inline-end: 8px; }
    .zest-page-search > .zest-icon { position: absolute; inset-block-start: 5px; inset-inline-start: 7px; color: var(--fill-tertiary); pointer-events: none; }
    .zest-page-search > .zest-btn { position: absolute; inset-block-start: 2px; inset-inline-end: 2px; min-width: 20px; min-height: 20px; padding: 0 4px; }
    /* a bar that is too narrow for everything, see fitBar */
    .zest-tight-1 .zest-btn:has(> .zest-icon) { position: relative; padding-inline: 4px; }
    .zest-tight-1 .zest-btn > .zest-icon + span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .zest-tight-1 .zest-page-search { width: 8rem; }
    .zest-tight-2 .zest-page-tools > .zest-page-note, .zest-tight-3 > .zest-page-scope { display: none; }
    .zest-tight-3 .zest-page-search { width: 6.5rem; }
    .zest-page-bar.zest-tight-4 { flex-wrap: wrap; padding-block: 4px; }
    .zest-tight-4 > .zest-page-tools { flex: 0 1 auto; flex-wrap: wrap; row-gap: 3px; min-width: 0; }
    .zest-page-main { container-type: inline-size; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
    .zest-page-main > .zest-notices { padding: 5px 9px; border-bottom: 1px solid var(--zest-line); }
    .zest-page-empty { display: grid; gap: 3px; justify-items: start; margin: 0; padding: 14px; color: var(--zest-note); }
    .zest-page-empty > b { color: var(--fill-primary); font-weight: 600; }
    .zest-page-empty > .zest-btn { margin-top: 8px; }
    /* instead of a list: in the middle, a little above it */
    .zest-page-main > .zest-page-empty { justify-items: center; gap: 5px; max-width: 32rem; margin: auto; padding: 16px 24px 12vh; text-align: center; text-wrap: balance; }
    .zest-page-main > .zest-page-empty > b { font-size: 1.154rem; }
    .zest-page-main > .zest-page-empty > .zest-btn { margin-top: 9px; }
    .zest-inspector > .zest-page-empty { padding: 11px 12px; }

    /* one line of numbers above a list */
    .zest-strip { display: flex; flex: none; align-items: center; gap: 18px; min-height: 36px; padding: 0 14px; overflow: hidden; border-bottom: 1px solid var(--zest-line); color: var(--zest-note); font-size: .962rem; white-space: nowrap; }
    .zest-strip b { margin-inline: 1px; color: var(--fill-primary); font-size: 1.077rem; font-weight: 600; }
    .zest-strip-days { appearance: none; display: flex; flex: 0 1 210px; align-items: flex-end; gap: 2px; height: 26px; min-width: 60px; margin: 0; margin-inline-start: auto; padding: 3px 0; border: 0; border-radius: 3px; background-color: transparent; }
    .zest-strip-days > i { flex: 1; height: max(1px, var(--zest-bar, 0%)); min-width: 1px; border-radius: 1px; background-color: var(--zest-accent); opacity: .5; }
    .zest-strip-days > i.zest-none { background-color: var(--fill-tertiary); }
    .zest-strip-days > i:last-child, .zest-strip-days > i:hover { opacity: 1; }

    /* the list */
    .zest-table { flex: 1; min-height: 0; padding: 0 5px 8px; overflow: auto; scroll-padding-block: 27px 8px; -moz-user-select: none; user-select: none; }
    .zest-table-head, .zest-table-row { display: grid; grid-template-columns: var(--zest-columns-0); align-items: center; padding: 0 4px; }
    .zest-table-head { position: sticky; top: 0; z-index: 1; min-height: 26px; border-bottom: 1px solid var(--zest-line); background-color: var(--material-background); color: var(--zest-note); font-size: .923rem; }
    .zest-table-cell { min-width: 0; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-table-end { text-align: end; }
    .zest-table-sort { appearance: none; display: inline-flex; align-items: center; gap: 2px; max-width: 100%; margin: 0; padding: 0; border: 0; border-radius: 2px; background-color: transparent; color: inherit; font: inherit; cursor: default; }
    .zest-table-sort:hover, [aria-sort]:not([aria-sort="none"]) > .zest-table-sort { color: var(--fill-primary); }
    .zest-table-down { transform: rotate(90deg); }
    .zest-table-up { transform: rotate(-90deg); }
    .zest-table-group { appearance: none; display: flex; align-items: center; gap: 5px; min-height: 26px; margin: 6px 0 0; padding: 0 8px; border: 0; border-radius: 5px; background-color: transparent; color: var(--zest-note); font: inherit; font-size: .923rem; font-weight: 600; cursor: default; }
    .zest-table-head + .zest-table-group { margin-top: 0; }
    .zest-table-group:hover { color: var(--fill-primary); }
    .zest-table-group[aria-expanded="true"] > .zest-icon { transform: rotate(90deg); }
    .zest-table-count { color: var(--zest-note); font-weight: 400; }
    .zest-table-row { min-height: var(--zest-row); border-radius: 5px; }
    .zest-table-row:nth-child(odd) { background-color: color-mix(in srgb, var(--fill-quinary) 60%, transparent); }
    .zest-table-row[aria-selected="true"] { background-color: var(--zest-accent-wash); }
    .zest-table-row:focus-visible { outline-offset: -2px; }
    .zest-cell-quiet { color: var(--zest-note); }
    .zest-cell-status { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 18px; max-width: 100%; height: 20px; margin: 0; padding: 0; border: 0; border-radius: 4px; background-color: transparent; color: inherit; font: inherit; font-size: .923rem; }
    [aria-selected="true"] .zest-cell-status:hover { background-color: var(--fill-quarternary); }
    .zest-table-cell:has(> :is(.zest-cell-status, .zest-status-dot)) { display: flex; align-items: center; padding: 0 3px; }
    .zest-table-cell > .zest-status-dot { margin-inline: 3.5px; }
    .zest-table-cell:has(> .zest-heatmap) { display: flex; align-items: center; }
    .zest-table-end:has(> .zest-cell-status) { justify-content: flex-end; padding-inline-end: 2px; }
    .zest-table-end > .zest-cell-status { padding: 0 4px; }
    .zest-cell-add { appearance: none; display: inline-grid; place-items: center; width: 20px; height: 20px; margin: 0; margin-inline-end: -3px; padding: 0; border: 0; border-radius: 4px; background-color: transparent; color: var(--zest-accent-strong); vertical-align: middle; }
    .zest-cell-add:not(:disabled):hover { background-color: var(--fill-quarternary); }
    .zest-cell-add:disabled { opacity: .45; }
    .zest-table-row:not([aria-selected="true"]) .zest-cell-add { visibility: hidden; }
    .zest-cell-count { color: var(--zest-note); }
    .zest-cell-count > b { color: var(--fill-primary); font-weight: 600; }
    .zest-cell-bar { display: inline-block; width: 76px; height: 6px; margin-inline-end: 7px; vertical-align: 1px; }
    .zest-cell-bar::before { content: ""; display: block; width: var(--zest-bar); min-width: 2px; height: 100%; border-radius: 2px; background-color: var(--zest-accent); opacity: .55; }
    .zest-cell-stars { color: var(--fill-quarternary); font-size: .923rem; line-height: 1; }
    .zest-cell-stars > .on, [aria-selected="true"] .zest-cell-stars:hover > :is(:hover, :has(~ :hover)) { color: var(--zest-mark, var(--zest-gold)); }
    [aria-selected="true"] .zest-cell-stars:hover > :hover ~ .on { color: var(--fill-quarternary); }
    .zest-table-row:not(:hover, [aria-selected="true"]) .zest-cell-stars > :not(.on) { visibility: hidden; }

    /* the paper that is chosen */
    .zest-inspector { min-width: 0; padding-bottom: 12px; overflow-y: auto; border-inline-start: 1px solid var(--zest-line); }
    .zest-inspector-lead { display: grid; gap: 3px; padding: 11px 12px 7px; --zest-text: 1rem; }
    .zest-inspector-lead > .zest-info-original { margin: 0; }
    .zest-inspector-section { padding: 7px 4px 2px; border-top: 1px solid var(--zest-line); }
    .zest-inspector-section:first-child { border-top: 0; }
    .zest-inspector-bare { padding-top: 0; border-top: 0; }
    .zest-inspector-bare > .zest-pane-head { display: none; }
    .zest-inspector-extra > div > .zest-info-figures { padding: 0 12px 10px; --zest-text: 1rem; --zest-small: .923rem; }
    .zest-block { padding: 10px 12px 11px; }
    .zest-info-figures + .zest-block, .zest-block + .zest-block { border-top: 1px solid var(--zest-line); }
    .zest-paper-line { appearance: none; display: flex; align-items: center; gap: 7px; width: calc(100% + 12px); min-height: 26px; margin: 0 -6px; padding: 0 6px; border: 0; border-radius: 5px; background-color: transparent; color: var(--fill-primary); font: inherit; text-align: start; }
    .zest-paper-line > span:not(.zest-status-dot) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-paper-line > .zest-icon { color: var(--zest-note); visibility: hidden; }
    .zest-paper-line:is(:hover, :focus-visible) { background-color: var(--fill-quinary); }
    .zest-paper-line:is(:hover, :focus-visible) > .zest-icon { visibility: visible; }
    .zest-block > h2 { display: flex; align-items: center; min-height: 24px; margin: -3px 0 2px; font-size: 1rem; font-weight: 600; }

    /* 证据综合: papers down the side, what a colour stands for across the top */
    .zest-page-applied { display: flex; flex: 1 1 0; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; height: 1.385rem; margin-inline: 8px 4px; overflow: hidden; }
    .zest-evidence { flex: 1; min-height: 0; overflow: auto; scroll-padding: 34px 0 8px; -moz-user-select: none; user-select: none; }
    .zest-evidence-papers { display: grid; grid-template-columns: 11.4rem repeat(var(--zest-columns), minmax(9.6rem, 1fr)); align-content: start; scroll-padding-inline-start: 11.6rem; }
    .zest-evidence-papers > :is(.zest-evidence-head, .zest-evidence-paper) { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
    .zest-evidence-head, .zest-evidence-paper { border-bottom: 1px solid var(--zest-line); }
    .zest-evidence-head { position: sticky; top: 0; z-index: 2; align-items: center; min-height: 32px; background-color: var(--material-background); color: var(--zest-note); font-size: .923rem; }
    .zest-evidence-corner, .zest-evidence-papers .zest-evidence-lead { position: sticky; inset-inline-start: 0; z-index: 1; background-color: var(--material-background); }
    .zest-evidence-corner { padding: 6px 8px 6px 14px; }
    .zest-evidence-color { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 0 8px; color: var(--fill-tertiary); }
    .zest-evidence-color > .zest-badge { flex: 0 1 auto; min-width: 2em; }
    .zest-evidence-name { width: 100%; max-width: 12em; }
    .zest-evidence-lead { min-width: 0; padding: 5px 3px 4px 9px; }
    .zest-evidence-about { padding: 3px 5px; border-radius: 4px; }
    .zest-evidence-lead:focus-visible { outline-offset: -2px; }
    .zest-evidence-lead[aria-current="true"] > .zest-evidence-about { background-color: var(--zest-accent-wash); }
    .zest-evidence-title { display: -webkit-box; overflow: hidden; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 4; }
    .zest-evidence-papers .zest-evidence-about > .zest-badge { margin-top: 5px; }
    .zest-evidence-finding { display: -webkit-box; margin-top: 3px; overflow: hidden; color: var(--zest-note); font-size: .923rem; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
    .zest-evidence-cell { min-width: 0; padding: 5px 8px 4px; }
    .zest-passage { position: relative; margin: 0 -5px 3px; padding: 3px 5px; border-radius: 4px; line-height: 1.5; overflow-wrap: anywhere; }
    .zest-passage:hover { background-color: var(--fill-quinary); }
    .zest-passage[aria-checked="true"] { background-color: var(--zest-wash); }
    .zest-passage[aria-checked="true"]:hover { background-color: color-mix(in srgb, var(--zest-mark) 14%, var(--zest-wash)); }
    .zest-passage-text { white-space: pre-line; }
    .zest-evidence-papers .zest-annot-page { font-size: .923rem; }
    .zest-passage:is(:hover, [aria-checked="true"]) > .zest-annot-page:not(.zest-annot-source) { color: var(--zest-note); }
    .zest-passage > .zest-annot-page:not(.zest-annot-source):hover { color: var(--zest-accent-strong); }
    .zest-passage-comment { display: block; color: var(--zest-note); font-size: .923rem; white-space: pre-line; }
    .zest-evidence-papers .zest-passage-comment { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
    .zest-passage-long > .zest-passage-text { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 8; }
    /* one below the other */
    .zest-evidence-list > .zest-evidence-head { display: flex; gap: 10px; padding: 0 14px; }
    .zest-evidence-list .zest-evidence-color { padding: 0; }
    .zest-evidence-list .zest-evidence-paper { padding-bottom: 6px; }
    .zest-evidence-list .zest-evidence-lead { position: sticky; top: 33px; z-index: 1; padding-block: 5px 2px; background-color: var(--material-background); }
    .zest-evidence-list .zest-evidence-about { display: flex; align-items: center; gap: 8px; width: fit-content; max-width: 100%; white-space: nowrap; }
    .zest-evidence-list .zest-evidence-about > .zest-page-note { flex: none; }
    .zest-evidence-list .zest-evidence-title { display: block; min-width: 0; text-overflow: ellipsis; -webkit-line-clamp: none; }
    .zest-evidence-count { color: var(--zest-note); font-size: .923rem; }
    .zest-evidence-list .zest-evidence-cell { max-width: 64rem; padding: 0 14px; }
    .zest-evidence-list .zest-passage { margin: 0 -5px 1px; padding: 3px 5px; }
    .zest-evidence-list .zest-annot-tags { margin-block: 2px; }

    /* 证据分布: against and for on either side of the middle, the reader's words at the start, the limits at the end */
    .zest-synthesis-name { appearance: none; display: flex; align-items: center; gap: 2px; max-width: 16rem; min-height: 26px; margin: 0 -2px 0 -6px; padding: 0 3px 0 6px; border: 0; border-radius: 7px; background-color: transparent; color: inherit; font: inherit; }
    .zest-synthesis-name:is(:hover, :focus-visible) { background-color: var(--fill-quinary); }
    .zest-synthesis-name > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-synthesis-name > .zest-icon { flex: none; transform: rotate(90deg); color: var(--zest-note); }
    h1 > .zest-edit { width: 16rem; margin-inline-start: -6px; padding: 2px 6px; border-radius: 7px; background-color: var(--fill-quinary); }
    h1 > .zest-edit > .zest-info-input { background-color: transparent; }
    .zest-questions { flex: 1; min-height: 0; overflow: auto; scroll-padding: 32px 0 8px; line-height: 1.42; -moz-user-select: none; user-select: none; }
    .zest-page-tools > .zest-seg + .zest-seg { margin-inline-start: 6px; }
    .zest-question-row { display: grid; grid-template-columns: minmax(14rem, 1.25fr) 19.6rem 19.6rem minmax(11rem, 1fr); }
    .zest-question-row > * { min-width: 0; }
    .zest-questions-head { position: sticky; top: 0; z-index: 1; border-bottom: 1px solid var(--zest-line); background-color: var(--material-background); color: var(--zest-note); font-size: .923rem; }
    .zest-questions-head > span { padding: 5px 7px; }
    .zest-questions-head > :first-child { padding-inline-start: 14px; }
    .zest-questions-head > :nth-child(2) { text-align: end; }
    .zest-questions-head > :nth-child(3), .zest-question-for { border-inline-start: 1px solid var(--fill-tertiary); }
    .zest-question { border-bottom: 1px solid var(--zest-line); overflow-wrap: anywhere; }
    .zest-question-asked { padding: 4px 8px 5px; }
    .zest-question-asked { position: relative; }
    .zest-question-text, .zest-question-conclusion { margin: 0; padding: 0 6px; border-radius: 7px; }
    .zest-question-text { padding-block: 1px; font-size: 1.04rem; font-weight: 600; }
    :is(.zest-question-text[aria-expanded], .zest-question-conclusion):hover { background-color: var(--fill-quinary); }
    .zest-question-alone .zest-question-text:hover { background-color: var(--fill-quinary); }
    .zest-question-tail { white-space: nowrap; }
    /* what can be done with it, over the end of its first line while the reader is there */
    .zest-question-more { position: absolute; inset-block-start: 3px; inset-inline-end: 9px; background: linear-gradient(var(--zest-over, transparent) 0 0), var(--material-background) !important; }
    .zest-question-more:hover, .zest-question-text:hover + .zest-question-more { --zest-over: var(--fill-quinary); }
    .zest-question:not(:hover, :focus-within) .zest-question-more, .zest-question-text:has(> .zest-edit) + .zest-question-more { visibility: hidden; }
    /* not under the menu at the end of the line above */
    .zest-question-conclusion:focus-visible { position: relative; z-index: 1; }
    .zest-question-blank { color: var(--fill-tertiary); }
    .zest-question-side { display: grid; align-content: start; gap: 2px; padding: 5px 7px; }
    .zest-question-limits { gap: 1px; padding-inline-end: 12px; }
    .zest-question-side > .zest-btn { justify-self: start; margin-top: -2px; }
    /* a paper: who says it, and the key figure at the end */
    .zest-proof { min-width: 0; border-radius: 7px; background-color: var(--zest-wash, var(--fill-quinary)); line-height: 1.4; }
    .zest-proof-line { display: flex; gap: 8px; justify-content: space-between; padding: 2px 8px; border-radius: 7px; }
    .zest-proof-line:hover { background-color: color-mix(in srgb, var(--zest-mark, var(--fill-tertiary)) 14%, transparent); }
    .zest-proof-line > b { color: var(--zest-ink); font-weight: 600; }
    .zest-proof-line > :first-child { flex: none; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-proof-line > span { align-self: center; color: var(--zest-note); font-size: .923rem; font-variant-numeric: tabular-nums; }
    /* never half a number: a long figure takes another line */
    .zest-proof-line > :nth-child(2) { display: -webkit-box; min-width: 0; overflow: hidden; color: var(--fill-primary); overflow-wrap: normal; text-align: end; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
    .zest-question-limits > .zest-proof { background-color: transparent; }
    .zest-question-limits .zest-proof-line { display: -webkit-box; color: var(--zest-note); margin-inline: -6px; padding: 0 6px; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    .zest-question-limits .zest-proof-line > * { display: inline; max-width: none; color: var(--zest-note); text-align: start; white-space: normal; }
    .zest-question-limits .zest-proof-line > b { color: var(--fill-primary); font-weight: 500; }
    .zest-questions .zest-proof-line.zest-proof-gone > * { color: var(--zest-note); font-weight: 400; }
    /* 证据详情, and below a question that is open: a ground for each side, none for the limits */
    .zest-question-passages { display: grid; gap: 4px; padding: 1px 8px 6px; }
    .zest-question-facing { display: grid; grid-template-columns: minmax(0, calc(var(--zest-share, 100%) - 3px)) minmax(0, 1fr); gap: 6px; }
    .zest-question-facing > :only-child { grid-column: 1 / -1; }
    .zest-question-block { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0 4px; align-content: start; padding: 3px 6px 4px; border-radius: 7px; background-color: var(--zest-wash, transparent); }
    .zest-question-block-limits { padding-block: 0; }
    .zest-question-label { padding-block: 1px; color: var(--zest-ink, var(--zest-note)); font-size: .923rem; line-height: 1.54; }
    .zest-question-facing .zest-question-label { font-weight: 600; }
    .zest-question-passage { margin: 0; padding: 1px 4px; border-radius: 5px; }
    .zest-question-passage > .zest-annot-page { text-align: start; white-space: normal; }
    .zest-question-facing .zest-page-note { color: color-mix(in srgb, var(--fill-primary) 62%, transparent); }
    .zest-question-passage:focus { background-color: color-mix(in srgb, var(--zest-mark, var(--fill-tertiary)) 14%, transparent); }
    .zest-question .zest-question-figure:has(> .zest-edit) { display: inline-flex; gap: 4px; align-items: center; background-color: transparent; vertical-align: top; }
    .zest-question-figure > .zest-page-note { flex: none; }
    .zest-question-figure > .zest-edit { min-width: 14rem; padding-inline: 5px; border-radius: 5px; background-color: var(--material-background); }
    .zest-question-row.zest-question-alone { grid-template-columns: minmax(0, 1fr); }
    .zest-question-alone > .zest-question-asked { padding-bottom: 2px; }
    .zest-question-alone > .zest-btn { justify-self: start; margin: 0 8px 5px; }
    .zest-question-row :focus-visible, .zest-question-passage:focus-visible { outline-offset: -2px; }
    .zest-question-add { padding: 6px 8px 12px; }
    /* written where it will stand: the place itself is the field */
    .zest-question :has(> .zest-edit) { background-color: var(--fill-quinary); }
    .zest-edit { margin: 0; font: inherit; }
    .zest-edit > .zest-info-input { border-radius: 7px; outline: 0; text-align: inherit; }
    .zest-question .zest-edit > .zest-info-input { background-color: transparent; }
    .zest-edit > .zest-info-input, .zest-edit::after { padding: 0 !important; line-height: inherit !important; }
    .zest-edit > .zest-info-input::placeholder { color: var(--fill-tertiary); }
    .zest-question-conclusion > .zest-edit { display: inline-grid; width: calc(100% - 3rem); vertical-align: top; }
    .zest-proof .zest-proof-line > .zest-edit { display: grid; flex: 1; align-self: center; margin-inline-end: -5px; padding-inline: 5px; border-radius: 5px; background-color: var(--material-background); font-size: .923rem; text-align: end; }
    .zest-question-add .zest-edit, .zest-question-first > .zest-edit { max-width: 36rem; padding: 4px 8px; border-radius: 7px; background-color: var(--fill-quinary); font-size: 1.04rem; }
    .zest-question-add .zest-edit > .zest-info-input, .zest-question-first > .zest-edit > .zest-info-input { background-color: transparent; }
    .zest-question-first { display: grid; gap: 8px; justify-items: start; padding: 16px 14px; }
    .zest-question-first > .zest-edit { box-sizing: border-box; width: 100%; padding: 9px 13px; border-radius: 11px; }

    /* what a model suggests: a quiet gray ground until the reader says yes, and only who says it in the colour of its side */
    .zest-suggestions { flex: none; padding: 5px 9px; border-bottom: 1px solid var(--zest-line); }
    .zest-suggestions[hidden] { display: none; }
    .zest-hint { position: relative; border-radius: 7px; background-color: var(--fill-quinary); }
    .zest-hint-acts { display: flex; flex: none; }
    .zest-hint-acts > .zest-btn { min-width: 20px; min-height: 20px; padding: 0 2px !important; border-radius: 6px; }
    .zest-hint-acts > .zest-hint-accept { color: var(--zest-ink, var(--zest-note)); }
    .zest-proof.zest-hint > .zest-hint-acts { position: absolute; inset-block-start: 1px; inset-inline-end: 3px; }
    .zest-hint > .zest-proof-line { padding-inline-end: 52px; }
    .zest-hint > .zest-proof-line:hover { background-color: var(--fill-quinary); }
    .zest-question-limits > .zest-hint { margin-inline: -6px; background-color: var(--fill-quinary); }
    .zest-question-limits > .zest-hint + .zest-hint { margin-top: 2px; }
    .zest-question-limits > .zest-hint > .zest-proof-line { display: block; margin: 0; padding: 2px 8px; }
    .zest-question-limits > .zest-hint > .zest-proof-line > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; -webkit-line-clamp: none; }
    .zest-question-limits > .zest-hint > .zest-proof-line > b { margin-inline-end: 46px; }
    .zest-question-part { display: grid; gap: 4px; align-content: start; }
    .zest-hint-passage { display: flex; align-items: start; justify-self: start; gap: 4px; padding: 2px 4px 2px 2px; }
    .zest-hint-passage b { margin-inline-end: 4px; color: var(--zest-ink, var(--zest-note)); font-size: .923rem; font-weight: 600; }
    .zest-hint-passage > .zest-question-passage { flex: 0 1 auto; min-width: 0; }
    .zest-hint-passage > .zest-question-passage:focus { background-color: var(--fill-quinary); }
    /* what it wrote: a conclusion in the place of one, or what one lacks below it */
    .zest-suggestions-drafts > .zest-ai-actions { display: none; }
    .zest-question-answer { display: flex; align-items: baseline; gap: 4px; }
    .zest-question-answer > .zest-question-conclusion:has(> .zest-edit) { flex: 1; }
    .zest-question-answer:has(.zest-edit) > .zest-link { display: none; }
    .zest-question-write { flex: none; padding: 0 4px; border-radius: 7px; white-space: nowrap; }
    .zest-question-write[aria-disabled="true"] { color: var(--fill-tertiary); text-decoration: none; }
    .zest-draft { margin-top: 3px; padding: 3px 0; }
    .zest-draft-text { padding: 0 6px; border-radius: 7px; }
    .zest-draft-source { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; white-space: nowrap; }
    .zest-draft-source > span { color: var(--fill-primary); }
    .zest-draft-text .zest-link { color: inherit; }
    .zest-draft-unused { padding: 1px 6px 0; }
    .zest-draft-acts { display: flex; gap: 2px; }
    .zest-draft-acts > .zest-btn { min-height: 22px; padding: 0 6px !important; border-radius: 7px; }
    .zest-draft-acts > .zest-draft-accept { color: var(--zest-accent-strong) !important; }
    .zest-question .zest-draft-text:has(> .zest-edit) { background-color: transparent; }
    .zest-draft-text > .zest-edit { display: inline-grid; width: calc(100% - 3rem); vertical-align: top; }
    .zest-draft:has(.zest-edit) > :not(.zest-draft-text) { display: none; }
    .zest-draft-gap { display: flex; align-items: start; gap: 2px; padding-inline-end: 3px; }
    .zest-draft-gap > .zest-draft-text { flex: 1; min-width: 0; }
    .zest-pool-sort { margin: 2px 10px 6px; }
    .zest-pool-sort[hidden] { display: none; }
    .zest-pool-hint { display: flex; align-items: center; gap: 2px; margin-top: 3px; padding: 2px 3px 2px 8px; font-size: .923rem; line-height: 1.4; }
    .zest-pool-hint > p { display: -webkit-box; flex: 1; min-width: 0; margin: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    /* not in the colour of the annotation around it */
    .zest-pool-hint:not([class*="zest-hue-"]) { --zest-ink: var(--zest-note); }
    .zest-pool-hint b { color: var(--zest-ink, inherit); font-weight: 600; }
    .zest-pool-none { margin: 2px 0 0; color: var(--zest-note); font-size: .923rem; }
    .zest-annot-card:is([aria-current="true"], :hover, :focus-within) > .zest-pool-hint { background-color: var(--fill-quarternary); }

    /* 未归类, beside every view. Its cards are those of 标注, which take these from .zest-info there */
    .zest-page.zest-page-synthesis { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 15rem; }
    .zest-page.zest-page-synthesis:has(> .zest-pool[hidden]) { grid-template-columns: minmax(0, 1fr); }
    .zest-page.zest-page-stacked:has(> .zest-pool:not([hidden])) { grid-template: auto minmax(0, 1fr) fit-content(42%) / minmax(0, 1fr); }
    .zest-page-tools > .zest-btn-primary { margin-inline: 4px; }
    .zest-page-tools > [aria-busy="true"] { opacity: .6; }
    /* the result of a note has more than one thing to say */
    .zest-page-synthesis .zest-notice-text { display: -webkit-box; padding-block: 4px; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
    .zest-pool { --zest-text: 1rem; --zest-small: .923rem; --zest-pad: 2px; display: flex; flex-direction: column; min-height: 0; padding: 0; overflow: hidden; border-top: 0; border-inline-start: 1px solid var(--zest-line); }
    :root[zoteroUIDensity="compact"] .zest-pool { --zest-pad: 1px; }
    .zest-pool[hidden] { display: none; }
    .zest-page-stacked > .zest-pool { border-inline-start: 0; border-top: 1px solid var(--zest-line); }
    .zest-pool-head { display: flex; flex: none; align-items: center; gap: 4px; padding: 5px 7px 2px 12px; }
    .zest-pool-head > h2 { margin: 0; font-size: 1rem; font-weight: 600; }
    .zest-pool-body { flex: 1; min-height: 0; padding: 0 4px 6px; overflow-y: auto; }
    .zest-pool-empty { margin: 2px 8px; color: var(--zest-note); }
    /* a line between them from where the words begin; the one at hand has a ground */
    .zest-pool-list > .zest-annot-card { margin: 0; padding: 5px 8px; border-radius: 7px; line-height: 1.45; }
    .zest-pool-list > .zest-annot-card + .zest-annot-card { margin-top: 1px; }
    .zest-pool-list > .zest-annot-card + .zest-annot-card::before { content: ""; position: absolute; inset: -1px 8px auto; height: 1px; background-color: var(--zest-line); }
    .zest-pool-list > .zest-annot-card[aria-current="true"] { background-color: var(--fill-quinary); }
    .zest-pool-list > .zest-annot-card:focus-visible { outline-offset: -2px; }
    .zest-pool-gone > * { color: var(--zest-note); }
    .zest-pool-foot { display: grid; flex: none; gap: 5px; padding: 6px 8px 8px; border-top: 1px solid var(--zest-line); }
    .zest-pool-target { appearance: none; display: flex; align-items: center; gap: 4px; min-width: 0; min-height: 24px; margin: 0; padding: 0 4px; border: 0; border-radius: 7px; background-color: transparent; color: var(--zest-accent-strong); font: inherit; text-align: start; }
    .zest-pool-target:hover { background-color: var(--fill-quinary); }
    .zest-pool-target > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-pool-target > .zest-icon { transform: rotate(90deg); margin-inline-start: auto; color: var(--zest-note); }
    .zest-pool-foot > .zest-edit { padding: 3px 8px; border-radius: 7px; background-color: var(--fill-quinary); }
    .zest-pool-foot > .zest-edit > .zest-info-input { background-color: transparent; }
    .zest-pool-sides { display: flex; gap: 4px; }
    .zest-pool-sides > .zest-btn { flex: 1 1 auto; padding-inline: 6px; border-radius: 7px; }
    .zest-page-stacked .zest-pool-foot { grid-template-columns: minmax(0, 1fr) auto; }
    .zest-passage-filed { color: var(--zest-note); font-size: .923rem; white-space: nowrap; }

    /* 阅读统计 */
    .zest-page-stats { grid-template-columns: minmax(0, 1fr); outline: 0; }
    .zest-page-stats > .zest-page-bar { padding-inline-start: 6px; }
    .zest-page-stats > .zest-page-bar > h1 { margin-inline-start: 3px; }
    .zest-page-stats .zest-seg { margin-inline-end: 4px; }
    .zest-stats-strip { flex-wrap: wrap; gap: 2px 26px; min-height: 46px; padding-block: 5px; }
    .zest-strip small { color: var(--zest-note); font-size: 1em; }
    .zest-goal { appearance: none; display: grid; gap: 3px; min-width: 9.2rem; margin: 0; padding: 2px 0 3px; border: 0; border-radius: 3px; background-color: transparent; color: inherit; font: inherit; text-align: start; }
    .zest-goal:hover small { color: inherit; }
    .zest-track { display: block; height: 3px; border-radius: 2px; overflow: hidden; background-color: var(--fill-quarternary); }
    .zest-track::before { content: ""; display: block; width: var(--zest-bar); height: 100%; border-radius: inherit; background-color: var(--zest-accent); }
    .zest-stats-totals { display: flex; gap: 20px; margin-inline-start: auto; }
    .zest-stats { display: grid; flex: 1; grid-template-columns: minmax(0, 1fr) 23rem; align-content: start; min-height: 0; overflow-y: auto; }
    .zest-stats-part { min-width: 0; padding: 10px 14px 12px; border-bottom: 1px solid var(--zest-line); }
    .zest-stats-year, .zest-stats-notes { grid-column: 1 / -1; }
    .zest-stats-week, .zest-stats-milestones { border-inline-start: 1px solid var(--zest-line); }
    .zest-stats-most, .zest-stats-milestones { border-bottom: 0; }
    .zest-stats-head { display: flex; align-items: baseline; gap: 8px; min-height: 20px; margin-bottom: 5px; white-space: nowrap; }
    .zest-stats-head > h2 { flex: none; margin: 0; color: var(--zest-note); font-size: .923rem; font-weight: 600; }
    .zest-stats-head > p { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .zest-stats-head > .zest-link { flex: none; font-size: .923rem; }
    .zest-stats-notes { padding: 8px 14px 12px; border-top: 1px solid var(--zest-line); }

    .zest-plot { --zest-gap: 3px; }
    .zest-plot[data-count="7"] { --zest-gap: 7px; }
    .zest-plot[data-count="90"] { --zest-gap: 1px; }
    .zest-stats-trend > .zest-plot { padding-inline-end: 3.6rem; }
    .zest-plot-area, .zest-plot-axis { display: grid; grid-template-columns: repeat(var(--zest-count), minmax(0, 1fr)); column-gap: var(--zest-gap); }
    .zest-plot-area { position: relative; height: 112px; }
    .zest-plot-bar { appearance: none; position: relative; min-width: 0; height: 112px; margin: 0; padding: 0; border: 0; border-radius: 2px; background-color: transparent; }
    .zest-plot-bar::before { content: ""; position: absolute; inset-inline: 0; inset-block-end: 0; height: max(2px, var(--zest-bar)); max-width: 44px; margin-inline: auto; border-radius: 2px 2px 0 0; background-color: color-mix(in srgb, var(--zest-accent) var(--zest-share, 55%), var(--material-background)); }
    .zest-plot-bar.zest-none::before { height: 1px; background-color: var(--fill-quarternary); }
    .zest-plot-area:has([aria-pressed="true"]) > .zest-plot-bar { --zest-share: 35%; }
    .zest-plot-area > .zest-plot-bar:is(:hover, [aria-pressed="true"]), .zest-plot-area:not(:has([aria-pressed="true"])) > [aria-current] { --zest-share: 100%; }
    .zest-plot-rule { position: absolute; inset-inline: 0; bottom: var(--zest-bar); border-top: 1px solid var(--fill-quinary); pointer-events: none; }
    .zest-plot-rule > span { position: absolute; top: -.75em; inset-inline-start: calc(100% + 7px); color: var(--zest-note); font-size: .885rem; font-style: normal; line-height: 1.5; white-space: nowrap; }
    .zest-plot-axis { padding-top: 4px; color: var(--zest-note); font-size: .885rem; }
    .zest-plot-axis > span { justify-self: center; white-space: nowrap; }

    .zest-cal { display: grid; grid-template-columns: repeat(53, minmax(0, 18px)); gap: 3px; }
    .zest-cal-month { grid-row: 1; color: var(--zest-note); font-size: .885rem; line-height: 1.2; white-space: nowrap; }
    .zest-cal-day { appearance: none; width: 100%; min-width: 0; aspect-ratio: 1; margin: 0; padding: 0; border: 0; border-radius: 3px; background-color: color-mix(in srgb, var(--zest-accent) var(--zest-share), transparent); }
    .zest-cal-day[data-level="0"] { background-color: var(--fill-quinary); }
    .zest-cal-day[data-level="1"] { --zest-share: 26%; }
    .zest-cal-day[data-level="2"] { --zest-share: 46%; }
    .zest-cal-day[data-level="3"] { --zest-share: 70%; }
    .zest-cal-day[data-level="4"] { --zest-share: 100%; }
    .zest-cal > .zest-cal-day:hover { box-shadow: 0 0 0 1px var(--fill-secondary); }
    .zest-cal > .zest-cal-day[aria-pressed="true"] { box-shadow: 0 0 0 1.5px var(--fill-primary); }
    .zest-cal-legend { display: inline-flex; flex: none; align-items: center; align-self: center; gap: 3px; margin-inline-start: auto; color: var(--zest-note); font-size: .885rem; }
    .zest-cal-legend > i { width: 10px; }
    .zest-cal-legend > i:first-of-type { margin-inline-start: 2px; }
    .zest-cal-legend > i:last-of-type { margin-inline-end: 2px; }

    /* a list inside a page: no header, and marked only while it has the keyboard */
    .zest-page-stats .zest-table { flex: none; margin-inline: -9px; padding: 0; overflow: visible; }
    .zest-page-stats .zest-table-head { display: none; }
    .zest-page-stats .zest-table:not(:focus-within) .zest-table-row[aria-selected="true"]:nth-child(odd) { background-color: color-mix(in srgb, var(--fill-quinary) 60%, transparent); }
    .zest-page-stats .zest-table:not(:focus-within) .zest-table-row[aria-selected="true"]:nth-child(even) { background-color: transparent; }
    .zest-page-stats .zest-cell-bar { display: block; width: 100%; margin: 0; }
    .zest-milestone { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 8px; align-items: baseline; padding: 3px 0 6px; }
    .zest-milestone > .zest-track { grid-column: 1 / -1; }
    .zest-milestones-done { display: flex; flex-wrap: wrap; gap: 3px 12px; margin: 6px 0 0; padding: 0; color: var(--zest-note); font-size: .923rem; list-style: none; }
    .zest-milestones-done > li { display: inline-flex; align-items: center; gap: 3px; }
    .zest-milestones-done .zest-icon { color: var(--zest-accent-strong); }

    /* a narrow list gives its room to the titles */
    @container (max-width: 57rem) {
      .zest-table-cell.zest-table-yields-1 { display: none; }
      .zest-table-head, .zest-table-row { grid-template-columns: var(--zest-columns-1); }
    }
    @container (max-width: 43rem) {
      .zest-table-cell.zest-table-yields-2 { display: none; }
      .zest-table-head, .zest-table-row { grid-template-columns: var(--zest-columns-2); }
    }
    /* four columns need 835px: the question gets a line of its own, for and against stand below it */
    @container (max-width: 66rem) {
      .zest-question-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
      .zest-questions-head > :is(:first-child, :last-child) { display: none; }
      .zest-question-asked, .zest-question-limits { grid-column: 1 / -1; }
      .zest-question-asked { padding-bottom: 1px; }
      .zest-question:not(.open) .zest-question-limits { padding: 0 14px 4px; }
      .zest-question-facing { grid-template-columns: minmax(0, 1fr); gap: 4px; }
      .zest-question-limits > .zest-hint > .zest-proof-line { display: flex; justify-content: flex-start; gap: 5px; padding-inline-end: 52px; }
      .zest-question-limits > .zest-hint > .zest-proof-line > b { margin: 0; }
      .zest-question-side:empty:is(.zest-question-limits), .zest-question.open .zest-question-limits { display: none; }
    }
    @media (max-width: 860px) {
      .zest-synthesis-name { max-width: 9rem; }
      .zest-page { grid-template-columns: minmax(0, 1fr) 21.5rem; }
      .zest-page-stats { grid-template-columns: minmax(0, 1fr); }
      .zest-stats { grid-template-columns: minmax(0, 1fr) 15rem; }
    }
    @media (max-width: 620px) {
      .zest-page { grid-template: auto minmax(0, 1fr) minmax(0, 42%) / minmax(0, 1fr); }
      .zest-inspector { border-inline-start: 0; border-top: 1px solid var(--zest-line); }
      .zest-page-stats { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); }
      .zest-stats { grid-template-columns: minmax(0, 1fr); }
      .zest-stats-week, .zest-stats-milestones { border-inline-start: 0; }
      .zest-stats-most { border-bottom: 1px solid var(--zest-line); }
    }
  `;
}

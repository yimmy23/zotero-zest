import { AI_CSS } from "../ui/aiStyles";
import { dialogThemeCSS } from "../ui/dialogTheme";
import { PANE_CSS } from "../ui/paneStyles";

/** The window around the pages: the sidebar, on Zotero's own chrome grey. */
export function workbenchCSS(): string {
  return `${dialogThemeCSS()}
    html, body { height: 100%; overflow: hidden; }
    .zest-workbench { display: grid; grid-template-columns: 13rem minmax(0, 1fr); height: 100%; }
    .zest-wb-side { display: flex; flex-direction: column; min-height: 0; padding: 7px 6px 0; border-inline-end: 1px solid var(--zest-line); background-color: var(--zest-side); -moz-user-select: none; user-select: none; }
    .zest-wb-tabs { flex: none; }
    .zest-wb-nav { appearance: none; display: flex; align-items: center; gap: 7px; width: 100%; min-height: 26px; margin: 0; padding: 0 7px; border: 0; border-radius: 5px; background-color: transparent; color: var(--fill-primary); font: inherit; text-align: start; cursor: default; }
    .zest-wb-nav > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-wb-nav > .zest-icon { color: var(--fill-secondary); }
    .zest-wb-nav > .zest-dot { margin-inline: 3.5px; }
    .zest-wb-nav:hover { background-color: var(--fill-quinary); }
    .zest-wb-nav:focus-visible { outline-offset: -2px; }
    .zest-wb-nav[data-scope] { padding-inline-start: calc(7px + var(--zest-level, 0) * 16px); }
    .zest-wb-nav[aria-pressed="true"] { background-color: var(--fill-quarternary); }
    .zest-wb-tab[aria-selected="true"] { background-color: var(--zest-accent-wash); color: var(--zest-accent-strong); font-weight: 600; }
    .zest-wb-tab[aria-selected="true"] > .zest-icon { color: inherit; }
    .zest-wb-scopes { flex: 1; min-height: 0; margin-inline-end: -6px; padding: 0 6px 8px 0; overflow-y: auto; }
    .zest-wb-scopes > h2 { margin: 13px 7px 3px; color: var(--fill-secondary); font-size: .885rem; font-weight: 600; }

    .zest-wb-pages { position: relative; min-width: 0; }
    /* Hidden pages keep their layout, so scroll positions survive a switch. */
    .zest-wb-page { position: absolute; inset: 0; }
    .zest-wb-page[aria-hidden="true"] { visibility: hidden; }
    .zest-wb-frame { display: block; width: 100%; height: 100%; border: 0; }
    .zest-wb-message { position: absolute; inset-inline: 0; top: 0; display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 0 14px; color: var(--fill-secondary); }
    @media (max-width: 760px) { .zest-workbench { grid-template-columns: 10rem minmax(0, 1fr); } }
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
    .zest-page-scope { flex: 0 1 auto; min-width: 2.5em; overflow: hidden; color: var(--fill-secondary); text-overflow: ellipsis; white-space: nowrap; }
    .zest-page-scope:empty { display: none; }
    .zest-page-tools { display: flex; flex: none; align-items: center; gap: 2px; }
    .zest-page-tools-end { margin-inline-start: auto; }
    .zest-page-separator { flex: none; width: 1px; height: 16px; margin: 0 8px; background-color: var(--zest-line); }
    .zest-page-note { margin: 0; color: var(--fill-secondary); font-size: .923rem; }
    .zest-page-tools > .zest-page-note { margin-inline-end: 6px; white-space: nowrap; }
    .zest-page-search { position: relative; flex: none; width: 11.5rem; margin-inline-start: 4px; }
    .zest-page-search > .zest-field { width: 100%; padding-inline: 25px 22px; }
    .zest-page-search > .zest-icon { position: absolute; inset-block-start: 5px; inset-inline-start: 7px; color: var(--fill-tertiary); pointer-events: none; }
    .zest-page-search > .zest-btn { position: absolute; inset-block-start: 2px; inset-inline-end: 2px; min-width: 20px; min-height: 20px; padding: 0 4px; }
    .zest-page-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
    .zest-page-main > .zest-notices { padding: 5px 9px; border-bottom: 1px solid var(--zest-line); }
    .zest-page-empty { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 0; padding: 12px 14px; color: var(--fill-secondary); }

    /* one line of numbers above a list */
    .zest-strip { display: flex; flex: none; align-items: center; gap: 18px; min-height: 36px; padding: 0 14px; overflow: hidden; border-bottom: 1px solid var(--zest-line); color: var(--fill-secondary); font-size: .962rem; white-space: nowrap; }
    .zest-strip b { margin-inline: 1px; color: var(--fill-primary); font-size: 1.077rem; font-weight: 600; }
    .zest-strip-days { appearance: none; display: flex; flex: 0 1 210px; align-items: flex-end; gap: 2px; height: 26px; min-width: 60px; margin: 0; margin-inline-start: auto; padding: 3px 0; border: 0; border-radius: 3px; background-color: transparent; }
    .zest-strip-days > i { flex: 1; height: max(1px, var(--zest-bar, 0%)); min-width: 1px; border-radius: 1px; background-color: var(--zest-accent); opacity: .5; }
    .zest-strip-days > i.zest-none { background-color: var(--fill-tertiary); }
    .zest-strip-days > i:last-child, .zest-strip-days > i:hover { opacity: 1; }

    /* the list */
    .zest-table { flex: 1; min-height: 0; padding: 0 5px 8px; overflow: auto; scroll-padding-block: 27px 8px; -moz-user-select: none; user-select: none; }
    .zest-table-head, .zest-table-row { display: grid; grid-template-columns: var(--zest-columns); align-items: center; padding: 0 4px; }
    .zest-table-head { position: sticky; top: 0; z-index: 1; min-height: 26px; border-bottom: 1px solid var(--zest-line); background-color: var(--material-background); color: var(--fill-secondary); font-size: .923rem; }
    .zest-table-cell { min-width: 0; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-table-end { text-align: end; }
    .zest-table-sort { appearance: none; display: inline-flex; align-items: center; gap: 2px; max-width: 100%; margin: 0; padding: 0; border: 0; border-radius: 2px; background-color: transparent; color: inherit; font: inherit; cursor: default; }
    .zest-table-sort:hover, [aria-sort]:not([aria-sort="none"]) > .zest-table-sort { color: var(--fill-primary); }
    .zest-table-down { transform: rotate(90deg); }
    .zest-table-up { transform: rotate(-90deg); }
    .zest-table-group { appearance: none; display: flex; align-items: center; gap: 5px; min-height: 26px; margin: 6px 0 0; padding: 0 8px; border: 0; border-radius: 5px; background-color: transparent; color: var(--fill-secondary); font: inherit; font-size: .923rem; font-weight: 600; cursor: default; }
    .zest-table-head + .zest-table-group { margin-top: 0; }
    .zest-table-group:hover { color: var(--fill-primary); }
    .zest-table-group[aria-expanded="true"] > .zest-icon { transform: rotate(90deg); }
    .zest-table-count { color: var(--fill-tertiary); font-weight: 400; }
    .zest-table-row { min-height: var(--zest-row); border-radius: 5px; }
    .zest-table-row:nth-child(odd) { background-color: color-mix(in srgb, var(--fill-quinary) 60%, transparent); }
    .zest-table-row[aria-selected="true"] { background-color: var(--zest-accent-wash); }
    .zest-table-row:focus-visible { outline-offset: -2px; }
    .zest-cell-quiet { color: var(--fill-secondary); }
    .zest-cell-status { appearance: none; display: grid; place-items: center; width: 18px; height: 20px; margin: 0; padding: 0; border: 0; border-radius: 4px; background-color: transparent; }
    [aria-selected="true"] .zest-cell-status:hover { background-color: var(--fill-quarternary); }
    .zest-table-cell:has(> :is(.zest-cell-status, .zest-status-dot)) { display: flex; align-items: center; padding: 0 3px; }
    .zest-table-cell > .zest-status-dot { margin-inline: 3.5px; }
    .zest-table-cell:has(> .zest-bars) { display: flex; align-items: center; }
    .zest-cell-status:not(:empty):has(+ *), .zest-table-end > .zest-cell-status { display: inline-flex; align-items: center; gap: 5px; width: auto; max-width: 100%; margin-inline-end: -4px; padding: 0 4px; color: inherit; font: inherit; font-size: .923rem; }
    .zest-cell-add { appearance: none; display: inline-grid; place-items: center; width: 20px; height: 20px; margin: 0; margin-inline-end: -3px; padding: 0; border: 0; border-radius: 4px; background-color: transparent; color: var(--zest-accent-strong); vertical-align: middle; }
    .zest-cell-add:not(:disabled):hover { background-color: var(--fill-quarternary); }
    .zest-cell-add:disabled { opacity: .45; }
    .zest-table-row:not([aria-selected="true"]) .zest-cell-add { visibility: hidden; }
    .zest-cell-count { color: var(--fill-tertiary); }
    .zest-cell-count > b { color: var(--fill-primary); font-weight: 600; }
    .zest-cell-bar { display: inline-block; width: 76px; height: 6px; margin-inline-end: 7px; vertical-align: 1px; }
    .zest-cell-bar::before { content: ""; display: block; width: var(--zest-bar); min-width: 2px; height: 100%; border-radius: 2px; background-color: var(--zest-accent); opacity: .55; }
    .zest-cell-stars { color: var(--fill-quarternary); font-size: .923rem; line-height: 1; }
    .zest-cell-stars > .on, [aria-selected="true"] .zest-cell-stars:hover > :is(:hover, :has(~ :hover)) { color: var(--zest-mark, var(--zest-gold)); }
    [aria-selected="true"] .zest-cell-stars:hover > :hover ~ .on { color: var(--fill-quarternary); }
    .zest-table-row:not(:hover, [aria-selected="true"]) .zest-cell-stars-empty { visibility: hidden; }

    /* the paper that is chosen */
    .zest-inspector { min-width: 0; padding-bottom: 12px; overflow-y: auto; border-inline-start: 1px solid var(--zest-line); }
    .zest-inspector-lead { display: grid; gap: 3px; padding: 11px 12px 7px; --zest-text: 1rem; }
    .zest-inspector-lead > .zest-info-original { margin: 0; }
    .zest-inspector-section { padding: 7px 4px 2px; border-top: 1px solid var(--zest-line); }
    .zest-inspector-bare { padding-top: 0; border-top: 0; }
    .zest-inspector-bare > .zest-pane-head { display: none; }
    .zest-inspector-extra > div > .zest-info-figures { padding: 0 12px 10px; --zest-text: 1rem; --zest-small: .923rem; }
    .zest-block { padding: 10px 12px 11px; }
    .zest-info-figures + .zest-block, .zest-block + .zest-block { border-top: 1px solid var(--zest-line); }
    .zest-paper-line { appearance: none; display: flex; align-items: center; gap: 7px; width: calc(100% + 12px); min-height: 26px; margin: 0 -6px; padding: 0 6px; border: 0; border-radius: 5px; background-color: transparent; color: var(--fill-primary); font: inherit; text-align: start; }
    .zest-paper-line > span:not(.zest-status-dot) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-paper-line > .zest-icon { color: var(--fill-secondary); visibility: hidden; }
    .zest-paper-line:is(:hover, :focus-visible) { background-color: var(--fill-quinary); }
    .zest-paper-line:is(:hover, :focus-visible) > .zest-icon { visibility: visible; }
    .zest-block > h2 { display: flex; align-items: center; min-height: 24px; margin: -3px 0 2px; font-size: 1rem; font-weight: 600; }

    @media (max-width: 860px) {
      .zest-page { grid-template-columns: minmax(0, 1fr) 20rem; }
      .zest-table-optional { display: none; }
      .zest-table-head, .zest-table-row { grid-template-columns: var(--zest-columns-narrow); }
      .zest-page-search { width: 8rem; }
    }
    @media (max-width: 620px) {
      .zest-page { grid-template: auto minmax(0, 1fr) minmax(0, 42%) / minmax(0, 1fr); }
      .zest-inspector { border-inline-start: 0; border-top: 1px solid var(--zest-line); }
      .zest-page-bar { flex-wrap: wrap; padding-block: 4px; }
    }
  `;
}

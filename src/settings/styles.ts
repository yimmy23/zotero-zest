import { ACCENT_CSS } from "../ui/accent";
import { CONTROLS_CSS } from "../ui/controls";
import { ICON_CSS } from "../ui/icons";
import { listCSS } from "../ui/listStyles";
import { MARKS_CSS } from "../ui/marks";
import { NOTICE_CSS } from "../ui/notices";
import { LOST, WITHIN } from "./search";

/**
 * While Zotero's own settings search is on, no pane is chosen in its list. The
 * six groups then stand below each other, narrowed to the lines with the word.
 */
const SEARCH =
  ":root:has(#prefs-navigation):not(:has(#prefs-navigation > [selected])) #zest-prefs";

/** The settings: Zotero's window and colours, our lines and controls. */
export const settingsCSS = () => `
    ${CONTROLS_CSS} ${ICON_CSS} ${MARKS_CSS} ${NOTICE_CSS} ${listCSS(".zest-set-table")}

    #zest-prefs { ${ACCENT_CSS}
      display: block; min-width: 0; margin: 0; padding-block-end: 20px; container: zest-prefs / inline-size; color: var(--fill-primary); font-size: var(--zotero-font-size, 13px); line-height: 1.45; font-variant-numeric: tabular-nums; }
    #zest-prefs [hidden] { display: none; }
    #zest-prefs > groupbox { display: none; min-width: 0; margin: 0; padding: 0; border: 0; background: none; }
    #zest-prefs > groupbox.zest-set-open { display: block; }
    #zest-prefs > groupbox:focus { outline: none; }
    .zest-set-name-of-group { display: none; margin: 0 !important; padding: 14px 8px 4px; font-size: 1em; font-weight: 600; line-height: 1.4; }
    ${SEARCH} > groupbox, ${SEARCH} .zest-set-name-of-group { display: block; }
    ${SEARCH} > .zest-set-head, ${SEARCH} .${LOST} { display: none; }
    ${SEARCH} .${WITHIN} > .zest-set-details[hidden] { display: grid; }
    ${SEARCH} .${WITHIN} > .zest-set-line > .zest-set-more { visibility: hidden; }

    /* Tabs, messages and the sample stay in sight. */
    #zest-prefs > .zest-set-head { position: sticky; z-index: 3; top: 0; padding-block: 2px 10px; background-color: var(--material-sidepane, var(--material-background)); }
    .zest-set-tabs { max-width: 100%; }
    .zest-set-tabs > button { padding-inline: 11px; }
    .zest-set-head > .zest-notices { padding: 8px 0 0; }

    .zest-set-preview { box-sizing: border-box; margin-block-start: 10px; padding: 0 0 3px; border: 1px solid var(--fill-quinary); border-radius: 10px; overflow: auto hidden; scrollbar-width: thin; background-color: var(--material-background); }
    .zest-set-table { display: grid; }
    .zest-set-table > .row { display: contents; }
    .zest-set-table > .row > .cell { box-sizing: border-box; min-width: 0; height: 28px; padding-inline: 7px; line-height: 28px; white-space: nowrap; background-color: var(--material-background); }
    .zest-set-table > .row > .cell:last-child { padding-inline-end: 12px; }
    .zest-set-table > .zest-set-heads > .cell { height: 26px; border-block-end: 1px solid var(--fill-quinary); overflow: hidden; text-overflow: ellipsis; color: var(--zest-note); font-size: .923em; line-height: 26px; }
    .zest-set-table > .zest-set-heads > :is(.zest-if, .zest-citations, .zest-within) { text-align: end; }
    .zest-set-table .zest-title > .zest-dot { margin-inline-end: 5px; }
    .zest-set-table > .row > .zest-title { position: sticky; z-index: 1; inset-inline-start: 0; padding-inline-start: 12px; }
    .zest-set-table > .row > .zest-set-changed { animation: zest-set-changed 1.4s ease-out; }
    @keyframes zest-set-changed { from { background-color: color-mix(in srgb, var(--zest-accent) 24%, var(--material-background)); } }
    @media (prefers-reduced-motion: reduce) { .zest-set-table > .row > .zest-set-changed { animation: none; } }

    /* One line per subject; the names share a column. */
    .zest-set-list { display: grid; grid-template-columns: 22px max-content minmax(0, 1fr) auto 24px; column-gap: 8px; }
    .zest-set-row, .zest-set-line, .zest-set-title { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; }
    /* Lines that follow each other share a card, with a hairline between two. */
    .zest-set-row { border: 1px solid var(--fill-quinary); border-block-width: 0; background-color: var(--material-background); }
    .zest-set-row:not(.zest-set-row + .zest-set-row) { border-block-start-width: 1px; border-start-start-radius: 10px; border-start-end-radius: 10px; }
    .zest-set-row:not(:has(+ .zest-set-row)) { border-block-end-width: 1px; border-end-start-radius: 10px; border-end-end-radius: 10px; }
    .zest-set-row + .zest-set-row { background-image: linear-gradient(var(--fill-quinary), var(--fill-quinary)); background-position: 37px 0; background-size: 100% 1px; background-repeat: no-repeat; }
    /* with lines left out, the ends of a card are anywhere */
    ${SEARCH} .zest-set-row { border-width: 1px; border-radius: 10px; margin-block-end: 4px; background-image: none; }
    .zest-set-line { min-height: 34px; padding-inline: 8px 6px; }
    .zest-set-title { grid-column: 1 / 4; min-height: 34px; }
    .zest-set-name { font-weight: 600; }
    label.zest-set-title:has(> .zest-set-box:not(:checked)) > .zest-set-name { font-weight: 400; }
    .zest-set-about { min-width: 0; padding-block: 5px; color: var(--zest-note); font-size: .923em; overflow-wrap: anywhere; white-space: pre-line; }
    .zest-set-line > :nth-child(2) { grid-column: 4; justify-self: end; max-width: 210px; }
    .zest-set-line > .zest-set-title:has(+ .zest-set-none) { grid-column-end: 5; }
    .zest-set-title:has(+ .zest-set-none) > .zest-set-about { grid-column: 3 / -1; }
    .zest-set-line > .zest-set-none { display: none; }
    .zest-set-line > .zest-set-wide { max-width: none; }
    .zest-set-row > .zest-set-line:has(> :nth-child(2):last-child) > :nth-child(2) { grid-column: 4 / 6; }
    .zest-set-row :is(.zest-select, .zest-field, .zest-btn-fill) { background-color: var(--fill-quinary); }
    .zest-set-more { grid-column: 5; padding-inline: 4px; }
    .zest-set-line > .zest-set-more[aria-expanded="true"]:not(:hover) { background-color: transparent; }
    .zest-set-more[aria-expanded="true"] > .zest-icon { transform: rotate(90deg); }
    .zest-set-box { appearance: auto; width: 14px; height: 14px; margin: 0; accent-color: var(--zest-accent); }
    .zest-set-box:focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 1px; }

    /* What is behind an arrow: a label, its control, a word about it */
    .zest-set-details { display: grid; grid-column: 1 / -1; grid-template-columns: 11.5em minmax(0, 1fr); gap: 7px 12px; padding: 2px 12px 11px 30px; }
    .zest-set-details > * { grid-column: 1 / -1; min-width: 0; }
    .zest-set-item { display: grid; grid-template-columns: subgrid; align-items: center; row-gap: 2px; }
    .zest-set-service { display: grid; grid-template-columns: subgrid; gap: inherit; }
    .zest-set-service > * { grid-column: 1 / -1; min-width: 0; }
    .zest-set-item > label { min-width: 0; overflow-wrap: anywhere; }
    .zest-set-item > .zest-set-check { display: flex; align-items: flex-start; gap: 7px; grid-column: 1 / -1; }
    .zest-set-check > .zest-set-box { flex: 0 0 auto; margin-block-start: .2em; }
    .zest-set-check:has(> :disabled) { color: var(--fill-tertiary); }
    .zest-set-check + .zest-set-hint { grid-column: 1 / -1; padding-inline-start: 21px; }
    .zest-set-item:not(:has(> .zest-set-check)) > .zest-set-hint { grid-column: 2; }
    .zest-set-side { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
    .zest-set-side > .zest-field:not(.zest-set-number, .zest-set-short) { flex: 1 1 160px; }
    .zest-field.zest-set-number { appearance: textfield; width: 48px; }
    .zest-field.zest-set-short { width: 56px; text-align: center; }
    .zest-set-hint { margin: 0; color: var(--zest-note); font-size: .885em; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-line; }
    .zest-set-hint:empty { display: none; }
    .zest-set-hint.zest-set-wrong { color: var(--zest-error); }
    .zest-set-buttons { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
    .zest-set-buttons > .zest-set-hint { flex: 1 1 100%; }
    .zest-set-caption { grid-column: 1 / -1; padding: 16px 13px 5px; color: var(--zest-note); font-size: .923em; }
    .zest-set-caption:first-child { padding-block-start: 2px; }

    /* Lists of what the reader made: layouts, tables of journals, colours */
    .zest-set-entry { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 26px; }
    .zest-set-entry > .zest-field { flex: 0 1 220px; }
    .zest-set-entry-name { flex: 0 1 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-set-subtitle { margin-block: 6px 2px; font-weight: 600; }
    .zest-set-entry > .zest-set-hint { flex: 1 1 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-set-colors { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px 14px; }
    .zest-set-colors > .zest-set-entry > .zest-field { flex: 1 1 0; }
    .zest-set-swatches { display: inline-flex; align-items: center; gap: 7px; }
    .zest-set-swatch { appearance: none; box-sizing: border-box; width: 18px; height: 18px; margin: 0; padding: 0; border: 0; border-radius: 50%; background-color: var(--zest-swatch); box-shadow: none; }
    .zest-set-swatch[aria-checked="true"] { outline: 2px solid var(--zest-swatch); outline-offset: 2px; }
    .zest-set-swatch:focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 2px; }
    .zest-set-swatches > input[type="color"] { box-sizing: border-box; width: 34px; height: 22px; margin-inline-start: 4px; padding: 2px; border: 0; border-radius: var(--zest-control-radius); background-color: var(--fill-quarternary); }

    @container zest-prefs (max-width: 460px) {
      .zest-set-about { display: none; }
      .zest-set-details { grid-template-columns: minmax(0, 1fr); padding-inline-start: 16px; }
      .zest-set-item:not(:has(> .zest-set-check)) > :is(.zest-set-side, .zest-set-hint) { grid-column: 1; }
    }
`;

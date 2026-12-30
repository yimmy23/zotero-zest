/**
 * What Zest draws in the cells of a list of papers: Zotero's own, and the
 * sample in the settings. `table` is what holds the rows.
 */
export const listCSS = (table: string) => `
    ${table} .cell.zest-cell { display: flex; align-items: center; position: relative; overflow: hidden; }
    ${table} .cell.zest-cell > .cell-text { position: relative; min-width: 0; overflow: hidden; text-overflow: ellipsis; }

    ${table} .cell.zest-cell { font-variant-numeric: tabular-nums; }

    /* Title: unread in bold, page heat as a thin strip under the text */
    ${table} .cell.primary.zest-unread .cell-text { font-weight: 600; }
    ${table} .cell.primary.zest-heat-cell { background-repeat: no-repeat; background-size: 100% 2px; background-position: 0 100%; background-origin: content-box; }

    /* Status dot (see ui/marks.ts). A pseudo-element widens the click target
       so the picker opens without pixel-hunting. */
    ${table} .cell.zest-status .zest-status-dot { margin-inline-end: 6px; cursor: pointer; position: relative; }
    ${table} .cell.zest-status .zest-status-dot::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; }
    ${table} .cell.zest-status .zest-status-dot:hover { outline: 2px solid var(--fill-quinary); outline-offset: 1px; }
    ${table} .cell.zest-status .zest-status-auto-text { color: var(--fill-secondary); }

    /* Rating stars. The ones that aren't given yet show in the row that is
       pointed at or selected; a preview follows the pointer. */
    ${table} .cell.zest-rating .zest-stars { display: inline-flex; flex: 0 0 auto; gap: 0; line-height: 1; letter-spacing: 0; }
    ${table} .cell.zest-rating .zest-star { color: var(--fill-quarternary); cursor: pointer; font-size: calc(var(--zotero-font-size, 13px) * .923); }
    ${table} .cell.zest-rating .zest-star.on { color: var(--zest-mark, var(--zest-gold)); }
    ${table} .row:not(:hover, .selected) .cell.zest-rating .zest-star:not(.on) { opacity: 0; }
    ${table} .cell.zest-rating .zest-stars:hover .zest-star { color: var(--fill-quarternary); }
    ${table} .cell.zest-rating .zest-stars:hover .zest-star:hover,
    ${table} .cell.zest-rating .zest-stars:hover .zest-star:has(~ .zest-star:hover) { color: var(--zest-mark, var(--zest-gold)); }

    /* Title rating: display only. The duplicate class is only put on a native
       emoji swatch after its RAW tag was proved to be a legacy rating. */
    ${table} .cell.primary .zest-title-rating { display: inline-flex; flex: 0 0 auto; gap: 0; margin-inline-end: 4px; line-height: 1; letter-spacing: 0; }
    ${table} .cell.primary .zest-title-rating .zest-title-rating-star { color: var(--zest-mark, var(--zest-gold)); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    ${table} .cell.primary .tag-swatch.emoji.zest-title-rating-duplicate { display: none !important; }

    /* Annotations: histogram, colour shares or dots, then the count */
    ${table} .cell.zest-annots > .cell-text { margin-inline-start: 5px; }
    ${table} .cell.zest-annots .zest-annot-bars { flex: 0 0 auto; width: 44px; height: 11px; overflow: visible; fill: var(--zest-mark, var(--zest-accent)); fill-opacity: .6; }
    ${table} .cell.zest-annots .zest-annot-stack { display: flex; gap: 1px; flex: 0 0 auto; width: 44px; height: 6px; border-radius: 3px; overflow: hidden; }
    ${table} .cell.zest-annots .zest-annot-stack > span { flex: 1 1 0; background-color: var(--zest-mark); }
    ${table} .cell.zest-annots .zest-annot-dots { display: inline-flex; gap: 2px; }

    /* Author marks: decoration only, never part of the sort key */
    ${table} .cell.zest-authors .zest-author-self,
    ${table} .cell.zest-firstauthor .zest-author-self,
    ${table} .cell.zest-lastauthor .zest-author-self { font-weight: 600; }
    ${table} .cell .zest-author-mark { color: var(--fill-secondary); }

    /* Coloured tags */
    ${table} .cell.zest-tags :is(.zest-dot, .zest-tag-emoji) { margin-inline-end: 4px; }
    ${table} .cell.zest-tags .zest-tag-emoji { font-size: calc(var(--zotero-font-size, 13px) * .923); }

    /* Numbers line up on the right. A count we have not refreshed in a while
       is dimmed, not hidden. */
    ${table} .cell:is(.zest-if, .zest-citations) { justify-content: flex-end; gap: .4em; }
    ${table} .cell.zest-if > .zest-if-kind { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; opacity: .65; font-size: .85em; white-space: nowrap; }
    ${table} .cell.zest-if > .cell-text { flex: 0 0 auto; }
    ${table} .cell.zest-citations .zest-stale { opacity: .55; }

    /* On the selected row, which Zotero paints in the system's selection
       colour, marks that are drawn in the accent follow the text; labels and
       status dots keep their colours on a light ground. */
    ${table} .row.selected .cell.zest-reading .zest-bars-read { fill: currentColor; fill-opacity: .85; }
    ${table} .row.selected .cell.zest-reading .zest-bars-rest { fill: currentColor; fill-opacity: .5; }
    ${table} .row.selected .cell.primary.zest-heat-cell { --zest-mark: currentColor; }
    ${table} .row.selected .cell.zest-annots .zest-annot-bars { fill: currentColor; }
    ${table} .row.selected .cell.zest-rating .zest-stars:not(:hover) .zest-star:not(.on) { color: currentColor; opacity: .45; }
    ${table} .row.selected .cell.zest-status .zest-status-dot { outline: 1.5px solid var(--material-background, #fff); background-color: var(--material-background, #fff); }
    ${table} .row.selected .cell.zest-status .zest-status-dot:is(.zest-status-read, .zest-status-custom) { background-color: var(--zest-mark); }
`;

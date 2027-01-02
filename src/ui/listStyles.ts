/**
 * What Zest draws in the cells of a list of papers: Zotero's own, and the
 * sample in the settings. `table` is what holds the rows.
 */
export const listCSS = (table: string) => `
    ${table} .cell.zest-cell { display: flex; align-items: center; position: relative; overflow: hidden; }
    ${table} .cell.zest-cell > .cell-text { position: relative; min-width: 0; overflow: hidden; text-overflow: ellipsis; }

    ${table} .cell.zest-cell { font-variant-numeric: tabular-nums; }

    /* Title: unread in bold */
    ${table} .cell.primary.zest-unread .cell-text { font-weight: 600; }

    /* Status dot (see ui/marks.ts). A pseudo-element widens the click target
       so the picker opens without pixel-hunting. */
    ${table} .cell.zest-status { min-height: 17px; }
    ${table} .cell.zest-status .zest-status-dot { margin-inline-end: 6px; cursor: pointer; position: relative; }
    ${table} .cell.zest-status .zest-status-dot::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; }
    ${table} .cell.zest-status .zest-status-dot:hover { outline: 2px solid var(--fill-quinary); outline-offset: 1px; }
    ${table} .cell.zest-status .zest-status-auto-text { color: var(--fill-secondary); }
    ${table} .row:not(:hover, .selected) .cell.zest-status .zest-status-none { opacity: 0; }

    /* Rating stars. The ones that aren't given yet show in the row that is
       pointed at or selected; a preview follows the pointer. */
    ${table} .cell :is(.zest-stars, .zest-title-rating) {
      --zest-star-on: var(--zest-mark, var(--zest-gold)); --zest-star-off: var(--fill-quarternary);
      display: inline-flex; flex: 0 0 auto; gap: 0; line-height: 1; letter-spacing: 0;
    }
    ${table} .cell.zest-rating .zest-star { color: var(--zest-star-off); cursor: pointer; font-size: calc(var(--zotero-font-size, 13px) * .923); }
    ${table} .cell.zest-rating .zest-star.on { color: var(--zest-star-on); }
    ${table} .row:not(:hover, .selected) .cell.zest-rating .zest-star:not(.on) { opacity: 0; }
    ${table} .cell.zest-rating .zest-stars-fixed { pointer-events: none; }
    ${table} .cell.zest-rating .zest-stars-fixed > .zest-star:not(.on) { visibility: hidden; }
    ${table} .cell.zest-rating .zest-stars:hover .zest-star { color: var(--zest-star-off); }
    ${table} .cell.zest-rating .zest-stars:hover .zest-star:hover,
    ${table} .cell.zest-rating .zest-stars:hover .zest-star:has(~ .zest-star:hover) { color: var(--zest-star-on); }

    /* Title rating: display only. The duplicate class is only put on a native
       emoji swatch after its RAW tag was proved to be a legacy rating. */
    ${table} .cell.primary .zest-title-rating { margin-inline-end: 4px; }
    ${table} .cell.primary .zest-title-rating-star { color: var(--zest-star-on); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    ${table} .cell.primary .tag-swatch.emoji.zest-title-rating-duplicate { display: none !important; }

    /* Reading: the time keeps its place, so that the squares line up. What no
       longer says anything in a narrow column makes room for the time. */
    ${table} .cell.zest-reading-grid { gap: 2px; container-type: inline-size; }
    ${table} .cell.zest-reading-grid > .cell-text { flex: 0 0 2.9em; }
    @container (max-width: 58px) { ${table} .cell.zest-reading-grid > .zest-heatmap { display: none; } }

    /* Annotations: squares, colour shares or dots, then the count */
    ${table} .cell.zest-annots > .cell-text { flex: 0 0 auto; margin-inline-start: auto; padding-inline-start: 5px; }
    ${table} .cell.zest-annots > .zest-heatmap { flex: 0 1 auto; }
    ${table} .cell.zest-annots .zest-annot-stack { display: flex; gap: 1px; flex: 0 0 auto; width: 44px; height: 6px; border-radius: 3px; overflow: hidden; }
    ${table} .cell.zest-annots .zest-annot-stack > span { flex: 1 1 0; background-color: var(--zest-mark); }
    ${table} .cell.zest-annots .zest-annot-dots { display: inline-flex; gap: 3px; }

    /* Author marks: decoration only, never part of the sort key */
    ${table} .cell.zest-authors .zest-author-self,
    ${table} .cell.zest-firstauthor .zest-author-self,
    ${table} .cell.zest-lastauthor .zest-author-self { font-weight: 600; }
    ${table} .cell .zest-author-mark { color: var(--fill-secondary); }

    /* Coloured tags. Without words to see, the cell would be as low as the dots. */
    ${table} .cell.zest-tags { min-height: 17px; }
    ${table} .cell.zest-tags :is(.zest-dot, .zest-tag-emoji) { margin-inline-end: 4px; }
    ${table} .cell.zest-tags .zest-tag-emoji { font-size: calc(var(--zotero-font-size, 13px) * .923); }

    /* Numbers line up on the right. A count we have not refreshed in a while
       is dimmed, not hidden. */
    ${table} .cell:is(.zest-if, .zest-citations, .zest-within) { justify-content: flex-end; gap: .4em; }
    ${table} .cell.zest-if > .zest-if-kind { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; opacity: .65; font-size: .85em; white-space: nowrap; }
    ${table} .cell.zest-if > .cell-text { flex: 0 0 auto; }
    ${table} .cell.zest-citations .zest-stale { opacity: .55; }
    ${table} .cell.zest-within .zest-none { opacity: .45; }
    ${table} .cell .zest-cell-link { cursor: pointer; }
    ${table} .cell .zest-cell-link:hover { text-decoration: underline; text-underline-offset: 2px; }

    /* On the selected row, which Zotero paints in the system's selection
       colour, whatever is drawn in the accent, in a gray or in gold goes by
       the colour of the text there, status dots too: their shape and the word
       beside them still tell them apart. Labels keep their own ground. The
       colours of tags and annotations mean something and stay: a thin line in
       the colour of the text sets them off, as around Zotero's own dots, and
       only while the list has the focus. Without it the row is gray. */
    ${table} .row.selected .cell.zest-status .zest-status-auto-text,
    ${table} .row.selected .cell .zest-author-mark { color: inherit; }
    ${table} .row.selected .cell :is(.zest-if-kind, .zest-badges-more) { opacity: .9; }
    ${table} .row.selected .cell.zest-citations .zest-stale { opacity: .8; }
    ${table} .row.selected .cell.zest-cell .zest-heatmap > path { fill: currentColor; }
    ${table} .row.selected .cell.zest-cell .zest-heatmap > .zest-level-0 { fill-opacity: .14; }
    ${table} .row.selected .cell.zest-cell .zest-heatmap > .zest-curve-line { fill: none; stroke: currentColor; }
    ${table} .row.selected .cell :is(.zest-stars, .zest-title-rating) {
      --zest-star-on: color-mix(in srgb, currentColor 50%, var(--zest-mark, var(--zest-gold)));
      --zest-star-off: color-mix(in srgb, currentColor 45%, transparent);
    }
    ${table} .row.selected .cell.zest-status .zest-status-dot { --zest-mark: currentColor; }
    ${table} .row.selected .cell.zest-status .zest-status-none { opacity: .55; }
    ${table}:focus-within .row.selected .cell :is(.zest-dot, .zest-annot-stack) { box-shadow: 0 0 0 1px currentColor; }
`;

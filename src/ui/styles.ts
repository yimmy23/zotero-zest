import { AI_CSS } from "./aiStyles";
import { MARKS_CSS } from "./marks";
import { NOTICE_CSS } from "./notices";
import { TAG_TREE_CSS } from "./tagTreeStyles";
import { PANE_CSS } from "./paneStyles";
import { config } from "../../package.json";
import { ACCENT_FALLBACK, accentColor } from "./accent";
import { createDOMOwnership } from "../utils/domOwnership";

const ownership = createDOMOwnership();
const styles = new WeakMap<Window, { node: HTMLElement; root: HTMLElement }>();
const ACCENT_KEY = "style:--zest-accent";
const FLAGS_KEY = "class:zest-hide-title-swatches";

/**
 * One stylesheet for all plugin UI, injected per main window.
 *
 * Design rules (they are what makes things look native — keep them):
 * - Zotero CSS variables only (--fill-*, --accent-*, --material-*,
 *   --zotero-font-size); never hardcode greys. Light/dark come for free.
 * - Icons are context-fill/context-stroke SVGs.
 * - Secondary text one notch smaller: calc(var(--zotero-font-size) * .923).
 * - Buttons set background-COLOR, never the `background` shorthand (it
 *   resets background-image and blanks icons).
 * - Never move DOM under a hovering pointer; keep hint rows always present.
 */
/** write the accent onto the root element; the stylesheet derives the rest */
export function applyAccent(win: Window) {
  const root = styles.get(win)?.root;
  if (!root || !ownership.owns(root, ACCENT_KEY)) return;
  const color = accentColor();
  if (root.style.getPropertyValue("--zest-accent") === color) return;
  root.style.setProperty("--zest-accent", color);
}

/** re-read the preference into every open main window */
export function syncAccent() {
  for (const win of Zotero.getMainWindows()) {
    try {
      applyAccent(win as unknown as Window);
    } catch {
      // window closing
    }
  }
}

export function registerStyles(win: Window) {
  const doc = win.document;
  const id = `${config.addonRef}-styles`;
  const existing = styles.get(win);
  if (existing && doc.getElementById(id) === existing.node) return;
  if (existing && !ownership.owns(existing.root, ACCENT_KEY)) return;
  const root = doc.documentElement as HTMLElement | null;
  if (!root) return;
  // Replace the old node; its owner retains that exact reference for teardown.
  const previousNode = doc.getElementById(id);
  previousNode?.remove();
  // Before ownership tracking (1.0.10), these values belonged to the old
  // stylesheet. Its teardown removed them; they are not Zotero's baseline.
  // Modern copies pass their original baseline through ownership.claim().
  const accent = previousNode
    ? ""
    : root.style.getPropertyValue("--zest-accent");
  const priority = root.style.getPropertyPriority("--zest-accent");
  ownership.claim(root, ACCENT_KEY, () => {
    if (accent) root.style.setProperty("--zest-accent", accent, priority);
    else root.style.removeProperty("--zest-accent");
  });
  const hideSwatches =
    !previousNode && root.classList.contains("zest-hide-title-swatches");
  ownership.claim(root, FLAGS_KEY, () => {
    root.classList.toggle("zest-hide-title-swatches", hideSwatches);
  });
  const style = doc.createElement("style");
  style.id = id;
  style.textContent = `
    /* ---------- accent ----------
       A blue close to Zotero's own, so Zest reads as part of it. On a
       selected row, which Zotero paints in the system's selection blue, the
       marks below switch to the row's text colour instead.
       Every Zest surface below is drawn from these tokens; --zest-accent
       itself is written onto the root element from the ui.accent preference
       (see applyAccent), so the user can retune the whole plugin from one
       colour picker. */
    :root {
      --zest-control-radius: 5px;
      /* text on a filled accent button: black or white, by how light the
         accent the user picked is */
      --zest-on-accent: lab(from var(--zest-accent) calc((62 - l) * 100) 0 0);
      --zest-accent: ${ACCENT_FALLBACK};
      /* one step away from the background: mixing toward the theme's TEXT
         colour darkens it in the light theme and lightens it in the dark one,
         so a histogram bar or a hover outline stays visible in both. Nothing
         puts white text on this token — filled surfaces use the washes below,
         which keep the row's own text colour. */
      --zest-accent-strong: color-mix(in srgb, var(--zest-accent) 72%, var(--fill-primary, #000));
      /* the translucent wash: selected rows and other filled surfaces let the
         row underneath show through instead of covering it */
      --zest-accent-wash: color-mix(in srgb, var(--zest-accent) 26%, transparent);
      --zest-accent-wash-strong: color-mix(in srgb, var(--zest-accent) 42%, transparent);
    }

    ${MARKS_CSS}
    ${AI_CSS}
    /* ---------- item-tree cells ---------- */
    .virtualized-table .cell.zest-cell { display: flex; align-items: center; position: relative; overflow: hidden; }
    .virtualized-table .cell.zest-cell > .cell-text { position: relative; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .zest-visually-hidden { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    .virtualized-table .cell.zest-cell { font-variant-numeric: tabular-nums; }

    /* Title: unread in bold, page heat as a thin strip under the text */
    .virtualized-table .cell.primary.zest-unread .cell-text { font-weight: 600; }
    .virtualized-table .cell.primary.zest-heat-cell { background-repeat: no-repeat; background-size: 100% 2px; background-position: 0 100%; background-origin: content-box; }

    /* Status dot (see ui/marks.ts). A pseudo-element widens the click target
       so the picker opens without pixel-hunting. */
    .virtualized-table .cell.zest-status .zest-status-dot { margin-inline-end: 6px; cursor: pointer; position: relative; }
    .virtualized-table .cell.zest-status .zest-status-dot::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; }
    .virtualized-table .cell.zest-status .zest-status-dot:hover { outline: 2px solid var(--fill-quinary); outline-offset: 1px; }
    .virtualized-table .cell.zest-status .zest-status-auto-text { color: var(--fill-secondary); }

    /* Rating stars: CSS-only hover preview */
    .virtualized-table .cell.zest-rating .zest-stars { display: inline-flex; flex: 0 0 auto; gap: 0; line-height: 1; letter-spacing: 0; }
    .virtualized-table .cell.zest-rating .zest-star { color: var(--fill-quarternary); cursor: pointer; font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .virtualized-table .cell.zest-rating .zest-star.on { color: var(--zest-mark, var(--zest-gold)); }
    .virtualized-table .row:not(:hover):not(.selected) .cell.zest-rating .zest-stars-empty { opacity: 0; }
    .virtualized-table .cell.zest-rating .zest-stars:hover .zest-star { color: var(--fill-quarternary); }
    .virtualized-table .cell.zest-rating .zest-stars:hover .zest-star:hover,
    .virtualized-table .cell.zest-rating .zest-stars:hover .zest-star:has(~ .zest-star:hover) { color: var(--zest-mark, var(--zest-gold)); }

    /* Title rating: display only. The duplicate class is only put on a native
       emoji swatch after its RAW tag was proved to be a legacy rating. */
    .virtualized-table .cell.primary .zest-title-rating { display: inline-flex; flex: 0 0 auto; gap: 0; margin-inline-end: 4px; line-height: 1; letter-spacing: 0; }
    .virtualized-table .cell.primary .zest-title-rating .zest-title-rating-star { color: var(--zest-mark, var(--zest-gold)); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .virtualized-table .cell.primary .tag-swatch.emoji.zest-title-rating-duplicate { display: none !important; }

    /* Annotations: histogram, colour shares or dots, then the count */
    .virtualized-table .cell.zest-annots > .cell-text { margin-inline-start: 5px; }
    .virtualized-table .cell.zest-annots .zest-annot-bars { flex: 0 0 auto; width: 44px; height: 11px; overflow: visible; fill: var(--zest-mark, var(--zest-accent)); fill-opacity: .6; }
    .virtualized-table .cell.zest-annots .zest-annot-stack { display: flex; gap: 1px; flex: 0 0 auto; width: 44px; height: 6px; border-radius: 3px; overflow: hidden; }
    .virtualized-table .cell.zest-annots .zest-annot-stack > span { flex: 1 1 0; background-color: var(--zest-mark); }
    .virtualized-table .cell.zest-annots .zest-annot-dots { display: inline-flex; gap: 2px; }

    /* Author marks: decoration only, never part of the sort key */
    .virtualized-table .cell.zest-authors .zest-author-self,
    .virtualized-table .cell.zest-firstauthor .zest-author-self,
    .virtualized-table .cell.zest-lastauthor .zest-author-self { font-weight: 600; }
    .virtualized-table .cell .zest-author-mark { color: var(--fill-secondary); }

    /* Coloured tags */
    .virtualized-table .cell.zest-tags :is(.zest-dot, .zest-tag-emoji) { margin-inline-end: 4px; }
    .virtualized-table .cell.zest-tags .zest-tag-emoji { font-size: calc(var(--zotero-font-size, 13px) * .923); }

    /* Numbers line up on the right. A count we have not refreshed in a while
       is dimmed, not hidden. */
    .virtualized-table .cell:is(.zest-if, .zest-citations) { justify-content: flex-end; gap: .4em; }
    .virtualized-table .cell.zest-if > .zest-if-kind { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; opacity: .65; font-size: .85em; white-space: nowrap; }
    .virtualized-table .cell.zest-if > .cell-text { flex: 0 0 auto; }
    .virtualized-table .cell.zest-citations .zest-stale { opacity: .55; }

    /* On the selected row, which Zotero paints in the system's selection
       colour, marks that are drawn in the accent follow the text; labels and
       status dots keep their colours on a light ground. */
    .virtualized-table .row.selected .cell.zest-reading .zest-bars-read { fill: currentColor; fill-opacity: .85; }
    .virtualized-table .row.selected .cell.zest-reading .zest-bars-rest { fill: currentColor; fill-opacity: .5; }
    .virtualized-table .row.selected .cell.primary.zest-heat-cell { --zest-mark: currentColor; }
    .virtualized-table .row.selected .cell.zest-annots .zest-annot-bars { fill: currentColor; }
    .virtualized-table .row.selected .cell.zest-rating .zest-stars:not(:hover) .zest-star:not(.on) { color: currentColor; opacity: .45; }
    .virtualized-table .row.selected .cell.zest-status .zest-status-dot { outline: 1.5px solid var(--material-background, #fff); background-color: var(--material-background, #fff); }
    .virtualized-table .row.selected .cell.zest-status .zest-status-dot:is(.zest-status-read, .zest-status-custom) { background-color: var(--zest-mark); }

    .zest-icon { flex: 0 0 auto; }
    ${TAG_TREE_CSS}
    /* toolbar button: Zotero's own chrome.
       fill:currentColor + context-properties is exactly what Zotero does
       for #zotero-tb-add and friends, so the mark tracks the toolbar colour
       (light, dark, and the disabled/hover states) instead of being fixed. */
    .zest-tb-menu {
      fill: currentColor;
      -moz-context-properties: fill, fill-opacity;
    }

    ${PANE_CSS}
    ${NOTICE_CSS}
    /* Optional: hide swatches in the Title cell when the Tags column shows them */
    :root.zest-hide-title-swatches :is(#zotero-items-tree, .zotero-items-tree) .cell.primary .tag-swatch,
    :root.zest-hide-title-swatches :is(#zotero-items-tree, .zotero-items-tree) .cell.primary .colored-tag-swatches { display: none !important; }
  `;
  root.appendChild(style);
  styles.set(win, { node: style, root });
  applyAccent(win);
}

export function unregisterStyles(win: Window) {
  const state = styles.get(win);
  if (!state) return;
  styles.delete(win);
  state.node.remove();
  ownership.release(state.root, ACCENT_KEY);
  ownership.release(state.root, FLAGS_KEY);
}

export function applyRootFlags(win: Window, hideTitleSwatches: boolean) {
  const root = styles.get(win)?.root;
  if (root && ownership.owns(root, FLAGS_KEY))
    root.classList.toggle("zest-hide-title-swatches", hideTitleSwatches);
}

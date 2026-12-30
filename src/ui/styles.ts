import { AI_CSS } from "./aiStyles";
import { MARKS_CSS } from "./marks";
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

    /* Reading: heat strip under the duration text */
    .virtualized-table .cell.zest-reading .zest-heat {
      position: absolute; inset: 3px 6px; border-radius: 3px; pointer-events: none;
      background-repeat: no-repeat; background-size: 100% 100%;
    }
    .virtualized-table .cell.zest-reading > .cell-text { font-variant-numeric: tabular-nums; }

    /* Title decoration (optional): heat as cell background, unread bold */
    .virtualized-table .cell.primary.zest-heat-cell { background-repeat: no-repeat; background-size: 100% 100%; background-origin: padding-box; }
    .virtualized-table .cell.primary.zest-unread .cell-text { font-weight: 600; }

    /* Status dot (see ui/marks.ts). A pseudo-element widens the click target
       so the picker opens without pixel-hunting. */
    .virtualized-table .cell.zest-status .zest-status-dot { margin-inline-end: 6px; cursor: pointer; position: relative; }
    .virtualized-table .cell.zest-status .zest-status-dot::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; }
    .virtualized-table .cell.zest-status .zest-status-dot:hover { outline: 2px solid var(--fill-quinary); outline-offset: 1px; }
    .virtualized-table .cell.zest-status .zest-status-auto-text { color: var(--fill-secondary); }

    /* Rating stars: CSS-only hover preview */
    .virtualized-table .cell.zest-rating .zest-stars { display: inline-flex; flex: 0 0 auto; gap: 0; line-height: 1; letter-spacing: 0; }
    .virtualized-table .cell.zest-rating .zest-star { color: var(--fill-quinary); cursor: pointer; font-size: calc(var(--zotero-font-size, 13px) * .9); }
    .virtualized-table .cell.zest-rating .zest-star.on { color: var(--zest-star-color, var(--accent-yellow)); }
    .virtualized-table .row:not(:hover):not(.selected) .cell.zest-rating .zest-stars-empty { opacity: 0; }
    .virtualized-table .cell.zest-rating .zest-stars:hover .zest-star { color: var(--fill-quinary); }
    .virtualized-table .cell.zest-rating .zest-stars:hover .zest-star:hover,
    .virtualized-table .cell.zest-rating .zest-stars:hover .zest-star:has(~ .zest-star:hover) { color: var(--zest-star-color, var(--accent-yellow)); }

    /* On the selection colour the faint empty stars and the green IF marks vanish; follow the text. */
    .virtualized-table .row.selected .cell.zest-rating .zest-stars:not(:hover) .zest-star:not(.on) { color: currentColor; opacity: .45; }
    .virtualized-table .row.selected .cell.zest-if .zest-if-point { background-color: currentColor; outline-color: currentColor; }
    .virtualized-table .row.selected .cell.zest-if .zest-if-percentile::before { opacity: .5; }
    .virtualized-table .row.selected .cell.zest-annots .zest-annot-bars { fill: currentColor; }
    .virtualized-table .row.selected .cell.zest-status .zest-status-dot { border-color: currentColor; }
    .virtualized-table .row.selected .cell.zest-status .zest-status-read { background-color: currentColor; }
    .virtualized-table .row.selected .cell.zest-status .zest-status-in-progress { background-image: linear-gradient(90deg, currentColor 50%, transparent 50%); }
    .virtualized-table .row.selected .cell.zest-reading .zest-heat { filter: brightness(0) invert(1); opacity: .45; }

    /* Title rating: display-only and deliberately independent from native
       selection/icon/tag/title styles. The duplicate class is only put on a
       native emoji swatch after its RAW tag was proved to be a legacy rating. */
    .virtualized-table .cell.primary .zest-title-rating { display: inline-flex; flex: 0 0 auto; gap: 0; margin-inline-end: 4px; line-height: 1; letter-spacing: 0; }
    .virtualized-table .cell.primary .zest-title-rating .zest-title-rating-star { color: var(--zest-star-color, var(--accent-yellow)); font-size: calc(var(--zotero-font-size, 13px) * .9); }
    .virtualized-table .cell.primary .tag-swatch.emoji.zest-title-rating-duplicate { display: none !important; }

    /* Annotations: histogram / colour stack / dots */
    .virtualized-table .cell.zest-annots .zest-annot-bars {
      flex: 0 0 auto; width: 44px; height: 11px; margin-inline-end: 5px; overflow: visible;
      fill: var(--zest-accent-strong); opacity: .85;
    }
    .virtualized-table .cell.zest-annots .zest-annot-stack {
      flex: 0 0 auto; width: 44px; height: 8px; margin-inline-end: 5px; border-radius: 2px;
      background-repeat: no-repeat; background-size: 100% 100%;
    }
    .virtualized-table .cell.zest-annots .zest-annot-dots { display: inline-flex; gap: 2px; margin-inline-end: 5px; }
    .virtualized-table .cell.zest-annots .zest-annot-dot { width: 7px; height: 7px; border-radius: 50%; }
    .virtualized-table .cell.zest-annots > .cell-text { font-variant-numeric: tabular-nums; }

    /* Author marks: decoration only, never part of the sort key */
    .virtualized-table .cell.zest-authors .zest-author-self,
    .virtualized-table .cell.zest-firstauthor .zest-author-self,
    .virtualized-table .cell.zest-lastauthor .zest-author-self { font-weight: 600; }
    .virtualized-table .cell .zest-author-mark { color: var(--fill-secondary); }

    /* Citations: a count we have not refreshed in a while is dimmed, not hidden */
    .virtualized-table .cell.zest-citations > .cell-text { font-variant-numeric: tabular-nums; }
    .virtualized-table .cell.zest-citations .zest-stale { opacity: .55; }

    /* Tags (native swatch markup) */
    .virtualized-table .cell.zest-tags .tag-swatch { margin-inline-end: 3px; }
    .virtualized-table .cell.zest-tags .tag-swatch.emoji { font-size: calc(var(--zotero-font-size, 13px) * .923); }

    /* #Tags badges */
    .virtualized-table .cell.zest-texttags .zest-badges { display: inline-flex; gap: 4px; min-width: 0; overflow: hidden; }

    /* Journal ranks and IF with a verified JCR percentile below the number.
       The 8px painted ring includes outline + offset. Its 9px slot leaves
       half a pixel clear at each edge of Zotero's clipped cell. */
    .virtualized-table .cell.zest-pubtags .zest-rank-badge { font-variant-numeric: tabular-nums; }
    .virtualized-table .cell.zest-if { flex-direction: column; justify-content: center; }
    .virtualized-table .cell.zest-if > .cell-text {
      flex: 0 1 auto; max-width: 100%; font-variant-numeric: tabular-nums; text-align: center;
    }
    .virtualized-table .cell.zest-if.zest-if-with-percentile > .cell-text { line-height: 1; }
    .virtualized-table .cell.zest-if.zest-if-alternative {
      flex-direction: row; align-items: center; gap: .25em;
    }
    .virtualized-table .cell.zest-if .zest-if-kind {
      order: -1; flex: 0 0 auto; max-width: 55%; overflow: hidden; text-overflow: ellipsis;
      color: inherit; font-size: .8em; font-weight: 600; white-space: nowrap; pointer-events: none;
    }
    .virtualized-table .cell.zest-if .zest-if-percentile {
      position: relative; flex: 0 0 9px; width: calc(100% - 12px); max-width: 56px; min-width: 0;
      pointer-events: none;
    }
    .virtualized-table .cell.zest-if .zest-if-percentile::before {
      content: ""; position: absolute; inset: 4px 0 auto; height: 1px;
      background-color: currentColor; opacity: .24;
    }
    .virtualized-table .cell.zest-if .zest-if-point {
      position: absolute; top: 2.5px; width: 4px; height: 4px; border-radius: 50%;
      transform: translateX(-50%); background-color: var(--zest-accent-strong);
    }
    .virtualized-table .cell.zest-if .zest-if-point.zest-if-top {
      outline: 1px solid var(--zest-accent-strong); outline-offset: 1px;
    }
    .virtualized-table .cell.zest-if .zest-if-range {
      position: absolute; top: 3px; height: 3px; border-radius: 2px;
      background-color: currentColor; opacity: .65;
    }
    .virtualized-table .cell.zest-if .zest-if-multiple .zest-if-point {
      background-color: currentColor; opacity: .85;
    }

    /* icons: stroked, inherit the text colour, never add a shadow */
    .zest-icon { flex: 0 0 auto; }
    .zest-tagtree-btn { display: inline-flex; align-items: center; gap: 5px; box-shadow: none; }

    /* ---------- nested tag tree ---------- */
    /* Zotero styles #zotero-tag-selector with display:flex, which beats the
       UA sheet's [hidden]{display:none} — so hiding it needs our own rule. */
    :is(#zotero-tag-selector, .zotero-tag-selector)[hidden] { display: none !important; }
    .zest-tagtree { display:flex; flex-direction:column; min-height:0; min-width:0; flex:1 1 auto; overflow:hidden; color:var(--fill-primary); }
    .zest-tagtree, .zest-tagtree * { box-sizing:border-box; }
    .zest-tagtree[hidden], .zest-tagtree [hidden] { display:none; }
    /* on the "All" tab our root is only the tab row — the native tag list
       below it needs every remaining pixel */
    .zest-tagtree.zest-tagtree-baronly { flex: 0 0 auto; }
    .zest-tagtree-tabs {
      display:flex; flex:1 1 auto; min-width:0; padding:2px; gap:2px;
      border-radius:7px; background-color:var(--fill-quinary);
    }
    .zest-tagtree-tab {
      appearance:none; border:1px solid transparent; background-color:transparent; cursor:pointer;
      display:flex; align-items:center; justify-content:center; flex:1 1 auto; min-width:0;
      gap:3px; min-height:24px; margin:0; padding:2px 3px; border-radius:var(--zest-control-radius);
      color:var(--fill-secondary); font:inherit; font-size:calc(var(--zotero-font-size,13px)*.846);
    }
    .zest-tagtree-tab span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .zest-tagtree-tab:hover { color: var(--fill-primary); }
    .zest-tagtree-tab.selected {
      background-color: var(--material-background, var(--fill-quarternary));
      color:var(--fill-primary); border-color:var(--fill-quinary); font-weight:600;
    }
    .zest-tagtree-tab:focus-visible {
      outline:2px solid var(--color-focus-border, var(--fill-primary)); outline-offset:-2px;
    }
    .zest-tagtree-bar {
      display:flex; align-items:center; gap:3px; padding:5px 7px 3px; flex:0 0 auto; min-width:0;
    }
    .zest-tagtree-btn {
      appearance:none; border:1px solid transparent; border-radius:var(--zest-control-radius); margin:0; padding:0;
      width:25px; height:25px; flex:0 0 auto; justify-content:center; cursor:pointer;
      background-color:transparent; color:var(--fill-secondary); box-shadow:none;
    }
    .zest-tagtree-btn:hover { background-color: var(--fill-quinary); }
    .zest-tagtree-btn:disabled { opacity:.45; cursor:default; }
    .zest-tagtree-searchbar {
      display:flex; align-items:center; gap:5px; flex:0 0 auto; min-width:0;
      margin:2px 8px 5px; padding:1px 6px; border:1px solid var(--fill-quinary);
      border-radius:var(--zest-control-radius); background-color:var(--material-background,transparent); color:var(--fill-secondary);
    }
    .zest-tagtree-searchbar:focus-within { border-color:var(--fill-secondary); }
    .zest-tagtree-search {
      appearance:none; flex:1 1 auto; width:0; min-width:0; margin:0; padding:4px 0;
      border:0; outline:none; background-color:transparent; box-shadow:none;
      color:var(--fill-primary); font:inherit; font-size:calc(var(--zotero-font-size,13px)*.923);
    }
    .zest-tagtree-searchbar .zest-search-clear { width:19px; height:19px; }
    .zest-tagtree-scroll { flex:1 1 auto; min-height:0; min-width:0; overflow:auto; border-top:1px solid var(--fill-quinary); }
    .zest-tagtree-selection { display:flex; align-items:center; gap:5px; padding:5px 8px; border-bottom:1px solid var(--fill-quinary); }
    .zest-tagtree-count { flex:0 0 auto; white-space:nowrap; color:var(--fill-secondary); font-size:calc(var(--zotero-font-size,13px)*.846); }
    .zest-tagtree-chips { display:flex; flex:1 1 auto; gap:4px; min-width:0; overflow:auto; scrollbar-width:thin; }
    .zest-tagtree-chip { appearance:none; display:inline-flex; align-items:center; flex:0 0 auto; max-width:100%; gap:6px; margin:0; padding:3px 6px; border:1px solid var(--fill-quinary); border-radius:var(--zest-control-radius); background-color:var(--fill-quinary); color:var(--fill-primary); font:inherit; font-size:calc(var(--zotero-font-size,13px)*.846); cursor:pointer; box-shadow:none; }
    .zest-tagtree-chip span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .zest-tagtree-chip:hover { border-color:var(--fill-tertiary); }
    .zest-tagtree-body { padding:4px 6px 6px; }
    .zest-tagtree-row {
      display:flex; align-items:center; min-width:0; gap:5px; min-height:26px;
      padding:3px 5px 3px calc(3px + var(--zest-tag-depth,0)*11px);
      border:1px solid transparent; cursor:pointer; border-radius:var(--zest-control-radius); white-space:nowrap;
      font-size:calc(var(--zotero-font-size,13px)*.923);
    }
    .zest-tagtree-branch .zest-tagtree-label { font-weight:550; }
    .zest-tagtree-row:hover { background-color: var(--fill-quinary); }
    .zest-tagtree-row:focus-visible {
      outline:2px solid var(--color-focus-border, var(--fill-primary)); outline-offset:-2px;
    }
    .zest-tagtree-row.selected { background-color:var(--fill-quinary); border-color:var(--fill-quarternary); color:var(--fill-primary); font-weight:600; }
    /* "not in this view" is a hint, not a disabled state: dimming the whole
       row to .55 put the label near 2:1 against the pane background, which is
       unreadable. Grey the TEXT one step instead and keep it legible. */
    .zest-tagtree-row.dim { color: var(--fill-secondary); }
    .zest-tagtree-row.dim .zest-tagtree-num { opacity: .8; }
    .zest-tagtree-row.disabled { color: var(--fill-tertiary); cursor: default; }
    .zest-tagtree-twisty { display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 18px; flex: 0 0 auto; color: var(--fill-secondary); }
    .zest-tagtree-row[aria-expanded="true"] .zest-tagtree-twisty > svg { transform: rotate(90deg); }
    .zest-tagtree-row.selected .zest-tagtree-twisty { color: inherit; }
    .zest-tagtree-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; }
    .zest-tagtree-emoji { flex: 0 0 auto; }
    .zest-tagtree-label { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; }
    .zest-tagtree-num { flex:0 0 auto; min-width:20px; padding:1px 4px; border-radius:4px; text-align:center; background-color:var(--fill-quinary); color:var(--fill-secondary); font-size:.85em; font-variant-numeric:tabular-nums; }
    .zest-tagtree-row.selected .zest-tagtree-num { color: inherit; opacity: .8; }
    .zest-tagtree-empty { padding:8px; color:var(--fill-secondary); font-size:calc(var(--zotero-font-size,13px)*.923); line-height:1.5; }
    .zest-tagtree-retry { display:block; margin:6px 0 0; padding:3px 8px; color:var(--fill-primary); border:1px solid var(--fill-quinary); border-radius:var(--zest-control-radius); background-color:var(--material-background,transparent); box-shadow:none; }

    /* toolbar button: Zotero's own chrome.
       fill:currentColor + context-properties is exactly what Zotero does
       for #zotero-tb-add and friends, so the mark tracks the toolbar colour
       (light, dark, and the disabled/hover states) instead of being fixed. */
    .zest-tb-menu {
      fill: currentColor;
      -moz-context-properties: fill, fill-opacity;
    }

    ${PANE_CSS}
    .zest-tagtree :is(button, summary) { border-radius: var(--zest-control-radius); }
    .zest-tagtree :is(button, input):focus-visible { outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: 2px; }

    /* ---------- "this list is filtered" line ---------- */
    .zest-filter-notice { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 4px 10px;
      border-bottom: 1px solid var(--fill-quinary); background: linear-gradient(var(--fill-quinary), var(--fill-quinary)) var(--material-background, Canvas); color: var(--fill-primary);
      font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .zest-filter-notice-text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.5; }
    .zest-filter-notice-clear { appearance: none; display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; margin: 0; padding: 2px 7px;
      border: 1px solid var(--fill-quarternary); border-radius: var(--zest-control-radius); box-shadow: none; cursor: pointer;
      background-color: var(--material-background, transparent); color: var(--fill-primary); font: inherit; line-height: 1.4; }
    .zest-filter-notice-clear:hover { background-color: var(--fill-quinary); }
    .zest-filter-notice-clear:focus-visible { outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: 1px; }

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

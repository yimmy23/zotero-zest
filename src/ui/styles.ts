import { config } from "../../package.json";
import { getPref } from "../utils/prefs";
import { createDOMOwnership } from "../utils/domOwnership";
import { TABS_SIDEBAR_STYLES } from "../tabs/sidebarStyles";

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
/** used until the preference is read (and by the two dialog windows) */
export const ACCENT_FALLBACK = "#40c463";

/** the accent the user picked, or the GitHub green Zest ships with */
export function accentColor(): string {
  const raw = String(getPref("ui.accent") || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : ACCENT_FALLBACK;
}

/** write the accent onto the root element; the stylesheet derives the rest */
export function applyAccent(win: Window) {
  const root = styles.get(win)?.root;
  if (!root || !ownership.owns(root, ACCENT_KEY)) return;
  const color = accentColor();
  if (root.style.getPropertyValue("--zest-accent") === color) return;
  root.style.setProperty("--zest-accent", color);
  // SVG graph colours are materialised attributes, unlike CSS consumers.
  // Repaint only this window's mounted views; never rebuild their graph data.
  win.dispatchEvent?.(new (win as any).CustomEvent("zest-accent-change"));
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
       Zotero paints the selected row with the system selection colour, which
       is blue on a default macOS/Windows theme — so the plugin's own accent
       has to sit away from it or it disappears the moment a row is selected.
       Every Zest surface below is drawn from these tokens; --zest-accent
       itself is written onto the root element from the ui.accent preference
       (see applyAccent), so the user can retune the whole plugin from one
       colour picker. */
    :root {
      --zest-control-radius: 8px;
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

    /* Status dot: filled = set by the user, ring = read from the data.
       The visible dot is 10px; a pseudo-element widens the click target so the
       picker opens without pixel-hunting. Every colour rule carries the same
       prefix as the base rule — a shorter selector would lose to the base
       rule's border shorthand and the ring would never show. */
    .virtualized-table .cell.zest-status .zest-status-dot {
      flex: 0 0 auto; width: 10px; height: 10px; margin-inline-end: 6px; border-radius: 50%;
      box-sizing: border-box; border: 2px solid var(--fill-quinary); cursor: pointer; position: relative;
    }
    .virtualized-table .cell.zest-status .zest-status-dot::before {
      content: ""; position: absolute; inset: -6px; border-radius: 50%;
    }
    /* New uses the SECONDARY grey: the tertiary one is a 30 % white in the
       dark theme, and a 2px ring of it disappears into the row */
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-new         { background-color: var(--fill-secondary); border-color: var(--fill-secondary); }
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-to-read     { background-color: var(--accent-teal); border-color: var(--accent-teal); }
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-in-progress { background-color: var(--accent-wood); border-color: var(--accent-wood); }
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-read        { background-color: var(--zest-accent); border-color: var(--zest-accent); }
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-not-reading { border-color: var(--fill-tertiary); }
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-custom      { background-color: var(--accent-yellow); border-color: var(--accent-yellow); }
    .virtualized-table .cell.zest-status .zest-status-dot.zest-status-auto        { background-color: transparent; }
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
    .zest-badge {
      display: inline-block; padding: 0 5px; border-radius: 6px; line-height: 1.45;
      font-size: calc(var(--zotero-font-size, 13px) * .923); white-space: nowrap;
      background-color: var(--fill-quinary); color: var(--fill-primary);
    }
    .zest-badge.zest-readable-text {
      color:var(--fill-primary); background-color:var(--material-background);
      background-color:color-mix(in srgb,rgb(var(--zest-badge-rgb)) calc(var(--zest-badge-opacity,.16)*100%),var(--material-background));
    }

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

    /* Journal detail stays inside the selected item's Zest side pane. */
    .zest-info-jcr { margin-top: 10px; padding-top: 4px; min-width: 0; border-top: 1px solid var(--fill-quinary);
      font-size: .85em; line-height: 1.5; overflow-wrap: anywhere; }
    .zest-info-jcr > .zest-info-jcr-summary { display: flex; align-items: center; justify-content: space-between; gap: 8px;
      min-height: 2.35em; list-style: none; cursor: pointer; color: var(--fill-secondary); border-radius: var(--zest-control-radius); }
    .zest-info-jcr > .zest-info-jcr-summary::marker { content: ""; }
    .zest-info-jcr > .zest-info-jcr-summary::after { content: ""; flex: 0 0 auto; width: .45em; height: .45em;
      margin-inline-end: 4px; border-inline-end: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(-45deg); }
    .zest-info-jcr[open] > .zest-info-jcr-summary::after { transform: rotate(45deg); margin-top: -3px; }
    .zest-info-jcr-categories { list-style: none; padding: 5px 0 1px; margin: 0; }
    .zest-info-jcr-category + .zest-info-jcr-category { margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--fill-quinary); }
    .zest-info-jcr-name { font-size: .92em; font-weight: 600; line-height: 1.4; color: var(--fill-primary); }
    .zest-info-jcr-values { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(6em, 100%), 1fr));
      gap: 6px 8px; padding: 0; margin: 5px 0 0; min-width: 0; }
    .zest-info-jcr-values > div { min-width: 0; }
    .zest-info-jcr-label { margin: 0 0 2px; color: var(--fill-secondary); font-size: .91em; }
    .zest-info-jcr-number { margin: 0; color: var(--fill-primary); font-size: 1.45em; font-weight: 500; line-height: 1.2; font-variant-numeric: tabular-nums; }
    .zest-info-jcr-total { color: var(--fill-secondary); font-size: .69em; font-weight: 400; }

    /* Collection count badge */
    #collection-tree .cell.primary .zest-count {
      margin-inline-start: auto; padding-inline-start: 6px;
      color: var(--fill-secondary); font-variant-numeric: tabular-nums;
      font-size: calc(var(--zotero-font-size, 13px) * .846);
    }

    /* icons: stroked, inherit the text colour, never add a shadow */
    .zest-icon { flex: 0 0 auto; }
    .zest-graph-title, .zest-graph-btn, .zest-info-btn, .zest-annot-copy,
    .zest-tabbar-btn, .zest-tabbar-close, .zest-tagtree-btn {
      display: inline-flex; align-items: center; gap: 5px; box-shadow: none;
    }

    /* ---------- nested tag tree ---------- */
    /* Zotero styles #zotero-tag-selector with display:flex, which beats the
       UA sheet's [hidden]{display:none} — so hiding it needs our own rule. */
    #zotero-tag-selector[hidden] { display: none !important; }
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

    /* toolbar button: Zotero's own chrome, one extra "graph is open" state.
       fill:currentColor + context-properties is exactly what Zotero does
       for #zotero-tb-add and friends, so the mark tracks the toolbar colour
       (light, dark, and the disabled/hover states) instead of being fixed. */
    #zest-tb-menu {
      border-radius: var(--zest-control-radius);
      fill: currentColor;
      -moz-context-properties: fill, fill-opacity;
    }
    #zest-tb-menu.zest-tb-on {
      background-color: var(--fill-quinary);
    }

    /* ---------- literature info panel ---------- */
    :is(.zest-info, .zest-annot-cards, .zest-tagtree, .zest-tabbar) :is(button, summary) {
      border-radius: var(--zest-control-radius);
    }
    /* read-only libraries: the controls stay visible (the values are real)
       but must not look clickable */
    .zest-info-btn:disabled, .zest-info-input:disabled {
      color: var(--fill-secondary); opacity: .6; cursor: default;
    }
    .zest-info-btn:disabled:hover { background-color: var(--fill-quinary); }
    .zest-info-stars.disabled .zest-info-star { cursor: default; }
    .zest-info-stars.disabled { opacity: .7; }
    .zest-info { display: flex; flex-direction: column; gap: 10px; padding: 4px 8px 12px; line-height: 1.5; }
    /* Zotero disables selection on chrome and native buttons by default. */
    .zest-info .zest-info-copyable, .zest-info button.zest-info-author { -moz-user-select: text; user-select: text; }
    .zest-info .zest-info-copyable:not(button) { cursor: text; }
    /* Native collapsible-section keeps the direct body in the layout while it
       closes. Keep our horizontal inset, but remove only our vertical inset so
       the collapsed section ends at the native header. */
    collapsible-section:not([open]) > [data-type="body"].zest-info,
    collapsible-section:not([open]) > [data-type="body"].zest-annot-cards { padding-block: 0; }
    .zest-info-card { min-width: 0; box-sizing: border-box; padding: 10px 12px;
      border: 1px solid var(--fill-quinary); border-radius: 9px;
      background-color: var(--material-background, transparent); }
    .zest-info-bibliography, .zest-info-workspace { display: flex; flex-direction: column; gap: 7px; }
    .zest-info-bibliography { gap: 12px; }
    .zest-info-group-title { color: var(--fill-secondary); font-weight: 600; font-size: .9em; margin-bottom: 1px; }
    .zest-info-row { display: grid; grid-template-columns: minmax(0, 5em) minmax(0, 1fr);
      align-items: start; gap: 3px 7px; min-width: 0; }
    .zest-info-heading { display: block; padding-bottom: 5px; }
    .zest-info-heading > .zest-info-key { display: none; }
    .zest-info-divider { border-top: 1px solid var(--fill-quinary); padding-top: 6px; margin-top: 1px; }
    .zest-info-key {
      min-width: 0; padding-top: 2px; color: var(--fill-secondary);
      font-size: calc(var(--zotero-font-size, 13px) * .923); overflow-wrap: anywhere;
    }
    .zest-info-value { min-width: 0; overflow-wrap: anywhere; }
    .zest-info-citation-key { grid-template-columns: fit-content(40%) minmax(0, 1fr); }
    .zest-info-citation-key-controls { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 4px; }
    .zest-info-citation-key-value { font-family: monospace; }
    .zest-info-citation-key-value.zest-info-placeholder { font-family: inherit; color: var(--fill-secondary); }
    .zest-info-citation-key-controls > .zest-info-btn { margin: 0; }
    .zest-info-citation-key-message { grid-column: 1 / -1; color: var(--fill-secondary); font-size: .82em; }
    .zest-info-metadata { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; }
    .zest-info-metadata > .zest-info-key { grid-column: 1; grid-row: 1; padding: 0; font-size: .82em; font-weight: 500; }
    .zest-info-metadata > .zest-info-value { grid-column: 1 / -1; grid-row: 2; }
    .zest-info-metadata > .zest-info-metadata-toggle { grid-column: 2; grid-row: 1; margin: 0; padding: 0; font-size: .82em; text-decoration: none; }
    .zest-info-source { padding-bottom: 10px; border-bottom: 1px solid var(--fill-quinary); }
    .zest-info-venue-name { font-weight: 500; line-height: 1.45; }
    .zest-info-author-entry { display: inline-flex; align-items: baseline; max-width: 100%; vertical-align: top; }
    .zest-info-author-separator { white-space: pre; }
    .zest-info-author-role { flex-shrink: 0; margin-inline-start: 5px; font-size: .76em; color: var(--fill-secondary); white-space: nowrap; }
    .zest-info-author-entry[hidden], .zest-info-institutions > li[hidden] { display: none; }
    .zest-info-author, .zest-info-star, .zest-info-heat-seg { appearance: none; margin: 0; padding: 0; min-width: 0; border: 0; background: transparent; font: inherit; color: inherit; }
    .zest-info-author { max-width: 100%; text-align: start; white-space: normal; overflow-wrap: anywhere; cursor: pointer; border-radius: var(--zest-control-radius); }
    .zest-info-author:hover { text-decoration: underline; text-underline-offset: 3px; }
    .zest-info-institutions { margin: 0; padding: 0; list-style: none; font-size: .92em; line-height: 1.5; color: var(--fill-secondary); }
    .zest-info-institutions > li { margin: 0; padding-inline-start: 9px; border-inline-start: 2px solid var(--fill-quinary); }
    .zest-info-institutions > li + li { margin-top: 5px; }
    .zest-info-institution-roles { display: inline-flex; flex-wrap: wrap; gap: 3px;
      margin-inline-start: 6px; vertical-align: baseline; }
    .zest-info-institution-role { display: inline-block; border: 1px solid var(--fill-quinary);
      border-radius: 4px; padding: 0 4px; font-size: .78em; line-height: 1.6;
      color: var(--fill-primary); white-space: nowrap; background-color: var(--fill-quinary); }
    .zest-info-institution-role[data-role="corresponding"] { border-color: var(--fill-tertiary);
      background-color: transparent; }
    .zest-info-institution-role[data-role="last"] { border-style: dashed;
      color: var(--fill-secondary); background-color: transparent; }
    .zest-info-citations { display: flex; align-items: baseline; gap: 8px; }
    .zest-info-citations > .zest-info-key { flex: 0 0 auto; font-size: .82em; }
    .zest-info-citations > .zest-info-controls { flex: 1; }
    .zest-info-citation-count { font-variant-numeric: tabular-nums; font-weight: 600; margin-inline-end: 8px; }
    .zest-info-provenance { color: var(--fill-secondary); font-size: .88em; }
    .zest-info-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 7px; }
    .zest-info-controls > .zest-info-value { flex: 1 1 8em; }
    .zest-info-venue { display: flex; flex-direction: column; gap: 3px; }
    .zest-info-ranks { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 4px; min-width: 0; }
    .zest-info-ranks > .zest-rank-badge { flex: 0 0 auto; max-width: 100%; }
    .zest-info-btn, .zest-info-link, .zest-affiliations-fetch, .zest-abstract-fetch {
      appearance: none; margin: 0; border: 1px solid transparent; border-radius: var(--zest-control-radius); padding: 2px 6px; cursor: pointer;
      background-color: var(--fill-quinary); color: var(--fill-primary);
      font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .923); line-height: 1.4;
    }
    .zest-info-btn:not(:disabled):hover, .zest-info-link:hover, .zest-affiliations-fetch:not(:disabled):hover, .zest-abstract-fetch:not(:disabled):hover { background-color: var(--fill-quarternary, var(--fill-quinary)); border-color: var(--fill-quarternary); }
    .zest-affiliations-fetch:disabled, .zest-abstract-fetch:disabled { cursor: default; color: var(--fill-secondary); }
    .zest-info-text-toggle { appearance: none; margin: 2px 0 0; padding: 1px 0; border: 0;
      background: transparent; font: inherit; font-size: .88em; color: var(--fill-secondary); cursor: pointer;
      text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--fill-quarternary); }
    .zest-info-text-toggle:hover { color: var(--fill-primary); text-decoration-color: currentColor; }
    .zest-info-feedback { display: block; color: var(--fill-secondary); font-size: calc(var(--zotero-font-size, 13px) * .923); }
    .zest-info-feedback:empty { display: none; }
    .zest-info-citation-feedback { flex: 1 0 100%; }
    .zest-info-remark-feedback { grid-column: 2; }
    .zest-info:focus-visible,
    .zest-info :is(button, input, textarea, summary):focus-visible,
    .zest-annot-copy:focus-visible,
    .zest-tabbar :is(button, input):focus-visible,
    .zest-tagtree :is(button, input):focus-visible {
      outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: 2px;
    }
    .zest-info-stars { display: inline-flex; flex: 0 0 auto; gap: 1px; white-space: nowrap; }
    .zest-info-star { cursor: pointer; color: var(--fill-quinary); }
    .zest-info-star.on { color: var(--zest-star-color, var(--accent-yellow)); }
    .zest-info-input {
      width: 100%; box-sizing: border-box; min-width: 0; margin: 0; padding: 3px 6px; border-radius: var(--zest-control-radius); font: inherit;
      border: 1px solid var(--fill-quarternary);
      background-color: var(--material-background, transparent); color: var(--fill-primary);
      resize: vertical; min-height: 3.5em; max-height: 14em; line-height: 1.5;
    }
    .zest-info-heat { display: flex; height: 14px; gap: 1px; border-radius: 4px; overflow: hidden; }
    .zest-info-heat-seg { flex: 1 1 auto; cursor: pointer; background-color: transparent; }
    .zest-info-heat-seg:hover { outline: 1px solid var(--zest-accent-strong); outline-offset: -1px; }
    .zest-info-status { max-width: 100%; text-align: start; }
    .zest-info-status.zest-status-auto-text { color: var(--fill-secondary); }
    .zest-info-open { display: block; padding: 0 3px; }
    .zest-info-open > .zest-info-key { display: block; margin-bottom: 4px; }
    .zest-info-links { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
    .zest-info-link { background-color: transparent; border-color: var(--fill-quarternary);
      white-space: nowrap; max-width: 100%; }
    .zest-info-authors .zest-author-self { font-weight: 600; }
    .zest-info-authors .zest-author-mark { color: var(--fill-secondary); }
    .zest-info-title { display: block; max-width: 68ch; font-weight: 600; line-height: 1.45; font-size: 1.08em; text-wrap: pretty; }
    .zest-info-title .zest-info-original { font-weight: 400; color: var(--fill-secondary); margin-top: 6px; font-size: .95em; }
    .zest-info-abstract { font-size: 1em; }
    .zest-info-abstract > summary { cursor: pointer; color: var(--fill-primary); font-weight: 600; padding-block: 1px; }
    .zest-info-abstract-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 10px; margin-top: 7px; }
    .zest-info-abstract-source { color: var(--fill-secondary); font-size: .85em; overflow-wrap: anywhere; }
    .zest-abstract-fetch { border-color: var(--fill-quarternary); background-color: transparent; }
    .zest-info-abstract-text { max-width: 72ch; margin-top: 9px; white-space: normal; line-height: 1.7; overflow-wrap: anywhere; }
    .zest-info-abstract-text p { margin: 0 0 .85em; }
    .zest-info-abstract-text p:last-child { margin-bottom: 0; }
    .zest-info-abstract-text p > span { white-space: pre-wrap; }
    .zest-info-abstract-text ul, .zest-info-abstract-text ol { margin: 0 0 .85em; padding-inline-start: 1.7em; }
    .zest-info-abstract-text li { margin-block: .25em; white-space: pre-wrap; }
    .zest-info-abstract-text strong { font-weight: 600; }
    .zest-info-abstract-text code { font-size: .95em; }
    .zest-info-abstract-text p:has(> .zest-info-abstract-heading:only-child) { margin-bottom: .25em; }
    .zest-info-abstract-preview { max-height: 16em; overflow: hidden; mask-image: linear-gradient(to bottom, black calc(100% - 2em), transparent); }
    .zest-info-abstract-expand { margin-top: 6px; color: var(--fill-primary); }
    .zest-info-abstract-heading { display: block; margin-bottom: 2px; font-weight: 600; color: var(--fill-primary); }

    /* ---------- annotation locator cards ---------- */
    .zest-annot-cards { display: flex; flex-direction: column; gap: 8px; padding: 6px 12px 14px; }
    .zest-annot-filters { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 2px; }
    .zest-annot-chip {
      padding: 0 6px; border-radius: 4px; background-color: var(--fill-quinary);
      color: var(--fill-secondary); font-size: calc(var(--zotero-font-size, 13px) * .846);
    }
    .zest-annot-card {
      /* as in Zotero's own annotation list: a neutral card, and the
         annotation's colour only beside the text it marks */
      border: 1px solid var(--fill-quinary); border-radius: 6px; padding: 8px 10px;
      background-color: var(--material-background, transparent);
      cursor: default;
    }
    .zest-annot-text { border-inline-start: 2px solid var(--zest-readable-light, var(--zest-accent)); padding-inline-start: 8px; }
    @media (prefers-color-scheme: dark) {
      .zest-annot-text { border-inline-start-color: var(--zest-readable-dark, var(--zest-accent)); }
    }
    .zest-annot-clamped :is(.zest-annot-text, .zest-annot-comment) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; overflow: hidden; }
    .zest-annot-head { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
    .zest-annot-where {
      flex: 1 1 auto; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: calc(var(--zotero-font-size, 13px) * .923);
    }
    .zest-annot-actions { display:flex; flex-wrap:wrap; align-items:center; gap:5px; margin-top:8px; }
    .zest-annot-actions .zest-annotation-action { display:inline-flex; align-items:center; gap:4px; appearance:none; margin:0; border:1px solid var(--fill-quinary); border-radius:var(--zest-control-radius); padding:3px 7px; cursor:pointer; background-color:var(--material-background,transparent); color:var(--fill-primary); font:inherit; font-size:.86em; }
    .zest-annot-actions .zest-annotation-action:hover { background-color:var(--fill-quinary); }
    .zest-annot-actions .zest-annotation-action:focus-visible { outline:2px solid var(--color-focus-border,var(--fill-primary)); outline-offset:2px; }
    .zest-annot-actions .zest-annotation-action:disabled { opacity:.55; cursor:default; }
    .zest-annot-action-status { flex-basis:100%; color:var(--fill-secondary); font-size:.86em; }
    .zest-annot-action-status:empty { display:none; }
    .zest-annot-text,.zest-annot-comment { user-select:text; -moz-user-select:text; }
    .zest-annot-text { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
    .zest-annot-comment {
      margin-top: 6px; color: var(--fill-secondary); white-space: pre-wrap; overflow-wrap: anywhere;
      font-size: calc(var(--zotero-font-size, 13px) * .923);
    }
    .zest-annot-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .zest-annot-tag {
      padding: 0 5px; border-radius: 4px; background-color: var(--fill-quinary);
      font-size: calc(var(--zotero-font-size, 13px) * .846);
    }
    .zest-annot-empty { color: var(--fill-secondary); padding: 6px 0; font-size: calc(var(--zotero-font-size, 13px) * .923); }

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

    ${TABS_SIDEBAR_STYLES}

    /* ---------- graph pane ---------- */
    .zest-graph-splitter { border: 0; background-color: var(--fill-quinary); min-height: 3px; }
    .zest-graph-splitter:hover { background-color: var(--zest-accent-wash-strong); }
    .zest-graph-pane {
      position:relative;display:flex;flex-direction:column;min-height:160px;min-width:0;overflow:hidden;
      color:var(--fill-primary);background-color:var(--material-background);
      container:zest-graph / inline-size;
    }
    .zest-graph-pane[data-scheme="dark"] {color-scheme:dark;}
    .zest-graph-pane[data-scheme="light"] {color-scheme:light;}
    .zest-graph-pane:is([data-scheme="dark"],[data-scheme="light"]) {
      --material-background:Canvas;--color-background:Canvas;--fill-primary:CanvasText;
      --fill-secondary:color-mix(in srgb,CanvasText 69%,Canvas);
      --fill-tertiary:color-mix(in srgb,CanvasText 32%,Canvas);
      --fill-quinary:color-mix(in srgb,CanvasText 8%,Canvas);
      --material-button:Canvas;
    }
    .zest-graph-pane [hidden] {display:none!important;}
    .zest-graph-pane .zest-graph-btn,.zest-graph-pane .zest-graph-mode {max-height:none;}
    .zest-graph-inspector .zest-graph-detail-row .zest-graph-byline {margin-top:3px;line-height:1.35;}
    .zest-graph-inspector {scrollbar-width:thin;scrollbar-color:var(--fill-tertiary) transparent;}
    .zest-graph-header,.zest-graph-footer {
      display:flex;align-items:center;gap:6px;flex:0 0 auto;min-width:0;
      padding:7px 12px;font-size:calc(var(--zotero-font-size,13px) * .923);
    }
    .zest-graph-header {border-bottom:1px solid var(--fill-quinary);}
    .zest-graph-title {font-weight:600;gap:6px;white-space:nowrap;margin-inline-end:auto;}
    .zest-graph-range,.zest-graph-modes {
      display:inline-flex;align-items:center;padding:2px;gap:2px;max-width:100%;box-sizing:border-box;
      background-color:var(--fill-quinary);border-radius:var(--zest-control-radius,8px);
    }
    .zest-graph-range{margin-inline-end:auto;flex-shrink:0}
    .zest-graph-mode,.zest-graph-btn,.zest-graph-text-action,.zest-graph-detail-row {
      appearance:none;color:inherit;background-color:transparent;border:0;margin:0;
      font:inherit;line-height:1.35;cursor:pointer;padding:4px 9px;min-height:26px;max-height:none;height:auto;
      border-radius:calc(var(--zest-control-radius,8px) - 2px);
    }
    .zest-graph-mode,.zest-graph-btn {white-space:nowrap;}
    .zest-graph-btn svg {flex-shrink:0}
    .zest-graph-mode:is(.active,[aria-pressed="true"]) {
      background-color:var(--material-button,var(--material-background));font-weight:600;
      box-shadow:0 1px 2px rgb(0 0 0 / .14);
    }
    .zest-graph-pane :is(button,summary):hover:not(:disabled,[aria-pressed="true"]) {background-color:var(--fill-quinary);}
    .zest-graph-pane :is(button,summary):disabled {opacity:.5;cursor:default;}
    .zest-graph-pane :is(button,summary):focus-visible {outline:2px solid var(--color-focus-border,var(--zest-accent));outline-offset:1px;}
    .zest-graph-details[aria-expanded="true"] {color:var(--zest-accent-strong);background-color:var(--zest-accent-wash);}
    .zest-graph-details,.zest-graph-close {padding:4px 6px;min-width:26px;}
    .zest-graph-options {min-width:0;}
    .zest-graph-options > summary {display:flex;align-items:center;list-style:none;gap:7px;padding:4px 8px;box-sizing:border-box;}
    .zest-graph-options > summary::after {content:"";width:5px;height:5px;flex:none;border:solid currentColor;border-width:0 1.4px 1.4px 0;transform:translateY(-1px) rotate(45deg);}
    .zest-graph-options[open] > summary {background-color:var(--fill-quinary);}
    .zest-graph-options:not([open]) > .zest-graph-options-body {display:none;}
    .zest-graph-options-body {
      position:absolute;inset-inline-end:10px;top:calc(var(--zotero-font-size,13px) * 1.35 + 24px);
      max-height:calc(100% - var(--zotero-font-size,13px) * 1.35 - 35px);overflow:auto;z-index:5;
      box-sizing:border-box;width:max-content;max-width:calc(100% - 20px);
      padding:10px;display:flex;flex-direction:column;gap:10px;
      border:1px solid var(--fill-quinary);border-radius:var(--zest-control-radius,8px);
      background-color:var(--material-background);box-shadow:0 4px 14px rgb(0 0 0 / .16);
    }
    .zest-graph-options-body .zest-graph-modes,.zest-graph-actions {flex-wrap:wrap;max-width:100%;margin:0;flex-shrink:0;}
    .zest-graph-modes button{flex:1 1 auto;}
    .zest-graph-actions {display:flex;align-items:center;gap:6px;border-top:1px solid var(--fill-quinary);padding-top:6px;}
    .zest-graph-actions .zest-graph-btn {white-space:normal;}
    .zest-graph-stage {position:relative;display:flex;flex:1 1 auto;min-height:0;min-width:0;}
    .zest-graph-canvas {flex:1 1 auto;min-width:0;min-height:0;position:relative;overflow:hidden;background-color:var(--material-background);}
    .zest-graph-relationship:hover {stroke:var(--zest-accent);stroke-width:3;}
    .zest-graph-community:is(:hover,:focus-visible) {fill:var(--zest-accent-strong,var(--fill-primary));text-decoration:underline;}
    svg[data-level="overview"] .zest-graph-relationship[data-bridge]:not(:hover) {opacity:.2;}
    svg[data-level="groups"] .zest-graph-relationship[data-bridge]:not(:hover) {opacity:.52;}
    .zest-graph-inspector {box-sizing:border-box;flex:0 0 clamp(220px,32%,326px);min-width:0;overflow:auto;
      border-inline-start:1px solid var(--fill-quinary);padding:10px 15px 18px;
      font-size:calc(var(--zotero-font-size,13px) * .923);line-height:1.55;overflow-wrap:anywhere;background-color:var(--material-background);}
    .zest-graph-inspector-top,.zest-graph-detail-controls {display:flex;align-items:center;gap:5px;}
    .zest-graph-inspector-top {justify-content:space-between;color:var(--fill-secondary);}
    .zest-graph-detail-controls {margin-block:10px 14px;flex-wrap:wrap;}
    .zest-graph-detail-controls .zest-graph-btn {background-color:var(--fill-quinary);}
    .zest-graph-paper-title {font-weight:600;font-size:var(--zotero-font-size);line-height:1.46;margin-block:7px 3px;}
    .zest-graph-byline,.zest-graph-note {color:var(--fill-secondary);font-size:.94em;}
    .zest-graph-note {margin-block:8px;}
    .zest-graph-pane .zest-graph-reason,.zest-graph-pane .zest-graph-detail-row {display:block;width:100%;height:auto;max-height:none;box-sizing:border-box;padding:9px 0;border-top:1px solid var(--fill-quinary);
      text-align:start;line-height:1.5;margin-top:4px;white-space:normal;overflow-wrap:anywhere;border-radius:0;}
    .zest-graph-text-action{padding:3px 6px;color:var(--zest-accent-strong,var(--fill-primary));font-weight:550;}
    @container zest-graph (max-width: 590px) {
      .zest-graph-title {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}
      .zest-graph-header,.zest-graph-footer{padding-inline:7px;gap:3px;}
      .zest-graph-header .zest-graph-mode{padding-inline:6px;}
      .zest-graph-inspector {position:absolute;inset-block:0;inset-inline-end:0;width:min(74%,270px);z-index:2;}
      .zest-graph-help{display:none;}
    }
    @container zest-graph (max-width: 355px) {
      .zest-graph-header {flex-wrap:wrap;}
      .zest-graph-range {margin-inline-end:0;}
      .zest-graph-header,.zest-graph-footer{font-size:calc(var(--zotero-font-size,13px) * .846);}
    }
    .zest-graph-canvas > svg { position: absolute; inset: 0; }
    .zest-graph-canvas[aria-busy="true"] > svg { opacity: .35; }
    .zest-graph-message { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 7px; padding: 20px 28px;
      color: var(--fill-secondary); text-align: center; pointer-events: none;
      font-size: calc(var(--zotero-font-size, 13px) * .923); line-height: 1.5; }
    .zest-graph-message[hidden] { display: none; }
    .zest-graph-message strong { color: var(--fill-primary); font-weight: 500; }
    .zest-graph-message span { max-width: 38em; }
    .zest-graph-footer{border-top:1px solid var(--fill-quinary);color:var(--fill-secondary);font-size:calc(var(--zotero-font-size,13px)*.846);padding-block:5px;gap:9px;}
    .zest-graph-status {min-width:0;flex:1 1 auto;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;}
    .zest-graph-back {flex-shrink:0;}
    .zest-graph-relationship.is-direct {stroke-opacity:1;}
    .zest-graph-relationship.is-direct[stroke-dasharray] {stroke:var(--fill-secondary);}
    @supports (color: rgb(from red r g b / 1)) {
      .zest-graph-node[data-kind="item"]:not(.is-selected) {
        fill: rgb(from color-mix(in srgb, var(--fill-primary) 62%, var(--color-background)) r g b / 1);
      }
    }
    .zest-graph-node.is-neighbor {stroke:var(--zest-accent);stroke-width:1.4;}
    .zest-graph-help {min-width:0;max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .zest-graph-density{flex-shrink:0;}
    .zest-graph-node:focus-visible { outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: 4px; }
    .zest-graph-node.is-selected { fill: var(--zest-accent); stroke: var(--fill-primary); stroke-width: 1.75; }
    .zest-graph-label { font-size: calc(var(--zotero-font-size, 13px) * .846); }

    /* Optional: hide swatches in the Title cell when the Tags column shows them */
    :root.zest-hide-title-swatches #zotero-items-tree .cell.primary .tag-swatch,
    :root.zest-hide-title-swatches #zotero-items-tree .cell.primary .colored-tag-swatches { display: none !important; }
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

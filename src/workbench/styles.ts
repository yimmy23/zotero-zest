import { dialogThemeCSS } from "../ui/dialogTheme";
import { ICON_CSS } from "../ui/icons";

/** The window around the pages: a tab strip on Zotero's own chrome grey. */
export function workbenchCSS(): string {
  return `${dialogThemeCSS()} ${ICON_CSS}
    html, body { height:100%; overflow:hidden; }
    .zest-workbench { height:100%; display:flex; flex-direction:column; }
    .zest-wb-tabs { display:flex; gap:4px; padding:8px 12px; border-bottom:1px solid var(--zest-line); overflow-x:auto; flex:none; }
    .zest-wb-tab { appearance:none; border:0; background:transparent; color:var(--zest-fg); font:inherit; font-size:.86rem; padding:5px 14px; border-radius:6px; margin:0; cursor:default; white-space:nowrap; }
    .zest-wb-tab:hover { background:var(--zest-fill); }
    .zest-wb-tab[aria-selected=true] { background:var(--zest-surface); box-shadow:0 0 0 1px var(--zest-line); font-weight:600; }
    .zest-wb-tab-end { margin-inline-start:auto; }
    .zest-wb-pages { position:relative; flex:1; min-height:0; }
    /* Hidden pages keep their layout, so scroll positions survive a switch. */
    .zest-wb-page { position:absolute; inset:0; }
    .zest-wb-page[aria-hidden=true] { visibility:hidden; }
    .zest-wb-frame { display:block; width:100%; height:100%; border:0; }
    .zest-wb-message { position:absolute; inset-inline:0; top:30%; margin:0; padding:0 24px; text-align:center; color:var(--zest-muted); font-size:.86rem; }
    .zest-wb-message .zest-flat-btn { margin-top:12px; }
  `;
}

/** Shared look of the list pages. */
export function pageCSS(): string {
  return `${dialogThemeCSS()} ${ICON_CSS}
    .zest-page { max-width:1040px; margin:auto; padding:24px 28px 40px; line-height:1.5; }
    .zest-page-header { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:18px; }
    .zest-page h1 { margin:0; font-size:1.3rem; font-weight:600; }
    .zest-page h2 { margin:26px 0 10px; font-size:.94rem; font-weight:600; }
    .zest-page-subtitle { margin:4px 0 0; color:var(--zest-muted); font-size:.82rem; }
    .zest-page-empty { color:var(--zest-muted); font-size:.86rem; padding:28px 0; }
    .zest-page-status { min-height:1.5em; margin:8px 0 0; color:var(--zest-muted); font-size:.8rem; }
    .zest-page-toolbar { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .zest-page-toolbar select { max-width:320px; min-width:0; font:inherit; font-size:.84rem; }
    .zest-page-note { color:var(--zest-muted); font-size:.8rem; }
    .zest-page-toolbar > .zest-flat-btn { margin-inline-start:auto; }
    .zest-card-facts { margin:8px 0 0; padding-inline-start:1.2em; font-size:.84rem; font-variant-numeric:tabular-nums; }
    .zest-cards { list-style:none; margin:0; padding:0; display:grid; gap:10px; }
    .zest-card { background:var(--zest-surface); border:1px solid var(--zest-line); border-radius:8px; padding:14px 16px; min-width:0; }
    .zest-card-title { font-size:.94rem; font-weight:600; overflow-wrap:anywhere; }
    .zest-card-meta { color:var(--zest-muted); font-size:.78rem; margin-top:2px; overflow-wrap:anywhere; }
    .zest-card-remark { margin:8px 0 0; font-size:.84rem; overflow-wrap:anywhere; }
    .zest-card-footer { display:flex; align-items:center; gap:8px 14px; flex-wrap:wrap; margin-top:10px; font-size:.78rem; color:var(--zest-muted); font-variant-numeric:tabular-nums; }
    .zest-card-actions { display:flex; gap:8px; margin-inline-start:auto; }
    .zest-card-footer progress { width:120px; height:6px; accent-color:var(--zest-accent); }
    .zest-primary-btn { background-color:var(--zest-accent); border-color:transparent; color:var(--zest-on-accent); }
    .zest-primary-btn:hover { background-color:color-mix(in srgb,var(--zest-accent) 88%,#000); }
  `;
}

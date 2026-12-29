import { AI_CSS } from "../ui/aiStyles";
import { dialogThemeCSS } from "../ui/dialogTheme";
import { ICON_CSS } from "../ui/icons";

export function matrixCSS(): string {
  return `${dialogThemeCSS()} ${AI_CSS} ${ICON_CSS}
    .zest-matrix, .zest-matrix * { user-select:text; -moz-user-select:text; }
    button,select,summary { user-select:none !important; }
    .zest-matrix { max-width:1240px; margin:auto; padding:26px 30px; line-height:1.5; height:100vh; min-height:540px; display:flex; flex-direction:column; }
    .zest-matrix > * { flex-shrink:0; }
    .zest-matrix-header { position:relative; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-bottom:16px; }
    .zest-matrix-heading { min-width:0; overflow-wrap:anywhere; }
    h1 { margin:0; font-size:1.5rem; font-weight:650; letter-spacing:-.035em; }
    .zest-matrix-subtitle { margin:5px 0 0; color:var(--zest-muted); font-size:.8rem; }
    .zest-matrix-actions, .zest-matrix-bar, .zest-matrix-results-bar, .zest-matrix-row-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    .zest-matrix-actions { margin-inline-start:auto; max-width:100%; justify-content:flex-end; }
    .zest-matrix :focus-visible { outline:2px solid var(--zest-focus); outline-offset:2px; }
    .zest-matrix button:disabled { cursor:default; opacity:.55; background-color:transparent; }
    .zest-matrix-tools { border:1px solid var(--zest-line); border-radius:8px; background:var(--zest-surface); padding:10px; }
    .zest-matrix-search { flex:1; width:0; min-width:min(9em,100%); background:var(--zest-bg); border-color:transparent; }
    .zest-matrix-scope { max-width:min(13em,100%); }
    .zest-matrix-scope:disabled { background-image:none; padding-inline-end:9px; opacity:1; color:var(--zest-fg); }
    .zest-matrix-filter-toggle[aria-expanded=true] { color:var(--zest-accent); border-color:currentColor; }
    .zest-matrix-filters { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; padding:14px 2px 2px; }
    .zest-matrix-field { display:flex; flex-direction:column; gap:5px; font-size:.76rem; color:var(--zest-muted); min-width:0; }
    .zest-matrix-field select { color:var(--zest-fg); width:100%; }
    .zest-matrix-field input[type=search] { width:100%; padding:6px 8px; }
    .zest-matrix-presets { grid-column:1/-1; display:flex; flex-wrap:wrap; gap:8px; align-items:center; min-width:0; }
    .zest-matrix-presets :is(select,input) { flex:1 1 10rem; min-width:0; }
    .zest-matrix-preset-note { font-size:.78rem; color:var(--zest-muted); overflow-wrap:anywhere; }
    .zest-matrix-preset-note[role=alert] { color:var(--zest-fg); }
    .zest-matrix-pick,.zest-matrix-cancel-export,.zest-matrix-presets button { padding:4px 8px; font-size:.78rem; }
    .zest-matrix-pick[aria-pressed=true] { color:var(--zest-accent); border-color:currentColor; }
    .zest-matrix-meta label { display:flex; gap:4px; align-items:center; }
    .zest-matrix-pick-preview { margin:0; padding-inline-start:2em; font-size:.76rem; max-height:20vh; overflow:auto; overflow-wrap:anywhere; }
    .zest-matrix-empty .zest-matrix-retry { margin-top:12px; }
    .zest-matrix:has(.zest-matrix-filters:not([hidden])) { overflow:auto; }
    .zest-matrix-search-help { grid-column:1/-1; color:var(--zest-muted); font-size:.74rem; margin:0; }
    .zest-matrix-results-bar { margin:12px 0; font-size:.8rem; color:var(--zest-muted); }
    .zest-matrix-count { margin-inline-end:auto; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
    .zest-matrix-applied { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:0 0 12px; }
    .zest-matrix-applied button { min-width:0; max-width:100%; font-size:.8rem; padding:4px 8px; color:var(--zest-accent); }
    .zest-matrix-remove-filter { background:color-mix(in srgb,var(--zest-accent) 10%,var(--zest-surface)); border-color:transparent; }
    .zest-matrix-remove-filter span:first-child { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
    .zest-matrix-more-filters { background:transparent; }
    .zest-matrix-comments-label { display:flex; align-items:center; gap:5px; cursor:pointer; }
    .zest-matrix-reset { font-size:.76rem; border-color:transparent; background:transparent; padding:4px 6px; color:var(--zest-accent); }
    .zest-matrix-status { color:var(--zest-accent); font-size:.8rem; margin:0 0 10px; overflow-wrap:anywhere; }
    .zest-matrix-status:empty { display:none; }
    .zest-matrix-list { border:1px solid var(--zest-line); border-radius:8px; background:var(--zest-surface); box-shadow:var(--zest-shadow); flex:1; min-height:160px; overflow:auto; scrollbar-width:thin; }
    .zest-matrix-ai { background:var(--zest-surface); border:1px solid var(--zest-line); border-radius:8px; padding:12px 14px; margin-bottom:10px; max-height:46vh; overflow:auto; font-size:.84rem; flex:none; }
    .zest-matrix-ai .zest-ai-confirm { border:0; padding:0; }
    .zest-matrix-ai[hidden] { display:none; }
    .zest-ai-columns { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:14px 22px; }
    .zest-ai-columns h3 { margin:0 0 8px; font-size:.84rem; font-weight:600; }
    .zest-ai-rewrite > summary { margin-bottom:8px; }
    .zest-ai-rewrite > .zest-ai-btn { margin-top:8px; }
    .zest-matrix-layouts { display:flex; gap:2px; padding:2px; border-radius:7px; background:var(--zest-fill); }
    .zest-matrix-layout { border:0; padding:3px 10px; font-size:.78rem; background:transparent; }
    .zest-matrix-layout[aria-pressed=true] { background:var(--zest-surface); box-shadow:0 0 0 1px var(--zest-line); font-weight:600; }
    .zest-matrix-note:not(:disabled) { background-color:var(--zest-accent); border-color:transparent; color:var(--zest-on-accent); }
    .zest-synth { border-collapse:separate; border-spacing:0; width:100%; font-size:.82rem; }
    .zest-synth th { text-align:start; font-weight:inherit; }
    .zest-synth thead th { position:sticky; top:0; z-index:1; background:var(--zest-surface); border-bottom:1px solid var(--zest-line); padding:9px 12px; font-weight:600; min-width:190px; }
    .zest-synth .zest-synth-paper { position:sticky; inset-inline-start:0; z-index:1; width:220px; min-width:200px; max-width:240px; background:var(--zest-surface); border-inline-end:1px solid var(--zest-line); }
    .zest-synth thead .zest-synth-paper { z-index:2; }
    .zest-synth-row > * { vertical-align:top; padding:12px; border-bottom:1px solid var(--zest-line); }
    .zest-synth-name, .zest-synth-title, .zest-synth-page { appearance:none; margin:0; padding:0; border:0; background:none; font:inherit; color:inherit; text-align:start; overflow-wrap:anywhere; }
    .zest-synth-name::before { content:""; display:inline-block; width:9px; height:9px; border-radius:50%; margin-inline-end:7px; background:var(--annotation-color,var(--zest-muted)); }
    button.zest-synth-name:hover, .zest-synth-title:hover, .zest-synth-page:hover { color:var(--zest-accent); }
    .zest-synth-rename { width:100%; padding:3px 7px; }
    .zest-synth-title { font-weight:600; line-height:1.5; }
    .zest-synth-remark { margin:6px 0 0; line-height:1.5; overflow-wrap:anywhere; }
    .zest-synth-use { display:inline-block; margin-top:7px; padding:1px 8px; border-radius:9px; background:var(--zest-fill); font-size:.73rem; color:var(--zest-muted); }
    .zest-synth-mark + .zest-synth-mark { margin-top:12px; }
    .zest-synth-meta { display:flex; align-items:center; gap:6px; color:var(--zest-muted); font-size:.73rem; }
    .zest-synth-meta label { display:flex; }
    .zest-synth-meta input { margin:0; }
    .zest-synth-number { font-weight:700; color:var(--zest-accent); font-variant-numeric:tabular-nums; }
    .zest-synth-number:empty { display:none; }
    .zest-synth-text, .zest-synth-comment { margin:3px 0 0; line-height:1.55; overflow-wrap:anywhere; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:5; overflow:hidden; }
    .zest-synth-comment { color:var(--zest-muted); padding-inline-start:8px; border-inline-start:2px solid var(--zest-line); }
    .zest-matrix-row { display:grid; grid-template-columns:minmax(140px,22%) minmax(0,1fr); gap:28px; padding:22px 24px; }
    .zest-matrix-row + .zest-matrix-row { border-top:1px solid var(--zest-line); }
    .zest-matrix-row.zest-matrix-continued { border-top-color:transparent; padding-top:0; }
    .zest-matrix-source { min-width:0; }
    .zest-matrix-item-title { display:block; padding:0; background:none; border:0; border-radius:var(--zest-control-radius,8px); text-align:start; font-size:.82rem; font-weight:550; line-height:1.6; overflow-wrap:anywhere; }
    .zest-matrix-item-title:hover { color:var(--zest-accent); background:none; }
    .zest-matrix-attachment { margin:7px 0 0; font-size:.72rem; line-height:1.5; color:var(--zest-muted); overflow-wrap:anywhere; }
    .zest-matrix-content { min-width:0; }
    .zest-matrix-meta { display:flex; align-items:center; gap:12px; flex-wrap:wrap; color:var(--zest-muted); font-size:.73rem; margin-bottom:8px; }
    .zest-matrix-type::before { content:""; display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--annotation-color,var(--zest-muted)); margin-inline-end:7px; box-shadow:0 0 0 2px var(--zest-fill); }
    .zest-matrix-text,.zest-matrix-comment p { white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.8; font-size:.94rem; margin:0; }
    .zest-matrix-comment { margin-top:12px; padding:10px 14px; border-inline-start:2px solid var(--zest-stats-violet); background:color-mix(in srgb,var(--zest-stats-violet) 6%,var(--zest-surface)); border-radius:0 8px 8px 0; }
    .zest-matrix-comment-label { display:block; font-size:.7rem; color:var(--zest-muted); margin-bottom:3px; }
    .zest-matrix-no-text { color:var(--zest-muted); font-size:.84rem; margin:0; }
    .zest-matrix-expand { color:var(--zest-accent); border:0; padding:4px 0; font-size:.76rem; background:none; margin-top:4px; }
    .zest-matrix-row-foot { display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; align-items:center; margin-top:14px; }
    .zest-matrix-tags { display:flex; gap:5px; flex-wrap:wrap; min-width:0; flex:1 1 10rem; }
    .zest-matrix-tag-chip { font-size:.69rem; color:var(--zest-muted); padding:2px 7px; border:0; background:var(--zest-fill); border-radius:var(--zest-control-radius,8px); white-space:normal; overflow-wrap:anywhere; max-width:100%; }
    .zest-matrix-row-actions { gap:5px; margin-inline-start:auto; max-width:100%; }
    .zest-matrix-row-actions button { font-size:.73rem; padding:4px 8px; }
    .zest-matrix-copy { border-color:transparent; background:transparent; color:var(--zest-muted); }
    .zest-matrix-open { color:var(--zest-accent); }
    .zest-matrix-export { min-width:0; max-width:100%; }
    .zest-matrix-export summary { white-space:normal; font-weight:600; font-variant-numeric:tabular-nums; }
    .zest-matrix-export[open] summary { background:var(--zest-fill); }
    .zest-matrix-export summary[aria-disabled=true] { opacity:.55; cursor:default; }
    /* Size against the whole header, including when the actions wrap in a narrow frame. */
    .zest-matrix-export-menu { position:absolute; inset-inline-end:0; top:calc(100% + 8px); width:min(18rem,100%); max-height:70vh; overflow:auto; padding:12px; z-index:3; background:var(--zest-surface); border:1px solid var(--zest-line); border-radius:8px; box-shadow:var(--zest-shadow); display:grid; grid-template-columns:minmax(0,1fr); gap:8px; }
    .zest-matrix-export-hint { margin:0 0 4px; color:var(--zest-fg); font-size:.8rem; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
    .zest-matrix-empty { text-align:center; padding:52px 20px; color:var(--zest-muted); }
    .zest-matrix-empty h2 { font-size:1rem; color:var(--zest-fg); font-weight:550; margin:0 0 8px; }
    .zest-matrix-empty p { font-size:.82rem; margin:0; }
    .zest-matrix-pager { display:flex; flex-wrap:wrap; justify-content:flex-end; align-items:center; gap:8px; padding:16px 0 4px; }
    .zest-matrix-range { margin-inline-end:auto; font-size:.78rem; color:var(--zest-muted); font-variant-numeric:tabular-nums; }
    @media(max-width:700px) {
      .zest-matrix { padding:20px 16px; }
      .zest-matrix-header { gap:8px; margin-bottom:12px; }
      .zest-matrix-heading .zest-matrix-subtitle { display:none; }
      h1 { font-size:1.1rem; }
      .zest-matrix-row { grid-template-columns:minmax(0,1fr); gap:12px; padding:18px; }
      .zest-matrix-source { padding-bottom:10px; border-bottom:1px solid var(--zest-line); }
      .zest-matrix-continued .zest-matrix-source { display:none; }
      .zest-matrix-continued .zest-matrix-content { padding-top:14px; border-top:1px solid var(--zest-line); }
      .zest-matrix-attachment { margin-top:3px; }
      .zest-matrix-filters { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .zest-matrix-search { order:-1; width:100%; flex-basis:100%; }
      .zest-matrix-scope { flex:1 1 auto; max-width:100%; }
      .zest-matrix-results-bar { margin:8px 0; gap:6px; }
    }
    @media(max-width:380px) {
      .zest-matrix-filters { grid-template-columns:minmax(0,1fr); }
      .zest-matrix { padding:16px 12px; }
      .zest-matrix-range { overflow-wrap:anywhere; }
    }
  `;
}

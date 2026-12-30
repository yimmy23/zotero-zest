/**
 * The one set of controls for Zest-owned windows: a flat button, a filled one
 * for the page's main action, a field and a select, all 25px high.
 */
export const DIALOG_CONTROLS_CSS = `
  * { box-sizing:border-box; }
  body { margin:0; background:var(--zest-bg); color:var(--zest-fg); font:var(--zest-body-font,14px) system-ui,sans-serif; font-size:.8125rem; line-height:1.45; }
  [hidden] { display:none !important; }
  button, summary { border-radius:var(--zest-control-radius,5px); }
  .zest-flat-btn,.zest-flat-input,.zest-flat-select { min-height:25px; margin:0; max-width:100%; border:0; border-radius:var(--zest-control-radius,5px); box-shadow:none; color:var(--zest-fg); font:inherit; }
  .zest-flat-btn { appearance:none; display:inline-flex; align-items:center; justify-content:center; gap:5px; padding:2px 7px; background-color:transparent; color:var(--zest-muted); cursor:default; line-height:1.4; overflow-wrap:anywhere; }
  .zest-flat-btn:hover:not(:disabled) { background-color:var(--zest-fill); color:var(--zest-fg); }
  .zest-flat-btn[aria-pressed=true],.zest-flat-btn[aria-expanded=true] { background-color:var(--zest-selected); color:var(--zest-fg); }
  .zest-flat-btn.zest-primary-btn:not(:disabled) { padding-inline:11px; background-color:var(--zest-accent); color:var(--zest-on-accent); font-weight:600; }
  .zest-flat-btn.zest-primary-btn:hover:not(:disabled) { background-color:color-mix(in srgb,var(--zest-accent) 88%,#000); color:var(--zest-on-accent); }
  button:disabled,.zest-flat-select:disabled { opacity:.45; cursor:default; }
  :focus-visible { outline:2px solid var(--zest-focus); outline-offset:1px; }
  .zest-flat-input,.zest-flat-select { min-width:0; background-color:var(--zest-fill); }
  .zest-flat-input { padding:2px 8px; }
  .zest-flat-input::placeholder { color:var(--zest-faint); opacity:1; }
  .zest-flat-select { appearance:none; padding:2px 24px 2px 8px; background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%); background-position:right 12px center,right 8px center; background-size:4px 4px,4px 4px; background-repeat:no-repeat; }
  input[type=checkbox] { accent-color:var(--zest-accent); }
`;

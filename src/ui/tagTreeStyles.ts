/** The nested tag tree, in the place of Zotero's own tag selector. */
export const TAG_TREE_CSS = `
    /* Zotero styles #zotero-tag-selector with display:flex, which beats the
       UA sheet's [hidden]{display:none} — so hiding it needs our own rule. */
    :is(#zotero-tag-selector, .zotero-tag-selector)[hidden] { display: none !important; }
    .zest-tagtree { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; min-height: 0; overflow: hidden; color: var(--fill-primary); line-height: 1.4; }
    .zest-tagtree, .zest-tagtree * { box-sizing: border-box; }
    .zest-tagtree[hidden], .zest-tagtree [hidden] { display: none; }
    /* on the "All" tab our root is only the tab row — the native tag list
       below it needs every remaining pixel */
    .zest-tagtree.zest-tagtree-baronly { flex: 0 0 auto; }
    .zest-tagtree :is(button, input):focus-visible, .zest-tagtree-row:focus-visible { outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: -2px; }

    .zest-tagtree-bar { display: flex; align-items: center; gap: 2px; flex: 0 0 auto; min-width: 0; padding: 6px 8px 4px; }
    .zest-tagtree-tabs { display: flex; flex: 0 1 auto; min-width: 0; margin-inline-end: auto; padding: 2px; border-radius: 6px; background-color: var(--fill-quinary); }
    .zest-tagtree-tab { appearance: none; flex: 0 1 auto; min-width: 0; height: 20px; margin: 0; padding: 0 9px; border: 0; border-radius: 4px; background-color: transparent; box-shadow: none;
      color: var(--fill-secondary); font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .923); line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .zest-tagtree-tab:hover { color: var(--fill-primary); }
    .zest-tagtree-tab.selected { background-color: var(--material-background, var(--fill-quarternary)); box-shadow: 0 0 0 .5px var(--fill-quarternary); color: var(--fill-primary); }
    .zest-tagtree-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 24px; height: 24px; margin: 0; padding: 0;
      border: 0; border-radius: var(--zest-control-radius); background-color: transparent; box-shadow: none; color: var(--fill-secondary); }
    .zest-tagtree-btn:hover:not(:disabled) { background-color: var(--fill-quinary); color: var(--fill-primary); }
    .zest-tagtree-btn:disabled { opacity: .4; }

    .zest-tagtree-searchbar { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; min-width: 0; height: 24px; margin: 2px 8px 6px; padding: 0 3px 0 7px;
      border-radius: var(--zest-control-radius); background-color: var(--fill-quinary); color: var(--fill-secondary); }
    .zest-tagtree-searchbar:focus-within { outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: -1px; }
    .zest-tagtree-search, .zest-tagtree .zest-tagtree-search:focus-visible { appearance: none; flex: 1 1 auto; width: 0; min-width: 0; margin: 0; padding: 0; border: 0; outline: none; background-color: transparent; box-shadow: none;
      color: var(--fill-primary); font: inherit; font-size: calc(var(--zotero-font-size, 13px) * .962); }
    .zest-tagtree-search::placeholder { color: var(--fill-tertiary); opacity: 1; }
    .zest-tagtree-searchbar .zest-search-clear { width: 18px; height: 18px; }

    .zest-tagtree-scroll { flex: 1 1 auto; min-width: 0; min-height: 0; overflow: auto; }
    .zest-tagtree-selection { display: flex; align-items: center; gap: 4px; padding: 0 8px 5px; }
    .zest-tagtree-chips { display: flex; flex: 1 1 auto; flex-wrap: wrap; gap: 3px; min-width: 0; }
    .zest-tagtree-chip { appearance: none; display: inline-flex; align-items: center; gap: 3px; margin: 0; padding-inline-end: 3px; border: 0; box-shadow: none; font-family: inherit; }
    .zest-tagtree-chip > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

    .zest-tagtree-body { padding: 0 6px 6px; }
    .zest-tagtree-row { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 26px; padding: 2px 8px 2px calc(2px + var(--zest-tag-depth, 0) * 14px); border-radius: var(--zest-control-radius); white-space: nowrap; font-size: var(--zotero-font-size, 13px); }
    :root[zoteroUIDensity="comfortable"] .zest-tagtree-row { min-height: 28px; }
    .zest-tagtree-row[aria-level="1"] > .zest-tagtree-label { font-weight: 600; }
    .zest-tagtree-row:hover { background-color: var(--fill-quinary); }
    .zest-tagtree-row.selected { background-color: var(--zest-accent-wash); }
    /* "not in this view" is a hint, not a disabled state: grey the text one
       step and keep it legible */
    .zest-tagtree-row.dim { color: var(--fill-secondary); }
    .zest-tagtree-row.dim > .zest-dot { opacity: .6; }
    .zest-tagtree-row.disabled { color: var(--fill-tertiary); cursor: default; }
    .zest-tagtree-twisty { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 16px; height: 20px; margin-inline-end: -3px; color: var(--fill-secondary); }
    .zest-tagtree-row[aria-expanded="true"] > .zest-tagtree-twisty > svg { transform: rotate(90deg); }
    .zest-tagtree-emoji { flex: 0 0 auto; }
    .zest-tagtree-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .zest-tagtree-num { flex: 0 0 auto; color: var(--fill-secondary); font-size: calc(var(--zotero-font-size, 13px) * .923); font-variant-numeric: tabular-nums; }
    .zest-tagtree-row.disabled > .zest-tagtree-num { color: inherit; }
    .zest-tagtree-empty { padding: 4px 4px 8px; color: var(--fill-secondary); }
    .zest-tagtree-retry { appearance: none; display: block; min-height: 24px; margin: 6px 0 0; padding: 0 10px; border: 0; border-radius: var(--zest-control-radius); background-color: var(--fill-quinary); box-shadow: none; color: var(--fill-primary); font: inherit; }
`;

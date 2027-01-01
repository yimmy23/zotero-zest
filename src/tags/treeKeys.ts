import {
  hostContains,
  selectorFor,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { guard } from "../utils/guard";
import { focusTreePath, render, setTabStop } from "./treeRows";
import { clearSelection } from "./treeSelection";
import { onScreen, states, treeActive } from "./treeState";

/** The nested tag tree by keyboard: on its rows, and the way into it. */

/**
 * Keyboard contract, mirroring Zotero's own tag selector:
 *   ↑ ↓        move between visible rows
 *   ← →        collapse / expand a branch (→ on a leaf does nothing)
 *   Home End   first / last row
 *   Enter Space  select or deselect the branch
 *   Esc        show every paper again
 * The tree keeps ONE tab stop (see the roving tabindex in render), so Tab
 * moves past the whole tree rather than through every tag.
 */
export function installTreeKeys(host: LibraryHost, body: HTMLElement) {
  body.addEventListener(
    "keydown",
    guard("tag keys", (ev: KeyboardEvent) => {
      const state = states.get(host);
      if (state?.body !== body || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const { rows, rowByPath } = state;
      if (!rows.length) return;
      const active = rowByPath.get(
        windowOf(host).document.activeElement?.getAttribute("data-tag") ?? "",
      );
      const index = active?.index ?? -1;
      const current = active?.row ?? rows[0];
      const focusRow = (row: HTMLElement | undefined) => {
        if (!row) return;
        setTabStop(state, row);
        row.focus();
      };
      const path = current.getAttribute("data-tag") || "";
      switch (ev.key) {
        case "ArrowDown":
          ev.preventDefault();
          focusRow(rows[Math.min(rows.length - 1, index + 1)]);
          return;
        case "ArrowUp":
          ev.preventDefault();
          focusRow(rows[Math.max(0, index - 1)]);
          return;
        case "Home":
          ev.preventDefault();
          focusRow(rows[0]);
          return;
        case "End":
          ev.preventDefault();
          focusRow(rows[rows.length - 1]);
          return;
        case "ArrowRight":
        case "ArrowLeft": {
          ev.preventDefault();
          const expanded = current.getAttribute("aria-expanded");
          if (ev.key === "ArrowRight") {
            if (expanded === "false") {
              state.collapsed.set(path, false);
              render(state);
              focusTreePath(state, path);
            } else if (expanded === "true") focusRow(rows[index + 1]);
          } else if (expanded === "true" && !state.query) {
            state.collapsed.set(path, true);
            render(state);
            focusTreePath(state, path);
          } else focusRow(active?.parent);
          return;
        }
        case "Enter":
        case " ":
          ev.preventDefault();
          current.click();
          focusTreePath(state, path);
          return;
        case "Escape":
          if (!state.selection.size) return;
          ev.preventDefault();
          clearSelection(host);
          return;
        default:
          return;
      }
    }),
  );
}

const paneTabbing = new Map<LibraryHost, (ev: KeyboardEvent) => void>();

/**
 * Zotero moves focus between its panes by hand: Tab in the collections list
 * goes to its tag selector, Shift+Tab from the first item-toolbar button comes
 * back to it. While the tree is shown that selector is hidden, cannot take
 * focus, and Tab appears dead. Step in for exactly those two moves and send
 * them to the tree; with the "All" tab or a collapsed pane Zotero keeps them.
 */
export function installPaneTabbing(host: LibraryHost) {
  removePaneTabbing(host);
  const handler = guard("tag pane tabbing", (ev: KeyboardEvent) => {
    if (
      ev.key !== "Tab" ||
      ev.defaultPrevented ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey
    )
      return;
    const state = states.get(host);
    const from = ev.target as Element | null;
    if (!state || !treeActive() || typeof from?.closest !== "function") return;
    if (!hostContains(host, from)) return;
    // renaming a collection in place: Tab belongs to the text field
    if (from.closest("input, textarea")) return;
    if (!onScreen(state)) return;
    let target: HTMLElement | undefined;
    if (!ev.shiftKey && from.closest(selectorFor("zotero-collections-tree")))
      target = state.tabs.get("tree");
    else if (ev.shiftKey && from.closest(selectorFor("zotero-tb-add")))
      target =
        state.tabStop ??
        state.root.querySelector<HTMLElement>(".zest-tagtree-search") ??
        undefined;
    if (!target) return;
    ev.preventDefault();
    ev.stopPropagation();
    target.focus();
  });
  // capture: Zotero's own handler sits on the pane and would swallow the key
  windowOf(host).addEventListener("keydown", handler, true);
  paneTabbing.set(host, handler);
}

export function removePaneTabbing(host: LibraryHost) {
  const handler = paneTabbing.get(host);
  paneTabbing.delete(host);
  try {
    if (handler) windowOf(host).removeEventListener("keydown", handler, true);
  } catch {
    // window closing
  }
}

import { AI_CSS } from "./aiStyles";
import { CONTROLS_CSS } from "./controls";
import { listCSS } from "./listStyles";
import { MARKS_CSS, releaseBadgeRows } from "./marks";
import { NOTICE_CSS } from "./notices";
import { TAG_TREE_CSS } from "./tagTreeStyles";
import { PANE_CSS } from "./paneStyles";
import { config } from "../../package.json";
import {
  ACCENT_CSS,
  ACCENT_FALLBACK,
  ACCENT_PROPERTY,
  accentProperties,
  accentRules,
  carryAccent,
} from "./accent";
import { sectionIconsCSS } from "../kit/palette";
import { createDOMOwnership } from "../utils/domOwnership";

const ownership = createDOMOwnership();
const styles = new WeakMap<Window, { node: HTMLElement; root: HTMLElement }>();
const ACCENT_KEY = `style:${ACCENT_PROPERTY}`;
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
  carryAccent(root);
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
    : root.style.getPropertyValue(ACCENT_PROPERTY);
  const priority = root.style.getPropertyPriority(ACCENT_PROPERTY);
  ownership.claim(root, ACCENT_KEY, () => {
    if (accent) root.style.setProperty(ACCENT_PROPERTY, accent, priority);
    else root.style.removeProperty(ACCENT_PROPERTY);
    for (const [name] of accentProperties(ACCENT_FALLBACK).slice(1))
      root.style.removeProperty(name);
  });
  const hideSwatches =
    !previousNode && root.classList.contains("zest-hide-title-swatches");
  ownership.claim(root, FLAGS_KEY, () => {
    root.classList.toggle("zest-hide-title-swatches", hideSwatches);
  });
  const style = doc.createElement("style");
  style.id = id;
  style.textContent = `
    :root { ${accentRules(ACCENT_FALLBACK)} ${ACCENT_CSS} }
    ${CONTROLS_CSS}
    ${MARKS_CSS}
    ${AI_CSS}
    ${listCSS(".virtualized-table")}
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
    ${sectionIconsCSS(config.addonRef, ["reading", "info", "annots"])}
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
  releaseBadgeRows(win);
  state.node.remove();
  ownership.release(state.root, ACCENT_KEY);
  ownership.release(state.root, FLAGS_KEY);
}

export function applyRootFlags(win: Window, hideTitleSwatches: boolean) {
  const root = styles.get(win)?.root;
  if (root && ownership.owns(root, FLAGS_KEY))
    root.classList.toggle("zest-hide-title-swatches", hideTitleSwatches);
}

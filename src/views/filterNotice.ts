import { config } from "../../package.json";
import { guard } from "../utils/guard";
import { iconButton } from "../ui/icons";

/**
 * A line above the item list saying that Zest is hiding rows, with the way out
 * next to it. A filter whose only trace is a toast looks, a minute later, like
 * papers have gone missing.
 */

const NOTICE_ID = `${config.addonRef}-filter-notice`;
const notices = new Map<Window, HTMLElement>();

export interface FilterNotice {
  text: string;
  clearLabel: string;
  onClear: () => void;
}

/** false when this window has no item list to put it over */
export function showFilterNotice(win: Window, notice: FilterNotice): boolean {
  hideFilterNotice(win);
  const doc = win.document;
  const list = doc?.getElementById?.("zotero-items-pane");
  if (!doc || !list?.parentElement) return false;
  // a leftover of an outgoing copy during an in-place upgrade
  doc.getElementById(NOTICE_ID)?.remove();
  const bar = doc.createElement("div");
  bar.id = NOTICE_ID;
  bar.className = "zest-filter-notice";
  const text = doc.createElement("span");
  text.className = "zest-filter-notice-text";
  text.setAttribute("role", "status");
  text.textContent = notice.text;
  text.title = notice.text;
  const clear = iconButton(
    doc,
    "close",
    notice.clearLabel,
    "zest-filter-notice-clear",
    12,
  );
  clear.type = "button";
  const label = doc.createElement("span");
  label.textContent = notice.clearLabel;
  clear.appendChild(label);
  clear.addEventListener(
    "click",
    guard("filter notice", () => {
      const focused = doc.activeElement === clear;
      notice.onClear();
      // the button is gone now; do not leave a keyboard user on the window
      if (focused) (win as any).ZoteroPane?.itemsView?.focus?.();
    }),
  );
  bar.append(text, clear);
  list.parentElement.insertBefore(bar, list);
  notices.set(win, bar);
  return true;
}

export function hideFilterNotice(win: Window) {
  const bar = notices.get(win);
  notices.delete(win);
  try {
    bar?.remove();
  } catch {
    // window closing
  }
}

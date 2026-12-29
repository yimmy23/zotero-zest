import { config } from "../../package.json";
import { guard } from "../utils/guard";
import {
  hostElement,
  itemsViewOf,
  siblingID,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { iconButton } from "../ui/icons";

/**
 * A line above the item list saying that Zest is hiding rows, with the way out
 * next to it. A filter whose only trace is a toast looks, a minute later, like
 * papers have gone missing.
 */

const NOTICE_ID = `${config.addonRef}-filter-notice`;
const notices = new Map<LibraryHost, HTMLElement>();

export interface FilterNotice {
  text: string;
  clearLabel: string;
  onClear: () => void;
}

/** false when this view has no item list to put it over */
export function showFilterNotice(
  host: LibraryHost,
  notice: FilterNotice,
): boolean {
  hideFilterNotice(host);
  const list = hostElement(host, "zotero-items-pane");
  const doc = windowOf(host).document;
  if (!doc || !list?.parentElement) return false;
  const id = siblingID(NOTICE_ID, list, "zotero-items-pane");
  // a leftover of an outgoing copy during an in-place upgrade
  doc.getElementById(id)?.remove();
  const bar = doc.createElement("div");
  bar.id = id;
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
      if (focused) itemsViewOf(host)?.focus?.();
    }),
  );
  bar.append(text, clear);
  list.parentElement.insertBefore(bar, list);
  notices.set(host, bar);
  return true;
}

export function hideFilterNotice(host: LibraryHost) {
  const bar = notices.get(host);
  notices.delete(host);
  try {
    bar?.remove();
  } catch {
    // window closing
  }
}

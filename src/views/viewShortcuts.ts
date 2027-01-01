import { activeHost, type LibraryHost } from "../host/library";
import type { ViewGroup } from "../core/config";
import { guard } from "../utils/guard";
import { chooseLayout, currentView, views } from "./viewGroups";

/** Alt+, and Alt+. go through the saved layouts. */

const keyHandlers = new Map<Window, (ev: KeyboardEvent) => void>();

export function installViewShortcuts(win: Window) {
  if (keyHandlers.has(win)) return;
  const handler = guard("view shortcut", (ev: KeyboardEvent) => {
    if (!ev.altKey || ev.ctrlKey || ev.metaKey) return;
    // ignore while typing
    const target = ev.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || target?.isContentEditable)
      return;
    if (ev.key === "," || ev.code === "Comma") {
      cycleActiveView(win, -1);
      ev.preventDefault();
    } else if (ev.key === "." || ev.code === "Period") {
      cycleActiveView(win, 1);
      ev.preventDefault();
    }
  });
  win.addEventListener("keydown", handler, true);
  keyHandlers.set(win, handler);
}

export function uninstallViewShortcuts(win: Window) {
  const handler = keyHandlers.get(win);
  if (!handler) return;
  try {
    win.removeEventListener("keydown", handler, true);
  } catch {
    // window gone
  }
  keyHandlers.delete(win);
}

function cycleActiveView(win: Window, delta: number) {
  const host = activeHost(win);
  if (host) void cycleView(host, delta);
}

/** Alt+, / Alt+. cycle through the saved views */
export async function cycleView(host: LibraryHost, delta: number) {
  const list = views();
  if (!list.length) return;
  const index = currentIndex(list, host);
  const nextIndex =
    index < 0
      ? delta < 0
        ? list.length - 1
        : 0
      : (index + delta + list.length) % list.length;
  await chooseLayout(host, list[nextIndex].id);
}

const currentIndex = (list: ViewGroup[], host: LibraryHost): number => {
  const current = currentView(host);
  return list.findIndex(({ id }) => id === current);
};

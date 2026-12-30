import { guard } from "../utils/guard";
import { setTimeout } from "../utils/timers";

/**
 * Zotero's font size and density. Its own windows get both from Zotero; ours
 * has to ask, and to follow when they change.
 */
const PREFS = ["fontSize", "uiDensity"];
const DENSITY = "zoteroUIDensity";

function fontSizeOf(host: Window): string {
  const doc = host.document;
  const probe = doc.createElement("div");
  probe.style.cssText =
    "position: absolute; visibility: hidden; font-size: var(--zotero-font-size, 13px)";
  doc.documentElement!.append(probe);
  try {
    return host.getComputedStyle(probe)?.fontSize || "";
  } finally {
    probe.remove();
  }
}

export function followMetrics(host: Window, documents: () => Document[]) {
  const apply = guard("workbench metrics", () => {
    if (host.closed) return;
    const size = fontSizeOf(host);
    const density = host.document.documentElement!.getAttribute(DENSITY);
    for (const { documentElement } of documents()) {
      const root = documentElement as HTMLElement | null;
      if (!root) continue;
      if (size) root.style.setProperty("--zotero-font-size", size);
      if (density) root.setAttribute(DENSITY, density);
      else root.removeAttribute(DENSITY);
    }
  });
  const observers = PREFS.map((name) =>
    Zotero.Prefs.registerObserver(
      `extensions.zotero.${name}`,
      // Zotero's own observer has to have changed the window first
      () => void setTimeout(apply, 0),
      true,
    ),
  );
  return {
    apply,
    dispose() {
      for (const id of observers) Zotero.Prefs.unregisterObserver(id);
    },
  };
}

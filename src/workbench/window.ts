import { config } from "../../package.json";
import type { FluentMessageId } from "../../typings/i10n";
import { activeHost, hostClosed, type LibraryHost } from "../host/library";
import { mountMatrix } from "../panes/annotMatrix";
import { mountStats } from "../panes/statsDialog";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import type { PageID, WorkbenchContext, WorkbenchPage } from "./page";
import { mountReadingPage } from "./readingPage";
import { workbenchCSS } from "./styles";
import { mountWorksPage } from "./worksPage";

/**
 * The reading workbench: one window per main window, one tab per question.
 *
 * Every page runs in its own panel.xhtml iframe. A page is loaded the first
 * time its tab is shown and stops working while another tab, or the whole
 * window, is hidden.
 */

const HOST_URL = `chrome://${config.addonRef}/content/panel.xhtml`;
const READY_INTERVAL = 50;
const LOAD_TIMEOUT = 10_000;

/** roots that only Zest windows have, older versions' windows included */
const MARKERS = [".zest-workbench", ".zest-matrix", ".zest-stats-standalone"];

const PAGES: ReadonlyArray<{
  id: PageID;
  title: FluentMessageId;
  /** set apart at the far end of the strip */
  end?: boolean;
  mount(win: Window, context: WorkbenchContext): WorkbenchPage;
}> = [
  { id: "works", title: "works-title", mount: mountWorksPage },
  { id: "reading", title: "workbench-reading", mount: mountReadingPage },
  {
    id: "synthesis",
    title: "matrix-title",
    mount: (win, context) =>
      mountMatrix(win, context.host, undefined, context.library),
  },
  {
    id: "stats",
    title: "stats-title",
    end: true,
    mount: (win) => mountStats(win),
  },
];

interface Slot {
  id: PageID;
  tab: HTMLButtonElement;
  panel: HTMLElement;
  message: HTMLElement;
  frame?: HTMLIFrameElement;
  page?: WorkbenchPage;
  timer?: number;
  /** set while the frame loads; clears its listeners */
  stop?: () => void;
  failed?: boolean;
}

interface Workbench {
  win: Window;
  host: Window;
  library?: LibraryHost;
  current: PageID;
  slots: Map<PageID, Slot>;
  disposed: boolean;
  teardown: Array<() => void>;
}

const open = new Map<Window, Workbench>();

/** Show a page of this main window's workbench, opening the window if needed. */
export function openWorkbench(
  parent?: Window | null,
  page?: PageID,
  library?: LibraryHost,
) {
  const host = (parent ||
    (Zotero.getMainWindow() as unknown as Window)) as Window | null;
  if (!host || host.closed || !(host as any).openDialog) return;
  const source = library ?? activeHost(host);
  const existing = open.get(host);
  if (existing && !existing.win.closed) {
    const moved = !!source && existing.library !== source;
    if (moved) existing.library = source;
    existing.current = page ?? existing.current;
    if (existing.slots.size) {
      if (moved)
        for (const slot of existing.slots.values()) slot.page?.refresh();
      select(existing, existing.current);
    }
    existing.win.focus();
    return;
  }
  if (existing) dispose(existing);
  // A shared window name would let Gecko reuse another main window's dialog.
  const win = (host as any).openDialog(
    HOST_URL,
    "",
    "chrome,centerscreen,resizable,width=1120,height=800",
  ) as Window | null;
  if (!win) return;
  const bench: Workbench = {
    win,
    host,
    library: source,
    current: page ?? "reading",
    slots: new Map(),
    disposed: false,
    teardown: [],
  };
  open.set(host, bench);
  const close = guard("workbench host closed", () => closeBench(bench));
  host.addEventListener("unload", close, { once: true });
  bench.teardown.push(() => host.removeEventListener("unload", close));
  const load = guard("workbench load", () => {
    // about:blank loads and unloads first; it is not the workbench.
    if (bench.disposed || win.closed || win.location.href !== HOST_URL) return;
    if (!win.document.body || bench.slots.size) return;
    win.removeEventListener("load", load);
    build(bench);
  });
  bench.teardown.push(() => win.removeEventListener("load", load));
  if (win.document.readyState === "complete" && win.location.href === HOST_URL)
    load();
  else win.addEventListener("load", load);
}

/** The document window of a loaded page; for the acceptance probes. */
export function pageWindow(host: Window, id: PageID): Window | undefined {
  const slot = open.get(host)?.slots.get(id);
  return slot?.page ? (slot.frame?.contentWindow ?? undefined) : undefined;
}

/** Close every workbench, including one left behind by an older copy. */
export function closeWorkbenches() {
  for (const bench of [...open.values()]) closeBench(bench);
  for (const win of (Services.wm as any).getEnumerator("") as any) {
    try {
      if (
        win?.location?.href === HOST_URL &&
        !win.frameElement &&
        MARKERS.some((name) => win.document?.querySelector?.(name))
      )
        win.close();
    } catch {
      // already closing
    }
  }
}

function closeBench(bench: Workbench) {
  dispose(bench);
  try {
    if (!bench.win.closed) bench.win.close();
  } catch {
    // already closing
  }
}

function dispose(bench: Workbench) {
  if (bench.disposed) return;
  bench.disposed = true;
  for (const slot of bench.slots.values()) clearSlot(slot);
  for (const off of bench.teardown.splice(0)) {
    try {
      off();
    } catch {
      // window gone
    }
  }
  if (open.get(bench.host) === bench) open.delete(bench.host);
}

function build(bench: Workbench) {
  const { win } = bench;
  const doc = win.document;
  const unload = () => dispose(bench);
  const visibility = guard("workbench visibility", () => sync(bench));
  win.addEventListener("unload", unload, { once: true });
  doc.addEventListener("visibilitychange", visibility);
  bench.teardown.push(
    () => win.removeEventListener("unload", unload),
    () => doc.removeEventListener("visibilitychange", visibility),
  );
  doc.title = getString("workbench-title");
  const style = doc.createElement("style");
  style.textContent = workbenchCSS();
  const root = doc.createElement("div");
  root.className = "zest-workbench";
  const tabs = doc.createElement("div");
  tabs.className = "zest-wb-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", getString("workbench-title"));
  const pages = doc.createElement("div");
  pages.className = "zest-wb-pages";
  for (const { id, title, end } of PAGES) {
    const tab = doc.createElement("button");
    tab.type = "button";
    tab.id = `zest-wb-tab-${id}`;
    tab.className = `zest-wb-tab${end ? " zest-wb-tab-end" : ""}`;
    tab.textContent = getString(title);
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `zest-wb-page-${id}`);
    tab.addEventListener(
      "click",
      guard("workbench tab", () => select(bench, id)),
    );
    tab.addEventListener("keydown", (event: Event) =>
      moveTab(bench, id, event as KeyboardEvent),
    );
    const panel = doc.createElement("section");
    panel.id = `zest-wb-page-${id}`;
    panel.className = "zest-wb-page";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    const message = doc.createElement("div");
    message.className = "zest-wb-message";
    message.setAttribute("role", "status");
    panel.append(message);
    tabs.append(tab);
    pages.append(panel);
    bench.slots.set(id, { id, tab, panel, message });
  }
  root.append(tabs, pages);
  doc.body!.append(style, root);
  select(bench, bench.current);
}

function moveTab(bench: Workbench, from: PageID, event: KeyboardEvent) {
  const ids = PAGES.map((page) => page.id);
  const at = ids.indexOf(from);
  const rtl = bench.win.document.dir === "rtl";
  const step = rtl ? -1 : 1;
  const next =
    event.key === "ArrowRight"
      ? at + step
      : event.key === "ArrowLeft"
        ? at - step
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? ids.length - 1
            : undefined;
  if (next === undefined) return;
  event.preventDefault();
  const id = ids[(next + ids.length) % ids.length];
  select(bench, id);
  bench.slots.get(id)?.tab.focus();
}

function select(bench: Workbench, id: PageID) {
  if (bench.disposed) return;
  bench.current = id;
  sync(bench);
}

/** Bring tabs, panels and page activity in line with the current tab. */
function sync(bench: Workbench) {
  if (bench.disposed) return;
  const hidden = bench.win.document.hidden;
  for (const slot of bench.slots.values()) {
    const selected = slot.id === bench.current;
    slot.tab.setAttribute("aria-selected", String(selected));
    slot.tab.tabIndex = selected ? 0 : -1;
    slot.panel.setAttribute("aria-hidden", String(!selected));
    slot.panel.inert = !selected;
    slot.page?.setActive(selected && !hidden);
    if (selected && !hidden && !slot.page && !slot.stop && !slot.failed)
      loadPage(bench, slot);
  }
}

function loadPage(bench: Workbench, slot: Slot) {
  const { win } = bench;
  const spec = PAGES.find((page) => page.id === slot.id)!;
  slot.message.hidden = false;
  slot.message.textContent = getString("workbench-loading");
  const frame = win.document.createElement("iframe");
  frame.className = "zest-wb-frame";
  frame.title = getString(spec.title);
  slot.frame = frame;
  const deadline = Date.now() + LOAD_TIMEOUT;
  const ready = guard("workbench page load", () => {
    if (bench.disposed || slot.frame !== frame || slot.page) return;
    const inner = frame.contentWindow;
    if (
      !inner ||
      inner.location.href !== HOST_URL ||
      inner.document.readyState !== "complete" ||
      !inner.document.body
    )
      return;
    slot.stop?.();
    try {
      slot.page = spec.mount(inner, {
        host: bench.host,
        library: () => libraryOf(bench),
      });
    } catch (e) {
      fail(bench, slot, e);
      return;
    }
    slot.message.hidden = true;
    sync(bench);
  });
  // Load events of privileged frames can be lost or come before readyState is
  // complete, so also look now and then until the page is there.
  const poll = () => {
    slot.timer = undefined;
    ready();
    if (bench.disposed || slot.frame !== frame || slot.page || slot.failed)
      return;
    if (Date.now() >= deadline) {
      fail(bench, slot, new Error("Page did not load"));
      return;
    }
    slot.timer = win.setTimeout(poll, READY_INTERVAL);
  };
  frame.addEventListener("load", ready, true);
  slot.stop = () => {
    if (slot.timer !== undefined) win.clearTimeout(slot.timer);
    slot.timer = undefined;
    slot.stop = undefined;
    frame.removeEventListener("load", ready, true);
  };
  frame.src = HOST_URL;
  slot.panel.append(frame);
  slot.timer = win.setTimeout(poll, READY_INTERVAL);
}

function fail(bench: Workbench, slot: Slot, error: unknown) {
  ztoolkit.log(`[workbench] ${slot.id} page failed`, error);
  clearSlot(slot);
  slot.failed = true;
  slot.message.hidden = false;
  slot.message.textContent = getString("workbench-load-failed");
  const retry = bench.win.document.createElement("button");
  retry.type = "button";
  retry.className = "zest-flat-btn";
  retry.textContent = getString("workbench-retry");
  retry.addEventListener(
    "click",
    guard("workbench retry", () => {
      slot.failed = false;
      sync(bench);
    }),
  );
  const line = bench.win.document.createElement("div");
  line.append(retry);
  slot.message.append(line);
}

function clearSlot(slot: Slot) {
  slot.stop?.();
  try {
    slot.page?.dispose();
  } catch (e) {
    ztoolkit.log("[workbench] page disposal failed", e);
  }
  slot.page = undefined;
  slot.frame?.remove();
  slot.frame = undefined;
}

/** The pinned view, or the one in use once that tab has been closed. */
function libraryOf(bench: Workbench): LibraryHost | undefined {
  if (bench.library && !hostClosed(bench.library)) return bench.library;
  if (bench.host.closed) return undefined;
  bench.library = activeHost(bench.host);
  return bench.library;
}

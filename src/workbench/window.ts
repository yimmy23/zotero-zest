import { config } from "../../package.json";
import type { FluentMessageId } from "../../typings/i10n";
import {
  activeHost,
  hostClosed,
  itemsViewOf,
  type LibraryHost,
} from "../host/library";
import { guard } from "../utils/guard";
import { listen } from "../utils/listen";
import { icon, type IconName } from "../ui/icons";
import { rove, tabStop } from "../ui/roving";
import { setNoticePage } from "../ui/say";
import { getString } from "../utils/locale";
import { followMetrics } from "./metrics";
import type { PageID, WorkbenchContext, WorkbenchPage } from "./page";
import { mountGuest } from "./guestPage";
import { refsPages } from "../links/refs";
import { mountReadingPage } from "./readingPage";
import {
  libraryIDOf,
  scopeSource,
  type ScopeSource,
  type WorkScope,
} from "./scope";
import { createScopeList } from "./scopeList";
import { mountStats } from "./statsPage";
import { workbenchCSS } from "./styles";
import { mountSynthesis } from "./synthesisPage";
import { mountWorksPage } from "./worksPage";

/**
 * The reading workbench: one window per main window. The sidebar has one
 * tab per question and, below them, the papers all of them look at.
 *
 * Every page runs in its own panel.xhtml iframe. A page is loaded the first
 * time it is shown and stops working while another page, or the whole window,
 * is hidden.
 */

const HOST_URL = `chrome://${config.addonRef}/content/panel.xhtml`;
const READY_INTERVAL = 50;
const LOAD_TIMEOUT = 10_000;
/** moving through the library's list with the arrow keys is one change */
const SETTLE = 150;

/** roots that only Zest windows have, older versions' windows included */
const MARKERS = [".zest-workbench", ".zest-matrix", ".zest-stats-standalone"];

interface PageSpec {
  id: string;
  title(): string;
  /** a page without this is reached from its parent, not from the sidebar */
  icon?(doc: Document): Node;
  parent?: PageID;
  url: string;
  mount(
    win: Window,
    context: WorkbenchContext,
    gone: () => void,
  ): WorkbenchPage;
}

const PAGES: readonly PageSpec[] = (
  [
    { id: "works", title: "works-title", icon: "works", mount: mountWorksPage },
    {
      id: "reading",
      title: "workbench-reading",
      icon: "book",
      mount: mountReadingPage,
    },
    {
      id: "synthesis",
      title: "matrix-title",
      icon: "grid",
      mount: mountSynthesis,
    },
    {
      id: "stats",
      title: "stats-title",
      parent: "reading",
      mount: mountStats,
    },
  ] as ReadonlyArray<{
    id: PageID;
    title: FluentMessageId;
    icon?: IconName;
    parent?: PageID;
    mount: PageSpec["mount"];
  }>
).map(({ title, icon: name, ...page }) => ({
  ...page,
  url: HOST_URL,
  title: () => getString(title),
  icon: name && ((doc) => icon(doc, name, 15)),
}));

/** Pages of Refs, as long as Refs is there. */
const guests = (): PageSpec[] =>
  refsPages()
    .filter(({ id }) => !PAGES.some((page) => page.id === id))
    .map(({ id, title, icon: image, url }) => ({
      id,
      url,
      title: () => title,
      icon(doc) {
        const node = doc.createElement("img");
        node.className = "zest-icon zest-wb-guest";
        node.alt = "";
        node.src = image;
        return node;
      },
      mount: mountGuest,
    }));

const isPage = (id: string) =>
  [...PAGES, ...guests()].some((page) => page.id === id);
/** the tab that stands for a page */
const tabOf = (id: string): string =>
  PAGES.find((page) => page.id === id)?.parent ?? id;

interface Slot {
  spec: PageSpec;
  tab?: HTMLButtonElement;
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
  current: string;
  scope: WorkScope;
  source: ScopeSource;
  /** the paper chosen last, here or in the library before this was opened */
  paper?: Zotero.Item;
  /** the one of the library that was last taken over from there */
  seen?: number;
  scopes?: ReturnType<typeof createScopeList>;
  metrics?: ReturnType<typeof followMetrics>;
  /** the list of the library that is being listened to */
  followed?: { view: unknown; stop(): void };
  /** the page that still has to hear that a scope was asked for */
  asked?: string;
  /** the page still has to take the keyboard */
  fresh: boolean;
  slots: Map<string, Slot>;
  /** where tabs and pages go */
  tabs?: HTMLElement;
  panels?: HTMLElement;
  disposed: boolean;
  teardown: Array<() => void>;
}

const open = new Map<Window, Workbench>();

/** Show a page of this main window's workbench, opening the window if needed. */
export function openWorkbench(
  parent?: Window | null,
  page?: string,
  library?: LibraryHost,
  /** which papers to look at; otherwise what suits the page */
  kind?: WorkScope["kind"],
  /** the paper to start with; otherwise the one selected in the library */
  paper?: Zotero.Item,
): boolean {
  if (page && !isPage(page)) return false;
  const host = (parent ||
    (Zotero.getMainWindow() as unknown as Window)) as Window | null;
  if (!host || host.closed || !(host as any).openDialog) return false;
  const source = library ?? activeHost(host);
  const existing = open.get(host);
  if (existing && !existing.win.closed) {
    const moved = !!source && existing.library !== source;
    if (moved) existing.library = source;
    existing.current = page ?? existing.current;
    const chosen = chosenIn(existing.library);
    existing.seen = chosen?.id ?? existing.seen;
    existing.paper = paper ?? chosen ?? existing.paper;
    if (existing.slots.size) {
      receive(existing);
      if (moved || kind)
        setScope(
          existing,
          startScope(existing.current, existing.library, kind),
        );
      select(existing, existing.current);
    }
    if (kind) askPapers(existing);
    existing.win.focus();
    return true;
  }
  if (existing) dispose(existing);
  const { availWidth, availHeight } = host.screen;
  const width = Math.min(1280, (availWidth || Infinity) - 40);
  const height = Math.min(800, (availHeight || Infinity) - 60);
  // A shared window name would let Gecko reuse another main window's dialog.
  const win = (host as any).openDialog(
    HOST_URL,
    "",
    `chrome,centerscreen,resizable,width=${width},height=${height}`,
  ) as Window | null;
  if (!win) return false;
  const current = page ?? "reading";
  const chosen = chosenIn(source);
  const bench: Workbench = {
    win,
    host,
    library: source,
    current,
    scope: startScope(current, source, kind),
    source: scopeSource(
      () => bench.scope,
      () => libraryOf(bench),
    ),
    paper: paper ?? chosen,
    seen: chosen?.id,
    fresh: true,
    slots: new Map(),
    disposed: false,
    teardown: [],
  };
  if (kind) bench.asked = current;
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
  return true;
}

/** What is in progress is asked of the whole library, the rest of a list. */
const startScope = (
  page: string,
  library?: LibraryHost,
  kind: WorkScope["kind"] = tabOf(page) === "reading" ? "library" : "view",
): WorkScope => ({ kind, libraryID: libraryIDOf(library) });

/** The paper selected in the library; a file or note stands for its paper. */
function chosenIn(library?: LibraryHost): Zotero.Item | undefined {
  try {
    const selected: Zotero.Item[] =
      itemsViewOf(library)?.getSelectedItems?.() ?? [];
    const item = selected.length === 1 ? selected[0] : undefined;
    return item?.topLevelItem ?? item;
  } catch {
    // no list to ask
    return undefined;
  }
}

/** The page in front is to show the papers of the scope, now or once it is there. */
function askPapers(bench: Workbench) {
  const page = bench.slots.get(bench.current)?.page;
  bench.asked = page ? undefined : bench.current;
  page?.scoped?.();
}

/** Choosing the current scope again reads it afresh. */
function setScope(bench: Workbench, scope: WorkScope) {
  if (bench.disposed) return;
  // The list and its selection belong to whichever library is shown there now.
  bench.scope =
    scope.kind === "view" || scope.kind === "selected"
      ? { ...scope, libraryID: libraryIDOf(libraryOf(bench)) }
      : scope;
  bench.scopes?.render();
  for (const slot of bench.slots.values()) slot.page?.refresh();
}

/** The document window of a loaded page; for the acceptance probes. */
export function pageWindow(host: Window, id: string): Window | undefined {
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
  bench.scopes?.dispose();
  bench.followed?.stop();
  for (const off of bench.teardown.splice(0)) {
    try {
      off();
    } catch {
      // window gone
    }
  }
  setNoticePage(bench.win, undefined);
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
  bench.metrics = followMetrics(bench.host, () => [
    doc,
    ...[...bench.slots.values()].flatMap(
      ({ page, frame }) => (page && frame?.contentDocument) || [],
    ),
  ]);
  bench.teardown.push(() => bench.metrics?.dispose());
  const style = doc.createElement("style");
  style.textContent = workbenchCSS();
  const root = doc.createElement("div");
  root.className = "zest-workbench";
  const side = doc.createElement("aside");
  side.className = "zest-wb-side";
  const list = doc.createElement("div");
  list.className = "zest-wb-tabs";
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-orientation", "vertical");
  list.setAttribute("aria-label", getString("workbench-title"));
  const pages = doc.createElement("div");
  pages.className = "zest-wb-pages";
  bench.tabs = list;
  bench.panels = pages;
  for (const spec of [...PAGES, ...guests()]) admit(bench, spec);
  bench.scopes = createScopeList(
    doc,
    () => bench.scope,
    (next) => {
      setScope(bench, next);
      askPapers(bench);
    },
  );
  side.append(list, bench.scopes.node);
  root.append(side, pages);
  doc.body!.append(style, root);
  // Single keys belong to the page in front, wherever the focus is. The keys
  // pressed in the page itself it has had: Gecko hands them on to this document.
  const key = (event: Event) => {
    if ((event.target as Node | null)?.ownerDocument !== doc) return;
    bench.slots.get(bench.current)?.page?.key?.(event as KeyboardEvent);
  };
  const touched = () => {
    bench.fresh = false;
  };
  const returned = guard("workbench returned", () => {
    receive(bench);
    follow(bench);
    catchUp(bench);
    bench.slots.get(bench.current)?.page?.returned?.();
  });
  win.addEventListener("activate", returned);
  bench.teardown.push(() => win.removeEventListener("activate", returned));
  doc.addEventListener("keydown", key);
  root.addEventListener("mousedown", touched);
  root.addEventListener("keydown", touched);
  bench.teardown.push(() => doc.removeEventListener("keydown", key));
  bench.metrics.apply();
  select(bench, bench.current);
}

/** Give a page its tab and its place. */
function admit(bench: Workbench, spec: PageSpec) {
  const { id } = spec;
  const doc = bench.win.document;
  const panel = doc.createElement("section");
  panel.id = `zest-wb-page-${id}`;
  panel.className = "zest-wb-page";
  panel.setAttribute("role", "tabpanel");
  let tab: HTMLButtonElement | undefined;
  if (spec.icon) {
    tab = doc.createElement("button");
    tab.type = "button";
    tab.id = `zest-wb-tab-${id}`;
    tab.dataset.page = id;
    tab.className = "zest-wb-nav zest-wb-tab";
    const label = doc.createElement("span");
    label.textContent = label.dataset.name = spec.title();
    tab.append(spec.icon(doc), label);
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    tab.addEventListener(
      "click",
      guard("workbench tab", () => select(bench, id)),
    );
    tab.addEventListener("keydown", (event: Event) => {
      const tabs = [...bench.slots.values()].flatMap(({ tab }) => tab ?? []);
      const next = rove(event as KeyboardEvent, tabs, "y")?.dataset.page;
      if (next) select(bench, next);
    });
    panel.setAttribute("aria-labelledby", tab.id);
    bench.tabs!.append(tab);
  } else panel.setAttribute("aria-label", spec.title());
  const message = doc.createElement("div");
  message.className = "zest-wb-message";
  message.setAttribute("role", "status");
  panel.append(message);
  bench.panels!.append(panel);
  bench.slots.set(id, { spec, tab, panel, message });
}

/** Refs can come, go or be replaced while the workbench is open. */
function receive(bench: Workbench) {
  const now = guests();
  for (const slot of [...bench.slots.values()])
    if (slot.spec.mount === mountGuest)
      if (!now.some(({ id }) => id === slot.spec.id)) dismiss(bench, slot);
  for (const spec of now) if (!bench.slots.has(spec.id)) admit(bench, spec);
}

/** The plugin behind this page has stopped. */
function dismiss(bench: Workbench, slot: Slot) {
  const { id } = slot.spec;
  if (bench.disposed || bench.slots.get(id) !== slot) return;
  clearSlot(slot);
  slot.tab?.remove();
  slot.panel.remove();
  bench.slots.delete(id);
  if (bench.current === id) select(bench, "reading");
}

function select(bench: Workbench, id: string) {
  if (bench.disposed) return;
  bench.current = id;
  sync(bench);
}

/**
 * The library goes on beside the workbench: its list may be the one looked at
 * here, and a paper chosen there is the paper that is chosen here.
 */
function follow(bench: Workbench) {
  const library = libraryOf(bench);
  const view = itemsViewOf(library);
  if (bench.followed?.view === view) return;
  bench.followed?.stop();
  const moved = new Set<WorkScope["kind"]>();
  let timer: number | undefined;
  const tell = guard("workbench library", () => {
    timer = undefined;
    const paper = moved.has("selected") ? chosenIn(library) : undefined;
    if (paper) take(bench, paper);
    const listed = moved.has(bench.scope.kind);
    moved.clear();
    if (listed) for (const { page } of bench.slots.values()) page?.refresh();
    else if (paper) bench.slots.get(bench.current)?.page?.chosen?.();
  });
  const on = (event: unknown, kind: WorkScope["kind"]) =>
    listen(event, `workbench library ${kind}`, () => {
      moved.add(kind);
      timer ??= bench.win.setTimeout(tell, SETTLE);
    });
  const off = [on(view?.onRefresh, "view"), on(view?.onSelect, "selected")];
  bench.followed = {
    view,
    stop() {
      for (const each of off) each?.();
      if (timer !== undefined && !bench.win.closed)
        bench.win.clearTimeout(timer);
      bench.followed = undefined;
    },
  };
}

function take(bench: Workbench, paper: Zotero.Item) {
  bench.paper = paper;
  bench.seen = paper.id;
}

/**
 * The library doesn't always say that another paper was chosen: its list may
 * have been loaded or replaced since, or a listener of another plugin failed
 * before ours had its turn. So look once more whenever the reader comes here.
 */
function catchUp(bench: Workbench) {
  const paper = chosenIn(libraryOf(bench));
  if (!paper || paper.id === bench.seen) return;
  take(bench, paper);
  bench.slots.get(bench.current)?.page?.chosen?.();
}

/** Bring tabs, panels and page activity in line with the current tab. */
function sync(bench: Workbench) {
  if (bench.disposed) return;
  follow(bench);
  catchUp(bench);
  const hidden = bench.win.document.hidden;
  const slots = [...bench.slots.values()];
  const mark = bench.slots.get(tabOf(bench.current))?.tab;
  // A page of Refs is about one paper, whichever list that is in.
  if (bench.scopes)
    bench.scopes.node.hidden =
      bench.slots.get(bench.current)?.spec.mount === mountGuest;
  tabStop(
    slots.flatMap(({ tab }) => tab ?? []),
    mark,
  );
  for (const slot of slots) {
    const selected = slot.spec.id === bench.current;
    slot.tab?.setAttribute("aria-selected", String(slot.tab === mark));
    slot.panel.setAttribute("aria-hidden", String(!selected));
    slot.panel.inert = !selected;
    if (selected) setNoticePage(bench.win, slot.page?.notices);
    slot.page?.setActive(selected && !hidden);
    if (selected && !hidden && !slot.page && !slot.stop && !slot.failed)
      loadPage(bench, slot);
  }
}

function loadPage(bench: Workbench, slot: Slot) {
  const { win } = bench;
  const { spec } = slot;
  slot.message.hidden = false;
  slot.message.textContent = getString("workbench-loading");
  const frame = win.document.createElement("iframe");
  frame.className = "zest-wb-frame";
  frame.title = spec.title();
  slot.frame = frame;
  const deadline = Date.now() + LOAD_TIMEOUT;
  const ready = guard("workbench page load", () => {
    if (bench.disposed || slot.frame !== frame || slot.page) return;
    const inner = frame.contentWindow;
    if (
      !inner ||
      inner.location.href !== spec.url ||
      inner.document.readyState !== "complete" ||
      !inner.document.body
    )
      return;
    slot.stop?.();
    try {
      const context: WorkbenchContext = {
        host: bench.host,
        library: () => libraryOf(bench),
        scope: bench.source,
        wholeLibrary: () =>
          setScope(bench, {
            kind: "library",
            libraryID: bench.scope.libraryID,
          }),
        paper: {
          current: () => (bench.paper?.deleted ? undefined : bench.paper),
          choose: (item) => {
            bench.paper = item;
          },
        },
        arrived: () => takeFocus(bench, slot),
        show: (page) => {
          select(bench, page);
          // the button that asked for it is out of sight now
          takeFocus(bench, bench.slots.get(page)!, true);
        },
        close: () => closeBench(bench),
      };
      slot.page = spec.mount(inner, context, () => dismiss(bench, slot));
    } catch (e) {
      fail(bench, slot, e);
      return;
    }
    if (bench.asked === spec.id) askPapers(bench);
    slot.message.hidden = true;
    bench.metrics?.apply();
    sync(bench);
    takeFocus(bench, slot);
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
  frame.src = spec.url;
  slot.panel.append(frame);
  slot.timer = win.setTimeout(poll, READY_INTERVAL);
}

/**
 * A page answers to the keyboard as soon as its list is there, unless the
 * reader has gone somewhere else by then.
 */
function takeFocus(bench: Workbench, slot: Slot, anyway = false) {
  if (slot.spec.id !== bench.current || !(anyway || bench.fresh)) return;
  const doc = slot.frame?.contentDocument;
  const idle = () => !doc?.activeElement || doc.activeElement === doc.body;
  if (anyway || idle()) slot.page?.focus?.();
  bench.fresh = idle();
}

function fail(bench: Workbench, slot: Slot, error: unknown) {
  ztoolkit.log(`[workbench] ${slot.spec.id} page failed`, error);
  clearSlot(slot);
  slot.failed = true;
  slot.message.hidden = false;
  slot.message.textContent = getString("workbench-load-failed");
  const retry = bench.win.document.createElement("button");
  retry.type = "button";
  retry.className = "zest-btn";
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

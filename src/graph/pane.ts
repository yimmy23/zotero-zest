import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { getPref, setPref, getNumPref } from "../utils/prefs";
import { setTimeout, clearTimeout } from "../utils/timers";
import { guard } from "../utils/guard";
import { listen } from "../utils/listen";
import { ensureAuthorships, type AuthorshipProgress } from "./authorFetch";
import { appendAuthorMenuItems } from "../authors/authorMenu";
import {
  buildGraph,
  type GraphMode,
  type ZGraphData,
  type ZNode,
} from "./build";
import { displayGroups, type Community } from "./communities";
import { GraphView } from "./view";
import {
  createInspector,
  communityDescription,
  communityHint,
} from "./inspector";
import { icon, iconButton } from "../ui/icons";

/**
 * Graph panel — a collapsible pane under the item list.
 *
 * Host: `#zotero-items-pane-container` is a plain `<vbox>` holding the item
 * toolbar, the advanced-search deck and `#zotero-items-pane`. Appending a
 * `<splitter>` + our own `<vbox>` after the items pane gives a resizable
 * bottom panel without touching Zotero's own layout code (verified on 9.0.6
 * and 10.0).
 *
 * The graph is built from the CURRENT VIEW (the rows the item tree shows), and
 * only on an explicit action — opening the pane, switching mode, or pressing
 * "Re-analyse". Rebuilding on every selection change would make browsing a big
 * collection lurch, which is exactly the complaint about the original.
 */

const MODES: GraphMode[] = ["related", "author", "tag", "collection", "mixed"];
const MIN_HEIGHT = 160;
const MAX_HEIGHT = 900;

interface PaneState {
  win: Window;
  /** listener we attached to the item view, so it can be removed again */
  offRefresh?: () => void;
  rebuildTimer?: number;
  splitter: XULElement;
  box: XULElement;
  canvas: HTMLElement;
  status: HTMLElement;
  hint: HTMLElement;
  lower: HTMLButtonElement;
  tryMixed: HTMLButtonElement;
  back: HTMLButtonElement;
  lowerTo?: number;
  message: HTMLElement;
  refresh: HTMLButtonElement;
  completeAuthors: HTMLButtonElement;
  generation: number;
  fetchGeneration: number;
  fetching: boolean;
  view?: GraphView;
  modeButtons: Map<GraphMode, HTMLElement>;
  roleButtons: Map<string, HTMLElement>;
  rolesWrap: HTMLElement;
  minButtons: Map<number, HTMLElement>;
  minWrap: HTMLElement;
  building: boolean;
  summary: HTMLElement;
  options: HTMLDetailsElement;
  scopeButtons: Map<boolean, HTMLButtonElement>;
  density: HTMLButtonElement;
  details: HTMLButtonElement;
  inspector: ReturnType<typeof createInspector>;
  data?: ZGraphData;
  focusID?: number;
  compact: boolean;
  simplifyLinks: boolean;
  selected?: ZNode;
  activeGroup?: Community;
  settings?: ReturnType<typeof graphSettings>;
}

const panes = new Map<Window, PaneState>();

type XULElement = Element & { setAttribute(name: string, value: string): void };

const MIN_SHARED_STEPS = [2, 3, 5] as const;

function minShared(): number {
  const v = Number(getPref("graph.minShared")) || 2;
  return (MIN_SHARED_STEPS as readonly number[]).includes(v) ? v : 2;
}

function authorRoles(): "all" | "firstlast" {
  return String(getPref("graph.authorRoles") || "firstlast") === "all"
    ? "all"
    : "firstlast";
}

export function graphMode(): GraphMode {
  const v = String(getPref("graph.mode") || "related");
  return (MODES as string[]).includes(v) ? (v as GraphMode) : "related";
}

function graphSettings() {
  return {
    mode: graphMode(),
    maxNodes: Math.max(30, Math.min(1200, getNumPref("graph.maxNodes", 250))),
    authorRoles: authorRoles(),
    minShared: minShared(),
  };
}

function sameGraphSettings(
  prior: PaneState["settings"],
  settings: ReturnType<typeof graphSettings>,
) {
  return (
    prior?.mode === settings.mode &&
    prior.maxNodes === settings.maxNodes &&
    ((settings.mode !== "author" && settings.mode !== "mixed") ||
      prior.authorRoles === settings.authorRoles) &&
    (settings.mode === "related" || prior.minShared === settings.minShared)
  );
}

/**
 * The toolbar button lives in another module that imports this one, so the
 * sync goes through a registered callback rather than a circular import.
 */
let buttonSync: (() => void) | undefined;

export function onGraphVisibilityChange(fn: () => void) {
  buttonSync = fn;
}

function queueButtonSync() {
  const fn = buttonSync;
  if (!fn) return;
  // after the caller finished mutating `panes`
  setTimeout(() => {
    try {
      fn();
    } catch (e) {
      ztoolkit.log("[graph] button sync failed", e);
    }
  }, 0);
}

export function isGraphVisible(win: Window): boolean {
  return !!panes.get(win);
}

export function toggleGraphPane(win: Window) {
  if (panes.get(win)) hideGraphPane(win);
  else showGraphPane(win);
}

export function showGraphPane(win: Window) {
  if (panes.get(win)) return;
  // the toolbar button reads this state; keep it honest whichever route the
  // user took (button, Tools menu, shortcut, preference)
  queueButtonSync();
  const doc = win.document;
  const container = doc.getElementById("zotero-items-pane-container");
  const itemsPane = doc.getElementById("zotero-items-pane");
  if (!container || !itemsPane) {
    ztoolkit.log("[graph] host not found — pane unavailable");
    return;
  }

  // an in-place upgrade can reach here while the outgoing copy's pane is
  // still mounted — same defence as the toolbar button's leftover check
  doc.getElementById(`${config.addonRef}-graph-pane`)?.remove();
  doc.getElementById(`${config.addonRef}-graph-splitter`)?.remove();

  const splitter = doc.createXULElement("splitter") as unknown as XULElement;
  splitter.id = `${config.addonRef}-graph-splitter`;
  splitter.setAttribute("orient", "vertical");
  splitter.setAttribute("resizebefore", "closest");
  splitter.setAttribute("resizeafter", "closest");
  splitter.classList.add("zest-graph-splitter");

  const box = doc.createXULElement("vbox") as unknown as XULElement;
  box.id = `${config.addonRef}-graph-pane`;
  box.classList.add("zest-graph-pane");
  const height = Math.min(
    MAX_HEIGHT,
    Math.max(MIN_HEIGHT, getNumPref("graph.height", 400)),
  );
  (box as unknown as HTMLElement).style.height = `${height}px`;

  // ---- header -------------------------------------------------------
  const header = doc.createElement("div");
  header.className = "zest-graph-header";
  const title = doc.createElement("span");
  title.className = "zest-graph-title";
  title.appendChild(icon(doc, "graph", 14));
  const titleText = doc.createElement("span");
  titleText.textContent = getString("graph-title");
  titleText.id = `${config.addonRef}-graph-title`;
  box.setAttribute("aria-labelledby", titleText.id);
  title.appendChild(titleText);
  header.appendChild(title);

  const scopeButtons = new Map<boolean, HTMLButtonElement>();
  const range = doc.createElement("div");
  range.className = "zest-graph-range";
  range.setAttribute("role", "group");
  range.setAttribute("aria-label", getString("graph-title"));
  for (const focus of [true, false]) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zest-graph-mode";
    btn.textContent = getString(focus ? "graph-focus" : "graph-overview");
    btn.title = getString(focus ? "graph-focus-tip" : "graph-overview-tip");
    btn.setAttribute("aria-pressed", String(!focus));
    btn.addEventListener(
      "click",
      guard("graph scope", () => {
        state.options.open = false;
        state.focusID = focus
          ? (state.selected?.itemID ??
            selectedItemID(win) ??
            state.data?.nodes.find((n) => n.itemID)?.itemID ??
            scopeItems(win)[0]?.id)
          : undefined;
        void rebuild(win);
      }),
    );
    scopeButtons.set(focus, btn);
    range.appendChild(btn);
  }
  header.appendChild(range);
  const modeButtons = new Map<GraphMode, HTMLElement>();
  const modeWrap = doc.createElement("div");
  modeWrap.className = "zest-graph-modes";
  modeWrap.setAttribute("role", "group");
  modeWrap.setAttribute("aria-label", getString("graph-filter-modes"));
  const selectMode = (mode: GraphMode) => {
    if (panes.get(win) !== state) return;
    state.options.open = false;
    setPref("graph.mode", mode);
    refreshGraphPanes();
  };
  for (const mode of MODES) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "zest-graph-mode";
    b.addEventListener(
      "click",
      guard("graph mode", () => selectMode(mode)),
    );
    modeWrap.appendChild(b);
    modeButtons.set(mode, b);
  }

  const options = doc.createElement("details");
  options.className = "zest-graph-options";
  const summary = doc.createElement("summary");
  summary.className = "zest-graph-btn";
  summary.textContent = getString("graph-options");
  const optionsBody = doc.createElement("div");
  optionsBody.className = "zest-graph-options-body";
  options.appendChild(summary);
  options.appendChild(optionsBody);
  optionsBody.appendChild(modeWrap);
  options.addEventListener("focusout", (event: FocusEvent) => {
    if (event.relatedTarget && !options.contains(event.relatedTarget as Node))
      options.open = false;
  });
  options.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape" && options.open) {
      options.open = false;
      summary.focus();
      event.preventDefault();
      event.stopPropagation();
    }
  });
  header.appendChild(options);

  // Author mode: every author, or first + last by position, not correspondence.
  const roleButtons = new Map<string, HTMLElement>();
  const rolesWrap = doc.createElement("div");
  rolesWrap.className = "zest-graph-modes zest-graph-roles";
  rolesWrap.setAttribute("role", "group");
  rolesWrap.setAttribute("aria-label", getString("graph-filter-roles"));
  for (const role of ["firstlast", "all"] as const) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "zest-graph-mode";
    b.textContent = getString(`graph-roles-${role}`);
    b.title = getString(`graph-roles-${role}-tip`);
    b.addEventListener(
      "click",
      guard("graph roles", () => {
        setPref("graph.authorRoles", role);
        refreshGraphPanes();
      }),
    );
    rolesWrap.appendChild(b);
    roleButtons.set(role, b);
  }
  optionsBody.appendChild(rolesWrap);

  // bipartite modes: how many items must share an author/tag/collection
  const minButtons = new Map<number, HTMLElement>();
  const minWrap = doc.createElement("div");
  minWrap.className = "zest-graph-modes zest-graph-min";
  minWrap.setAttribute("role", "group");
  minWrap.setAttribute("aria-label", getString("graph-filter-shared"));
  for (const n of MIN_SHARED_STEPS) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "zest-graph-mode";
    b.textContent = `≥${n}`;
    b.title = getString("graph-min-tip", { args: { count: n } });
    b.setAttribute("aria-label", b.title);
    b.addEventListener(
      "click",
      guard("graph min shared", () => {
        setPref("graph.minShared", n);
        refreshGraphPanes();
      }),
    );
    minWrap.appendChild(b);
    minButtons.set(n, b);
  }
  optionsBody.appendChild(minWrap);

  const appearance = doc.createElement("div");
  appearance.className = "zest-graph-modes zest-graph-appearance";
  appearance.setAttribute("role", "group");
  appearance.setAttribute("aria-label", getString("graph-appearance"));
  const appearances = new Map<string, HTMLElement>();
  for (const kind of ["auto", "light", "dark"] as const) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "zest-graph-mode";
    b.textContent = getString(`graph-${kind}`);
    b.setAttribute("aria-pressed", String(kind === "auto"));
    b.addEventListener(
      "click",
      guard("graph appearance", () => {
        for (const [name, button] of appearances)
          button.setAttribute("aria-pressed", String(name === kind));
        state.box.setAttribute("data-scheme", kind);
        state.canvas.setAttribute("data-scheme", kind === "auto" ? "" : kind);
        state.view?.applyTheme();
      }),
    );
    appearances.set(kind, b);
    appearance.appendChild(b);
  }
  optionsBody.appendChild(appearance);
  const status = doc.createElement("span");
  status.className = "zest-graph-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const actions = doc.createElement("div");
  actions.className = "zest-graph-actions";

  const refresh = iconButton(
    doc,
    "refresh",
    getString("graph-reanalyse-tip"),
    "zest-graph-btn",
  );
  const refreshLabel = doc.createElement("span");
  refreshLabel.textContent = getString("graph-reanalyse");
  refresh.appendChild(refreshLabel);
  refresh.addEventListener(
    "click",
    guard("graph rebuild", () => void rebuild(win)),
  );
  actions.appendChild(refresh);

  const completeAuthors = doc.createElement("button");
  completeAuthors.type = "button";
  completeAuthors.className = "zest-graph-btn zest-graph-authors";
  completeAuthors.textContent = getString("graph-authors-complete");
  completeAuthors.title = getString("graph-authors-complete-tip");
  completeAuthors.addEventListener(
    "click",
    guard("graph author identities", () => {
      void completeAuthorIdentities(win);
    }),
  );
  actions.appendChild(completeAuthors);

  const fit = doc.createElement("button");
  fit.type = "button";
  fit.className = "zest-graph-btn zest-graph-fit";
  fit.textContent = getString("graph-fit");
  fit.title = getString("graph-fit-tip");
  fit.addEventListener(
    "click",
    guard("graph fit", () => panes.get(win)?.view?.fitView()),
  );
  actions.appendChild(fit);

  const details = iconButton(
    doc,
    "list",
    getString("graph-details"),
    "zest-graph-btn zest-graph-details",
  );
  details.type = "button";
  details.setAttribute("aria-expanded", "false");
  header.appendChild(details);
  const close = iconButton(
    doc,
    "close",
    getString("graph-close"),
    "zest-graph-btn zest-graph-close",
  );
  close.addEventListener(
    "click",
    guard("graph close", () => hideGraphPane(win)),
  );
  header.appendChild(close);
  optionsBody.appendChild(actions);

  const canvas = doc.createElement("div");
  canvas.className = "zest-graph-canvas";
  canvas.setAttribute("aria-labelledby", titleText.id);

  const message = doc.createElement("div");
  message.className = "zest-graph-message";
  message.hidden = true;
  canvas.appendChild(message);

  const footer = doc.createElement("div");
  footer.className = "zest-graph-footer";
  const back = doc.createElement("button");
  back.type = "button";
  back.className = "zest-graph-text-action zest-graph-back";
  back.hidden = true;
  back.title = getString("graph-leave-local");
  back.addEventListener(
    "click",
    guard("graph back", () => {
      if (state.view?.back())
        (canvas.querySelector("svg") as unknown as HTMLElement)?.focus?.({
          preventScroll: true,
        });
    }),
  );
  footer.appendChild(back);
  footer.appendChild(status);
  const density = doc.createElement("button");
  density.className = "zest-graph-text-action zest-graph-density";
  density.type = "button";
  density.hidden = true;
  density.title = getString("graph-compact-tip");
  density.addEventListener(
    "click",
    guard("graph density", () => {
      const data = state.data;
      if (!data || state.building) return;
      if (data.mode === "mixed" && !data.focus) {
        state.simplifyLinks = !state.simplifyLinks;
        refreshStatus(state, data);
        state.view?.setCompact(state.simplifyLinks);
        if (!state.inspector.panel.hidden) inspect(state, state.selected);
      } else {
        state.compact = !state.compact;
        void rebuild(win);
      }
    }),
  );
  footer.appendChild(density);
  const lower = doc.createElement("button");
  lower.type = "button";
  lower.className = "zest-graph-btn zest-graph-lower";
  lower.hidden = true;
  lower.addEventListener(
    "click",
    guard("graph lower minimum", () => {
      if (panes.get(win) !== state || !state.lowerTo || lower.hidden) return;
      modeButtons.get(graphMode())?.focus();
      setPref("graph.minShared", state.lowerTo);
      refreshGraphPanes();
    }),
  );
  footer.appendChild(lower);
  const tryMixed = doc.createElement("button");
  tryMixed.type = "button";
  tryMixed.className = "zest-graph-text-action zest-graph-try-mixed";
  tryMixed.hidden = true;
  tryMixed.textContent = getString("graph-try-mixed");
  tryMixed.title = getString("graph-mode-mixed-tip");
  tryMixed.addEventListener(
    "click",
    guard("graph try combined", () => {
      if (tryMixed.hidden || state.building || state.data?.mode !== "related")
        return;
      selectMode("mixed");
      summary.focus();
    }),
  );
  footer.appendChild(tryMixed);
  const hint = doc.createElement("span");
  hint.className = "zest-graph-help";
  hint.id = `${config.addonRef}-graph-help`;
  hint.textContent = getString("graph-canvas-help");
  canvas.setAttribute("aria-describedby", hint.id);
  footer.appendChild(hint);

  const stage = doc.createElement("div");
  stage.className = "zest-graph-stage";
  const inspector = createInspector(doc, {
    highlight: (node, edge) => state.view?.select(node, edge),
    focus: (n) => {
      state.focusID = n.itemID;
      void rebuild(win);
    },
    open: (n) => openNode(win, n),
    close: () => {
      closeInspector(state);
      details.focus();
    },
  });
  inspector.panel.id = config.addonRef + "-graph-inspector";
  details.setAttribute("aria-controls", inspector.panel.id);
  details.addEventListener(
    "click",
    guard("graph details", () => {
      state.options.open = false;
      if (!inspector.panel.hidden) closeInspector(state);
      else inspect(state, state.selected);
    }),
  );
  stage.appendChild(canvas);
  stage.appendChild(inspector.panel);
  stage.addEventListener("pointerdown", () => {
    options.open = false;
  });
  stage.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.key === "Escape" && !inspector.panel.hidden) {
      ev.stopPropagation();
      closeInspector(state);
      details.focus();
    }
  });
  box.appendChild(header as unknown as Node);
  box.appendChild(stage as unknown as Node);
  box.appendChild(footer as unknown as Node);
  container.appendChild(splitter as unknown as Node);
  container.appendChild(box as unknown as Node);

  const state: PaneState = {
    win,
    splitter,
    box,
    canvas,
    status,
    hint,
    lower,
    tryMixed,
    back,
    message,
    refresh,
    completeAuthors,
    generation: 0,
    fetchGeneration: 0,
    fetching: false,
    modeButtons,
    roleButtons,
    rolesWrap,
    minButtons,
    minWrap,
    building: false,
    summary,
    options,
    scopeButtons,
    details,
    density,
    inspector,
    compact: false,
    simplifyLinks: true,
  };
  panes.set(win, state);
  watchScope(win);

  try {
    state.view = new GraphView(canvas, {
      communityHint,
      onHighlight: (node, group, count, pair) => {
        if (state.building || !state.data || panes.get(win) !== state) return;
        state.selected = node;
        state.activeGroup = group;
        back.hidden = !node && !group;
        back.textContent = getString(node ? "graph-back" : "graph-return-all");
        if (!node) closeInspector(state);
        refreshStatus(state, state.data);
        if (node || group) {
          state.status.textContent = pair
            ? [(pair.source as ZNode).label, (pair.target as ZNode).label].join(
                " · ",
              )
            : node
              ? getString("graph-nearby", {
                  args: { label: node.label, count },
                })
              : communityDescription(group!);
          state.status.title = state.status.textContent;
        }
      },
      onSelect: (node, x, y) => {
        if (state.building || panes.get(win) !== state) return;
        state.selected = node;
        if (
          state.data?.mode === "mixed" &&
          state.data.focus &&
          node.kind === "item"
        ) {
          const center = state.data.nodes.find((n) => n.kind === "center");
          const link = state.data.edges.find(
            (e) => e.source === node || e.target === node,
          );
          if (center && link) {
            state.details.setAttribute("aria-expanded", "true");
            state.inspector.render(
              state.data,
              state.simplifyLinks,
              center,
              node,
              link,
            );
          }
        } else if (!node.itemID || !state.inspector.panel.hidden)
          inspect(state, node);
        selectNode(win, node, x, y);
      },
      onRelationship: (a, b, edge) => {
        if (state.building || !state.data || panes.get(win) !== state) return;
        state.selected = a;
        state.details.setAttribute("aria-expanded", "true");
        state.inspector.render(state.data, state.simplifyLinks, a, b, edge);
      },
      onOpen: (node) => openNode(win, node),
      onContext: (node, x, y) => showNodeMenu(win, node, x, y),
    });
  } catch (e) {
    ztoolkit.log("[graph] view init failed", e);
  }

  // remember the height the user drags to
  const onMouseUp = guard("graph resize", () => {
    const h = (box as unknown as HTMLElement).getBoundingClientRect().height;
    if (h >= MIN_HEIGHT && h <= MAX_HEIGHT)
      setPref("graph.height", Math.round(h));
    state.view?.resize();
  });
  (splitter as unknown as HTMLElement).addEventListener("mouseup", onMouseUp);

  setPref("graph.visible", true);
  void rebuild(win);
}

/**
 * @param persist false while tearing down (plugin shutdown, window close) —
 * otherwise closing Zotero would remember the pane as "closed by the user"
 * and it would not come back next launch.
 */
export function hideGraphPane(win: Window, persist = true) {
  queueButtonSync();
  const state = panes.get(win);
  if (!state) return;
  panes.delete(win);
  if (state.rebuildTimer !== undefined) clearTimeout(state.rebuildTimer);
  state.offRefresh?.();
  try {
    state.view?.destroy();
  } catch {
    // already gone
  }
  try {
    (state.box as unknown as HTMLElement).remove();
    (state.splitter as unknown as HTMLElement).remove();
    // the node context menu lives in the window's popupset
    win.document.getElementById(`${config.addonRef}-graph-menu`)?.remove();
  } catch {
    // window closing
  }
  if (persist) setPref("graph.visible", false);
}

export function uninstallGraphPanes() {
  for (const win of [...panes.keys()]) hideGraphPane(win, false);
}

/** called on main-window load: restore the pane when it was open last time */
export function restoreGraphPane(win: Window) {
  if (getPref("graph.visible")) showGraphPane(win);
}

function syncModeButtons(
  state: PaneState,
  settings: ReturnType<typeof graphSettings>,
) {
  const { mode: active, minShared: min, authorRoles: roles } = settings;
  state.completeAuthors.hidden = active !== "author";
  state.summary.textContent =
    getString(`graph-mode-${active}`) +
    (active !== "related" && active !== "mixed" ? " ≥" + min : "");
  state.summary.title =
    getString("graph-options") + " · " + getString(`graph-mode-${active}-tip`);
  for (const [mode, btn] of state.modeButtons) {
    const threshold =
      mode === active && mode !== "related" && mode !== "mixed"
        ? ` ≥${min}`
        : "";
    btn.textContent = getString(`graph-mode-${mode}`) + threshold;
    btn.title =
      getString(`graph-mode-${mode}-tip`) +
      (threshold
        ? ` · ${getString("graph-min-tip", { args: { count: min } })}`
        : "");
    btn.classList.toggle("active", mode === active);
    btn.setAttribute("aria-pressed", String(mode === active));
  }
  state.rolesWrap.style.display =
    active === "author" || active === "mixed" ? "" : "none";
  for (const [role, btn] of state.roleButtons) {
    btn.classList.toggle("active", role === roles);
    btn.setAttribute("aria-pressed", String(role === roles));
  }
  state.minWrap.style.display =
    active === "related" || active === "mixed" ? "none" : "";
  for (const [n, btn] of state.minButtons) {
    btn.classList.toggle("active", n === min);
    btn.setAttribute("aria-pressed", String(n === min));
  }
}

/**
 * Rebuild when the item list changes scope. The graph is about the rows you
 * are looking at, so leaving it on a previous collection's data (or on "0
 * nodes" because it was opened while the view was empty) is just confusing —
 * but it is debounced, because a collection switch fires several refreshes.
 */
function watchScope(win: Window) {
  const state = panes.get(win);
  if (!state) return;
  try {
    state.offRefresh = listen(
      (win as any).ZoteroPane?.itemsView?.onRefresh,
      "graph scope",
      () => {
        const current = panes.get(win);
        if (current !== state) return;
        current.generation++;
        current.lower.hidden = true;
        current.tryMixed.hidden = true;
        current.lowerTo = undefined;
        cancelAuthorCompletion(current);
        if (current.rebuildTimer !== undefined)
          clearTimeout(current.rebuildTimer);
        const timer = setTimeout(() => {
          if (panes.get(win) !== state || current.rebuildTimer !== timer)
            return;
          current.rebuildTimer = undefined;
          void rebuild(win);
        }, 600);
        current.rebuildTimer = timer;
      },
    );
  } catch (e) {
    ztoolkit.log("[graph] scope listener unavailable", e);
  }
}

async function rebuild(
  win: Window,
  preserveFetch = false,
  settings = graphSettings(),
) {
  const state = panes.get(win);
  if (!state) return;
  // An immediate action already reads the latest view. Retire a pending
  // scope timer so it cannot start a second build or interrupt a later fetch.
  if (state.rebuildTimer !== undefined) {
    clearTimeout(state.rebuildTimer);
    state.rebuildTimer = undefined;
  }
  if (!preserveFetch) cancelAuthorCompletion(state);
  const generation = ++state.generation;
  const valid = () =>
    addon.data.alive &&
    !win.closed &&
    panes.get(win) === state &&
    state.generation === generation;
  if (!valid()) return;
  if (!sameGraphSettings(state.settings, settings))
    syncModeButtons(state, settings);
  state.settings = settings;
  state.building = true;
  state.density.disabled = true;
  state.details.disabled = true;
  state.selected = undefined;
  state.activeGroup = undefined;
  state.back.hidden = true;
  state.data = undefined;
  state.inspector.panel.replaceChildren();
  state.lower.hidden = true;
  state.tryMixed.hidden = true;
  state.lowerTo = undefined;
  state.completeAuthors.disabled = true;
  state.refresh.disabled = true;
  state.canvas.setAttribute("aria-busy", "true");
  state.status.textContent = getString("graph-building");
  showMessage(state, getString("graph-building"));
  try {
    const items = scopeItems(win);
    if (
      state.focusID !== undefined &&
      !items.some((it) => it.id === state.focusID)
    )
      state.focusID = undefined;
    const centerItemID = state.focusID ?? selectedItemID(win);
    for (const [f, btn] of state.scopeButtons)
      btn.setAttribute(
        "aria-pressed",
        String(f === (state.focusID !== undefined)),
      );
    const data = await buildGraph(items, settings.mode, {
      maxNodes: settings.maxNodes,
      centerItemID,
      authorRoles: settings.authorRoles,
      minShared: settings.mode === "mixed" ? 2 : settings.minShared,
      focus: state.focusID !== undefined,
      compact: state.compact,
      shouldContinue: valid,
    });
    // closed while building — or closed AND reopened, which makes a fresh
    // PaneState under the same window key; only our own state may proceed
    if (!valid()) return;
    if (!state.view) throw new Error("Graph view unavailable");
    state.data = data;
    state.view.setData(data, state.simplifyLinks);
    state.details.disabled = false;
    state.density.disabled = false;
    state.tryMixed.hidden =
      data.mode !== "related" || data.edges.length > 0 || items.length < 2;
    refreshStatus(state, data);
    if (!state.inspector.panel.hidden) inspect(state);
    if (data.belowThreshold) {
      const { highest, minimum } = data.belowThreshold;
      // Offer a supported setting only if it will actually reveal a link.
      for (const n of MIN_SHARED_STEPS)
        if (n < minimum && n <= highest) state.lowerTo = n;
      if (state.lowerTo) {
        state.lower.textContent = getString("graph-lower-min", {
          args: { count: state.lowerTo },
        });
        state.lower.hidden = false;
      }
    }
    if (data.nodes.length) state.message.hidden = true;
    else
      showMessage(
        state,
        getString("graph-empty"),
        getString("graph-empty-hint"),
      );
  } catch (e) {
    ztoolkit.log("[graph] build failed", e);
    if (valid()) {
      closeInspector(state);
      state.view?.setData(null);
      state.status.textContent = getString("graph-failed");
      showMessage(state, getString("graph-failed"));
    }
  } finally {
    if (valid()) {
      state.building = false;
      state.completeAuthors.disabled = state.fetching;
      state.refresh.disabled = false;
      state.canvas.setAttribute("aria-busy", "false");
    }
  }
}

function cancelAuthorCompletion(state: PaneState) {
  state.fetchGeneration++;
  state.fetching = false;
  state.completeAuthors.disabled = state.building;
  state.completeAuthors.textContent = getString("graph-authors-complete");
  state.completeAuthors.setAttribute("aria-busy", "false");
}

/** The only graph action that contacts OpenAlex. Opening/restoring, scope
 * refreshes, mode changes and local rebuilds always consume the cache only. */
export async function completeAuthorIdentities(win: Window): Promise<void> {
  const state = panes.get(win);
  if (!state || state.fetching || state.building || graphMode() !== "author")
    return;
  const generation = ++state.fetchGeneration;
  const valid = () =>
    addon.data.alive &&
    !win.closed &&
    panes.get(win) === state &&
    state.fetchGeneration === generation &&
    graphMode() === "author";
  if (!valid()) return;
  state.fetching = true;
  state.completeAuthors.disabled = true;
  state.completeAuthors.textContent = getString("graph-authors-loading");
  state.completeAuthors.setAttribute("aria-busy", "true");
  let progress: AuthorshipProgress = { attempted: 0, updated: 0 };
  try {
    const changed = await ensureAuthorships(scopeItems(win), {
      shouldContinue: valid,
      onProgress: (value) => {
        if (!valid()) return;
        progress = value;
        state.status.textContent = getString("graph-authors-progress", {
          args: { updated: value.updated, attempted: value.attempted },
        });
      },
    });
    if (!valid()) return;
    if (changed) await rebuild(win, true);
    if (!valid()) return;
    state.status.textContent = getString(
      progress.stopped ? "graph-authors-stopped" : "graph-authors-done",
      {
        args: { updated: progress.updated, attempted: progress.attempted },
      },
    );
    state.status.title = state.status.textContent;
  } catch (error) {
    ztoolkit.log("[graph] author identity completion failed", error);
    if (valid())
      state.status.textContent = getString("graph-authors-stopped", {
        args: { updated: progress.updated, attempted: progress.attempted },
      });
  } finally {
    if (valid()) cancelAuthorCompletion(state);
  }
}

function showMessage(state: PaneState, text: string, hint?: string) {
  state.message.replaceChildren();
  const title = state.win.document.createElement("strong");
  title.textContent = text;
  state.message.appendChild(title);
  if (hint) {
    const detail = state.win.document.createElement("span");
    detail.textContent = hint;
    state.message.appendChild(detail);
  }
  state.message.hidden = false;
}

function closeInspector(state: PaneState) {
  state.inspector.panel.hidden = true;
  state.inspector.panel.replaceChildren();
  state.details.setAttribute("aria-expanded", "false");
}
function inspect(state: PaneState, subject?: ZNode) {
  if (!state.data) return;
  state.inspector.render(
    state.data,
    state.simplifyLinks,
    subject ??
      (state.activeGroup
        ? undefined
        : (state.data.nodes.find((n) => n.kind === "center") ??
          state.data.nodes.find((n) => n.itemID))),
    undefined,
    undefined,
    state.activeGroup,
  );
  state.details.setAttribute("aria-expanded", "true");
}
function refreshStatus(state: PaneState, data: ZGraphData) {
  const mixed = data.mode === "mixed";
  const compact = mixed && !data.focus ? state.simplifyLinks : state.compact;
  const count = data.nodes.filter((n) => n.itemID).length;
  const omit = mixed && compact ? data.edges.filter((e) => e.extra).length : 0;
  state.density.hidden =
    mixed && !data.focus
      ? !data.edges.some((e) => e.extra)
      : data.mode === "related" ||
        (!compact && count <= (data.focus ? 9 : 12)) ||
        (mixed &&
          data.focus === true &&
          !data.truncated &&
          data.edges.every((e) => e.evidence?.manual));
  state.density.textContent = getString(
    compact ? "graph-expand" : "graph-compact",
  );
  state.density.setAttribute("aria-pressed", String(compact));
  state.hint.hidden = !data.edges.length;
  state.hint.textContent = getString(mixed ? "graph-key" : "graph-canvas-help");
  state.hint.title = getString(mixed ? "graph-legend" : "graph-canvas-help");
  const base = statusText(data, omit);
  const info =
    base +
    (data.isolated
      ? " · " +
        getString("graph-status-isolated", { args: { count: data.isolated } })
      : "") +
    (data.limited ? " · " + getString("graph-limited") : "");
  state.status.textContent = displayGroups(data) ? base : info;
  state.status.title =
    info + (mixed ? "\n" + getString("graph-mixed-info") : "");
}
function statusText(data: ZGraphData, omit = 0): string {
  if (data.belowThreshold)
    return getString("graph-below-min", {
      args: {
        ...data.belowThreshold,
        kind: getString(`graph-mode-${data.mode}`),
      },
    });
  if (data.nodes.length && !data.edges.length && !data.truncated)
    return getString("graph-empty");
  const items = data.nodes.filter(
    (n) => n.kind === "item" || n.kind === "center",
  ).length;
  const grouped = displayGroups(data);
  return grouped
    ? getString("graph-community-status", {
        args: {
          items,
          groups: grouped.length,
          edges: data.edges.length - omit,
        },
      }) + (data.truncated ? " · " + getString("graph-community-partial") : "")
    : getString(data.truncated ? "graph-status-truncated" : "graph-status", {
        args: {
          items,
          nodes: data.nodes.length,
          edges: data.edges.length - omit,
        },
      });
}

/** the rows the item tree currently shows (regular items only) */
function scopeItems(win: Window): Zotero.Item[] {
  const out: Zotero.Item[] = [];
  try {
    const zp = (win as any).ZoteroPane;
    const rows: Zotero.Item[] = zp?.itemsView?.getSortedItems?.() ?? [];
    for (const it of rows) {
      if (it instanceof Zotero.Item && it.isRegularItem()) out.push(it);
    }
  } catch (e) {
    ztoolkit.log("[graph] scope failed", e);
  }
  return out;
}

function selectedItemID(win: Window): number | undefined {
  try {
    const sel = (win as any).ZoteroPane?.getSelectedItems?.() ?? [];
    const first = sel.find(
      (i: any) => i instanceof Zotero.Item && i.isRegularItem(),
    );
    return first?.id;
  } catch {
    return undefined;
  }
}

function selectNode(win: Window, node: ZNode, sx?: number, sy?: number) {
  if (!node.itemID) {
    // an author has no item to select — clicking it opens its menu
    if (node.kind === "author" && node.author && sx !== undefined) {
      showNodeMenu(win, node, sx, sy ?? 0);
    }
    return;
  }
  try {
    void (win as any).ZoteroPane?.selectItem(node.itemID);
  } catch (e) {
    ztoolkit.log("[graph] select failed", e);
  }
}

function openNode(win: Window, node: ZNode) {
  if (!node.itemID) return;
  try {
    const item = Zotero.Items.get(node.itemID) as Zotero.Item;
    const zp = (win as any).ZoteroPane;
    void zp?.selectItem(node.itemID);
    void zp?.viewItems?.([item]);
  } catch (e) {
    ztoolkit.log("[graph] open failed", e);
  }
}

function showNodeMenu(win: Window, node: ZNode, x: number, y: number) {
  const doc = win.document;
  const id = `${config.addonRef}-graph-menu`;
  let popup = doc.getElementById(id) as any;
  if (!popup) {
    popup = doc.createXULElement("menupopup");
    popup.id = id;
    // Zotero 10's main window has no #mainPopupSet — the old target left the
    // popup unattached and the whole node menu silently dead. Use the same
    // Zest popupset the status picker relies on, creating it on demand.
    let set = doc.getElementById("zest-popupset");
    if (!set) {
      set = doc.createXULElement("popupset");
      set.id = "zest-popupset";
      doc.documentElement?.appendChild(set);
    }
    set.appendChild(popup);
  }
  while (popup.firstChild) popup.firstChild.remove();
  const add = (label: string, fn: () => void) => {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", label);
    mi.addEventListener("command", guard("graph menu", fn));
    popup.appendChild(mi);
  };
  if (node.itemID) {
    add(getString("graph-menu-show"), () => selectNode(win, node));
    add(getString("graph-menu-open"), () => openNode(win, node));
    add(getString("graph-menu-center"), () => {
      const state = panes.get(win);
      if (!state) return;
      state.focusID = node.itemID;
      selectNode(win, node);
      void rebuild(win);
    });
  } else if (node.kind === "author" && node.author) {
    appendAuthorMenuItems(win, popup, { ...node.author, label: node.label });
  } else {
    add(node.label, () => undefined);
  }
  try {
    popup.openPopupAtScreen(x, y, true);
  } catch (e) {
    ztoolkit.log("[graph] menu failed", e);
  }
}

/** The button and its exact-name preference observer can fire in either
 * order. Compare against each pane's last requested build, even if pending. */
export function refreshGraphPanes() {
  const settings = graphSettings();
  for (const [win, state] of panes) {
    if (!sameGraphSettings(state.settings, settings))
      void rebuild(win, false, settings);
  }
}

/** the height preference changed (Settings, or the splitter wrote it back):
 *  resize the open panes in place — a rebuild would re-run the layout */
export function applyGraphHeight() {
  const height = Math.min(
    MAX_HEIGHT,
    Math.max(MIN_HEIGHT, getNumPref("graph.height", 400)),
  );
  for (const state of panes.values()) {
    try {
      const box = state.box as unknown as HTMLElement | undefined;
      if (!box) continue;
      if (Math.round(box.getBoundingClientRect().height) !== height) {
        box.style.height = `${height}px`;
      }
      state.view?.resize();
    } catch {
      // window closing
    }
  }
}

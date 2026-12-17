import { getString } from "../utils/locale";
import { getNumPref } from "../utils/prefs";
import { guard } from "../utils/guard";
import { listen } from "../utils/listen";
import { bestAttachment, openAttachmentAt } from "../utils/items";
import { iconButton } from "../ui/icons";
import {
  buildGraph,
  type GraphMode,
  type ZGraphData,
  type ZNode,
} from "../graph/build";
import { GraphView } from "../graph/view";
import {
  describeNode,
  evidenceText,
  communityHint,
  communityDescription,
} from "../graph/inspector";

const MIN_SHARED = 2;

/** A container-owned local graph. No bottom-pane state or network subscriptions. */
export function mountSidebarGraph(
  body: HTMLElement,
  source: () => {
    items: Zotero.Item[];
    itemID?: number;
    host: Window;
    followView?: boolean;
  },
) {
  const doc = body.ownerDocument;
  if (!doc) throw new Error("Graph container has no document");
  let active = true,
    disposed = false,
    dirty = true,
    generation = 0;
  let mode: GraphMode = "related";
  let data: ZGraphData | undefined;
  let view: GraphView | undefined;
  let selected: ZNode | undefined;
  let watched: unknown;
  let offRefresh: (() => void) | undefined;
  let timer: number | undefined;
  const root = doc.createElement("div");
  root.className = "zest-sidebar-graph";
  const style = doc.createElement("style");
  // Gecko's select dropmarker is an anonymous button. Style only our own
  // controls, and paint one chevron without changing native select semantics.
  style.textContent = `
    .zest-sidebar-graph { color:var(--fill-primary); font-size:var(--zotero-font-size); min-width:0; }
    .zest-sidebar-graph-bar { display:grid; grid-template-columns:minmax(0,1fr) 30px 30px; gap:6px; align-items:stretch; margin-bottom:8px; }
    .zest-sidebar-graph-button,.zest-sidebar-graph-mode { appearance:none; box-sizing:border-box; color:inherit; font:inherit; border:1px solid var(--fill-quinary); border-radius:var(--zest-control-radius,8px); background:var(--material-background); margin:0; min-width:0; max-width:100%; min-height:30px; padding:5px 8px; }
    .zest-sidebar-graph-mode { width:100%; padding-inline-end:28px; background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%); background-position:right 12px center,right 8px center; background-size:4px 4px,4px 4px; background-repeat:no-repeat; }
    .zest-sidebar-graph-bar > .zest-sidebar-graph-button { display:inline-flex; align-items:center; justify-content:center; padding:0; }
    .zest-sidebar-graph-button:hover:not(:disabled) { background:var(--fill-quinary); }
    .zest-sidebar-graph-button:focus-visible,.zest-sidebar-graph-mode:focus-visible { outline:2px solid var(--color-focus-border, var(--fill-primary)); outline-offset:2px; }
    .zest-sidebar-graph-canvas { box-sizing:border-box; height:clamp(260px,44vh,420px); width:100%; min-width:0; border:1px solid var(--fill-quinary); border-radius:9px; overflow:hidden; background:var(--material-background); }
    .zest-sidebar-graph-status,.zest-sidebar-graph-detail { font-size:.92em; line-height:1.5; color:var(--fill-secondary); margin:8px 0; overflow-wrap:anywhere; }
    .zest-sidebar-graph-detail {white-space:pre-line;}
    .zest-sidebar-graph-open { font-size:.92em !important; }
    .zest-sidebar-graph [hidden] { display:none !important; }
  `;
  const bar = doc.createElement("div");
  bar.className = "zest-sidebar-graph-bar";
  const modes = doc.createElement("select");
  modes.className = "zest-sidebar-graph-mode";
  modes.setAttribute("aria-label", getString("graph-filter-modes"));
  const modeOptions = new Map<GraphMode, HTMLElement>();
  for (const value of [
    "related",
    "author",
    "tag",
    "collection",
    "mixed",
  ] as const) {
    const option = doc.createElement("option");
    option.value = value;
    option.textContent = getString(`graph-mode-${value}`);
    modeOptions.set(value, option);
    modes.append(option);
  }
  const refresh = iconButton(
    doc,
    "refresh",
    getString("graph-reanalyse"),
    "zest-sidebar-graph-button",
  );
  const fit = iconButton(
    doc,
    "expand",
    getString("graph-fit"),
    "zest-sidebar-graph-button",
  );
  refresh.type = fit.type = "button";
  bar.append(modes, refresh, fit);
  const canvas = doc.createElement("div");
  canvas.className = "zest-sidebar-graph-canvas";
  canvas.setAttribute("aria-label", getString("graph-title"));
  const status = doc.createElement("p");
  status.className = "zest-sidebar-graph-status";
  status.setAttribute("role", "status");
  const detail = doc.createElement("p");
  detail.className = "zest-sidebar-graph-detail";
  detail.textContent = getString("sidebar-graph-select");
  const open = doc.createElement("button");
  open.type = "button";
  open.className = "zest-sidebar-graph-button zest-sidebar-graph-open";
  open.textContent = getString("sidebar-graph-open");
  open.hidden = true;
  root.append(style, bar, canvas, status, detail, open);
  body.append(root);

  function openNode(node?: ZNode) {
    if (!active || disposed || dirty || !node?.itemID) return;
    const item = Zotero.Items.get(node.itemID) as Zotero.Item | false;
    if (!item) return;
    const attachment = bestAttachment(item);
    if (attachment)
      void openAttachmentAt(attachment, {}).catch((e) =>
        ztoolkit.log("[sidebar graph] open failed", e),
      );
    else void (source().host as any).ZoteroPane?.selectItem?.(item.id);
  }
  function showData() {
    if (!active || disposed || !data) return;
    if (!view) {
      const revision = generation;
      const current = () =>
        active && !disposed && view === instance && generation === revision;
      const instance = new GraphView(canvas, {
        communityHint,
        onHighlight: (node, group) => {
          if (node || !current()) return;
          selected = undefined;
          open.hidden = true;
          detail.textContent = group
            ? communityDescription(group)
            : getString("sidebar-graph-select");
        },
        onSelect: (node) => {
          if (!current()) return;
          selected = node;
          detail.textContent = data
            ? describeNode(data, node)
            : node.title || node.label;
          open.hidden = !node.itemID;
        },
        onRelationship: (a, b, edge) => {
          if (!current()) return;
          selected = b;
          open.hidden = !b.itemID;
          detail.textContent = [
            a.title || a.label,
            b.title || b.label,
            ...evidenceText(edge),
          ].join("\n");
        },
        onOpen: (node) => {
          if (current()) openNode(node);
        },
      });
      view = instance;
    }
    view.setData(data);
  }
  function cancelRefresh() {
    if (timer !== undefined) doc?.defaultView?.clearTimeout(timer);
    timer = undefined;
  }
  function watchScope(host: Window, followView = false) {
    // Reader graphs are pinned to the paper. Never inspect a background
    // library to decide whether that paper is current.
    let target: unknown;
    try {
      if (followView) target = (host as any).ZoteroPane?.itemsView?.onRefresh;
    } catch (e) {
      ztoolkit.log("[sidebar graph] view unavailable", e);
    }
    if (target === watched) return;
    offRefresh?.();
    offRefresh = undefined;
    watched = target;
    const win = doc?.defaultView;
    if (!target || !win) return;
    try {
      const off = listen(target, "sidebar graph scope", () => {
        if (disposed || offRefresh !== off) return;
        dirty = true;
        if (!active) return;
        generation++;
        open.hidden = true;
        cancelRefresh();
        const scheduled = win.setTimeout(() => {
          if (timer !== scheduled || disposed || !active) return;
          timer = undefined;
          void rebuild();
        }, 300);
        timer = scheduled;
      });
      offRefresh = off;
    } catch (e) {
      watched = undefined;
      ztoolkit.log("[sidebar graph] scope listener unavailable", e);
    }
  }
  async function rebuild() {
    dirty = true;
    if (!active || disposed) return;
    cancelRefresh();
    const current = ++generation;
    dirty = false;
    view?.destroy();
    view = undefined;
    data = undefined;
    refresh.disabled = true;
    canvas.setAttribute("aria-busy", "true");
    status.textContent = getString("graph-building");
    selected = undefined;
    open.hidden = true;
    detail.textContent = getString("sidebar-graph-select");
    try {
      const scope = source();
      watchScope(scope.host, scope.followView);
      const result = await buildGraph(scope.items, mode, {
        maxNodes: Math.max(
          30,
          Math.min(120, getNumPref("graph.maxNodes", 250)),
        ),
        centerItemID: scope.itemID,
        focus: scope.itemID !== undefined,
        authorRoles: "firstlast",
        minShared: MIN_SHARED,
        shouldContinue: () =>
          !disposed &&
          active &&
          current === generation &&
          addon.data.alive &&
          !doc?.defaultView?.closed &&
          !scope.host.closed,
      });
      if (disposed || !active || current !== generation) return;
      data = result;
      showData();
      if (data.belowThreshold)
        status.textContent = getString("graph-below-min", {
          args: {
            ...data.belowThreshold,
            kind: getString(`graph-mode-${mode}`),
          },
        });
      else if (
        !data.nodes.length ||
        (!data.truncated &&
          data.nodes.length === 1 &&
          data.nodes[0].kind === "center")
      )
        status.textContent = getString("graph-empty");
      else
        status.textContent = getString(
          data.truncated ? "graph-status-truncated" : "graph-status",
          {
            args: {
              items: data.nodes.filter((n) => n.itemID).length,
              nodes: data.nodes.length,
              edges: data.edges.filter((e) => !e.extra).length,
            },
          },
        );
    } catch (e) {
      ztoolkit.log("[sidebar graph] build failed", e);
      if (!disposed && active && current === generation)
        status.textContent = getString("graph-failed");
    } finally {
      if (!disposed && current === generation) {
        refresh.disabled = false;
        canvas.setAttribute("aria-busy", "false");
      }
    }
  }
  modes.addEventListener(
    "change",
    guard("sidebar graph mode", () => {
      if (!active || disposed) return;
      mode = modes.value as GraphMode;
      for (const [value, option] of modeOptions)
        option.textContent =
          getString(`graph-mode-${value}`) +
          (value === mode && mode !== "related" && mode !== "mixed"
            ? ` ≥${MIN_SHARED}`
            : "");
      void rebuild();
    }),
  );
  refresh.addEventListener(
    "click",
    guard("sidebar graph refresh", () => void rebuild()),
  );
  fit.addEventListener(
    "click",
    guard("sidebar graph fit", () => {
      if (active && !disposed) view?.fitView();
    }),
  );
  open.addEventListener(
    "click",
    guard("sidebar graph open", () => openNode(selected)),
  );
  void rebuild();
  return {
    refresh: () => {
      void rebuild();
    },
    setActive(value: boolean) {
      if (disposed || active === value) return;
      active = value;
      if (!active) {
        cancelRefresh();
        if (canvas.getAttribute("aria-busy") === "true") dirty = true;
        generation++;
        view?.destroy();
        view = undefined;
      } else if (dirty) void rebuild();
      else showData();
    },
    dispose() {
      disposed = true;
      generation++;
      cancelRefresh();
      offRefresh?.();
      offRefresh = undefined;
      watched = undefined;
      view?.destroy();
      view = undefined;
      data = undefined;
      root.remove();
    },
  };
}

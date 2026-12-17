import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";
import type { Simulation } from "d3-force";
import type { ZEdge, ZGraphData, ZNode, ZNodeKind } from "./build";
import { setTimeout, clearTimeout } from "../utils/timers";
import { displayGroups, type Community } from "./communities";
import {
  communityAnchors,
  componentTargets,
  fitGraphBounds,
  focusPositions,
} from "./layout";
import { LABEL_HEIGHT, placeLabels, type LabelNode } from "./labels";
import {
  BATCH_THRESHOLD,
  BRIDGE_THRESHOLD,
  ExtraLinks,
  linkBow,
} from "./extraLinks";

/**
 * SVG renderer for the Zest graph view. Pure rendering: takes ZGraphData,
 * lays it out with d3-force, and reports interactions through handlers.
 * No network access, no imports from core/ or ui/.
 *
 * Ported from references-plugin/src/graph/view.ts. The main differences
 * from the source are the data model (ZNode carries its own label/weight
 * instead of an embedded RefItem) and theme handling — colours come from
 * Zotero CSS custom properties instead of hardcoded hex values.
 */

export interface GraphHandlers {
  onHighlight?: (
    node: ZNode | undefined,
    group: Community | undefined,
    neighbors: number,
    pair?: ZEdge,
  ) => void;
  communityHint?: (g: Community) => string;
  onRelationship?: (a: ZNode, b: ZNode, edge: ZEdge) => void;
  /** single click on a node (screen coords let the host anchor a menu) */
  onSelect?: (node: ZNode, screenX?: number, screenY?: number) => void;
  /** double click on a node */
  onOpen?: (node: ZNode) => void;
  /** right click on a node (screen coords for a context menu) */
  onContext?: (node: ZNode, screenX: number, screenY: number) => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function edgeEndpointIds(edge: ZEdge): [string, string] {
  const a = typeof edge.source === "string" ? edge.source : edge.source.id;
  const b = typeof edge.target === "string" ? edge.target : edge.target.id;
  return [a, b];
}

function edgeWidth(edge: ZEdge): string {
  return edge.evidence?.manual ? "1.7" : edge.extra ? "1" : "1.25";
}

interface ComponentInfo {
  /** number of connected components */
  count: number;
  /** node id → component index; 0 is the largest component */
  compOf: Map<string, number>;
  sizes: number[];
}

/** connected components — they drive the pull, the grid, and the palette */
function componentInfo(nodes: ZNode[], edges: ZEdge[]): ComponentInfo {
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let root = a;
    while (parent.get(root) !== root) root = parent.get(root)!;
    while (parent.get(a) !== root) {
      const next = parent.get(a)!;
      parent.set(a, root);
      a = next;
    }
    return root;
  };
  for (const n of nodes) parent.set(n.id, n.id);
  for (const e of edges) {
    const [a, b] = edgeEndpointIds(e);
    if (!parent.has(a) || !parent.has(b)) continue;
    parent.set(find(a), find(b));
  }
  const bySize = new Map<string, number>();
  for (const n of nodes) {
    const r = find(n.id);
    bySize.set(r, (bySize.get(r) || 0) + 1);
  }
  const order = [...bySize.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([root]) => root);
  const idx = new Map(order.map((root, i) => [root, i] as const));
  const compOf = new Map<string, number>();
  for (const n of nodes) compOf.set(n.id, idx.get(find(n.id)) ?? 0);
  return {
    count: order.length,
    compOf,
    sizes: order.map((id) => bySize.get(id)!),
  };
}

interface GraphTheme {
  center: string;
  item: string;
  author: string;
  tag: string;
  collection: string;
  edge: string;
  label: string;
  background: string;
}

function kindColor(theme: GraphTheme, kind: ZNodeKind): string {
  switch (kind) {
    case "center":
      return theme.center;
    case "item":
      return theme.item;
    case "author":
      return theme.author;
    case "tag":
      return theme.tag;
    case "collection":
      return theme.collection;
  }
}

/** Cooling and iteration count are tuned together. Layout stays cancellable. */
const INITIAL_TICKS = 96;
/** simulation steps per animation frame */
const TICKS_PER_FRAME = 6;
/** stop animating once the largest per-tick displacement drops below this */
const MOTION_EPS = 0.08;
/** label budget scales with canvas width (center always labeled) */
const LABEL_MIN = 4;
const LABEL_MAX = 12;
const PX_PER_LABEL = 45;
const MAX_SCALE = 5;
/** pointer movement (px) below which a press counts as a click */
const CLICK_SLOP = 3;
const LINK_TOLERANCE = 6;

function nodeRadius(n: ZNode): number {
  // log10 with a hard floor/cap: a heavily-linked node must not dwarf the
  // canvas, and an unlinked one must still be visible.
  const r = 4 + 2.2 * Math.log10(1 + Math.max(0, n.weight));
  const clamped = Math.min(14, Math.max(4, r));
  return n.kind === "center" ? clamped + 4 : clamped;
}

export class GraphView {
  private container: HTMLElement;
  private handlers: GraphHandlers;
  private doc: Document;
  private win: Window;

  private svg: SVGSVGElement;
  /** pan/zoom transform root; children: edge, node, label layers */
  private root: SVGGElement;
  private edgeLayer: SVGGElement;
  private nodeLayer: SVGGElement;
  private labelLayer: SVGGElement;

  private data: ZGraphData | null = null;
  private sim: Simulation<ZNode, ZEdge> | null = null;
  private nodeEls = new Map<string, SVGGeometryElement>();
  private compact = true;
  private extras?: ExtraLinks;
  private bridges?: ExtraLinks;
  private optional: ZEdge[] = [];
  private stretchX = 1;
  private stretchY = 1;
  // A wide panel has room to separate the centres of the dots. Apply the
  // projection to positions only, never to radii, text or stroke widths.
  private projectX = (n: ZNode) => (n.x ?? 0) * this.stretchX;
  private projectY = (n: ZNode) => (n.y ?? 0) * this.stretchY;
  private labelEls = new Map<string, SVGTextElement>();
  private edgeEls: Array<{ el: SVGPathElement; edge: ZEdge }> = [];
  /** node id → ids of its direct neighbours (for hover focus) */
  private adj = new Map<string, Set<string>>();

  private width = 300;
  private height = 300;
  private panX = 0;
  private panY = 0;
  private scale = 1;
  private fitScale = 1;
  /** Only automatic framing may follow settling/resizes; gestures own the camera. */
  private autoFit = true;

  private rafId = 0;
  private tickBudget = 0;

  private resizeObs: ResizeObserver | null = null;
  private darkQuery: MediaQueryList | null = null;
  private onThemeChange = () => this.applyTheme();
  private theme: GraphTheme;
  /** node id → connected-component index (0 = largest), set by setData */
  private compOf = new Map<string, number>();
  private compCount = 1;
  private activeGroup?: Community;
  private highlighted?: Set<string>;
  private pair?: ZEdge;
  private groupOf = new Map<string, number>();
  private headings = new Map<
    string,
    { group: Community; members: ZNode[]; label: string }
  >();
  private labelOrder: ZNode[] = [];
  private labelWidths = new Map<string, number>();
  private visibleLabels = new Set<string>();
  private labelFontSize = 11;
  private labelHeight = LABEL_HEIGHT;
  private measuredWidth = 0;
  /** caption ranks visible at scale 1; zooming in raises the budget */
  private labelBase = LABEL_MIN;
  /** hovered node while a neighbourhood focus is dimming the rest */
  private focusedId: string | null = null;
  private selectedId: string | null = null;
  /** One tab stop for the canvas; arrow keys move between nodes. */
  private tabStopId: string | null = null;
  /** hover-intent timer: focus only after a short dwell, not on fly-over */
  private hoverTimer = 0;

  constructor(container: HTMLElement, handlers: GraphHandlers) {
    this.container = container;
    this.handlers = handlers;
    this.doc = container.ownerDocument as Document;
    this.win = this.doc.defaultView as Window;

    this.svg = this.createSVG<SVGSVGElement>("svg");
    this.svg.setAttribute("width", "100%");
    this.svg.setAttribute("height", "100%");
    this.svg.setAttribute("role", "group");
    this.svg.setAttribute("tabindex", "-1");
    this.svg.addEventListener("keydown", this.onEscape);
    for (const name of ["aria-labelledby", "aria-describedby"]) {
      const value = container.getAttribute(name);
      if (value) this.svg.setAttribute(name, value);
    }
    this.svg.style.display = "block";
    this.svg.style.cursor = "grab";
    this.root = this.createG(this.svg);
    this.edgeLayer = this.createG(this.root);
    this.nodeLayer = this.createG(this.root);
    this.labelLayer = this.createG(this.root);
    container.appendChild(this.svg);

    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.width = rect.width;
      this.height = rect.height;
    }
    this.updateViewBox();
    this.applyTransform();

    // keep the viewBox matching the container size
    const RO = (this.win as any)?.ResizeObserver;
    if (RO) {
      const obs = new RO(() => this.handleResize()) as ResizeObserver;
      obs.observe(container);
      this.resizeObs = obs;
    }

    try {
      const mq = this.win.matchMedia("(prefers-color-scheme: dark)");
      if (mq) {
        mq.addEventListener("change", this.onThemeChange);
        this.darkQuery = mq;
      }
    } catch {
      this.darkQuery = null;
    }

    this.theme = this.readTheme();
    this.win.addEventListener?.("zest-accent-change", this.onThemeChange);

    this.svg.addEventListener("wheel", this.onWheel, { passive: false });
    this.svg.addEventListener("pointerdown", this.onBackgroundDown);
  }

  setData(data: ZGraphData | null, compact = true): void {
    // Transfer positions by paper identity. Never retain another scope's
    // selection, pending hover or references to the previous simulation.
    const previous = this.data;
    const reuse =
      !!data &&
      !!previous &&
      previous.mode === data.mode &&
      previous.focus === data.focus &&
      previous.nodes.find((n) => n.kind === "center")?.id ===
        data.nodes.find((n) => n.kind === "center")?.id;
    const prior = new Map(reuse ? previous!.nodes.map((n) => [n.id, n]) : []);
    const sameNodes =
      reuse &&
      prior.size === data!.nodes.length &&
      data!.nodes.every((n) => prior.has(n.id));
    const keepCamera = !!(sameNodes && !this.autoFit && !this.activeGroup);
    this.clearScene();
    this.compact = compact;
    if (!data?.nodes.length) return;
    this.data = data;
    if (!keepCamera) {
      this.autoFit = true;
      this.scale = this.fitScale = 1;
      this.stretchX = this.stretchY = 1;
      this.panX = this.panY = 0;
    }
    for (const n of data.nodes) {
      const p = prior.get(n.id);
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
        n.x = p.x;
        n.y = p.y;
      }
    }

    const centerNodes = data.nodes.filter((n) => n.kind === "center");
    this.tabStopId = centerNodes[0]?.id || data.nodes[0].id;

    const groups = displayGroups(data);
    groups?.forEach((g, i) => {
      for (const id of g.ids) this.groupOf.set(id, i);
    });
    // Keep connectivity and visual partitioning independent.
    const comps = componentInfo(data.nodes, data.edges);
    this.compOf = comps.compOf;
    this.compCount = comps.count;
    const targets = componentTargets(comps.sizes, this.width, this.height);
    const cellOf = (n: ZNode) => targets[this.compOf.get(n.id) ?? 0];
    for (const c of centerNodes) {
      c.fx = cellOf(c).x;
      c.fy = cellOf(c).y;
    }

    const byID = new Map(data.nodes.map((n) => [n.id, n]));
    const backbone: ZEdge[] = [],
      bridges: ZEdge[] = [];
    for (const edge of data.edges) {
      const [a, b] = edgeEndpointIds(edge);
      const source = byID.get(a),
        target = byID.get(b);
      if (!source || !target) continue;
      // Additional paths do not participate in the force calculation.
      edge.source = source;
      edge.target = target;
      if (edge.extra) this.optional.push(edge);
      else {
        backbone.push(edge);
        if (this.isBridge(edge)) bridges.push(edge);
        else this.drawEdge(edge);
      }
    }
    if (bridges.length >= BRIDGE_THRESHOLD)
      this.bridges = ExtraLinks.create(this.container, this.svg, bridges);
    if (!this.bridges) for (const edge of bridges) this.drawEdge(edge);
    if (!compact) this.showOptional();
    this.syncEdges();

    for (const node of data.nodes) {
      const property = node.kind !== "item" && node.kind !== "center";
      const c = this.createSVG<SVGGeometryElement>(
        property ? "rect" : "circle",
      );
      if (property) {
        const r = nodeRadius(node);
        c.setAttribute("width", String(2 * r));
        c.setAttribute("height", String(2 * r));
        c.setAttribute("rx", String(r * 0.4));
      }
      c.setAttribute("data-kind", node.kind);
      if (groups)
        c.setAttribute("data-community", String(this.groupOf.get(node.id)));
      c.setAttribute("class", "zest-graph-node");
      c.setAttribute("role", "button");
      c.setAttribute("tabindex", node.id === this.tabStopId ? "0" : "-1");
      c.setAttribute("aria-pressed", "false");
      c.setAttribute("r", String(nodeRadius(node)));
      c.style.cursor = "pointer";

      // native tooltip: items show their full title, authors show name +
      // institution (small nodes have no caption until you zoom in)
      const tip =
        node.kind === "author"
          ? [node.label, node.hint].filter(Boolean).join("\n")
          : node.title || node.label;
      c.setAttribute("aria-label", tip || node.label);
      if (tip) {
        const tt = this.createSVG<SVGElement>("title");
        tt.textContent = tip;
        c.appendChild(tt);
      }
      this.attachNodeEvents(c, node);
      this.nodeLayer.appendChild(c);
      this.nodeEls.set(node.id, c);
    }

    // Full captions stay available through native node tooltips. Visible
    // captions are measured once, then placed without collisions in screen
    // space; they must never inflate the simulation's collision circles.
    this.labelBase = Math.max(
      LABEL_MIN,
      Math.min(LABEL_MAX, Math.round(this.width / PX_PER_LABEL)),
    );
    const ranked = data.nodes
      .filter((n) => n.kind !== "center")
      .sort(
        (a, b) =>
          Number(a.kind === "item") - Number(b.kind === "item") ||
          nodeRadius(b) - nodeRadius(a),
      );
    this.labelOrder = [...centerNodes, ...ranked];
    for (const node of data.nodes) {
      const t = this.createSVG<SVGTextElement>("text");
      t.setAttribute("class", "zest-graph-label");
      t.setAttribute("aria-hidden", "true");
      t.textContent = node.label;
      t.setAttribute("text-anchor", "start");
      t.setAttribute("font-size", "11");
      if (node.kind !== "item") t.setAttribute("font-weight", "600");
      t.setAttribute("font-family", "system-ui, -apple-system, sans-serif");
      t.setAttribute("paint-order", "stroke");
      t.setAttribute("stroke-width", "2.5");
      t.setAttribute("stroke-linejoin", "round");
      t.style.pointerEvents = "none";
      t.style.opacity = "0";
      this.labelLayer.appendChild(t);
      this.labelEls.set(node.id, t);
    }
    for (const [i, group] of (groups || []).entries()) {
      if (group.ids.length < 5 || !group.label) continue;
      const id = "g:" + i;
      const members = group.ids.map((key) => byID.get(key)!);
      const title = this.handlers.communityHint?.(group) || group.label;
      const row = {
        group,
        members,
        label: group.label + " · " + group.ids.length,
      };
      this.headings.set(id, row);
      const el = this.createSVG<SVGTextElement>("text");
      el.setAttribute("class", "zest-graph-community");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", title);
      el.setAttribute("font-family", "system-ui, -apple-system, sans-serif");
      el.setAttribute("font-weight", "600");
      el.setAttribute("paint-order", "stroke");
      el.setAttribute("stroke-linejoin", "round");
      el.style.cursor = "zoom-in";
      this.hideHeading(el);
      const open = () => {
        if (this.headings.get(id) !== row || !this.visibleLabels.has(id))
          return;
        this.zoomToGroup(members);
      };
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", open);
      el.addEventListener("keydown", (e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.stopPropagation();
          e.preventDefault();
          open();
        }
      });
      this.labelLayer.appendChild(el);
      this.labelEls.set(id, el);
    }
    this.measureLabels();

    this.applyTheme();

    // Simulate in model space, never against a hard viewport wall. Larger
    // components receive more space; the camera fits the resulting bounds.
    const multiple = this.compCount > 1;
    const reach = Math.max(160, Math.min(this.width, this.height) / 2.5);
    // In a small focus graph, use the long axis of the pane and leave
    // angular space for the paper labels. Shared facets occupy the inner ring.
    const anchors = groups
      ? communityAnchors(
          groups,
          this.width,
          this.height,
          new Map(data.nodes.map((n) => [n.id, n.weight])),
        )
      : data.focus && centerNodes.length === 1 && data.nodes.length < 64
        ? focusPositions(centerNodes[0].id, this.adj, this.width, this.height)
        : new Map<string, { x: number; y: number }>();
    for (const [id, position] of anchors) {
      const node = byID.get(id);
      if (node && !prior.has(id)) {
        node.x = position.x;
        node.y = position.y;
      }
    }
    const target = (n: ZNode) => anchors.get(n.id) || cellOf(n);
    const pull = groups ? 0.32 : anchors.size ? 0.39 : multiple ? 0.09 : 0.03;
    if (groups)
      for (const c of centerNodes) {
        const p = anchors.get(c.id)!;
        c.fx = p.x;
        c.fy = p.y;
      }
    this.sim = forceSimulation<ZNode>(data.nodes)
      .alphaDecay(1 - Math.pow(0.02, 1 / INITIAL_TICKS))
      .force(
        "link",
        forceLink<ZNode, ZEdge>(backbone)
          .id((n) => n.id)
          .distance(groups ? 32 : anchors.size ? 88 : 70)
          .strength(
            groups
              ? (e) => (this.crossGroup(e) ? 0.0015 : 0.16)
              : anchors.size
                ? 0.07
                : 0.3,
          ),
      )
      .force(
        "charge",
        forceManyBody<ZNode>()
          .strength(groups ? -38 : -120)
          .distanceMax(groups ? 85 : reach),
      )
      .force("center", multiple || groups ? null : forceCenter<ZNode>(0, 0))
      .force(
        "collide",
        forceCollide<ZNode>((n) => nodeRadius(n) + 5).strength(0.9),
      )
      .force("x", forceX<ZNode>((n) => target(n).x).strength(pull))
      .force("y", forceY<ZNode>((n) => target(n).y).strength(pull))
      .stop();

    // Paint seeded positions immediately; all force ticks run in frames.
    this.runTicks(INITIAL_TICKS);
    this.updatePositions(false);
    if (keepCamera) this.applyTransform();
    else this.fitCamera();
  }

  private crossGroup(edge: ZEdge) {
    return (
      this.groupOf.get((edge.source as ZNode).id) !==
      this.groupOf.get((edge.target as ZNode).id)
    );
  }

  private isBridge(edge: ZEdge) {
    return edge.evidence && !edge.evidence.manual && this.crossGroup(edge);
  }

  private drawEdge(edge: ZEdge) {
    const data = this.data;
    const el = this.createSVG<SVGPathElement>("path");
    el.setAttribute("fill", "none");
    if (this.isBridge(edge)) el.setAttribute("data-bridge", "true");
    el.setAttribute("stroke-linecap", "round");
    el.setAttribute("vector-effect", "non-scaling-stroke");
    const info = edge.evidence;
    if (info && !info.manual)
      el.setAttribute("stroke-dasharray", info.tags.length ? "5 4" : "1 4");
    el.style.pointerEvents = "none";
    if (info && this.handlers.onRelationship) {
      el.style.pointerEvents = "stroke";
      el.style.cursor = "pointer";
      el.setAttribute("class", "zest-graph-relationship");
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (
          this.data === data &&
          this.relevant(edge) &&
          (!this.compact || !edge.extra)
        )
          this.inspectLink(edge);
      });
    }
    this.edgeLayer.appendChild(el);
    this.edgeEls.push({ el, edge });
  }
  private showOptional() {
    if (!this.optional.length) return;
    if (
      this.optional.length >= BATCH_THRESHOLD ||
      (this.groupOf.size &&
        this.optional.filter((e) => this.isBridge(e)).length >=
          BRIDGE_THRESHOLD)
    )
      this.extras = ExtraLinks.create(this.container, this.svg, this.optional);
    if (!this.extras) {
      for (const edge of this.optional) this.drawEdge(edge);
    }
    this.optional = [];
  }

  private paintExtra(afterGesture = false) {
    if (!this.extras && !this.bridges) return;
    if (this.tickBudget > 0 || !this.theme) {
      this.extras?.hide();
      this.bridges?.hide();
      return;
    }
    const camera = {
      x: this.projectX,
      y: this.projectY,
      scale: this.scale,
      tx: this.width / 2 + this.panX,
      ty: this.height / 2 + this.panY,
      width: this.width,
      height: this.height,
      focused: this.focusedId,
      allowed: this.highlighted,
      groupOf: this.groupOf,
      zoom: this.scale / this.fitScale,
      color: this.theme.edge,
    };
    this.bridges?.render({ ...camera, primary: true }, afterGesture);
    if (this.compact) this.extras?.hide();
    else this.extras?.render(camera, afterGesture);
  }

  private syncEdges() {
    this.adj.clear();
    for (const { el, edge } of this.edgeEls) {
      const hidden = !!(this.compact && edge.extra);
      el.style.display = hidden ? "none" : "";
    }
    for (const edge of this.data?.edges ?? []) {
      if (this.compact && edge.extra) continue;
      const [a, b] = edgeEndpointIds(edge);
      if (!this.adj.has(a)) this.adj.set(a, new Set());
      if (!this.adj.has(b)) this.adj.set(b, new Set());
      this.adj.get(a)!.add(b);
      this.adj.get(b)!.add(a);
    }
  }
  setCompact(compact: boolean) {
    if (this.compact === compact) return;
    this.compact = compact;
    // Allocate the supplementary layer only on the first expansion.
    if (!compact && this.optional.length) {
      this.showOptional();
      if (!this.extras) this.applyTheme();
    }
    this.syncEdges();
    this.pair = undefined;
    this.clearFocus();
    this.notifyHighlight();
    this.updatePositions();
  }

  resize(): void {
    this.handleResize();
  }

  /** Reframe the whole model without changing a node, an edge or the simulation. */
  private fitCamera(): void {
    const nodes = this.data?.nodes;
    if (!nodes?.length) return;
    const bounds = {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity,
    };
    for (const node of nodes) {
      const r = nodeRadius(node) + 3;
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      bounds.minX = Math.min(bounds.minX, x - r);
      bounds.maxX = Math.max(bounds.maxX, x + r);
      bounds.minY = Math.min(bounds.minY, y - r);
      bounds.maxY = Math.max(bounds.maxY, y + r);
    }
    // Leave room for outward-facing captions when the inspector narrows a
    // large focus canvas. Small panes still need their full drawing area.
    const padding = this.data?.focus
      ? Math.max(28, Math.min(64, this.width * 0.06, this.height * 0.1))
      : 28;
    const camera = fitGraphBounds(bounds, this.width, this.height, padding);
    this.scale = this.fitScale = camera.scale;
    const spare = (space: number, span: number) =>
      nodes.length < 80 || span < 1
        ? 1
        : Math.max(
            1,
            Math.min(
              2.65,
              (0.96 * (space - 2 * padding)) / (span * this.scale),
            ),
          );
    const sx = spare(this.width, bounds.maxX - bounds.minX),
      sy = spare(this.height, bounds.maxY - bounds.minY);
    const changed = sx !== this.stretchX || sy !== this.stretchY;
    this.stretchX = sx;
    this.stretchY = sy;
    this.panX = camera.panX * sx;
    this.panY = camera.panY * sy;
    this.autoFit = true;
    if (changed) this.updatePositions(false);
    this.applyTransform();
  }

  destroy(): void {
    this.clearScene();
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    try {
      this.darkQuery?.removeEventListener("change", this.onThemeChange);
    } catch {
      // ignore: view may already be torn down
    }
    this.darkQuery = null;
    this.win.removeEventListener?.("zest-accent-change", this.onThemeChange);
    this.svg.removeEventListener("keydown", this.onEscape);
    this.svg.removeEventListener("wheel", this.onWheel);
    this.svg.removeEventListener("pointerdown", this.onBackgroundDown);
    this.svg.remove();
  }

  // ------------------------------------------------------------------ scene

  /**
   * Create an SVG element in the container's document. Unconstrained
   * generic: the Gecko typings' SVG element interfaces are structurally
   * incompatible with their own Element (className shape), so a
   * `T extends Element` constraint would not compile.
   */
  private createSVG<T>(tag: string): T {
    return this.doc.createElementNS(SVG_NS, tag) as unknown as T;
  }

  private createG(parent: SVGElement): SVGGElement {
    const g = this.createSVG<SVGGElement>("g");
    parent.appendChild(g);
    return g;
  }

  private clearScene() {
    // a pending hover focus must not fire against the next scene: the stale
    // node's neighbourhood matches nothing and the whole graph stays dimmed
    if (this.hoverTimer) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = 0;
    }
    this.stopSim();
    this.bridges?.destroy();
    this.bridges = undefined;
    this.extras?.destroy();
    this.extras = undefined;
    this.optional = [];
    this.edgeLayer.textContent = "";
    this.nodeLayer.textContent = "";
    this.labelLayer.textContent = "";
    this.nodeEls.clear();
    this.labelEls.clear();
    this.edgeEls = [];
    this.labelOrder = [];
    this.labelWidths.clear();
    this.measuredWidth = 0;
    this.visibleLabels.clear();
    this.adj.clear();
    this.compOf.clear();
    this.groupOf.clear();
    this.headings.clear();
    this.activeGroup = undefined;
    this.highlighted = undefined;
    this.pair = undefined;
    this.compCount = 1;
    this.focusedId = null;
    this.selectedId = null;
    this.tabStopId = null;
    this.data = null;
  }

  private handleResize() {
    try {
      const r = this.container.getBoundingClientRect();
      if (
        r.width > 0 &&
        r.height > 0 &&
        (r.width !== this.width || r.height !== this.height)
      ) {
        this.width = r.width;
        this.height = r.height;
        this.labelBase = Math.max(
          LABEL_MIN,
          Math.min(LABEL_MAX, Math.round(this.width / PX_PER_LABEL)),
        );
        this.updateViewBox();
        this.measureLabels();
        if (this.autoFit && this.data?.nodes.length) this.fitCamera();
        else this.applyTransform();
      }
    } catch {
      // ignore: container may already be detached
    }
  }

  private updateViewBox() {
    this.svg.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
  }

  private applyTransform(gesture = false) {
    // simulation space is centered at (0,0); base translate moves it to
    // the middle of the viewport, pan/zoom on top
    const tx = this.width / 2 + this.panX;
    const ty = this.height / 2 + this.panY;
    this.root.setAttribute(
      "transform",
      `translate(${tx},${ty}) scale(${this.scale})`,
    );
    this.updateLabelVisibility();
    this.paintExtra(gesture);
  }

  private hideHeading(el: SVGTextElement) {
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
    el.setAttribute("tabindex", "-1");
    el.setAttribute("aria-hidden", "true");
  }

  private bounds(members: ZNode[]) {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const n of members) {
      const x = this.projectX(n),
        y = this.projectY(n),
        r = nodeRadius(n);
      left = Math.min(left, x - r);
      right = Math.max(right, x + r);
      top = Math.min(top, y - r);
      bottom = Math.max(bottom, y + r);
    }
    return {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      w: right - left,
      h: bottom - top,
    };
  }
  private zoomToGroup(members: ZNode[]) {
    const b = this.bounds(members);
    const k = Math.min(
      MAX_SCALE,
      Math.max(
        this.fitScale,
        Math.min((this.width - 66) / b.w, (this.height - 66) / b.h),
      ),
    );
    this.autoFit = false;
    this.activeGroup =
      this.data?.communities?.[this.groupOf.get(members[0].id)!];
    this.clearFocus();
    this.scale = k;
    this.panX = -k * b.x;
    this.panY = -k * b.y;
    this.moveTabStop(members[0].id);
    (this.svg as unknown as HTMLElement).focus?.({ preventScroll: true });
    this.applyTransform();
    this.notifyHighlight();
  }

  private onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !this.back()) return;
    e.preventDefault();
    e.stopPropagation();
  };

  /** Text metrics are cached between graph/font/viewport changes, never read per tick. */
  private measureLabels() {
    const size =
      (parseFloat(this.win.getComputedStyle(this.container)?.fontSize || "") ||
        13) * 0.846;
    const maxWidth = Math.max(1, Math.min(180, this.width - 8));
    if (size === this.labelFontSize && this.measuredWidth === maxWidth) return;
    this.labelFontSize = size;
    this.measuredWidth = maxWidth;
    this.labelHeight = Math.max(LABEL_HEIGHT, Math.ceil(size * 1.5));
    // A measurement can flush all pending SVG changes. Set every text run
    // first, then read the widths together. Only long titles need a retry.
    const all: { id: string; label: string }[] = [
      ...this.labelOrder,
      ...[...this.headings].map(([id, h]) => ({ id, label: h.label })),
    ];
    for (const n of all) {
      const t = this.labelEls.get(n.id)!;
      t.style.fontSize = size + "px";
      if (t.textContent !== n.label) t.textContent = n.label;
    }
    const measure = (t: SVGTextElement) => {
      try {
        const width = t.getComputedTextLength();
        if (width > 0) return width;
      } catch {
        /* detached SVG or test DOM */
      }
      return Array.from(t.textContent || "").reduce(
        (sum, c) => sum + (c.charCodeAt(0) > 255 ? size : size * 0.58),
        0,
      );
    };
    let pending = all;
    while (pending.length) {
      const shorten: typeof all = [];
      for (const n of pending) {
        const t = this.labelEls.get(n.id)!;
        const width = measure(t);
        this.labelWidths.set(n.id, width);
        if (width > maxWidth && t.textContent !== "…") shorten.push(n);
      }
      for (const n of shorten) {
        const t = this.labelEls.get(n.id)!;
        const group = this.headings.get(n.id)?.group;
        const suffix = group ? " · " + group.ids.length : "";
        const chars = Array.from(t.textContent || "");
        const end = Math.max(
          0,
          Math.floor((chars.length * maxWidth) / this.labelWidths.get(n.id)!) -
            1,
        );
        t.textContent =
          end > suffix.length
            ? chars.slice(0, end - suffix.length).join("") + "…" + suffix
            : "…";
      }
      pending = shorten;
    }
  }

  /** Keep only collision-free, on-screen captions. Zoom reveals more; a hub
   * hover must not force hundreds of overlapping neighbour captions on. */
  private updateLabelVisibility() {
    if (!this.data?.nodes.length) return;
    const zoom = this.scale / this.fitScale;
    const level =
      this.headings.size && !this.highlighted
        ? zoom < 1.4
          ? "overview"
          : zoom < 2.35
            ? "groups"
            : "papers"
        : "papers";
    if (this.svg.getAttribute("data-level") !== level)
      this.svg.setAttribute("data-level", level);
    const budget = Math.min(
      40,
      Math.max(
        4,
        Math.round(this.labelBase * Math.pow(this.scale / this.fitScale, 0.8)),
        this.data.focus ? Math.min(24, this.data.nodes.length) : 0,
      ),
    );
    // Only an explicit centre, selection or hover may cover a dot. The
    // highest-degree paper in a plain overview can yield to a clearer label.
    const first = this.labelOrder[0];
    const forceId =
      this.focusedId ||
      this.selectedId ||
      (first?.kind === "center" ? first.id : undefined);

    const tx = this.width / 2 + this.panX;
    const ty = this.height / 2 + this.panY;
    const screenNode = (n: ZNode) => ({
      id: n.id,
      x: tx + this.projectX(n) * this.scale,
      y: ty + this.projectY(n) * this.scale,
      radius: nodeRadius(n) * this.scale,
      width: this.labelWidths.get(n.id) || 0,
      outward:
        this.data?.focus && n.kind === "item"
          ? (n.y ?? 0) < -12
            ? ("above" as const)
            : ("below" as const)
          : undefined,
    });
    const onScreen = (n: ReturnType<typeof screenNode>) =>
      n.x + n.radius > 0 &&
      n.y + n.radius > 0 &&
      n.x - n.radius < this.width &&
      n.y - n.radius < this.height;
    const obstacles = this.labelOrder
      .filter((n) => !this.highlighted || this.highlighted.has(n.id))
      .map(screenNode)
      .filter(onScreen);
    const groups: LabelNode[] = [];
    if (level !== "papers" && !this.tickBudget) {
      for (const [id, h] of this.headings) {
        const b = this.bounds(h.members);
        const x = tx + b.x * this.scale,
          y = ty + b.y * this.scale;
        if (x < 0 || x > this.width || y < 0 || y > this.height) continue;
        groups.push({
          id,
          x,
          y,
          radius: (b.h * this.scale) / 2 + 2,
          span: (b.w * this.scale) / 2 + 2,
          width: this.labelWidths.get(id) || 0,
        });
      }
    }
    const candidates =
      this.tickBudget && !this.focusedId && !this.selectedId
        ? obstacles.slice(0, budget * 6)
        : obstacles;
    const placed = placeLabels(
      level === "overview" && groups.length
        ? [
            ...groups,
            ...(forceId ? candidates.filter((c) => c.id === forceId) : []),
          ]
        : [...groups, ...candidates],
      obstacles,
      { width: this.width, height: this.height },
      budget,
      forceId,
      this.labelHeight,
    );
    if (!placed.size && groups.length) {
      for (const [id, p] of placeLabels(
        candidates,
        obstacles,
        { width: this.width, height: this.height },
        budget,
        forceId,
        this.labelHeight,
      ))
        placed.set(id, p);
    }
    for (const id of this.visibleLabels) {
      if (!placed.has(id)) {
        const el = this.labelEls.get(id)!;
        if (this.headings.has(id)) this.hideHeading(el);
        else el.style.opacity = "0";
      }
    }
    for (const [id, position] of placed) {
      const t = this.labelEls.get(id)!;
      if (this.headings.has(id) && !this.visibleLabels.has(id)) {
        t.style.pointerEvents = "auto";
        t.setAttribute("tabindex", "0");
        t.setAttribute("aria-hidden", "false");
      }
      t.style.opacity = "1";
      t.style.fontSize = `${this.labelFontSize / this.scale}px`;
      t.setAttribute("stroke-width", String(2.5 / this.scale));
      t.setAttribute("x", String((position.x - tx) / this.scale));
      t.setAttribute(
        "y",
        String((position.y + this.labelHeight * 0.8 - ty) / this.scale),
      );
    }
    this.visibleLabels = new Set(placed.keys());
  }

  /** client (screen) coordinates -> simulation coordinates */
  private toLocal(clientX: number, clientY: number) {
    const r = this.svg.getBoundingClientRect();
    const sx = r.width > 0 ? ((clientX - r.left) / r.width) * this.width : 0;
    const sy = r.height > 0 ? ((clientY - r.top) / r.height) * this.height : 0;
    return {
      x: (sx - this.width / 2 - this.panX) / this.scale,
      y: (sy - this.height / 2 - this.panY) / this.scale,
    };
  }

  // ------------------------------------------------------------- simulation

  /**
   * Step the simulation from a requestAnimationFrame loop, a few ticks per
   * frame, updating DOM positions each frame, until the budget runs out or
   * the simulation cools below alphaMin.
   */
  private runTicks(budget: number) {
    this.tickBudget = Math.max(this.tickBudget, budget);
    this.extras?.hide();
    this.bridges?.hide();
    if (this.rafId) return; // loop already running
    const step = () => {
      this.rafId = 0;
      const sim = this.sim;
      if (!sim) return;
      let ticked = 0;
      const started = Date.now();
      let maxMove = 0;
      while (
        ticked < TICKS_PER_FRAME &&
        this.tickBudget > 0 &&
        (ticked === 0 || Date.now() - started < 6)
      ) {
        if (sim.alpha() < sim.alphaMin() && sim.alphaTarget() === 0) {
          this.tickBudget = 0;
          break;
        }
        sim.tick();
        ticked++;
        this.tickBudget--;
        for (const n of this.data?.nodes || []) {
          const m = Math.abs(n.vx || 0) + Math.abs(n.vy || 0);
          if (m > maxMove) maxMove = m;
        }
      }
      if (ticked) {
        this.updatePositions();
        // nothing visibly moving any more (and no drag holding alpha up):
        // stop early instead of burning frames on sub-pixel drift
        if (maxMove < MOTION_EPS && sim.alphaTarget() === 0) {
          this.tickBudget = 0;
        }
      }
      if (this.tickBudget > 0) {
        this.rafId = this.win.requestAnimationFrame(step);
      } else if (this.autoFit) this.fitCamera();
      else this.paintExtra();
    };
    this.rafId = this.win.requestAnimationFrame(step);
  }

  private stopSim() {
    if (this.rafId) {
      this.win.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.tickBudget = 0;
    this.sim?.stop();
    this.sim = null;
  }

  private updatePositions(labels = true) {
    for (const { el, edge } of this.edgeEls) {
      if (edge.extra && this.compact) continue;
      const s = edge.source as ZNode;
      const t = edge.target as ZNode;
      if (typeof s !== "object" || typeof t !== "object") continue;
      const x1 = this.projectX(s);
      const y1 = this.projectY(s);
      const x2 = this.projectX(t);
      const y2 = this.projectY(t);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      // constant-ratio bow, capped so long edges don't balloon
      const off = linkBow(len);
      const mx = (x1 + x2) / 2 + (dy / len) * off;
      const my = (y1 + y2) / 2 - (dx / len) * off;
      el.setAttribute("d", `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`);
    }
    for (const node of this.data?.nodes || []) {
      const c = this.nodeEls.get(node.id);
      if (c) {
        if (node.kind === "item" || node.kind === "center") {
          c.setAttribute("cx", String(this.projectX(node)));
          c.setAttribute("cy", String(this.projectY(node)));
        } else {
          c.setAttribute("x", String(this.projectX(node) - nodeRadius(node)));
          c.setAttribute("y", String(this.projectY(node) - nodeRadius(node)));
        }
      }
    }
    if (labels) this.updateLabelVisibility();
  }

  // ------------------------------------------------------------------ theme

  /**
   * Read the live Zotero CSS custom properties off the container's
   * computed style, with sane fallbacks (dark-aware where it matters) for
   * contexts where the variables aren't defined.
   */
  /** mix a #rrggbb toward black; `f` is how much of the colour survives */
  private static darkenHex(hex: string, f: number): string {
    const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
      Math.max(0, Math.min(255, Math.round(v * f))),
    );
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }

  /** true when the canvas background is dark, whatever produced it */
  private static isDark(color: string, fallback: boolean): boolean {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(color);
    let rgb: number[] | null = m
      ? [Number(m[1]), Number(m[2]), Number(m[3])]
      : null;
    if (!rgb) {
      const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
      if (hex) {
        const n = parseInt(hex[1], 16);
        rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      }
    }
    if (!rgb) return fallback;
    const lin = rgb
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const L = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    return L < 0.35;
  }

  private readTheme(): GraphTheme {
    const appearance = this.container.getAttribute("data-scheme");
    const dark =
      appearance === "dark" || (!appearance && !!this.darkQuery?.matches);
    let style: CSSStyleDeclaration | null;
    try {
      style = this.win.getComputedStyle(this.container);
    } catch {
      style = null;
    }
    const darken = (hex: string, f: number) => GraphView.darkenHex(hex, f);
    const read = (name: string, fallback: string): string => {
      try {
        const v = style?.getPropertyValue(name).trim();
        return v ? v : fallback;
      } catch {
        return fallback;
      }
    };
    const background = read("--color-background", dark ? "#1e1e1e" : "#ffffff");
    const darkBackground = GraphView.isDark(background, dark);
    return {
      // items follow the user's accent (the focus node one step deeper), and
      // the other kinds take fixed hues so a node's KIND is readable at a
      // glance rather than looking like a different rank of the same thing
      // --zest-accent-strong is a color-mix() expression, which canvas cannot
      // be trusted to parse, so the deeper step is computed here instead
      center: darken(read("--zest-accent", "#40c463"), 0.68),
      item: read("--zest-accent", "#40c463"),
      author: read("--accent-teal", "#59adc4"),
      tag: read("--accent-wood", "#cc7a52"),
      collection: read("--fill-secondary", "#6b7280"),
      // Edges used to take --fill-quinary (barely-there alpha) and were then
      // drawn at stroke-opacity .3 — in the dark theme that is ~2% white on a
      // near-black canvas, i.e. invisible. Derive them from the ACTUAL canvas
      // background instead, so they hold up in both themes whatever Zotero's
      // fill variables happen to be.
      edge: darkBackground ? "rgba(255,255,255,.38)" : "rgba(0,0,0,.24)",
      label: read("--fill-primary", dark ? "#e6e6e6" : "#111827"),
      background,
    };
  }

  applyTheme() {
    const theme = this.readTheme();
    this.theme = theme;
    if (this.extras?.visible || this.bridges?.visible) this.paintExtra();
    for (const t of this.labelEls.values()) {
      t.setAttribute("fill", theme.label);
      t.setAttribute("stroke", theme.background);
    }
    for (const { el, edge } of this.edgeEls) {
      el.setAttribute(
        "stroke",
        edge.evidence?.manual ? theme.item : theme.edge,
      );
      el.setAttribute("stroke-width", edgeWidth(edge));
      // On dense overviews reduce the visual weight of crossing lines.
      // Keep the usual contrast for smaller graphs.
      el.setAttribute(
        "stroke-opacity",
        (this.data?.nodes.length ?? 0) >= 450
          ? edge.evidence?.manual
            ? "0.9"
            : "0.72"
          : "1",
      );
    }
    for (const node of this.data?.nodes || []) {
      const c = this.nodeEls.get(node.id);
      if (c) {
        const property = node.kind !== "item" && node.kind !== "center";
        const color = kindColor(theme, node.kind);
        c.setAttribute(
          "fill",
          property
            ? theme.background
            : node.kind === "item"
              ? theme.collection
              : color,
        );
        c.setAttribute("stroke", property ? theme.item : theme.background);
        c.setAttribute("stroke-width", node.kind === "center" ? "2.25" : "1.5");
      }
    }
  }

  // ----------------------------------------------------------- interactions

  private onWheel = (ev: WheelEvent) => {
    // plain wheel scrolls the item pane; only Ctrl/Cmd+wheel (and trackpad
    // pinch, which Firefox reports as ctrlKey wheel) zooms the graph
    if (!ev.ctrlKey && !ev.metaKey) return;
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
    const k = Math.min(
      MAX_SCALE,
      Math.max(Math.min(0.2, this.fitScale * 0.5), this.scale * factor),
    );
    if (
      this.activeGroup &&
      !this.selectedId &&
      ev.deltaY > 0 &&
      k <= this.fitScale * 1.05
    ) {
      this.back();
      return;
    }
    if (k === this.scale) return;
    this.autoFit = false;
    // zoom anchored at the cursor: keep the point under it fixed
    const r = this.svg.getBoundingClientRect();
    const sx = r.width > 0 ? ((ev.clientX - r.left) / r.width) * this.width : 0;
    const sy =
      r.height > 0 ? ((ev.clientY - r.top) / r.height) * this.height : 0;
    const lx = (sx - this.width / 2 - this.panX) / this.scale;
    const ly = (sy - this.height / 2 - this.panY) / this.scale;
    this.scale = k;
    this.panX = sx - this.width / 2 - k * lx;
    this.panY = sy - this.height / 2 - k * ly;
    this.applyTransform(true);
  };

  /** Resolve near misses and dash gaps only on a click. This keeps narrow
   * links legible without a second hit path or a scan on every pointer move. */
  private pickNearbyLink(clientX: number, clientY: number) {
    if (!this.handlers.onRelationship || this.data?.mode !== "mixed") return;
    const pos = this.toLocal(clientX, clientY);
    let best = LINK_TOLERANCE / this.scale;
    let match: ZEdge | undefined;
    for (const edge of this.data.edges) {
      if (
        !edge.evidence ||
        !this.relevant(edge) ||
        (!edge.extra &&
          this.bridges &&
          this.isBridge(edge) &&
          !this.bridges.painted.has(edge)) ||
        (edge.extra &&
          (this.compact || (this.extras && !this.extras.painted.has(edge))))
      )
        continue;
      const a = edge.source as ZNode,
        b = edge.target as ZNode;
      const x = this.projectX(a),
        y = this.projectY(a);
      const dx = this.projectX(b) - x,
        dy = this.projectY(b) - y;
      const len2 = dx * dx + dy * dy;
      if (!len2) continue;
      // The quadratic control point is displaced perpendicular to the
      // midpoint, so projection onto the chord gives the curve parameter.
      const px = pos.x - x,
        py = pos.y - y;
      const t = (px * dx + py * dy) / len2;
      if (t <= 0 || t >= 1) continue;
      const len = Math.sqrt(len2);
      const gap = Math.abs(
        (px * dy - py * dx) / len - 2 * t * (1 - t) * linkBow(len),
      );
      if (
        gap < best &&
        !(
          edge.extra &&
          this.extras &&
          !this.highlighted &&
          gap * this.scale > 1.5
        )
      ) {
        best = gap;
        match = edge;
      }
    }
    if (match) {
      this.inspectLink(match);
      return true;
    }
    return false;
  }

  /** background drag = pan (node circles stop propagation) */
  private onBackgroundDown = (ev: PointerEvent) => {
    if (ev.target !== this.svg) return;
    ev.preventDefault();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const startPanX = this.panX;
    const startPanY = this.panY;
    const rect = this.svg.getBoundingClientRect();
    const kx = rect.width > 0 ? this.width / rect.width : 1;
    const ky = rect.height > 0 ? this.height / rect.height : 1;
    this.svg.style.cursor = "grabbing";
    const scene = this.data;
    let panning = false;
    const move = (e: PointerEvent) => {
      if (
        !panning &&
        Math.hypot(e.clientX - startX, e.clientY - startY) < CLICK_SLOP
      )
        return;
      panning = true;
      this.autoFit = false;
      this.panX = startPanX + (e.clientX - startX) * kx;
      this.panY = startPanY + (e.clientY - startY) * ky;
      this.applyTransform(true);
    };
    const up = (e: PointerEvent) => {
      this.svg.style.cursor = "grab";
      this.svg.removeEventListener("pointermove", move);
      this.svg.removeEventListener("pointerup", up);
      this.svg.removeEventListener("pointercancel", up);
      try {
        this.svg.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore: view may already be torn down
      }
      if (
        e.type === "pointerup" &&
        ev.button === 0 &&
        !panning &&
        scene === this.data &&
        Math.hypot(e.clientX - startX, e.clientY - startY) < CLICK_SLOP
      )
        if (!this.pickNearbyLink(startX, startY)) this.back();
    };
    try {
      this.svg.setPointerCapture(ev.pointerId);
    } catch {
      // ignore: view may already be torn down
    }
    this.svg.addEventListener("pointermove", move);
    this.svg.addEventListener("pointerup", up);
    this.svg.addEventListener("pointercancel", up);
  };

  private attachNodeEvents(circle: SVGGeometryElement, node: ZNode) {
    // true when the last press turned into a drag; suppresses the click
    let dragOccurred = false;

    circle.addEventListener("focus", () => {
      if (this.hoverTimer) {
        clearTimeout(this.hoverTimer);
        this.hoverTimer = 0;
      }
      this.moveTabStop(node.id);
      this.focusNeighborhood(node);
    });
    circle.addEventListener("blur", () => {
      if (this.focusedId === node.id) this.clearFocus();
    });
    circle.addEventListener("keydown", (ev: KeyboardEvent) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (
        [
          "ArrowLeft",
          "ArrowUp",
          "ArrowRight",
          "ArrowDown",
          "Home",
          "End",
        ].includes(ev.key)
      ) {
        ev.preventDefault();
        ev.stopPropagation();
        const ids = this.activeGroup?.ids.includes(node.id)
          ? this.activeGroup.ids
          : [...this.nodeEls.keys()];
        const current = ids.indexOf(node.id);
        const delta = ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 1;
        const index =
          ev.key === "Home"
            ? 0
            : ev.key === "End"
              ? ids.length - 1
              : (current + delta + ids.length) % ids.length;
        (this.nodeEls.get(ids[index]) as unknown as HTMLElement)?.focus({
          preventScroll: true,
        });
      } else if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        this.select(node);
        const rect = circle.getBoundingClientRect();
        try {
          this.handlers.onSelect?.(
            node,
            this.win.screenX + rect.left + rect.width / 2,
            this.win.screenY + rect.top + rect.height / 2,
          );
        } catch (e) {
          ztoolkit.log("[graph] keyboard select failed", e);
        }
      }
    });

    circle.addEventListener("pointerdown", (ev: PointerEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
      dragOccurred = false;
      // raise above overlapping siblings while pressed / dragged
      if ((this.nodeLayer.lastElementChild as unknown) !== circle) {
        this.nodeLayer.appendChild(circle);
      }
      const startX = ev.clientX;
      const startY = ev.clientY;
      let dragging = false;
      const move = (e: PointerEvent) => {
        if (
          !dragging &&
          Math.hypot(e.clientX - startX, e.clientY - startY) < CLICK_SLOP
        ) {
          return;
        }
        if (!dragging) {
          dragging = true;
          this.autoFit = false;
          this.sim?.alphaTarget(0.3);
        }
        const p = this.toLocal(e.clientX, e.clientY);
        node.fx = p.x / this.stretchX;
        node.fy = p.y / this.stretchY;
        this.runTicks(60);
      };
      const up = () => {
        circle.removeEventListener("pointermove", move);
        circle.removeEventListener("pointerup", up);
        circle.removeEventListener("pointercancel", up);
        try {
          circle.releasePointerCapture(ev.pointerId);
        } catch {
          // ignore: view may already be torn down
        }
        dragOccurred = dragging;
        if (dragging) {
          this.sim?.alphaTarget(0);
          // the center node stays pinned wherever it was dropped
          if (node.kind !== "center") {
            node.fx = null;
            node.fy = null;
          }
          this.runTicks(90);
        }
      };
      try {
        circle.setPointerCapture(ev.pointerId);
      } catch {
        // ignore: view may already be torn down
      }
      circle.addEventListener("pointermove", move);
      circle.addEventListener("pointerup", up);
      circle.addEventListener("pointercancel", up);
    });

    circle.addEventListener("click", (ev: MouseEvent) => {
      ev.stopPropagation();
      if (dragOccurred) return;
      (this.svg as unknown as HTMLElement).focus?.({ preventScroll: true });
      this.select(node);
      try {
        this.handlers.onSelect?.(node, ev.screenX, ev.screenY);
      } catch (e) {
        try {
          ztoolkit.log("[graph] onSelect handler failed", e);
        } catch {
          // ignore
        }
      }
    });

    circle.addEventListener("dblclick", (ev: MouseEvent) => {
      ev.stopPropagation();
      try {
        this.handlers.onOpen?.(node);
      } catch (e) {
        try {
          ztoolkit.log("[graph] onOpen handler failed", e);
        } catch {
          // ignore
        }
      }
    });

    circle.addEventListener("contextmenu", (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
      try {
        this.handlers.onContext?.(node, ev.screenX, ev.screenY);
      } catch (e) {
        try {
          ztoolkit.log("[graph] onContext handler failed", e);
        } catch {
          // ignore
        }
      }
    });

    circle.addEventListener("pointerenter", () => {
      // NEVER move the element in the DOM here: re-inserting the node
      // under the pointer fires pointerleave/pointerenter again and the
      // cursor flips grab ↔ pointer in a loop (visible as a flickering
      // hand). Dim everything outside the neighbourhood instead — and only
      // after a short dwell: sweeping the cursor across a dense graph must
      // not rewrite every element's opacity at each node it crosses.
      if (this.hoverTimer) clearTimeout(this.hoverTimer);
      if (
        this.selectedId ||
        (this.activeGroup && !this.activeGroup.ids.includes(node.id))
      )
        return;
      this.hoverTimer = setTimeout(() => {
        this.hoverTimer = 0;
        this.focusNeighborhood(node);
      }, 120) as unknown as number;
    });

    circle.addEventListener("pointerleave", () => {
      if (this.hoverTimer) {
        clearTimeout(this.hoverTimer);
        this.hoverTimer = 0;
      }
      if (
        !this.selectedId &&
        this.focusedId &&
        (this.doc.activeElement as unknown) !== circle
      )
        this.clearFocus();
    });
  }

  private moveTabStop(id: string) {
    if (this.tabStopId === id) return;
    if (this.tabStopId)
      this.nodeEls.get(this.tabStopId)?.setAttribute("tabindex", "-1");
    this.nodeEls.get(id)?.setAttribute("tabindex", "0");
    this.tabStopId = id;
  }

  private inspectLink(edge: ZEdge) {
    (this.svg as unknown as HTMLElement).focus?.({ preventScroll: true });
    const [a, b] = [edge.source as ZNode, edge.target as ZNode];
    this.select(a, edge);
    this.handlers.onRelationship?.(a, b, edge);
  }

  /** The inspector and canvas share the same pinned paper or pair. */
  select(node: ZNode, pair?: ZEdge) {
    if (!this.nodeEls.has(node.id)) return;
    this.unpin();
    this.pair = pair;
    this.selectedId = node.id;
    const circle = this.nodeEls.get(node.id);
    circle?.classList.add("is-selected");
    circle?.setAttribute("aria-pressed", "true");
    this.moveTabStop(node.id);
    this.focusNeighborhood(node);
    this.notifyHighlight();
  }

  private unpin() {
    if (this.selectedId) {
      const previous = this.nodeEls.get(this.selectedId);
      previous?.classList.remove("is-selected");
      previous?.setAttribute("aria-pressed", "false");
    }
    this.pair = undefined;
    this.selectedId = null;
    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.hoverTimer = 0;
  }

  private notifyHighlight() {
    const selected = this.data?.nodes.find((n) => n.id === this.selectedId);
    this.handlers.onHighlight?.(
      selected,
      this.activeGroup,
      selected ? this.adj.get(selected.id)?.size || 0 : 0,
      this.pair,
    );
  }

  /** Release a pin before leaving its group. Neither step rebuilds the data. */
  back() {
    if (this.selectedId) this.unpin();
    else if (this.activeGroup) {
      this.activeGroup = undefined;
      this.fitCamera();
    } else return false;
    this.clearFocus();
    this.notifyHighlight();
    return true;
  }

  fitView() {
    this.activeGroup = undefined;
    this.unpin();
    this.clearFocus();
    this.fitCamera();
    this.notifyHighlight();
  }

  private relevant(edge: ZEdge) {
    const keep = this.highlighted;
    if (!keep) return true;
    const a = (edge.source as ZNode).id,
      b = (edge.target as ZNode).id;
    if (!keep.has(a) || !keep.has(b)) return false;
    return (
      !this.focusedId ||
      a === this.focusedId ||
      b === this.focusedId ||
      !!this.data?.focus
    );
  }

  private focusNeighborhood(node?: ZNode) {
    this.focusedId = node?.id || null;
    const pair =
      this.pair && node?.id === this.selectedId ? this.pair : undefined;
    const keep = pair
      ? new Set(edgeEndpointIds(pair))
      : node
        ? new Set([node.id, ...(this.adj.get(node.id) || [])])
        : this.activeGroup
          ? new Set(this.activeGroup.ids)
          : undefined;
    if (keep && this.data?.focus && node?.kind === "item" && !pair) {
      const center = this.data.nodes.find((n) => n.kind === "center");
      if (center) keep.add(center.id);
    }
    this.highlighted = keep;
    this.paintExtra();
    for (const [id, c] of this.nodeEls) {
      c.style.opacity = !keep ? "" : keep.has(id) ? "1" : "0.12";
      c.classList.toggle(
        "is-neighbor",
        !!node && id !== node.id && !!keep?.has(id),
      );
    }
    this.updateLabelVisibility();
    for (const { el, edge } of this.edgeEls) {
      const on = this.relevant(edge);
      el.style.opacity = !keep ? "" : on ? "1" : "0.045";
      if (edge.evidence && this.handlers.onRelationship)
        el.style.pointerEvents = on ? "stroke" : "none";
      el.classList.toggle("is-direct", !!node && on);
      el.setAttribute(
        "stroke-width",
        node && on ? String(Number(edgeWidth(edge)) + 0.6) : edgeWidth(edge),
      );
    }
  }

  private clearFocus() {
    this.focusNeighborhood(
      this.selectedId
        ? this.data?.nodes.find((n) => n.id === this.selectedId)
        : undefined,
    );
  }
}

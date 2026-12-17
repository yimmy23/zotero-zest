import type { ZEdge, ZNode } from "./build";
import { setTimeout, clearTimeout } from "../utils/timers";

export const linkBow = (length: number) => Math.min(18, length * 0.14);
export const BATCH_THRESHOLD = 512;
// Long dashed paths cost far more to rasterise at high zoom than local ones.
export const BRIDGE_THRESHOLD = 48;

export interface LinkCamera {
  x: (node: ZNode) => number;
  y: (node: ZNode) => number;
  tx: number;
  ty: number;
  scale: number;
  width: number;
  height: number;
  focused: string | null;
  primary?: boolean;
  allowed?: Set<string>;
  groupOf: Map<string, number>;
  zoom: number;
  color: string;
}

/** Batch supplementary links and dense cross-group paths independently.
 * Nodes, saved links and local backbone paths remain interactive SVG.
 * Work in screen coordinates so zoom never multiplies the bitmap size. */
export class ExtraLinks {
  private timer?: number;
  private frame?: number;
  readonly painted = new Set<ZEdge>();
  private constructor(
    private canvas: HTMLCanvasElement,
    private ctx: CanvasRenderingContext2D,
    readonly edges: ZEdge[],
  ) {}

  static create(container: HTMLElement, svg: SVGSVGElement, edges: ZEdge[]) {
    if (!container.ownerDocument) return;
    const canvas = container.ownerDocument.createElement(
      "canvas",
    ) as HTMLCanvasElement;
    const ctx = canvas.getContext?.("2d") as CanvasRenderingContext2D | null;
    if (!ctx) return;
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;pointer-events:none;width:100%;height:100%";
    container.insertBefore(canvas, svg as unknown as Node);
    return new ExtraLinks(canvas, ctx, edges);
  }

  hide() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.frame !== undefined)
      this.canvas.ownerDocument?.defaultView?.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.painted.clear();
    this.canvas.style.visibility = "hidden";
  }

  destroy() {
    this.hide();
    this.canvas.remove();
  }

  get visible() {
    return this.canvas.style.visibility === "visible";
  }

  render(view: LinkCamera, afterGesture = false) {
    this.hide();
    if (afterGesture) {
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.paint(view);
      }, 110);
    } else this.paint(view);
  }

  private paint(v: LinkCamera) {
    const win = this.canvas.ownerDocument?.defaultView;
    if (!win) return;
    const chunks = this.strokes(v);
    const step = () => {
      this.frame = undefined;
      const start = Date.now();
      // A work cap also bounds each frame with coarse browser clocks.
      for (let i = 0; i < 12; i++) {
        if (chunks.next().done) return;
        if (Date.now() - start >= 6) break;
      }
      this.frame = win.requestAnimationFrame(step);
    };
    step();
  }

  private *strokes(v: LinkCamera) {
    const { canvas, ctx } = this;
    const ratio = Math.min(
      2,
      canvas.ownerDocument?.defaultView?.devicePixelRatio || 1,
    );
    const w = Math.max(1, Math.round(v.width * ratio)),
      h = Math.max(1, Math.round(v.height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, v.width, v.height);
    ctx.strokeStyle = v.color;
    // Limit opacity on the whole layer so many crossings cannot obscure
    // the saved links, even across separately stroked batches.
    canvas.style.opacity = v.focused
      ? "1"
      : v.primary
        ? v.zoom < 1.4
          ? "0.17"
          : v.zoom < 2.35
            ? "0.36"
            : "0.68"
        : "0.36";
    canvas.style.visibility = "visible";
    ctx.lineWidth = v.focused ? 1.6 : 1;
    ctx.lineCap = "round";
    // Use the same quadratic as the foreground and hit testing.
    // Keep the space between communities clear at overview scale. Separate
    // paths preserve the hit-test geometry of every inferred connection.
    const soften = !v.primary && !v.allowed && v.groupOf.size > 0;
    for (const bridge of soften ? [true, false] : [false]) {
      ctx.globalAlpha = bridge
        ? v.zoom < 1.4
          ? 0.035
          : v.zoom < 2.35
            ? 0.12
            : 0.42
        : 1;
      for (const tags of [true, false]) {
        ctx.beginPath();
        ctx.setLineDash(tags ? [5, 4] : [1, 4]);
        let batch = 0;
        for (const e of this.edges) {
          if (!!e.evidence?.tags.length !== tags) continue;
          const a = e.source as ZNode,
            b = e.target as ZNode;
          if (v.focused && a.id !== v.focused && b.id !== v.focused) continue;
          if (v.allowed && (!v.allowed.has(a.id) || !v.allowed.has(b.id)))
            continue;
          if (
            soften &&
            bridge !== (v.groupOf.get(a.id) !== v.groupOf.get(b.id))
          )
            continue;
          const x1 = v.tx + v.x(a) * v.scale,
            y1 = v.ty + v.y(a) * v.scale;
          const x2 = v.tx + v.x(b) * v.scale,
            y2 = v.ty + v.y(b) * v.scale;
          const dx = x2 - x1,
            dy = y2 - y1,
            len = Math.hypot(dx, dy) || 1;
          const off = linkBow(len / v.scale) * v.scale;
          const mx = (x1 + x2) / 2 + (dy / len) * off,
            my = (y1 + y2) / 2 - (dx / len) * off;
          if (
            Math.max(x1, x2, mx) < 0 ||
            Math.min(x1, x2, mx) > v.width ||
            Math.max(y1, y2, my) < 0 ||
            Math.min(y1, y2, my) > v.height
          )
            continue;
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(mx, my, x2, y2);
          this.painted.add(e);
          if (++batch === 32) {
            ctx.stroke();
            batch = 0;
            yield;
            ctx.beginPath();
          }
        }
        if (batch) ctx.stroke();
      }
    }
  }
}

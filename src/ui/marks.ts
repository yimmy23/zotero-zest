import { STATUS_SLUG } from "../reading/status";
import { barPaths, drawBars, type BarPaths } from "../reading/heat";
import { pagesSeen, type ItemReading } from "../reading/store";
import { chosenHue } from "./accent";
import { hueClass, HUES_CSS, hueSwatch, type Hue } from "./hues";

/** Marks that look the same in the item list, the item pane and the workbench. */

const STATUS_HUES: Record<string, Hue> = {
  New: "gray",
  "To Read": "blue",
  "In Progress": "orange",
  Read: "green",
  "Not Reading": "gray",
};

const STATUS_SHAPES: Record<string, Parameters<typeof hueSwatch>[1]> = {
  New: "ring",
  "To Read": "ring",
  "In Progress": "part",
  Read: "dot",
  "Not Reading": "dashed",
};

/** The dot below for a native menu. */
export const statusSwatch = (status: string) =>
  hueSwatch(STATUS_HUES[status] ?? "violet", STATUS_SHAPES[status]);

/** Read status by shape as well as colour; "In Progress" fills as you read. */
export function statusDot(
  doc: Document,
  status: string,
  rec?: ItemReading,
): HTMLElement {
  const dot = doc.createElement("span");
  const slug = STATUS_SLUG[status] || (status ? "custom" : "none");
  dot.className = `zest-status-dot zest-status-${slug}`;
  if (status) dot.className += ` ${hueClass(STATUS_HUES[status] ?? "violet")}`;
  if (status === "In Progress" && rec?.pages) {
    const share = Math.min(1, pagesSeen(rec, 1) / rec.pages);
    // never quite empty or quite full: those two are other statuses
    dot.style.setProperty(
      "--zest-share",
      `${Math.round(Math.min(0.92, Math.max(0.08, share)) * 100)}%`,
    );
  }
  return dot;
}

/** A label: light wash, dark ink, no border. */
export function badge(
  doc: Document,
  text: string,
  hue: Hue,
  title = "",
): HTMLElement {
  const label = doc.createElement("span");
  label.className = `zest-badge ${hueClass(hue)}`;
  label.textContent = text;
  if (title) label.title = title;
  return label;
}

/** The same label to press: a ring marks the ones that are on. */
export function badgeButton(
  doc: Document,
  text: string,
  hue: Hue,
  title = "",
): HTMLButtonElement {
  const label = doc.createElement("button");
  label.type = "button";
  label.className = `zest-badge ${hueClass(hue)}`;
  label.textContent = text;
  if (title) label.title = title;
  return label;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Page heat: a bar per stretch of pages, a dash where nothing was read. */
export const pageBars = (doc: Document, rec: ItemReading) =>
  bars(doc, barPaths(rec), chosenHue("heat.color"));

/** from this many on one stretch of pages, a paper counts as marked a lot */
const MANY = 4;

/** Where in a paper its annotations are, drawn as the page heat is. */
export function annotationBars(doc: Document, counts: number[]) {
  const full = Math.max(MANY, ...counts);
  return bars(
    doc,
    drawBars(counts.map((count) => count / full)),
    chosenHue("annots.color"),
  );
}

function bars(
  doc: Document,
  paths: BarPaths | null,
  hue: Hue | undefined,
): Element | null {
  if (!paths) return null;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", `zest-bars${hue ? ` ${hueClass(hue)}` : ""}`);
  svg.setAttribute("viewBox", `0 0 ${paths.width} 14`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  // a letter of three pages has three bars, not three blocks
  (svg as unknown as SVGElement).style.maxWidth =
    `${Math.round(paths.width * 1.6)}px`;
  for (const [name, d] of [
    ["zest-bars-read", paths.read],
    ["zest-bars-rest", paths.rest],
  ]) {
    if (!d) continue;
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("class", name);
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

/* ------------------------------------------------------------------ */
/* a row of labels that never shows half of one                        */

interface Row {
  labels: HTMLElement[];
  widths?: number[];
  more?: HTMLElement;
}
const GAP = 4;
/** room for "+12" */
const MORE = 24;
const rows = new WeakMap<Element, Row>();
const watchers = new WeakMap<Window, any>();

/** Labels on one line: what doesn't fit is left out whole and counted. */
export function badgeRow(doc: Document, labels: HTMLElement[]): HTMLElement {
  const row = doc.createElement("span");
  row.className = "zest-badges";
  for (const label of labels) row.appendChild(label);
  const win = doc.defaultView as any;
  // Without the observer the stylesheet still drops whole labels, uncounted.
  if (labels.length < 2 || !win?.ResizeObserver) return row;
  let watcher = watchers.get(win);
  if (!watcher) {
    watcher = new win.ResizeObserver((entries: any[]) => {
      for (const { target, contentRect } of entries) {
        if (target.isConnected) fit(target, contentRect.width);
        else watcher.unobserve(target);
      }
    });
    watchers.set(win, watcher);
  }
  rows.set(row, { labels });
  watcher.observe(row);
  return row;
}

export function releaseBadgeRows(win: Window) {
  watchers.get(win)?.disconnect();
  watchers.delete(win);
}

function fit(row: HTMLElement, room: number) {
  const state = rows.get(row);
  if (!state || room <= 0) return;
  const { labels } = state;
  // The first pass sees every label at its own width.
  const widths = (state.widths ??= labels.map((label) =>
    Math.max(label.offsetWidth, label.scrollWidth),
  ));
  const shown = fitting(widths, room);
  labels.forEach((label, i) => (label.hidden = i >= shown));
  row.classList.toggle(
    "zest-badges-tight",
    shown < labels.length && widths[0] + GAP + MORE > room,
  );
  if (shown === labels.length) {
    state.more?.remove();
    return;
  }
  const more = (state.more ??= row.ownerDocument!.createElement("span"));
  more.className = "zest-badges-more";
  more.textContent = `+${labels.length - shown}`;
  more.title = labels
    .slice(shown)
    .map((label) => label.textContent)
    .join(", ");
  if (more.parentNode !== row) row.appendChild(more);
}

/** How many labels fit, keeping room for the count when some don't. */
export function fitting(widths: number[], room: number): number {
  const all = widths.reduce((sum, width) => sum + width + GAP, -GAP);
  if (all <= room) return widths.length;
  let used = MORE;
  let shown = 0;
  for (const width of widths) {
    used += width + GAP;
    if (used > room) break;
    shown++;
  }
  return Math.max(1, shown);
}

export const MARKS_CSS = `
    ${HUES_CSS}
    .zest-status-dot { flex: 0 0 auto; display: inline-block; box-sizing: border-box; width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid var(--zest-mark, var(--fill-quinary)); }
    .zest-status-dot.zest-status-in-progress { background-image: conic-gradient(var(--zest-mark) var(--zest-share, 50%), transparent 0); }
    .zest-status-dot:is(.zest-status-read, .zest-status-custom) { background-color: var(--zest-mark); }
    .zest-status-dot.zest-status-not-reading { border-style: dashed; }
    .zest-dot { flex: 0 0 auto; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: var(--zest-mark, var(--fill-tertiary)); }
    .zest-badge {
      display: inline-block; box-sizing: border-box; flex: 0 0 auto; max-width: 100%; padding: 0 .52em; border-radius: 4px;
      font-size: calc(var(--zotero-font-size, 13px) * .885); font-weight: 500; line-height: 1.565; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      background-color: var(--zest-wash, var(--fill-quinary)); color: var(--zest-ink, var(--fill-primary));
    }
    button.zest-badge { appearance: none; margin: 0; border: 0; box-shadow: none; font-family: inherit; cursor: default; }
    button.zest-badge:not(:disabled):hover { background-color: color-mix(in srgb, var(--zest-mark) 22%, var(--zest-wash)); }
    button.zest-badge[aria-pressed="true"] { box-shadow: 0 0 0 1.5px var(--zest-mark); }
    button.zest-badge:focus-visible { outline: 2px solid var(--color-focus-border, AccentColor); outline-offset: 1px; }
    .zest-badge[hidden] { display: none; }
    .zest-badges { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: center; gap: 0 ${GAP}px; min-width: 0; max-height: calc(var(--zotero-font-size, 13px) * 1.385); overflow: hidden; }
    .zest-badges-tight > .zest-badge:first-child { max-width: calc(100% - ${GAP + MORE}px); }
    .zest-badges-more { flex: 0 0 auto; font-size: calc(var(--zotero-font-size, 13px) * .885); line-height: 1.565; opacity: .7; }
    .zest-bars { flex: 1 1 auto; width: 100%; min-width: 0; height: 14px; overflow: visible; }
    .zest-bars-read { fill: var(--zest-mark, var(--zest-accent)); fill-opacity: .6; }
    .zest-bars-rest { fill: var(--fill-quarternary); }
`;

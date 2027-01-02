/**
 * One small icon set for every Zest surface, in the weight of Zotero's own:
 * 1px lines with round ends on a 16-unit grid.
 *
 * Inline rather than files, so that the icons take the colour of the text
 * around them. Zotero draws the section headers itself and needs files; they
 * come from the same paths (scripts/draw-icons.cjs).
 */

import { config, version } from "../../package.json";
import { svgURL } from "./hues";

const SVG_NS = "http://www.w3.org/2000/svg";

/** stroked path data */
export const PATHS = {
  // pages of the workbench
  works: "M3 13h10M4.5 13V7M8 13V7M11.5 13V7M2.5 7L8 3l5.5 4z",
  book: "M8 4.5C6.5 3.3 4.5 3 2.5 3v9c2 0 4 .3 5.5 1.5C9.5 12.3 11.5 12 13.5 12V3c-2 0-4 .3-5.5 1.5zM8 4.5v9",
  grid: "M2.5 3h11v10h-11zM2.5 6.5h11M6.5 3v10",
  chart: "M3 13h10M5 13V8M8 13V4.5M11 13v-3",
  // sections of the item pane
  annots: "M3 3.5h10v7H8.5L6 13v-2.5H3zM5.5 6h5M5.5 8.2h3",
  scales: "M8 3v10M5 13h6M3 5.5h10M3 5.5L1.6 9.5h2.8zM13 5.5l-1.4 4h2.8z",
  // actions
  ai: "M8 2.5l1.4 4.1L13.5 8l-4.1 1.4L8 13.5l-1.4-4.1L2.5 8l4.1-1.4z",
  back: "M9.5 4L5.5 8l4 4",
  check: "M3.5 8.5l3 3 6-7",
  chevron: "M6.5 5L9.5 8l-3 3",
  close: "M4.5 4.5l7 7M11.5 4.5l-7 7",
  collapse: "M4.5 6.5L8 3l3.5 3.5M4.5 9.5L8 13l3.5-3.5",
  columns: "M2.5 3h11v10h-11zM6.2 3v10M9.8 3v10",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  download: "M8 3v7M5 7.5L8 10.5l3-3M3.5 12.5h9",
  expand: "M4.5 4.5L8 8l3.5-3.5M4.5 8.5L8 12l3.5-3.5",
  filter: "M3 4.5h10M5 8h6M7 11.5h2",
  minus: "M3.5 8h9",
  more: "M3.8 8a.4.4 0 1 0 .8 0 .4.4 0 1 0-.8 0M7.6 8a.4.4 0 1 0 .8 0 .4.4 0 1 0-.8 0M11.4 8a.4.4 0 1 0 .8 0 .4.4 0 1 0-.8 0",
  note: "M3 3h10v7l-3 3H3zM10 13v-3h3",
  open: "M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5",
  plus: "M8 3.5v9M3.5 8h9",
  refresh: "M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3",
  reveal: "M2.5 3.5h11v9h-11zM6 3.5v9M8 6.5h3.5M8 9h3.5",
  search: "M7 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM10 10l3 3",
  settings:
    "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2M4.1 4.1l1.4 1.4M10.5 10.5l1.4 1.4M11.9 4.1l-1.4 1.4M5.5 10.5l-1.4 1.4",
  sort: "M5 3.5v9M3 10.5l2 2 2-2M11 12.5v-9M9 5.5l2-2 2 2",
  trash: "M3.5 4.5h9M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5",
  tray: "M2.5 9l2-5.5h7l2 5.5v3.5h-11zM2.5 9h3l1 1.5h3l1-1.5h3",
  undo: "M5.5 4L3 6.5 5.5 9M3 6.5h6a3.2 3.2 0 0 1 0 6.4H6",
  // things
  folder: "M2.5 4.5h4L8 6h5.5v7h-11z",
  info: "M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8 7.3v3.4M8 5.2h.01",
  library: "M2.5 13h11M4 13V7M8 13V7M12 13V7M2.5 6.5L8 3l5.5 3.5z",
  list: "M3 4.5h10M3 8h10M3 11.5h10",
  selection:
    "M3 4.5l1.2 1.2L6.3 3.6M8.5 4.8H13M3 10.5l1.2 1.2 2.1-2.1M8.5 10.8H13",
  tag: "M3 3h5l5 5-5 5-5-5zM5.6 5.6h.01",
  // the nested/flat pair differs only in indentation, which is what
  // separates the two tag views
  tagnest: "M3 4.5h10M6.5 8H13M6.5 11.5H13",
  warn: "M8 3l5.5 10h-11zM8 6.8v3M8 11.4h.01",
} satisfies Record<string, string>;

export type IconName = keyof typeof PATHS;

export function icon(doc: Document, name: IconName, size = 16): SVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg") as unknown as SVGElement;
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("zest-icon");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", PATHS[name]);
  svg.appendChild(path);
  return svg;
}

/** The same icon for a native menu, which has no stylesheet to colour it. */
export const menuIcon = (name: IconName) =>
  svgURL(
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke-linecap="round" stroke-linejoin="round"><style>path{stroke:#000000a6}@media(prefers-color-scheme:dark){path{stroke:#ffffffb8}}</style><path d="${PATHS[name]}"/></svg>`,
  );

/**
 * A picture that Zotero draws and that has to be a file. Zotero keeps pictures
 * by their address, so the version is part of it: without that, an update would
 * show the old ones until the next start.
 */
export const iconFile = (path: string) =>
  `chrome://${config.addonRef}/content/icons/${path}?${version}`;

/** replace a button's text with an icon, keeping the label as its tooltip */
export function iconButton(
  doc: Document,
  name: IconName,
  tooltip: string,
  className = "",
  size = 16,
): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = className;
  button.title = tooltip;
  button.setAttribute("aria-label", tooltip);
  button.appendChild(icon(doc, name, size));
  return button;
}

/** icon + text, for buttons where the word carries the meaning */
export function iconLabelButton(
  doc: Document,
  name: IconName,
  label: string,
  className = "",
  size = 16,
): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = className;
  button.appendChild(icon(doc, name, size));
  const span = doc.createElement("span");
  span.textContent = label;
  button.appendChild(span);
  return button;
}

/** shared CSS for the set (used by the dialogs, which have no plugin stylesheet) */
export const ICON_CSS = `
  .zest-icon { flex: 0 0 auto; vertical-align: -2px; }
  button:has(> .zest-icon) { display: inline-flex; align-items: center; gap: 5px; }
`;

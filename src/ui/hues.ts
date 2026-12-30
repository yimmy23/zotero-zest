/**
 * The one source of colour for everything Zest labels: eleven hues, each with a
 * light wash, a dark ink for the text on it and a mark for dots, rings and
 * bars. The dark theme has values of its own.
 *
 * Colours the reader saved (Zotero's tag colours, highlight colours, colours
 * set in Zest) are never rewritten. They are drawn as the nearest of these.
 */
export const HUES = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "indigo",
  "violet",
  "magenta",
  "plum",
  "gray",
] as const;
export type Hue = (typeof HUES)[number];

type Shades = [wash: string, ink: string, mark: string];

export const SHADES: Record<Hue, { light: Shades; dark: Shades }> = {
  red: {
    light: ["#fee6e5", "#892d30", "#ed6869"],
    dark: ["#532c2b", "#febcb9", "#e87876"],
  },
  orange: {
    light: ["#ffe8d9", "#7a400c", "#f18f40"],
    dark: ["#4e321d", "#fbc199", "#ec995d"],
  },
  yellow: {
    light: ["#fff0c2", "#624f09", "#e8c031"],
    dark: ["#433818", "#e4ce8a", "#dfbe54"],
  },
  green: {
    light: ["#d9f6d9", "#2b5e2e", "#61b565"],
    dark: ["#274028", "#addfad", "#73bc75"],
  },
  teal: {
    light: ["#d0f6f1", "#045e57", "#3db3a8"],
    dark: ["#1a413d", "#96e0d7", "#54bfb4"],
  },
  blue: {
    light: ["#dbf1ff", "#02587d", "#3da6de"],
    dark: ["#1d3d50", "#a0d8fa", "#5cb2e3"],
  },
  indigo: {
    light: ["#e6ecff", "#364998", "#647ee0"],
    dark: ["#2d3759", "#bdceff", "#819ae9"],
  },
  violet: {
    light: ["#efe9ff", "#5b3d8e", "#a080df"],
    dark: ["#3d3254", "#d5c5fe", "#b098e7"],
  },
  magenta: {
    light: ["#fce4fb", "#753275", "#d178cf"],
    dark: ["#492e48", "#efbcec", "#d58ed3"],
  },
  plum: {
    light: ["#fee5ee", "#832d55", "#d36a96"],
    dark: ["#502d3b", "#fdb9d2", "#de7fa5"],
  },
  gray: {
    light: ["#ecedef", "#4f5156", "#97989c"],
    dark: ["#38393b", "#cecfd3", "#9d9ea2"],
  },
};

/** Ratings, and nothing else, are gold. Red text is for errors only. */
const GOLD = { light: "#d9982f", dark: "#e0a748" };
const ERROR = { light: "#b3363a", dark: "#f0a3a2" };
/** The accent as the reader picked it; in the dark the rest is white. */
const ACCENT_SHARE = { light: "100%", dark: "62%" };

const themed = (theme: "light" | "dark") =>
  `:root { --zest-gold: ${GOLD[theme]}; --zest-error: ${ERROR[theme]}; --zest-accent-share: ${ACCENT_SHARE[theme]}; }\n${HUES.map(
    (hue) => {
      const [wash, ink, mark] = SHADES[hue][theme];
      return `.zest-hue-${hue} { --zest-wash: ${wash}; --zest-ink: ${ink}; --zest-mark: ${mark}; }`;
    },
  ).join("\n")}`;

export const HUES_CSS = `
${themed("light")}
@media (prefers-color-scheme: dark) {
${themed("dark")}
}
`;

export const hueClass = (hue: Hue) => `zest-hue-${hue}`;

/** Give an element one hue, replacing the one it had. */
export function setHue(element: Element, hue: Hue | undefined) {
  for (const name of [...(element.classList as any)] as string[])
    if (name.startsWith("zest-hue-")) element.classList.remove(name);
  if (hue) element.classList.add(hueClass(hue));
}

/** The mark as numbers, for plugins that draw our labels themselves. */
export const hueRGB = (hue: Hue) => parseHex(SHADES[hue].light[2])!;

/** What is saved when the reader picks a hue: Zotero's own colour of that name. */
export const SAVED_COLORS: Record<Hue, string> = {
  red: "#FF6666",
  orange: "#FF8C19",
  yellow: "#FFD400",
  green: "#5FB236",
  teal: "#009980",
  blue: "#2EA8E5",
  indigo: "#576DD9",
  violet: "#A28AE5",
  magenta: "#E56EEE",
  plum: "#A6507B",
  gray: "#999999",
};

/** Safe between quotes and inside url(). */
export const svgURL = (svg: string) =>
  `data:image/svg+xml,${encodeURIComponent(svg).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16)}`,
  )}`;

/** "f" is filled with the hue, "s" drawn in it. */
const SHAPES = {
  dot: '<circle class="f" cx="8" cy="8" r="5"/>',
  ring: '<circle class="s" cx="8" cy="8" r="4.75"/>',
  part: '<circle class="s" cx="8" cy="8" r="4.75"/><path class="f" d="M8 8V3.25A4.75 4.75 0 1 1 4.16 10.79z"/>',
  dashed:
    '<circle class="s" cx="8" cy="8" r="4.75" stroke-dasharray="2.1 1.63"/>',
  star: '<path class="f" d="M8 2.2l1.75 3.7 4.05.5-3 2.8.8 4L8 11.25 4.4 13.2l.8-4-3-2.8 4.05-.5z"/>',
};

/** For a native menu, which takes pictures but no stylesheet. */
export function hueSwatch(
  hue: Hue | "gold",
  shape: keyof typeof SHAPES = "dot",
): string {
  const [light, dark] =
    hue === "gold"
      ? [GOLD.light, GOLD.dark]
      : [SHADES[hue].light[2], SHADES[hue].dark[2]];
  return svgURL(
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><style>.f{fill:${light}}.s{fill:none;stroke:${light};stroke-width:1.5}@media(prefers-color-scheme:dark){.f{fill:${dark}}.s{stroke:${dark}}}</style>${SHAPES[shape]}</svg>`,
  );
}

function parseHex(color: string): [number, number, number] | undefined {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return undefined;
  const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
  const value = parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** OKLab: distances in it follow what the eye sees, unlike HSL. */
function hueAndChroma([r, g, b]: [number, number, number]) {
  const [red, green, blue] = [r, g, b].map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(
    0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue,
  );
  const m = Math.cbrt(
    0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue,
  );
  const s = Math.cbrt(
    0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue,
  );
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    hue: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
    chroma: Math.hypot(a, bb),
  };
}

/** Where each hue sits on the colour wheel. Gray has no place on it. */
const ANGLES = HUES.filter((hue) => hue !== "gray").map(
  (hue) => [hue, hueAndChroma(parseHex(SHADES[hue].light[2])!).hue] as const,
);
const GRAY_CHROMA = 0.03;
const nearest = new Map<string, Hue | undefined>();

/** The nearest hue to a saved colour; undefined when it isn't a colour. */
export function hueOf(color: string | null | undefined): Hue | undefined {
  if (!color) return undefined;
  if (nearest.has(color)) return nearest.get(color);
  const rgb = parseHex(color);
  let found = HUES.find((name) => name === color);
  if (rgb) {
    const { hue, chroma } = hueAndChroma(rgb);
    found = "gray";
    let best = 360;
    if (chroma >= GRAY_CHROMA)
      for (const [name, angle] of ANGLES) {
        const away = Math.abs(((hue - angle + 540) % 360) - 180);
        if (away < best) [best, found] = [away, name];
      }
  }
  if (nearest.size > 500) nearest.clear();
  nearest.set(color, found);
  return found;
}

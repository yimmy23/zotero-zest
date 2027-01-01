import { getPref } from "../utils/prefs";
import { accentParts, DEFAULT_ACCENT, isAccent } from "../kit/accent";
import { hueOf, type Hue } from "./hues";

/** used until the preference is read */
export const ACCENT_FALLBACK = DEFAULT_ACCENT;

/** the property that carries the accent as it was picked */
export const ACCENT_PROPERTY = "--zest-accent-picked";

/** What an accent sets on the element that carries it, by name. */
export function accentProperties(accent: string): Array<[string, string]> {
  const parts = accentParts(accent);
  return [
    [ACCENT_PROPERTY, accent],
    ["--zest-word-light", parts["word-light"]],
    ["--zest-word-dark", parts["word-dark"]],
  ];
}

/** The same for a stylesheet of its own. */
export const accentRules = (accent: string) =>
  accentProperties(accent)
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");

/** Put the accent the reader picked onto an element. */
export function carryAccent(element: HTMLElement) {
  for (const [name, value] of accentProperties(accentColor()))
    if (element.style.getPropertyValue(name) !== value)
      element.style.setProperty(name, value);
}

/**
 * What is drawn from the accent. It belongs on the element that carries the
 * picked accent itself, so that another accent reaches all of it.
 */
export const ACCENT_CSS = `
      --zest-control-radius: 5px;
      /* the accent as it is drawn. How much of it, the palette says for each
         theme: a dark surface swallows a colour that suits a light one */
      --zest-accent: color-mix(in srgb, var(${ACCENT_PROPERTY}) var(--zest-accent-share), #fff);
      /* on a filled button: black or white, by how light the accent is */
      --zest-on-accent: lab(from var(--zest-accent) calc((62 - l) * 100) 0 0);
      /* text and links: as much of the accent as can still be read, the rest is
         the theme's text colour. How much that is depends on the accent */
      --zest-accent-strong: color-mix(in srgb, var(${ACCENT_PROPERTY}) var(--zest-accent-word), var(--fill-primary, #000));
      /* selected rows of our own lists; the text on it keeps its colour */
      --zest-accent-wash: color-mix(in srgb, var(--zest-accent) 14%, transparent);`;

/** the accent the user picked, or the blue Zest ships with */
export function accentColor(): string {
  const raw = String(getPref("ui.accent") || "").trim();
  return isAccent(raw) ? raw : ACCENT_FALLBACK;
}

/**
 * A colour the reader set before Zest had one palette: still theirs, drawn as
 * the nearest hue. The shipped blue, and an accent pushed onto the preference
 * from Settings, were never a choice of their own.
 */
export function chosenHue(
  pref: "heat.color" | "textTags.color" | "rating.color" | "annots.color",
): Hue | undefined {
  const color = String(getPref(pref) || "")
    .trim()
    .toLowerCase();
  if (color === ACCENT_FALLBACK || color === accentColor().toLowerCase())
    return undefined;
  return hueOf(color);
}

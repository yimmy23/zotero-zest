import type { FluentMessageId } from "../../typings/i10n";
import type { Hue } from "./hues";

/** What each hue is called: in the colour menu, and for unnamed highlights. */
export const HUE_NAMES = {
  red: "hue-red",
  orange: "hue-orange",
  yellow: "hue-yellow",
  green: "hue-green",
  teal: "hue-teal",
  blue: "hue-blue",
  indigo: "hue-indigo",
  violet: "hue-violet",
  magenta: "hue-magenta",
  plum: "hue-plum",
  gray: "hue-gray",
} as const satisfies Record<Hue, FluentMessageId>;

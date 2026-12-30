import type { FluentMessageId } from "../../typings/i10n";
import { getString } from "../utils/locale";
import { HUES, hueSwatch, type Hue } from "./hues";
import type { MenuLines } from "./popup";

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

/** Every hue in a menu, with a tick at the one in use. */
export const hueLines = (
  current: Hue | undefined,
  choose: (hue: Hue) => void,
): MenuLines =>
  HUES.map((hue) => ({
    label: getString(HUE_NAMES[hue]),
    image: hueSwatch(hue),
    type: "radio" as const,
    checked: current === hue,
    run: () => choose(hue),
  }));

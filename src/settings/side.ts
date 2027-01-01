import { getString } from "../utils/locale";
import type { Form } from "./form";

/** Zest's sections beside the item list. */
export const sideRows = ({ row, check }: Form): HTMLElement[] => [
  row({
    pref: "reading.section",
    name: getString("reading-section-header", "label"),
    about: getString("set-side-reading-about"),
  }),
  row({
    pref: "annots.section",
    name: getString("anno-section-header", "label"),
    about: getString("set-side-annots-about"),
  }),
  row({
    pref: "info.enable",
    name: getString("info-section-header", "label"),
    about: getString("set-side-info-about"),
    details: [
      check(getString("set-side-abstract"), "info.abstract"),
      check(getString("set-side-institutions"), "info.affiliations.autoFetch", {
        note: getString("set-side-institutions-hint"),
      }),
    ],
  }),
];

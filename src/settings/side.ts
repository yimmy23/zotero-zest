import { getString } from "../utils/locale";
import type { Form } from "./form";

/** Zest's sections beside the item list. */
export const sideRows = ({ row, check, item, choice }: Form): HTMLElement[] => [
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
      item(
        getString("set-side-translate"),
        choice(
          getString("set-side-translate"),
          "translate.service",
          [
            ["auto", getString("set-side-translate-auto")],
            ["plugin", getString("set-side-translate-plugin")],
            ["microsoft", getString("set-side-translate-microsoft")],
          ],
          "info.abstract",
        ),
        { note: getString("set-side-translate-hint") },
      ),
      check(getString("set-side-institutions"), "info.affiliations.autoFetch", {
        note: getString("set-side-institutions-hint"),
      }),
    ],
  }),
];

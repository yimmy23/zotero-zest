import type { FluentMessageId } from "../../typings/i10n";
import { rankHue, rankHues, RANK_HUES } from "../rank/rank";
import { ACCENT_FALLBACK, accentColor, chosenHue } from "../ui/accent";
import { HUE_NAMES, hueLines } from "../ui/hueNames";
import { SAVED_COLORS, setHue, type Hue } from "../ui/hues";
import { badgeButton } from "../ui/marks";
import { openPopup } from "../ui/popup";
import { rove, tabStop } from "../ui/roving";
import { say } from "../ui/say";
import { undoAction } from "../ui/undo";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import type { Form, PrefName, PrefOf } from "./form";

const ACCENTS: ReadonlyArray<readonly [string, FluentMessageId]> = [
  [ACCENT_FALLBACK, "set-accent-blue"],
  ["#40c463", "set-accent-green"],
  ["#59adc4", "set-accent-teal"],
  ["#8a7be0", "set-accent-violet"],
  ["#cc7a52", "set-accent-clay"],
  ["#8c8c8c", "set-accent-gray"],
];

/** set in older releases, when every surface had a colour of its own */
const OWN_HUES = [
  "heat.color",
  "textTags.color",
  "rating.color",
  "annots.color",
] as const;
const RANK_PREFS = ["rank.colors", "rank.defaultColor"] as const;
const COLOR_PREFS: ReadonlyArray<PrefOf<string>> = [
  "ui.accent",
  ...OWN_HUES,
  ...RANK_PREFS,
];

/** The two colours that are the reader's to choose, and the way back. */
export function colorRows(form: Form): HTMLElement[] {
  const { el, row, hint } = form;
  const note = el("div", "zest-set-details");
  note.append(hint(getString("set-tag-colors")));
  return [
    row({
      name: getString("set-accent"),
      about: getString("set-accent-about"),
      main: accents(form),
    }),
    row({
      name: getString("column-pubtags"),
      about: getString("set-rank-colors-about"),
      main: grades(form),
    }),
    row({
      name: getString("set-colors-reset"),
      about: getString("set-colors-reset-about"),
      main: reset(form),
    }),
    note,
    row({
      pref: "snow",
      name: getString("set-snow"),
      about: getString("set-snow-about"),
    }),
  ];
}

/** written the way it ships, so that the default counts as unchanged */
const setAccent = (color: string) => setPref("ui.accent", color.toUpperCase());

function accents({ el, watch }: Form) {
  const node = el("span", "zest-set-swatches zest-set-wide");
  const group = el("span", "zest-set-swatches");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", getString("set-accent"));
  const swatches = ACCENTS.map(([color, label]) => {
    const swatch = el("button", "zest-set-swatch");
    swatch.type = "button";
    swatch.title = getString(label);
    swatch.style.setProperty("--zest-swatch", color);
    swatch.setAttribute("role", "radio");
    swatch.setAttribute("aria-label", swatch.title);
    swatch.addEventListener(
      "click",
      guard("choose accent", () => setAccent(color)),
    );
    swatch.addEventListener("keydown", (event) =>
      rove(event as KeyboardEvent, swatches, "x")?.click(),
    );
    return swatch;
  });
  group.append(...swatches);
  const other = el("input");
  other.type = "color";
  other.title = getString("set-accent-other");
  other.setAttribute("aria-label", other.title);
  other.addEventListener(
    "input",
    guard("choose accent", () => setAccent(other.value)),
  );
  watch(["ui.accent"], () => {
    const now = accentColor().toLowerCase();
    other.value = now;
    const at = ACCENTS.findIndex(([color]) => color === now);
    swatches.forEach((swatch, index) =>
      swatch.setAttribute("aria-checked", String(index === at)),
    );
    tabStop(swatches, swatches[Math.max(0, at)]);
  });
  node.append(group, other);
  return node;
}

/** the four grades, then everything lower or without one */
const gradeHues = (): Hue[] => [1, 2, 3, 4, undefined].map(rankHue);

function setGradeHues(hues: Hue[]) {
  const other = hues[4];
  const shipped = hues.every((hue, i) => hue === (RANK_HUES[i] ?? "gray"));
  // an own list ends with the colour for every lower grade
  setPref(
    "rank.colors",
    shipped ? "" : hues.map((hue) => SAVED_COLORS[hue]).join(", "),
  );
  setPref("rank.defaultColor", other === "gray" ? "" : SAVED_COLORS[other]);
}

function grades({ win, doc, el, watch }: Form) {
  const node = el("span", "zest-set-buttons zest-set-wide");
  const labels = gradeHues().map((hue, index) => {
    const text =
      index < 4
        ? getString("rank-value-zone-short", { args: { zone: index + 1 } })
        : getString("set-rank-other");
    const label = badgeButton(doc, text, hue);
    label.setAttribute("aria-haspopup", "menu");
    label.addEventListener(
      "click",
      guard("choose grade colour", () => {
        const hues = gradeHues();
        openPopup(
          win,
          hueLines(hues[index], (chosen) =>
            setGradeHues(hues.with(index, chosen)),
          ),
          { anchor: label },
        );
      }),
    );
    return label;
  });
  watch(RANK_PREFS, () => {
    gradeHues().forEach((hue, index) => {
      const label = labels[index];
      setHue(label, hue);
      label.title = getString("set-rank-color", {
        args: { grade: label.textContent, color: getString(HUE_NAMES[hue]) },
      });
    });
  });
  node.append(...labels);
  return node;
}

/** What was chosen in older releases still counts, until this is pressed. */
function reset({ win, button, watch }: Form) {
  const node = button(
    getString("set-colors-reset-button"),
    "reset colours",
    () => {
      const before = COLOR_PREFS.map(
        (pref) => [pref, String(getPref(pref) ?? "")] as const,
      );
      setAccent(ACCENT_FALLBACK);
      for (const pref of [...OWN_HUES, ...RANK_PREFS]) setPref(pref, "");
      say(
        "colors",
        {
          kind: "done",
          text: getString("set-colors-reset-done"),
          timeout: 12_000,
          action: undoAction("colors", {
            undo: async () => {
              for (const [pref, value] of before) setPref(pref, value);
            },
          }),
        },
        win,
      );
    },
  );
  watch(COLOR_PREFS as readonly PrefName[], () => {
    node.disabled =
      accentColor().toLowerCase() === ACCENT_FALLBACK &&
      !OWN_HUES.some((pref) => chosenHue(pref)) &&
      rankHues() === RANK_HUES &&
      rankHue(undefined) === "gray";
  });
  return node;
}

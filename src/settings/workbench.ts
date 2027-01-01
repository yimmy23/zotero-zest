import {
  ANNOTATION_COLORS,
  nameColors,
  ownColorName,
} from "../annots/colorNames";
import { DAILY_GOALS, WEEKLY_GOALS } from "../reading/statistics";
import { HUE_NAMES } from "../ui/hueNames";
import { hueOf, setHue } from "../ui/hues";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import type { Form } from "./form";

/** What the workbench counts, and what the colours of the notes stand for. */
export function workbenchRows(form: Form): HTMLElement[] {
  const { el, row, amount } = form;
  const goals = el("span", "zest-set-side");
  goals.append(
    amount(
      getString("set-goal-daily"),
      "stats.dailyGoalMinutes",
      DAILY_GOALS,
      (value) => getString("stats-goal-daily", { args: { value } }),
    ),
    amount(
      getString("set-goal-weekly"),
      "stats.weeklyGoalDays",
      WEEKLY_GOALS,
      (value) => getString("stats-goal-weekly", { args: { value } }),
    ),
  );
  return [
    row({
      pref: "tracker.enable",
      name: getString("set-tracker"),
      about: getString("set-tracker-about"),
      main: amount(
        getString("set-tracker-pause"),
        "tracker.idleSeconds",
        [60, 120, 300, 600],
        (seconds) =>
          seconds % 60
            ? getString("set-tracker-pause-seconds", { args: { seconds } })
            : getString("set-tracker-pause-minutes", {
                args: { minutes: seconds / 60 },
              }),
        "tracker.enable",
      ),
    }),
    row({
      name: getString("set-goal"),
      about: getString("set-goal-about"),
      main: goals,
    }),
    row({
      name: getString("set-color-names"),
      about: getString("set-color-names-about"),
      details: [colorNames(form)],
      open: true,
    }),
  ];
}

/** Zotero's eight highlight colours, each with room for what it means. */
function colorNames({ el, watch }: Form) {
  const node = el("div", "zest-set-colors");
  for (const color of ANNOTATION_COLORS) {
    const hue = hueOf(color)!;
    const line = el("label", "zest-set-entry");
    const dot = el("span", "zest-dot");
    setHue(dot, hue);
    const name = el("input", "zest-field");
    name.placeholder = getString(HUE_NAMES[hue]);
    name.setAttribute(
      "aria-label",
      getString("set-color-name", { args: { color: name.placeholder } }),
    );
    name.addEventListener(
      "change",
      guard("name colour", () => nameColors([color], name.value)),
    );
    watch(["matrix.colorNames"], () => {
      name.value = ownColorName(color);
    });
    line.append(dot, name);
    node.append(line);
  }
  return node;
}

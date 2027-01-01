import { getString } from "../utils/locale";

/** Reading time, written the same way on every Zest surface. */

const written = new Map<string, string>();

type Unit = "stats-seconds" | "stats-minutes" | "stats-hours";

function amount(unit: Unit | `${Unit}-short`, value: number): string {
  const key = `${unit} ${value}`;
  let text = written.get(key);
  // a column asks for the same few hundred values on every frame
  if (text === undefined)
    written.set(key, (text = getString(unit, { args: { value } })));
  return text;
}

/** Rounded to one unit: "48 min", "1.5 h"; "" when there is none. */
export const durationText = (seconds: number) => rounded(seconds, "");

/** The same for a narrow column: "48m", "1.5h". */
export const shortDuration = (seconds: number) => rounded(seconds, "-short");

function rounded(seconds: number, form: "" | "-short"): string {
  if (!(seconds > 0)) return "";
  if (seconds < 60)
    return amount(`stats-seconds${form}`, Math.max(1, Math.round(seconds)));
  if (seconds < 3600)
    return amount(`stats-minutes${form}`, Math.round(seconds / 60));
  const hours = seconds / 3600;
  return amount(
    `stats-hours${form}`,
    hours < 10 ? Number(hours.toFixed(1)) : Math.round(hours),
  );
}

/** Nothing rounded away: "1 h 12 min 5 s". */
export function exactDuration(seconds: number): string {
  const whole = Math.floor(Math.max(0, seconds));
  const [hours, minutes, rest] = [
    Math.floor(whole / 3600),
    Math.floor((whole % 3600) / 60),
    whole % 60,
  ];
  return (
    [
      hours && amount("stats-hours", hours),
      minutes && amount("stats-minutes", minutes),
      rest && amount("stats-seconds", rest),
    ]
      .filter(Boolean)
      .join(" ") || amount("stats-seconds", 0)
  );
}

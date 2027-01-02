import { Translator } from "../kit/translate";
import type { Job } from "../kit/translate";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";

/** The translator of this plugin (kit/translate), and what its state is called. */
export const translator = new Translator({
  setTimeout,
  clearTimeout,
  choice: () => getPref("translate.service"),
  // Many who read Chinese run Zotero in English.
  others: ["zh-CN"],
  log: (message, error) => ztoolkit.log(message, error),
});

/** Microsoft has no name of its own in there. */
export const serviceName = (name: string) =>
  name || getString("translate-microsoft");

/** Chinese words have no space around a name that is Chinese as well. */
const tidy = (text: string) =>
  text.replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, "");

/** "Chinese", as Zotero's own language calls it. */
export function languageName(language: string): string {
  try {
    const names = new Intl.DisplayNames([Zotero.locale], { type: "language" });
    return names.of(language.split("-")[0]) ?? language;
  } catch {
    return language;
  }
}

/** What is going on, with the seconds: a wait that moves isn't stuck. */
export function progressText(job: Job): string {
  const args = {
    source: serviceName(job.service),
    seconds: job.slow ? job.still : job.seconds,
    count: job.partial.length,
  };
  const words = getString(
    job.state === "receiving"
      ? job.slow
        ? "translate-stalled"
        : "translate-receiving"
      : job.slow
        ? "translate-slow"
        : job.state === "thinking"
          ? "translate-thinking"
          : "translate-waiting",
    { args },
  );
  const now = tidy(words);
  return job.swapped ? `${swappedText(job)} ${now}` : now;
}

const swappedText = ({ service }: Job) =>
  tidy(
    getString("translate-swapped", { args: { source: serviceName(service) } }),
  );

/** How it ended, if that needs saying. */
export function endingText(job: Job): string {
  if (job.state === "done" && job.swapped && job.shown) return swappedText(job);
  if (job.state === "same") return getString("translate-same");
  if (job.state === "stopped") return getString("translate-stopped");
  if (job.state === "busy")
    return getString("info-abstract-translation-throttled");
  return job.state === "failed"
    ? getString("info-abstract-translation-error")
    : "";
}

/** Before the plugin goes away: what was translated is written down. */
export const stopAbstractTranslations = () => translator.close();

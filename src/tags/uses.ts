import type { Hue } from "../ui/hues";

/** What a paper will be used for: ordinary Zotero tags that Zest writes. */
export const USES = [
  "background",
  "method",
  "comparison",
  "counterpoint",
  "unused",
] as const;
export type PaperUse = (typeof USES)[number];

/** Both spellings are recognised; new tags follow the interface language. */
const USE_TAGS: Record<PaperUse, { zh: string; en: string }> = {
  background: { zh: "用途/背景", en: "Use/Background" },
  method: { zh: "用途/方法", en: "Use/Method" },
  comparison: { zh: "用途/对比", en: "Use/Comparison" },
  counterpoint: { zh: "用途/反驳", en: "Use/Counterpoint" },
  unused: { zh: "用途/不用", en: "Use/Not used" },
};
const USE_BY_TAG = new Map<string, PaperUse>(
  USES.flatMap((use) => [
    [USE_TAGS[use].zh, use] as const,
    [USE_TAGS[use].en, use] as const,
  ]),
);

/** No other label is drawn in these, so each says one thing in its column. */
export const USE_HUES: Record<PaperUse, Hue> = {
  background: "teal",
  method: "blue",
  comparison: "violet",
  counterpoint: "red",
  unused: "gray",
};

export function useTag(use: PaperUse): string {
  return USE_TAGS[use][/^zh/i.test(String(Zotero.locale)) ? "zh" : "en"];
}

export const useOfTag = (tag: string) => USE_BY_TAG.get(tag);

/** Every spelling of the use a tag stands for; the tag itself otherwise. */
export function sameUse(tag: string): string[] {
  const use = useOfTag(tag);
  return use ? Object.values(USE_TAGS[use]) : [tag];
}

/** The branch the five hang on: neutral, since they differ below it. */
export const isUseBranch = (name: string) => name === "用途" || name === "Use";

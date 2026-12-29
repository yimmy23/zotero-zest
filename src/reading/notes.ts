import { REMARK_KEYS, remarkOf } from "../columns/remark";
import { getExtraLine, setExtraLine, setExtraLines } from "../utils/extra";

/**
 * What the reader keeps of a paper: the question it is read for, two sentences
 * (core finding, research value) and what it will be used for.
 *
 * The finding is the existing Remark line. Question and value are Extra lines
 * of their own, and the use is an ordinary Zotero tag, so all four sync, show
 * up in Zotero's own search and outlive this plugin.
 */

export const QUESTION_KEYS = ["Research_Question", "研究问题"];
export const VALUE_KEYS = ["Research_Value", "研究价值"];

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

export function useTag(use: PaperUse): string {
  return USE_TAGS[use][/^zh/i.test(String(Zotero.locale)) ? "zh" : "en"];
}

export function useOf(item: Zotero.Item): PaperUse | undefined {
  try {
    for (const { tag } of item.getTags()) {
      const use = USE_BY_TAG.get(tag);
      if (use) return use;
    }
  } catch {
    // tags not loaded
  }
  return undefined;
}

export const questionOf = (item: Zotero.Item) =>
  getExtraLine(item, QUESTION_KEYS)?.value || "";
export const valueOfPaper = (item: Zotero.Item) =>
  getExtraLine(item, VALUE_KEYS)?.value || "";

/** One owned Extra line each: a typed line break must not start a new field. */
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ").trim();

export async function setQuestion(item: Zotero.Item, text: string) {
  await setExtraLine(item, QUESTION_KEYS, oneLine(text) || null);
}

export interface ReadingNotes {
  finding: string;
  value: string;
  use?: PaperUse;
}

export function notesOf(item: Zotero.Item): ReadingNotes {
  return {
    finding: remarkOf(item),
    value: valueOfPaper(item),
    use: useOf(item),
  };
}

/** Save all three together, as one item save. */
export async function saveNotes(item: Zotero.Item, notes: ReadingNotes) {
  const before = item.getTags();
  const retag = notes.use !== useOf(item);
  if (retag) {
    for (const { tag } of before) if (USE_BY_TAG.has(tag)) item.removeTag(tag);
    if (notes.use) item.addTag(useTag(notes.use));
  }
  try {
    const saved = await setExtraLines(item, [
      [REMARK_KEYS, oneLine(notes.finding) || null],
      [VALUE_KEYS, oneLine(notes.value) || null],
    ]);
    if (!saved && retag) await item.saveTx({ skipSelect: true } as any);
  } catch (e) {
    if (retag) item.setTags(before as any);
    throw e;
  }
}

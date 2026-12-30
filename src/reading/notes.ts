import { REMARK_KEYS, remarkOf } from "../columns/remark";
import { useOfTag, useTag, type PaperUse } from "../tags/uses";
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

export function useOf(item: Zotero.Item): PaperUse | undefined {
  try {
    for (const { tag } of item.getTags()) {
      const use = useOfTag(tag);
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
    for (const { tag } of before) if (useOfTag(tag)) item.removeTag(tag);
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

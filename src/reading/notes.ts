import { remarkOf } from "../columns/remark";
import { useOfTag, useTag, type PaperUse } from "../tags/uses";
import { getExtraLine, inTurn, setExtraLine } from "../utils/extra";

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

export const setQuestion = (item: Zotero.Item, text: string) =>
  setExtraLine(item, QUESTION_KEYS, oneLine(text) || null);
export const setValue = (item: Zotero.Item, text: string) =>
  setExtraLine(item, VALUE_KEYS, oneLine(text) || null);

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

/** The use is one tag of ours; any other tag of the paper is left alone. */
export const setUse = (item: Zotero.Item, use: PaperUse | undefined) =>
  inTurn(item, async () => {
    if (use === useOf(item)) return;
    const before = item.getTags();
    for (const { tag } of before) if (useOfTag(tag)) item.removeTag(tag);
    if (use) item.addTag(useTag(use));
    try {
      await item.saveTx({ skipSelect: true } as any);
    } catch (e) {
      item.setTags(before as any);
      throw e;
    }
  });

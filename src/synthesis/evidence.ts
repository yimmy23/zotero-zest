import type { FluentMessageId } from "../../typings/i10n";
import type { MatrixRow } from "../annots/matrixModel";
import { collectMatrix } from "../annots/matrixSource";
import { getString } from "../utils/locale";
import { libraryAt } from "../views/places";
import type { Loose, Question, Side } from "./model";

/** Why an annotation can't be shown. None of them means that it is forgotten. */
export type Absence =
  | "trash"
  | "deleted"
  /** its group isn't on this computer */
  | "no-library"
  /** Zotero has not loaded its library yet */
  | "unread";

const ABSENCE = {
  trash: "synthesis-gone-trash",
  deleted: "synthesis-gone-deleted",
  "no-library": "synthesis-gone-no-library",
  unread: undefined,
} as const satisfies Record<Absence, FluentMessageId | undefined>;

/** In the reader's words; nothing while it is only to be awaited. */
export const absenceText = (why: Absence) => {
  const id = ABSENCE[why];
  return id ? getString(id) : "";
};

/** What was put aside, with the annotation as it is now, or why there is none. */
export type Entry<T extends Loose = Loose> = { one: T } & (
  { row: MatrixRow; why?: undefined } | { row?: undefined; why: Absence }
);

export function look<T extends Loose>(one: T): Entry<T> {
  const libraryID = libraryAt(one.ref);
  if (!libraryID) return { one, why: "no-library" };
  try {
    const item = Zotero.Items.getByLibraryAndKey(
      libraryID,
      one.ref.split("/")[1],
    ) as any;
    if (!item) return { one, why: "deleted" };
    if (item.isInTrash()) return { one, why: "trash" };
    const [row] = collectMatrix([item]);
    if (row) return { one, row };
  } catch {
    // as long as it is so, Zotero throws
  }
  return { one, why: "unread" };
}

/**
 * One side of a question, paper by paper: the earliest first, and in the order
 * they were put there within a year. What can't be shown is last.
 */
export function papersOf({ evidence }: Question, side: Side) {
  const year = ([{ row }]: Entry[]) =>
    row ? Number(row.itemYear) || 9999 : 10_000;
  return byPaper(evidence.filter((one) => one.side === side)).sort(
    (a, b) => year(a) - year(b),
  );
}

/** What is from the same paper stands together, in the order it was put there. */
export function byPaper<T extends Loose>(list: readonly T[]): Entry<T>[][] {
  const papers = new Map<string, Entry<T>[]>();
  for (const one of list) {
    const entry = look(one);
    const id = entry.row?.itemIdentity ?? one.ref;
    const paper = papers.get(id);
    if (paper) paper.push(entry);
    else papers.set(id, [entry]);
  }
  return [...papers.values()];
}

/**
 * Nothing of a group can be read before Zotero has loaded it. Answers with a
 * function that waits for a library once, and then tells.
 */
export function libraryWaiter(loaded: () => void) {
  const awaited = new Set<number>();
  return async (libraryID: number | undefined) => {
    if (!libraryID || awaited.has(libraryID)) return;
    awaited.add(libraryID);
    try {
      await (Zotero.Libraries.get(libraryID) as any).waitForDataLoad("item");
      loaded();
    } catch (e) {
      ztoolkit.log("[synthesis] library not loaded", e);
    }
  };
}

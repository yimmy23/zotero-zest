import type { MatrixRow } from "../annots/matrixModel";
import { collectMatrix } from "../annots/matrixSource";
import { libraryAt } from "../views/places";
import type { Evidence, Loose, Question, Side } from "./model";

/** Why an annotation can't be shown. None of them means that it is forgotten. */
export type Absence =
  | "trash"
  | "deleted"
  /** its group isn't on this computer */
  | "no-library"
  /** Zotero has not loaded its library yet */
  | "unread";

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
  const papers = new Map<string, Entry<Evidence>[]>();
  for (const one of evidence) {
    if (one.side !== side) continue;
    const entry = look(one);
    const id = entry.row?.itemIdentity ?? one.ref;
    const paper = papers.get(id);
    if (paper) paper.push(entry);
    else papers.set(id, [entry]);
  }
  const year = ([{ row }]: Entry[]) =>
    row ? Number(row.itemYear) || 9999 : 10_000;
  return [...papers.values()].sort((a, b) => year(a) - year(b));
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

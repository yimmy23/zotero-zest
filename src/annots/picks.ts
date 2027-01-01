import { collectMatrix } from "./matrixSource";
import type { MatrixRow } from "./matrixModel";

/**
 * 已选: annotations put aside for 证据综合, from the item pane, a reader's
 * side pane or the page itself. One list per main window; it goes with it.
 */

export interface Picks {
  /** in the order they were picked */
  readonly ids: readonly string[];
  has(id: string): boolean;
  /** answers whether it is picked now */
  toggle(id: string): boolean;
  /** replace the whole list */
  set(ids: Iterable<string>): void;
}

const lists = new WeakMap<Window, Picks>();
const listeners = new Set<() => void>();

/** An annotation key is unique within one library only. */
export const pickID = (libraryID: number, annotationKey: string) =>
  `${libraryID}/${annotationKey}`;

export const pickIDOf = ({ annotation, key }: MatrixRow) =>
  pickID(annotation.libraryID, key);

export function picksOf(main: Window): Picks {
  let picks = lists.get(main);
  if (!picks) lists.set(main, (picks = createPicks()));
  return picks;
}

/** Told after any window's list has changed. */
export function onPicksChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function createPicks(): Picks {
  let picked = new Set<string>();
  const changed = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (e) {
        ztoolkit.log("[picks] listener failed", e);
      }
    }
  };
  return {
    get ids() {
      return [...picked];
    },
    has: (id) => picked.has(id),
    toggle(id) {
      const now = !picked.delete(id);
      if (now) picked.add(id);
      changed();
      return now;
    },
    set(ids) {
      const next = new Set(ids);
      if ([...next].join() === [...picked].join()) return;
      picked = next;
      changed();
    },
  };
}

/**
 * The annotations behind the list, paper by paper as every export is, and the
 * IDs of those that are no longer in the library.
 */
export function readPicks(ids: Iterable<string>): {
  rows: MatrixRow[];
  gone: string[];
} {
  const papers = new Map<string, MatrixRow[]>();
  const gone: string[] = [];
  for (const id of ids) {
    const [libraryID, key] = id.split("/");
    let item: Zotero.Item | false = false;
    let unread = false;
    try {
      item = Zotero.Items.getByLibraryAndKey(Number(libraryID), key) as
        Zotero.Item | false;
    } catch {
      // a group that Zotero has not loaded yet: not gone, only not there now
      unread = true;
    }
    const [row] = item ? collectMatrix([item], () => (unread = true)) : [];
    if (row) {
      const paper = papers.get(row.itemIdentity);
      if (paper) paper.push(row);
      else papers.set(row.itemIdentity, [row]);
    } else if (!unread) gone.push(id);
  }
  return { rows: [...papers.values()].flat(), gone };
}

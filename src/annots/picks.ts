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
  remove(ids: Iterable<string>): void;
  clear(): void;
}

const lists = new WeakMap<Window, Picks>();
const listeners = new Set<() => void>();

/** An annotation key is unique within one library only. */
export const pickID = (libraryID: number, annotationKey: string) =>
  `${libraryID}/${annotationKey}`;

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
  const picked = new Set<string>();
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
    remove(ids) {
      let some = false;
      for (const id of ids) some = picked.delete(id) || some;
      if (some) changed();
    },
    clear() {
      if (!picked.size) return;
      picked.clear();
      changed();
    },
  };
}

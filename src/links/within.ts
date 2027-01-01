import { clearInterval, setInterval } from "../utils/timers";
import {
  citedWithin,
  coverage,
  onRefsChange,
  refsCounts,
  refsNow,
} from "./refs";

/**
 * 库内被引: how many papers of its own library cite a paper, by the lists that
 * Refs has read. The list of Zotero asks for one row after the other and can't
 * wait, so what is known is kept here and the rest is asked for together.
 */
export interface Within {
  /** papers that cite it; null where no paper of that library was read */
  count: number | null;
  /** papers of that library whose references are known */
  read: number;
}

/** Refs can come, go or be replaced while Zotero runs. */
const LOOK = 2_000;
/** papers asked about at a time */
const PORTION = 500;

const known = new Map<number, Within>();
const wanted = new Set<number>();
let changed: ((itemIDs: number[]) => void) | undefined;
let timer: number | undefined;
let refs: unknown;
let deaf: (() => void) | undefined;
let busy = false;

/** What is known about it so far; asks for it where nothing is. */
export function withinOf(item: Zotero.Item): Within | undefined {
  const answer = known.get(item.id);
  if (!answer && changed) ask([item.id]);
  return answer;
}

function ask(itemIDs: Iterable<number>) {
  for (const id of itemIDs) wanted.add(id);
  if (!busy && wanted.size) void answer();
}

async function answer() {
  busy = true;
  // the whole list asks in one go
  await Zotero.Promise.delay(20);
  while (changed && wanted.size) {
    const some = [...wanted].slice(0, PORTION);
    for (const id of some) wanted.delete(id);
    const asked = refs;
    const counts = await citedWithin(some);
    const reads = new Map<number, number>();
    for (const id of some) {
      const libraryID = libraryOf(id);
      if (libraryID && counts && !reads.has(libraryID))
        reads.set(libraryID, (await coverage(libraryID))?.read ?? 0);
    }
    if (!changed || asked !== refs) continue;
    const news = some.filter((id, at) => {
      const next = {
        count: counts?.[at] ?? null,
        read: reads.get(libraryOf(id)!) ?? 0,
      };
      const before = known.get(id);
      known.set(id, next);
      return before?.count !== next.count && (before || next.count !== null);
    });
    if (news.length) changed(news);
  }
  busy = false;
}

function libraryOf(id: number): number | undefined {
  const item = Zotero.Items.get(id) as Zotero.Item | false;
  return item ? item.libraryID : undefined;
}

/** Papers were read, added, edited or removed: any count can be another. */
export function countAgain() {
  if (changed) ask(known.keys());
}

function look(appeared: (there: boolean) => void) {
  const now = refsNow();
  if (now === refs) return;
  deaf?.();
  refs = now;
  known.clear();
  wanted.clear();
  deaf = onRefsChange(countAgain);
  appeared(refsCounts());
}

/**
 * `appeared` hears whether Refs can count, now and whenever that changes;
 * `repaint` which papers have another count.
 */
export function startWithin(
  appeared: (there: boolean) => void,
  repaint: (itemIDs: number[]) => void,
) {
  stopWithin();
  changed = repaint;
  look(appeared);
  timer = setInterval(() => look(appeared), LOOK);
}

export function stopWithin() {
  clearInterval(timer);
  timer = undefined;
  changed = undefined;
  deaf?.();
  deaf = undefined;
  refs = undefined;
  known.clear();
  wanted.clear();
}

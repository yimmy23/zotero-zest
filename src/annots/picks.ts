import {
  addLoose,
  dropLoose,
  holds,
  questionsOf,
  setLoose,
  type Loose,
  type Question,
} from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import { getString } from "../utils/locale";
import { libraryAt, libraryPlace } from "../views/places";
import { authorYear } from "../workbench/cells";
import { collectMatrix } from "./matrixSource";
import type { MatrixRow } from "./matrixModel";

/**
 * 已选: annotations put aside for 证据综合, from the item pane, a reader's
 * side pane or the page itself. They are what the synthesis that a main window
 * looks at has without a question, and are kept with it.
 */

export interface Picks {
  /** in the order they were picked */
  readonly ids: readonly string[];
  /** also when a question has it */
  has(id: string): boolean;
  /** the questions that have it */
  where(id: string): readonly Question[];
  /** answers whether it is picked now; one that a question has stays there */
  toggle(id: string): boolean;
  /** replace the whole list */
  set(ids: Iterable<string>): void;
  /** empty the list; what it answers brings all of them back */
  clear(): () => void;
}

/** An annotation key is unique within one library only. */
export const pickID = (libraryID: number, annotationKey: string) =>
  `${libraryID}/${annotationKey}`;

export const pickIDOf = ({ annotation, key }: MatrixRow) =>
  pickID(annotation.libraryID, key);

/** What is saved names the group: its library has another number elsewhere. */
function refOf(id: string): string {
  const [library, key] = id.split("/");
  const place = libraryPlace(Number(library));
  return place ? `${place}/${key}` : id;
}

/** One from a group that isn't here keeps the name it has in the file. */
function idOf({ ref }: Loose): string {
  const libraryID = libraryAt(ref);
  return libraryID ? pickID(libraryID, ref.split("/")[1]) : ref;
}

/** The start of a passage is enough to know it again. */
const WAS = 200;

function looseOf(id: string): Loose {
  const [row] = readPicks([id]).rows;
  if (!row) return { ref: refOf(id), was: "" };
  const { page, text, comment, itemID, itemTitle } = row;
  const source = [
    authorYear(Zotero.Items.get(itemID) as Zotero.Item) || itemTitle,
    page && getString("synthesis-page", { args: { page } }),
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    ref: refOf(id),
    was: `${source}: ${(text || comment).slice(0, WAS)}`,
  };
}

export function picksOf(main: Window): Picks {
  const now = () => syntheses.of(main);
  const change = (edit: Parameters<typeof syntheses.change>[1]) =>
    syntheses.change(now().id, edit);
  return {
    get ids() {
      return now().loose.map(idOf);
    },
    has: (id) => holds(now(), refOf(id)),
    where: (id) => questionsOf(now(), refOf(id)),
    toggle(id) {
      const ref = refOf(id);
      if (holds(now(), ref)) change((one) => dropLoose(one, ref));
      else change((one) => addLoose(one, looseOf(id)));
      return holds(now(), ref);
    },
    set(ids) {
      const known = new Map(now().loose.map((one) => [one.ref, one]));
      const next = [...ids].map((id) => known.get(refOf(id)) ?? looseOf(id));
      change((one) => setLoose(one, next));
    },
    clear() {
      const { id, loose } = now();
      change((one) => setLoose(one, []));
      return () =>
        syntheses.change(id, (one) => setLoose(one, [...loose, ...one.loose]));
    },
  };
}

/** Told after any window's list has changed. */
export const onPicksChange = (listener: () => void): (() => void) =>
  syntheses.onChange((change) => {
    if (change === "data") listener();
  });

/**
 * The annotations behind the list, paper by paper as every export is, and the
 * IDs of those that are no longer in the library, for now or for good.
 * `unread`: the libraries that Zotero has not loaded yet.
 */
export function readPicks(ids: Iterable<string>): {
  rows: MatrixRow[];
  gone: string[];
  unread: Set<number>;
} {
  const papers = new Map<string, MatrixRow[]>();
  const gone: string[] = [];
  const unread = new Set<number>();
  for (const id of ids) {
    const [library, key] = id.split("/");
    const libraryID = Number(library);
    let unknown = false;
    const wait = () => {
      unknown = true;
      unread.add(libraryID);
    };
    let item: Zotero.Item | false = false;
    try {
      // a group that isn't on this computer has a name there, not a number
      if (libraryID)
        item = Zotero.Items.getByLibraryAndKey(libraryID, key) as
          Zotero.Item | false;
    } catch {
      wait();
    }
    const [row] = item ? collectMatrix([item], wait) : [];
    if (row) {
      const paper = papers.get(row.itemIdentity);
      if (paper) paper.push(row);
      else papers.set(row.itemIdentity, [row]);
    } else if (!unknown) gone.push(id);
  }
  return { rows: [...papers.values()].flat(), gone, unread };
}

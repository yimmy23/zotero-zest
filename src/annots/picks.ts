import {
  addLoose,
  dropLoose,
  holds,
  questionsOf,
  setLoose,
  type Loose,
  type Question,
  type Side,
} from "../synthesis/model";
import { look } from "../synthesis/evidence";
import { syntheses } from "../synthesis/store";
import { getString } from "../utils/locale";
import { libraryAt, libraryPlace } from "../views/places";
import { authorYear } from "../workbench/cells";
import type { MatrixRow } from "./matrixModel";

/**
 * 未归类: annotations put aside for 证据综合, from the item pane, a reader's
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
  /** where that is, in words; "" when it is nowhere */
  filed(id: string): string;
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
export function idOf({ ref }: Loose): string {
  const libraryID = libraryAt(ref);
  return libraryID ? pickID(libraryID, ref.split("/")[1]) : ref;
}

/** The start of a passage is enough to know it again. */
const WAS = 200;

/** An annotation as it is put aside or given to a question. */
export function looseOf(id: string): Loose {
  const ref = refOf(id);
  const { row } = look({ ref, was: "" });
  if (!row) return { ref, was: "" };
  const { page, text, comment, itemID, itemTitle } = row;
  const source = [
    authorYear(Zotero.Items.get(itemID) as Zotero.Item) || itemTitle,
    page && getString("synthesis-page", { args: { page } }),
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    ref,
    was: `${source}: ${(text || comment).slice(0, WAS)}`,
  };
}

/** "已归入“……” · 支持" */
export const filedText = ({ text }: Question, side: Side) =>
  getString("synthesis-filed", {
    args: {
      question: text.length > SHORT ? `${text.slice(0, SHORT)}…` : text,
      side: getString(`synthesis-side-${side}`),
    },
  });
const SHORT = 40;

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
    filed(id) {
      const ref = refOf(id);
      const [question] = questionsOf(now(), ref);
      const one = question?.evidence.find((each) => each.ref === ref);
      return one ? filedText(question, one.side) : "";
    },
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

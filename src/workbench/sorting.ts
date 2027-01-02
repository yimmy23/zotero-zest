import { annotationCopyText } from "../annots/actions";
import type { MatrixRow } from "../annots/matrixModel";
import { filedText, idOf } from "../annots/picks";
import { newId } from "../core/config";
import { aiEnabled } from "../ai/service";
import {
  addQuestion,
  hintOf,
  ignore,
  moveEvidence,
  place,
  putBack,
  removeQuestion,
  write,
  type Loose,
  type Question,
  type Side,
  type Synthesis,
} from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import type { MenuLines } from "../ui/popup";
import { getString } from "../utils/locale";

/** by the key that gives a passage to it */
export const SIDE_KEYS = { "1": "for", "2": "against", "3": "limits" } as const;

/** The key that takes evidence away, as a menu writes it. */
export const removalKey = () => (Zotero.isMac ? "⌫" : "Delete");

/** in a menu; the page has the whole question */
const SHORT = 60;
export const shortQuestion = ({ text }: Question) =>
  text.length > SHORT ? `${text.slice(0, SHORT)}…` : text;

/** The sides, each with its key where a key does the same. */
export const sideLines = (
  run: (side: Side) => unknown,
  label: (side: Side) => string = (side) => getString(`synthesis-side-${side}`),
  keys = false,
): MenuLines =>
  Object.entries(SIDE_KEYS).map(([key, side]) => ({
    label: label(side),
    key: keys ? key : undefined,
    run: () => run(side),
  }));

/** Questions, and beside each of them its sides. */
export const questionLines = (
  questions: readonly Question[],
  run: (question: Question, side: Side) => unknown,
): MenuLines =>
  questions.map((question) => ({
    label: shortQuestion(question),
    menu: sideLines((side) => run(question, side)),
  }));

/** What can be done with an annotation wherever it stands. */
export interface PassageDeeds {
  open(row: MatrixRow): unknown;
  reveal(row: MatrixRow): unknown;
  copy(row: MatrixRow): unknown;
}
export const passageLines = (
  row: MatrixRow | undefined,
  { open, reveal, copy }: PassageDeeds,
): MenuLines => [
  {
    label: getString("matrix-open"),
    key: "Enter",
    disabled: !row,
    run: () => row && open(row),
  },
  {
    label: getString("menu-reveal", "label"),
    key: "L",
    disabled: !row,
    run: () => row && reveal(row),
  },
  {
    label: getString("anno-copy"),
    disabled: !row || !annotationCopyText(row),
    run: () => row && copy(row),
  },
  "separator",
];

/** What is typed for it is a question from its first letter on. */
export function newQuestion() {
  const id = newId("q");
  return {
    id,
    save: (one: Synthesis, text: string) =>
      !text.trim()
        ? removeQuestion(one, id)
        : one.questions.some((question) => question.id === id)
          ? write(one, id, { text })
          : addQuestion(one, id, text),
  };
}

/** What is suggested for it, for a reader who has the AI on. */
export const shownHint = (synthesis: Synthesis, one: Loose) =>
  aiEnabled() ? hintOf(synthesis, one) : undefined;

/** Where an annotation stands. */
export interface Placed {
  question: Question;
  side: Side;
  ref: string;
}

/**
 * Giving annotations to the questions of the synthesis that a main window
 * looks at. `aimed` outlives the page: the question they go to.
 */
export function createSorting(main: Window, aimed: { target?: string }) {
  const now = () => syntheses.of(main);
  const change = (edit: (one: Synthesis) => Synthesis, step?: symbol) =>
    syntheses.change(now().id, edit, step);
  /** the one the reader was at last, or the newest */
  const target = (): Question | undefined => {
    const { questions } = now();
    return questions.find(({ id }) => id === aimed.target) ?? questions.at(-1);
  };
  return {
    now,
    change,
    target,
    aim: (id: string | undefined) => void (aimed.target = id),
    /** On that side of a question, from wherever it is; answers what to say. */
    put(question: Question, one: Loose, side: Side) {
      change((all) => {
        const hint = shownHint(
          all,
          all.loose.find(({ ref }) => ref === one.ref) ?? one,
        );
        const by = hint?.question === question.id ? hint.by : undefined;
        return place(all, question.id, one, side, by);
      });
      return filedText(question, side);
    },
    /** Not where a model would put them; answers what to say. */
    ignore(...refs: string[]) {
      change((all) => ignore(all, new Set(refs)));
      return getString("synthesis-ai-ignored", {
        args: { count: refs.length },
      });
    },
    /** To another question, with the figure that the reader wrote. */
    move(from: Question, ref: string, to: Question, side: Side) {
      change((all) => moveEvidence(all, from.id, to.id, ref, side));
      return filedText(to, side);
    },
    /** Without this question; undefined when it is without any. */
    putBack({ id }: Question, ref: string): Question | undefined {
      change((all) => putBack(all, id, ref));
      return now().questions.find(({ evidence }) =>
        evidence.some((one) => one.ref === ref),
      );
    },
    /** What the questions have, by pick ID: in the target if it is there. */
    placed(): Map<string, Placed> {
      const found = new Map<string, Placed>();
      const first = target();
      const { questions } = now();
      for (const question of first ? [first, ...questions] : [])
        for (const one of question.evidence) {
          const id = idOf(one);
          if (!found.has(id))
            found.set(id, { question, side: one.side, ref: one.ref });
        }
      return found;
    },
  };
}
export type Sorting = ReturnType<typeof createSorting>;

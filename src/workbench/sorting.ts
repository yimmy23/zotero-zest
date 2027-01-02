import { filedText, idOf } from "../annots/picks";
import { newId } from "../core/config";
import {
  addQuestion,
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

/** by the key that gives a passage to it */
export const SIDE_KEYS = { "1": "for", "2": "against", "3": "limits" } as const;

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
    aim: (id: string) => void (aimed.target = id),
    /** On that side of a question, from wherever it is; answers what to say. */
    put(question: Question, one: Loose, side: Side) {
      change((all) => place(all, question.id, one, side));
      return filedText(question, side);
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

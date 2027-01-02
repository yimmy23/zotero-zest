/**
 * What a reader has written down in 证据综合, and every way to change it. Each
 * change is a pure function that hands back a new synthesis, or the same one
 * when there is nothing to change, so that undoing is keeping the old one.
 */

/** of the three columns of a question */
export type Side = "for" | "against" | "limits";
export const SIDES: readonly Side[] = ["for", "against", "limits"];

/** An annotation that was put aside, and no question has it yet. */
export interface Loose {
  /** "user/KEY" or "group-12345/KEY": the same on every computer */
  ref: string;
  /** where it was from and how it began, for when it has gone */
  was: string;
}

export interface Evidence extends Loose {
  side: Side;
  /** the reader's own; "" for none; without it, what the passage says */
  figure?: string;
}

export interface Question {
  id: string;
  text: string;
  conclusion: string;
  evidence: readonly Evidence[];
}

export interface Synthesis {
  id: string;
  name: string;
  questions: readonly Question[];
  loose: readonly Loose[];
}

export interface SynthesisFile {
  version: number;
  /** the one that was looked at last */
  last?: string;
  list: readonly Synthesis[];
}

const VERSION = 1;
export const emptyFile = (): SynthesisFile => ({ version: VERSION, list: [] });

/* ---- what it says ---- */

/** The questions that an annotation answers. */
export const questionsOf = ({ questions }: Synthesis, ref: string) =>
  questions.filter(({ evidence }) => has(evidence, ref));

/** In a question, or still without one. */
export const holds = (synthesis: Synthesis, ref: string) =>
  has(synthesis.loose, ref) || questionsOf(synthesis, ref).length > 0;

const has = (list: readonly Loose[], ref: string) =>
  list.some((one) => one.ref === ref);
const without = <T extends Loose>(list: readonly T[], ref: string) =>
  list.filter((one) => one.ref !== ref);

/* ---- changes ---- */

/** Those that no question has, each of them once. */
export function setLoose(
  synthesis: Synthesis,
  list: readonly Loose[],
): Synthesis {
  const { loose } = synthesis;
  const seen = new Set<string>();
  const next = list.filter(
    ({ ref }) =>
      !seen.has(ref) && seen.add(ref) && !questionsOf(synthesis, ref).length,
  );
  return next.length === loose.length &&
    next.every(({ ref }, i) => ref === loose[i].ref)
    ? synthesis
    : { ...synthesis, loose: next };
}

export const addLoose = (synthesis: Synthesis, one: Loose) =>
  setLoose(synthesis, [...synthesis.loose, one]);
export const dropLoose = (synthesis: Synthesis, ref: string) =>
  setLoose(synthesis, without(synthesis.loose, ref));

export const rename = (synthesis: Synthesis, name: string): Synthesis =>
  name === synthesis.name ? synthesis : { ...synthesis, name };

export const addQuestion = (
  synthesis: Synthesis,
  id: string,
  text: string,
): Synthesis => ({
  ...synthesis,
  questions: [
    ...synthesis.questions,
    { id, text, conclusion: "", evidence: [] },
  ],
});

function changeQuestion(
  synthesis: Synthesis,
  id: string,
  change: (question: Question) => Question,
): Synthesis {
  let changed = false;
  const questions = synthesis.questions.map((question) => {
    const next = question.id === id ? change(question) : question;
    changed ||= next !== question;
    return next;
  });
  return changed ? { ...synthesis, questions } : synthesis;
}

/** What is asked, or what the answer is. */
export const write = (
  synthesis: Synthesis,
  id: string,
  words: Partial<Pick<Question, "text" | "conclusion">>,
) =>
  changeQuestion(synthesis, id, (question) => {
    const next = { ...question, ...words };
    return next.text === question.text &&
      next.conclusion === question.conclusion
      ? question
      : next;
  });

/** Its evidence is without a question again. */
export function removeQuestion(synthesis: Synthesis, id: string): Synthesis {
  const gone = synthesis.questions.find((question) => question.id === id);
  if (!gone) return synthesis;
  return release(
    {
      ...synthesis,
      questions: synthesis.questions.filter((question) => question !== gone),
    },
    gone.evidence,
  );
}

/** Up (-1) or down (1). */
export function moveQuestion(
  synthesis: Synthesis,
  id: string,
  by: number,
): Synthesis {
  const questions = [...synthesis.questions];
  const from = questions.findIndex((question) => question.id === id);
  const to = from + by;
  if (from < 0 || !questions[to]) return synthesis;
  questions.splice(to, 0, ...questions.splice(from, 1));
  return { ...synthesis, questions };
}

/** Put an annotation on one side of a question, or on another one there. */
export function place(
  synthesis: Synthesis,
  id: string,
  one: Loose & { figure?: string },
  side: Side,
): Synthesis {
  const next = changeQuestion(synthesis, id, (question) => {
    const before = question.evidence.find(({ ref }) => ref === one.ref);
    return before?.side === side
      ? question
      : {
          ...question,
          evidence: [
            ...without(question.evidence, one.ref),
            { ...one, ...before, side },
          ],
        };
  });
  return next === synthesis ? synthesis : dropLoose(next, one.ref);
}

/** From one question to another. What the reader wrote goes along. */
export function moveEvidence(
  synthesis: Synthesis,
  from: string,
  to: string,
  ref: string,
  side: Side,
): Synthesis {
  const one = evidenceIn(synthesis, from, ref);
  if (!one || !synthesis.questions.some(({ id }) => id === to))
    return synthesis;
  const next = place(synthesis, to, one, side);
  return from === to ? next : takeOut(next, from, ref);
}

/** Back among those without a question, unless another one has it. */
export function putBack(
  synthesis: Synthesis,
  id: string,
  ref: string,
): Synthesis {
  const one = evidenceIn(synthesis, id, ref);
  return one ? release(takeOut(synthesis, id, ref), [one]) : synthesis;
}

/** `undefined`: what the passage says itself. */
export const setFigure = (
  synthesis: Synthesis,
  id: string,
  ref: string,
  figure: string | undefined,
) =>
  changeQuestion(synthesis, id, (question) => {
    const before = question.evidence.find((one) => one.ref === ref);
    if (!before || before.figure === figure) return question;
    const after = { ...before, figure };
    if (figure === undefined) delete after.figure;
    return {
      ...question,
      evidence: question.evidence.map((one) => (one === before ? after : one)),
    };
  });

const evidenceIn = ({ questions }: Synthesis, id: string, ref: string) =>
  questions
    .find((question) => question.id === id)
    ?.evidence.find((one) => one.ref === ref);

const takeOut = (synthesis: Synthesis, id: string, ref: string) =>
  changeQuestion(synthesis, id, (question) => ({
    ...question,
    evidence: without(question.evidence, ref),
  }));

const release = (synthesis: Synthesis, evidence: readonly Evidence[]) =>
  setLoose(synthesis, [
    ...synthesis.loose,
    ...evidence.map(({ ref, was }) => ({ ref, was })),
  ]);

/* ---- from the disk ---- */

const REF = /^(user|group-\d+)\/[A-Z0-9]+$/;

/**
 * What the file says, or "newer" when a later Zest wrote it. Every known field
 * is checked, and an unknown one stays as it is. `lost`: something had to be
 * left out. Throws when it isn't such a file at all.
 */
export function readFile(
  raw: any,
): { file: SynthesisFile; lost: boolean } | "newer" {
  if (raw?.version > VERSION) return "newer";
  if (raw?.version !== VERSION || !Array.isArray(raw.list))
    throw new Error("not a file of syntheses");
  let lost = false;
  const text = (value: unknown) => {
    if (typeof value === "string") return value;
    lost ||= value !== undefined;
    return "";
  };
  /** the objects of a list that `read` can make something of */
  const each = <T>(list: unknown, read: (one: any) => T | undefined): T[] => {
    lost ||= list !== undefined && !Array.isArray(list);
    return (Array.isArray(list) ? list : []).flatMap((one) => {
      const found = one && typeof one === "object" ? read(one) : undefined;
      lost ||= !found;
      return found ? [found] : [];
    });
  };
  /** two with the same name would change together */
  const named = <T extends { id: string }>(list: T[]) => {
    const seen = new Set<string>();
    return list.filter(({ id }) => {
      const fine = !!id && !seen.has(id);
      seen.add(id);
      lost ||= !fine;
      return fine;
    });
  };
  const loose = <T extends Loose>(one: any): T | undefined =>
    REF.test(one.ref) ? { ...one, was: text(one.was) } : undefined;
  const question = (one: any): Question => {
    const seen = new Set<string>();
    return {
      ...one,
      id: text(one.id),
      text: text(one.text),
      conclusion: text(one.conclusion),
      evidence: each(one.evidence, (raw) => {
        const found = loose<Evidence>(raw);
        if (!found || seen.has(found.ref) || !SIDES.includes(found.side))
          return undefined;
        seen.add(found.ref);
        if (found.figure !== undefined) found.figure = text(found.figure);
        return found;
      }),
    };
  };
  const list = named(
    each(raw.list, (one): Synthesis => {
      const questions = named(each(one.questions, question));
      const found = { ...one, questions, loose: [] };
      return {
        ...setLoose(found, each(one.loose, loose)),
        id: text(one.id),
        name: text(one.name),
      };
    }),
  );
  return { file: { ...raw, last: text(raw.last), list }, lost };
}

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
  /**
   * where a model would put it, until the reader decides; `null`: it found no
   * question for it
   */
  hint?: Hint | null;
  /** the questions that it was held against, so that none is asked twice */
  asked?: readonly string[];
}

/** A suggestion. It counts for nothing before the reader accepts it. */
export interface Hint {
  question: string;
  side: Side;
  /** the service, the model and the day: "OpenAI API · gpt-6.2-sol · 2027-01-02" */
  by: string;
}

/** What a model wrote: a conclusion where there is none, or what one lacks. */
export interface Draft {
  /** they read as one sentence, each with the annotations that it rests on */
  parts?: readonly { text: string; refs: readonly string[] }[];
  gaps?: readonly { text: string; ref: string }[];
  by: string;
}

export interface Evidence extends Loose {
  side: Side;
  /** the reader's own; "" for none; without it, what the passage says */
  figure?: string;
  /** whose suggestion it was, when the reader saw one for this question */
  by?: string;
}

export interface Question {
  id: string;
  text: string;
  conclusion: string;
  evidence: readonly Evidence[];
  draft?: Draft;
  /** who wrote something of the conclusion that the reader has taken */
  by?: readonly string[];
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

/** A suggestion for a question that has gone is none, and is back with it. */
export const hintOf = ({ questions }: Synthesis, { hint }: Loose) =>
  hint && questions.some(({ id }) => id === hint.question) ? hint : undefined;

/** What the reader still has to decide. */
export const hinted = (synthesis: Synthesis) =>
  synthesis.loose.filter((one) => hintOf(synthesis, one));

/**
 * Those that were not held against every question yet, and those that were
 * given to one that has gone: the model never said what else might suit them.
 */
export const unasked = (synthesis: Synthesis) =>
  synthesis.questions.length
    ? synthesis.loose.filter(
        (one) =>
          !hintOf(synthesis, one) &&
          (!!one.hint ||
            synthesis.questions.some(({ id }) => !one.asked?.includes(id))),
      )
    : [];

/** No question suits it, as far as the model has seen them all. */
export const fitsNone = (synthesis: Synthesis, one: Loose) =>
  one.hint === null &&
  synthesis.questions.every(({ id }) => one.asked?.includes(id));

/**
 * A draft is shown where there is no conclusion, and what one lacks where
 * there is; each part only as long as the question has what it rests on.
 */
export function draftOf({
  conclusion,
  evidence,
  draft,
}: Question): Draft | undefined {
  if (!draft) return undefined;
  const { parts = [], gaps = [], by } = draft;
  if (!conclusion.trim())
    return parts.length &&
      parts.every(({ refs }) => refs.every((ref) => has(evidence, ref)))
      ? { parts, by }
      : undefined;
  const left = gaps.filter(({ ref }) => has(evidence, ref));
  return left.length ? { gaps: left, by } : undefined;
}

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
    // nothing is left of what a model wrote
    if (!next.conclusion.trim()) delete next.by;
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

/**
 * Put an annotation on one side of a question, or on another one there. `by`:
 * who suggested that question, if the reader was shown it.
 */
export function place(
  synthesis: Synthesis,
  id: string,
  one: Loose & { figure?: string },
  side: Side,
  by?: string,
): Synthesis {
  const known = synthesis.loose.find(({ ref }) => ref === one.ref);
  const next = changeQuestion(synthesis, id, (question) => {
    const before = question.evidence.find(({ ref }) => ref === one.ref);
    if (before?.side === side) return question;
    const placed: Evidence = { ...known, ...one, ...before, side };
    // one that comes from another question is there by the reader alone
    if (!before) delete placed.by;
    if (by) placed.by = by;
    // decided; what it was held against is still known if it comes back
    delete placed.hint;
    return {
      ...question,
      evidence: [...without(question.evidence, one.ref), placed],
    };
  });
  return next === synthesis ? synthesis : dropLoose(next, one.ref);
}

/* ---- what a model suggests ---- */

/** Words of theirs become the conclusion, or a part of it. */
const credit = (
  synthesis: Synthesis,
  id: string,
  by: string,
  conclusion: string,
) =>
  changeQuestion(write(synthesis, id, { conclusion }), id, (question) => ({
    ...question,
    by: [...new Set([...(question.by ?? []), by])],
  }));

/** Everyone who has a part in what these questions say. */
export const sourcesOf = (questions: readonly Question[]) => [
  ...new Set(
    questions.flatMap(({ by = [], evidence }) => [
      ...by,
      ...evidence.flatMap((one) => one.by ?? []),
    ]),
  ),
];

const changeLoose = (
  synthesis: Synthesis,
  change: (one: Loose) => Loose,
): Synthesis => {
  const loose = synthesis.loose.map(change);
  return loose.every((one, i) => one === synthesis.loose[i])
    ? synthesis
    : { ...synthesis, loose };
};

const undecided = (one: Loose, asked: readonly string[] = []): Loose => {
  const next = {
    ...one,
    asked: [...new Set([...(one.asked ?? []), ...asked])],
  };
  delete next.hint;
  return next;
};

/**
 * The answer for some of them: a place, or `null` where no question suits.
 * `asked` are the questions that were sent. What was turned down for one of
 * them before stays so, unless all is asked `anew`. What the reader has placed
 * meanwhile stays where it is.
 */
export const suggest = (
  synthesis: Synthesis,
  found: ReadonlyMap<string, Hint | null>,
  asked: readonly string[],
  anew = false,
) =>
  changeLoose(synthesis, (one) => {
    const hint = found.get(one.ref);
    if (hint === undefined) return one;
    // that question has gone meanwhile: it is as if nobody had asked
    if (hint && !synthesis.questions.some(({ id }) => id === hint.question))
      return one;
    // one for a question that has gone is asked for from the beginning
    if (!anew && one.hint && !hintOf(synthesis, one))
      return { ...undecided(one, asked), hint };
    if (anew) return { ...one, hint, asked };
    const next = undecided(one, asked);
    return hint && one.asked?.includes(hint.question)
      ? next
      : { ...next, hint };
  });

/** Each goes where it was suggested. */
export const accept = (synthesis: Synthesis, refs: ReadonlySet<string>) =>
  hinted(synthesis)
    .filter(({ ref }) => refs.has(ref))
    .reduce((now, one) => {
      const { question, side, by } = one.hint!;
      return place(now, question, one, side, by);
    }, synthesis);

/** They stay without a question, and that one isn't suggested again. */
export const ignore = (synthesis: Synthesis, refs: ReadonlySet<string>) =>
  changeLoose(synthesis, (one) =>
    one.hint && refs.has(one.ref) ? undecided(one, [one.hint.question]) : one,
  );

export const setDraft = (
  synthesis: Synthesis,
  id: string,
  draft: Draft | undefined,
) =>
  changeQuestion(synthesis, id, (question) => {
    if (question.draft === draft) return question;
    const next = { ...question, draft };
    if (!draft) delete next.draft;
    return next;
  });

/** Words that go on from others: languages with spaces get one between them. */
export const follows = (before: string, text: string) =>
  /[!-~]$/.test(before) && /^[\w(]/.test(text) ? ` ${text}` : text;
/** it ends where another sentence can begin */
const ENDED = /[.!?;:,。！？；：，…]['"”’)）」]*$/;

/** What the parts of a draft are when they are read as one sentence. */
export const draftText = ({ parts = [] }: Draft) =>
  parts.reduce((all, { text }) => all + follows(all, text), "");

/** What was written becomes the conclusion. */
export function takeDraft(synthesis: Synthesis, id: string): Synthesis {
  const question = synthesis.questions.find((one) => one.id === id);
  const draft = question && draftOf(question);
  return draft?.parts
    ? credit(setDraft(synthesis, id, undefined), id, draft.by, draftText(draft))
    : synthesis;
}

/** The words of a question as they were; its evidence is as it is now. */
export const restoreWords = (
  synthesis: Synthesis,
  { id, conclusion, draft, by }: Question,
) =>
  changeQuestion(synthesis, id, (question) => {
    if (question.conclusion === conclusion && question.draft === draft)
      return question;
    const next = { ...question, conclusion, draft, by };
    if (!draft) delete next.draft;
    if (!by) delete next.by;
    return next;
  });

/** What the conclusion lacks is added to it, or not wanted. */
export function decideGap(
  synthesis: Synthesis,
  id: string,
  { text, ref }: { text: string; ref: string },
  wanted: boolean,
): Synthesis {
  const question = synthesis.questions.find((one) => one.id === id);
  const gap = question?.draft?.gaps?.find(
    (one) => one.ref === ref && one.text === text,
  );
  if (!gap) return synthesis;
  const { draft, conclusion } = question!;
  const gaps = draft!.gaps!.filter((one) => one !== gap);
  const next = setDraft(
    synthesis,
    id,
    gaps.length ? { ...draft!, gaps } : undefined,
  );
  if (!wanted) return next;
  const before = conclusion.trim();
  const ended = ENDED.test(before)
    ? before
    : `${before}${/[!-~]$/.test(before) ? "." : "。"}`;
  return credit(next, id, draft!.by, ended + follows(ended, text));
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
  return one
    ? release(takeOut(synthesis, id, ref), [
        // the reader doesn't want it there
        { ...one, asked: [...new Set([...(one.asked ?? []), id])] },
      ])
    : synthesis;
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
    ...evidence.map(({ ref, was, asked }) =>
      asked ? { ref, was, asked } : { ref, was },
    ),
  ]);

/* ---- from the disk ---- */

const REF = /^(user|group-\d+)\/[A-Z0-9]+$/;

const isHint = (hint: any) =>
  hint === null ||
  (typeof hint?.question === "string" &&
    SIDES.includes(hint.side) &&
    typeof hint.by === "string");

/** All of it is as it has to be, or there is none. */
function readDraft(draft: any): Draft | undefined {
  const list = (all: unknown, fits: (one: any) => boolean) =>
    all === undefined ||
    (Array.isArray(all) &&
      all.every((one) => typeof one?.text === "string" && fits(one)));
  return typeof draft?.by === "string" &&
    !!(draft.parts ?? draft.gaps) &&
    list(
      draft.parts,
      ({ refs }) =>
        Array.isArray(refs) && refs.every((ref) => typeof ref === "string"),
    ) &&
    list(draft.gaps, ({ ref }) => typeof ref === "string")
    ? draft
    : undefined;
}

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
  /** the texts of a list; nothing of the reader's is lost with the rest */
  const texts = (list: unknown) =>
    Array.isArray(list) ? list.filter((one) => typeof one === "string") : [];
  const loose = <T extends Loose>(one: any): T | undefined => {
    if (!REF.test(one.ref)) return undefined;
    const found = { ...one, was: text(one.was) };
    if (one.asked !== undefined) found.asked = texts(one.asked);
    if (one.hint !== undefined && !isHint(one.hint)) delete found.hint;
    return found;
  };
  const question = (one: any): Question => {
    const seen = new Set<string>();
    const draft = readDraft(one.draft);
    return {
      ...one,
      ...("draft" in one && { draft }),
      ...("by" in one && { by: texts(one.by) }),
      id: text(one.id),
      text: text(one.text),
      conclusion: text(one.conclusion),
      evidence: each(one.evidence, (raw) => {
        const found = loose<Evidence>(raw);
        if (!found || seen.has(found.ref) || !SIDES.includes(found.side))
          return undefined;
        seen.add(found.ref);
        if (found.figure !== undefined) found.figure = text(found.figure);
        if (typeof found.by !== "string") delete found.by;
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

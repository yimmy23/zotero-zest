import {
  aiCard,
  AIStop,
  askAI,
  dropResult,
  leaveSession,
  recountWork,
  newSession,
  type AISession,
  type Batch,
  type Work,
} from "../ai/card";
import { AIError, estimateTokens } from "../ai/client";
import { aiEnabled, isLocal, SERVICE_LABELS } from "../ai/service";
import {
  draftPrompt,
  gapsPrompt,
  readClaims,
  readSorting,
  sortingPrompt,
  writtenIn,
  type Quote,
} from "../ai/tasks";
import { isoDay } from "../reading/statistics";
import { look, type Entry } from "../synthesis/evidence";
import {
  accept,
  draftOf,
  hinted,
  setDraft,
  SIDES,
  suggest,
  unasked,
  type Hint,
  type Question,
  type Side,
  type Synthesis,
} from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import type { Hue } from "../ui/hues";
import { icon, iconButton } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { onPref } from "../utils/prefs";
import { authorYear } from "./cells";
import { pageElements, type pageFrame } from "./dom";
import type { Sorting } from "./sorting";

/**
 * What a model may do here. AI 归类: say where the annotations in 未归类 might
 * belong. AI 起草: write a conclusion from what a question has. AI 检查: say
 * what a conclusion leaves out. The line above the list asks, shows how far it
 * is and how many wait for a verdict; each suggestion is drawn by the view
 * that it stands in. A request belongs to the synthesis: every window that
 * shows it has the same line.
 */
export type Writing = "draft" | "check";

/** What is to be said of an answer that the views don't say themselves. */
interface Found {
  text?: string;
}

export const SIDE_HUES: Partial<Record<Side, Hue>> = {
  for: "blue",
  against: "orange",
};

/** annotations in one request; a small model gets more of fewer right */
const MOST = 40;
const MOST_HERE = 12;
/** tokens of annotations in one request */
const LONGEST = 6000;

const sessions = new Map<string, AISession<Found>>();

/** What was written for it, for a reader who has the AI on. */
export const shownDraft = (question: Question) =>
  aiEnabled() ? draftOf(question) : undefined;

/** Where the reader goes after one was decided: on, or back to those left. */
export function nextHint<T>(
  list: readonly T[],
  at: T,
  refOf: (one: T) => string,
): T | undefined {
  const from = list.indexOf(at);
  return [...list.slice(from + 1), ...list.slice(0, Math.max(0, from))].find(
    (one) => refOf(one) !== refOf(at),
  );
}

/** ✓ and ×. The keys do the same, so that there is one Tab stop. */
export function verdict(doc: Document, decide: (accepted: boolean) => void) {
  const box = doc.createElement("span");
  box.className = "zest-hint-acts";
  for (const [name, text, key] of [
    ["check", "accept", "A"],
    ["close", "ignore", "X"],
  ] as const) {
    const label = getString(`synthesis-ai-${text}`);
    const button = iconButton(doc, name, label, `zest-btn zest-hint-${text}`);
    button.title = `${label} (${key})`;
    button.tabIndex = -1;
    button.addEventListener(
      "click",
      guard("suggestion", (event: Event) => {
        // the second press of a double click is on what moved under it
        if ((event as MouseEvent).detail < 2) decide(text === "accept");
      }),
    );
    box.append(button);
  }
  return box;
}

export const hasWords = ({ row }: Entry) =>
  !!row && !!`${row.text}${row.comment}`.trim();

const quoteOf = (entry: Entry): Quote | undefined => {
  const { row } = entry;
  return row && hasWords(entry)
    ? {
        text: row.text,
        comment: row.comment,
        from: authorYear(Zotero.Items.get(row.itemID) as Zotero.Item),
      }
    : undefined;
};

/** Who suggests it: the service, the model and the day. */
function signature({ target }: AISession<Found>) {
  const { service, model } = target!;
  return [
    service === "paste" ? "AI" : getString(SERVICE_LABELS[service]),
    model,
    isoDay(new Date()),
  ]
    .filter(Boolean)
    .join(" · ");
}

const synthesisAt = (id: string) => syntheses.list.find((one) => one.id === id);

/**
 * Everything is read when it is asked for: the reader goes on working while
 * the line waits for Send, and while a model answers.
 */
function prepareSorting(
  { id }: Synthesis,
  session: AISession<Found>,
  /** also those that have an answer */
  anew: boolean,
): Work<Found> {
  const wanted = (one: Synthesis) => (anew ? one.loose : unasked(one));
  const answered = new Set<string>();
  /** all answers are one step to take back */
  const step = Symbol("sorting");
  let hints = 0;
  let skipped = false;
  /** what has no answer yet, with its words, and how many have none */
  function left() {
    const now = synthesisAt(id);
    const questions = now?.questions ?? [];
    const quotes = new Map<string, Quote>();
    let wordless = 0;
    if (now && questions.length)
      for (const one of wanted(now)) {
        if (answered.has(one.ref) || !among.has(one.ref)) continue;
        const quote = quoteOf(look(one));
        if (quote) quotes.set(one.ref, quote);
        else wordless++;
      }
    return { questions, quotes, wordless };
  }
  const first = synthesisAt(id);
  const among = new Set((first ? wanted(first) : []).map(({ ref }) => ref));
  const total = left().quotes.size;
  if (!total) throw new AIStop(getString("synthesis-pool-empty"));

  function batchOf(
    refs: string[],
    { questions, quotes }: ReturnType<typeof left>,
  ): Batch {
    const read = (text: string) =>
      readSorting(text, refs.length, questions.length);
    const ids = questions.map((question) => question.id);
    return {
      prompt: sortingPrompt(
        questions.map(({ text }) => text),
        refs.map((ref) => quotes.get(ref)!),
      ),
      size: refs.length,
      count: (text: string) => read(text).size,
      renew() {
        const now = left();
        const still = refs.filter((ref) => now.quotes.has(ref));
        // a question that is new was not among those the reader has confirmed
        now.questions = now.questions.filter((one) => ids.includes(one.id));
        return still.length && now.questions.length
          ? batchOf(still, now)
          : undefined;
      },
      take(text: string, whole: boolean) {
        const found = new Map<string, Hint | null>();
        const by = signature(session);
        const there = synthesisAt(id)?.questions ?? [];
        const fits = read(text);
        if (whole && !fits.size) throw new AIError("format");
        for (const [at, fit] of fits) {
          const question = fit && ids[fit.question];
          // its question has gone: that is no answer
          if (fit && !there.some((one) => one.id === question)) skipped = true;
          else
            found.set(
              refs[at],
              fit && { question: question!, side: fit.side, by },
            );
        }
        for (const ref of found.keys()) answered.add(ref);
        syntheses.change(
          id,
          (one) => {
            const next = suggest(one, found, ids, anew);
            hints += hinted(next).filter(({ ref }) => found.has(ref)).length;
            return next;
          },
          step,
          "data",
        );
        return fits.size;
      },
    };
  }

  return {
    doing: getString("synthesis-ai-doing"),
    total,
    what(batch) {
      const { questions, quotes, wordless } = left();
      const count = batch?.size ?? quotes.size;
      const what = getString("synthesis-ai-what", {
        args: { questions: questions.length, count, left: wordless },
      });
      return quotes.size > count
        ? getString("synthesis-ai-rest", {
            args: { what, count: quotes.size - count },
          })
        : what;
    },
    holds: getString("synthesis-ai-holds"),
    batches(service) {
      const now = left();
      const away = /^(cloud|relay)$/.test(session.target?.where ?? "");
      const most = isLocal(service) && !away ? MOST_HERE : MOST;
      const batches: string[][] = [];
      let room = 0;
      for (const [ref, { text, comment, from }] of now.quotes) {
        const size = estimateTokens(text + comment + from);
        if (!batches.length || size > room || batches.at(-1)!.length === most) {
          batches.push([]);
          room = LONGEST;
        }
        batches.at(-1)!.push(ref);
        room -= size;
      }
      return batches.map((refs) => batchOf(refs, now));
    },
    result: () =>
      hints || skipped ? {} : { text: getString("synthesis-ai-nothing") },
  };
}

/** One sentence from what a question has, or what its conclusion lacks. */
function prepareWriting(
  synthesis: Synthesis,
  session: AISession<Found>,
  id: string,
  task: Writing,
): Work<Found> {
  const drafting = task === "draft";
  /** nothing when the question has gone, or its conclusion is another matter */
  function read() {
    const ask = synthesisAt(synthesis.id)?.questions.find(
      (one) => one.id === id,
    );
    if (!ask || !ask.conclusion.trim() !== drafting) return undefined;
    const all = SIDES.flatMap((side) =>
      ask.evidence.filter((one) => one.side === side),
    ).map(look);
    const sent = all.filter(hasWords);
    return sent.length
      ? { ask, sent, wordless: all.length - sent.length }
      : undefined;
  }
  if (!read()) throw new AIStop(getString("synthesis-ai-wordless"));
  let found: Found = {};

  function batchOf({ ask, sent }: NonNullable<ReturnType<typeof read>>): Batch {
    const quotes = sent.map((entry) => ({
      ...quoteOf(entry)!,
      side: entry.one.side,
    }));
    const { text: question, conclusion } = ask;
    const refOf = (i: number) => sent[i].one.ref;
    return {
      prompt: drafting
        ? draftPrompt(question, quotes)
        : gapsPrompt(question, conclusion, quotes),
      size: quotes.length,
      count: writtenIn,
      take(text: string, whole: boolean) {
        // half a sentence can't be checked
        if (!whole) return 0;
        const { claims, lost, bare } = readClaims(
          text,
          drafting ? "parts" : "missing",
          question,
          quotes,
          (i) => sent[i].row!.itemIdentity,
        );
        if (drafting && (lost || bare))
          throw new AIStop(
            getString(lost ? "synthesis-ai-held" : "synthesis-ai-bare"),
          );
        const by = signature(session);
        const parts = claims.map(({ text, passages }) => ({
          text,
          refs: passages.map(refOf),
        }));
        const gaps = claims.map(({ text, passages: [first] }) => ({
          text,
          ref: refOf(first),
        }));
        syntheses.change(synthesis.id, (one) =>
          setDraft(
            one,
            id,
            drafting ? { parts, by } : gaps.length ? { gaps, by } : undefined,
          ),
        );
        found = {
          text:
            lost + bare
              ? getString("synthesis-ai-held-gaps", {
                  args: { count: lost + bare },
                })
              : claims.length
                ? undefined
                : getString("synthesis-ai-complete"),
        };
        return 0;
      },
    };
  }
  return {
    doing: getString(`synthesis-ai-doing-${task}`),
    what() {
      const { sent = [], wordless = 0 } = read() ?? {};
      return getString(`synthesis-ai-what${drafting ? "" : "-check"}`, {
        args: { questions: 1, count: sent.length, left: wordless },
      });
    },
    holds: getString(`synthesis-ai-holds${drafting ? "" : "-check"}`),
    batches() {
      const now = read();
      return now ? [batchOf(now)] : [];
    },
    result: () => found,
  };
}

export function createSuggestions(
  win: Window,
  page: ReturnType<typeof pageFrame>,
  {
    sorting,
    act,
    changed,
    switched,
    leave,
  }: {
    sorting: Sorting;
    /** changes something, and tells what it answers; `show`: in sight too */
    act(change: () => string, show: boolean): void;
    /** whether it can be asked now may be another answer */
    changed(): void;
    /** the AI is on now, or off: what is drawn of it comes or goes */
    switched(): void;
    /**
     * The keyboard has nothing left to stand on here; `question`: where the
     * reader has asked.
     */
    leave(question?: string): void;
  },
) {
  const doc = win.document;
  const { el, action } = pageElements(doc);
  const node = el("div", "zest-suggestions");
  node.hidden = true;
  let id = "";
  let session = newSession<Found>();
  let card: HTMLElement | undefined;
  /** the keyboard was here last, also when what had it has gone */
  let inside = false;
  /** the question for which something is being written */
  let asker: string | undefined;
  node.addEventListener("focusin", () => (inside = true));
  node.addEventListener("focusout", ((event: FocusEvent) => {
    const to = event.relatedTarget as Node | null;
    if (to && !node.contains(to)) inside = false;
  }) as EventListener);

  /** Looks like the line in which a model is asked. */
  function line(...actions: HTMLElement[]) {
    const bar = el("div", "zest-ai-bar");
    bar.setAttribute("role", "group");
    const text = el("span", "zest-ai-words");
    const end = el("div", "zest-ai-actions");
    end.append(...actions);
    bar.append(icon(doc, "info"), text, end);
    return { bar, text };
  }

  const waiting = () => {
    const now = sorting.now();
    return aiEnabled() ? hinted(now).map(({ ref }) => ref) : [];
  };
  const written = () =>
    sorting.now().questions.reduce((sum, question) => {
      const { parts, gaps = [] } = shownDraft(question) ?? {};
      return sum + (parts ? 1 : gaps.length);
    }, 0);
  /** The buttons go with it, whether or not a click gave them the keyboard. */
  function all(change: () => string) {
    inside = true;
    act(change, true);
  }
  const pending = line(
    action(getString("synthesis-ai-accept-all"), {
      name: "accept all",
      run: () =>
        all(() => {
          const refs = waiting();
          sorting.change((one) => accept(one, new Set(refs)));
          return getString("synthesis-ai-accepted", {
            args: { count: refs.length },
          });
        }),
    }),
    action(getString("synthesis-ai-ignore-all"), {
      name: "ignore all",
      run: () => all(() => sorting.ignore(...waiting())),
    }),
  );
  pending.text.setAttribute("role", "status");

  /** What was found is in the views; that nothing was has to be said. */
  function show({ text: said }: Found, box: HTMLElement) {
    if (!said) return;
    const close = iconButton(
      doc,
      "close",
      getString("notice-close"),
      "zest-btn zest-ai-close",
    );
    close.addEventListener(
      "click",
      guard("suggestions close", () => dropResult(session)),
    );
    const { bar, text } = line(close);
    text.textContent = said;
    box.append(bar);
  }

  const resting = () => ["idle", "done"].includes(session.phase);

  function sync() {
    // the suggestions themselves say it
    if (session.phase === "done" && !session.result?.text)
      return dropResult(session);
    const hints = waiting().length;
    const drafts = written();
    const count = hints + drafts;
    const open = count > 0 && resting();
    if (open) {
      pending.text.textContent = getString(
        drafts ? "synthesis-ai-pending-drafts" : "synthesis-ai-pending",
        { args: { count } },
      );
      // what was written is to be read, one by one
      pending.bar.classList.toggle("zest-suggestions-drafts", drafts > 0);
      if (!pending.bar.isConnected) node.append(pending.bar);
    } else pending.bar.remove();
    node.hidden = !open && card!.hidden;
    changed();
    const held = doc.activeElement as HTMLElement | null;
    const lost =
      !held ||
      held === doc.body ||
      (node.contains(held) && !!held.closest("[hidden]"));
    if (!inside || !lost) return;
    inside = false;
    leave(asker);
  }

  function part() {
    leaveSession(session, node, ...(card ? [card] : []));
    // another window may still show it, and one that was stopped can go on
    // when somebody looks at it again
    if (!session.cards?.size && !["busy", "ended"].includes(session.phase))
      sessions.delete(id);
  }

  /** The window may look at another synthesis now. */
  function follow() {
    const now = sorting.now().id;
    if (now !== id) {
      part();
      id = now;
      session = sessions.get(id) ?? newSession<Found>();
      sessions.set(id, session);
      card = aiCard(doc, session, {
        button: getString("synthesis-ai-sort"),
        headless: "bare",
        prepare: async () => prepareSorting(sorting.now(), session, false),
        show,
      });
      session.cards!.set(node, { paint: sync });
      node.replaceChildren(card);
    }
    sync();
  }
  page.above(node);
  const stop = syntheses.onChange((change) => {
    if (change === "file") return;
    follow();
    recountWork(session);
  });
  const stopPref = onPref(
    "ai.enable",
    guard("suggestions switched", () => {
      if (!aiEnabled()) dropResult(session);
      else sync();
      switched();
    }),
  );

  const busy = () => !resting() && session.phase !== "ended";
  function begin(prepare: () => Promise<Work<Found>>, question?: string) {
    if (busy()) return;
    asker = question;
    void askAI(session, prepare);
    // the button may be gone; Tab goes on to what is asked here
    card?.focus();
  }

  return {
    follow,
    /** Something in the list has words that were not held against every question. */
    canAsk(list: readonly Entry[], anew = false) {
      const now = sorting.now();
      if (!aiEnabled() || !now.questions.length) return false;
      const open = new Set((anew ? now.loose : unasked(now)).map((o) => o.ref));
      return list.some((entry) => open.has(entry.one.ref) && !!quoteOf(entry));
    },
    /** Something has changed in an item that may be sent. */
    recount: () => recountWork(session),
    /** it waits for an answer, of the reader or of the model */
    get busy() {
      return busy();
    },
    ask(anew = false) {
      begin(async () => prepareSorting(sorting.now(), session, anew));
    },
    /** A conclusion for a question, or what the one it has leaves out. */
    write(question: string, task: Writing) {
      begin(
        async () => prepareWriting(sorting.now(), session, question, task),
        question,
      );
    },
    dispose() {
      stop();
      stopPref();
      part();
    },
  };
}

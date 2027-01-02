import type { FluentMessageId } from "../../typings/i10n";
import { aiEnabled } from "../ai/service";
import { wordless } from "../annots/actions";
import { matchesText, type MatrixRow } from "../annots/matrixModel";
import { filedText } from "../annots/picks";
import {
  absenceText,
  libraryWaiter,
  look,
  papersOf,
  type Entry,
} from "../synthesis/evidence";
import { keyFigure } from "../synthesis/figure";
import {
  decideGap,
  draftText,
  follows,
  moveQuestion,
  restoreWords,
  removeQuestion,
  setDraft,
  setFigure,
  SIDES,
  takeDraft,
  write,
  type Draft,
  type Evidence,
  type Loose,
  type Question,
  type Side,
  type Synthesis,
} from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import { setHue } from "../ui/hues";
import { icon, iconButton } from "../ui/icons";
import { openPopup, type MenuLines } from "../ui/popup";
import { afterPress } from "../ui/press";
import { guard } from "../utils/guard";
import { getString, listed } from "../utils/locale";
import { libraryAt } from "../views/places";
import { pageElements, type pageFrame } from "./dom";
import { editLine } from "./editLine";
import { GridKeys, type Stop } from "./gridKeys";
import type { WorkbenchContext } from "./page";
import { paperName, shortPage, sourceButton } from "./passages";
import {
  newQuestion,
  passageLines,
  questionLines,
  removalKey,
  shownHint,
  sideLines,
  type PassageDeeds,
  type Placed,
  type Sorting,
} from "./sorting";
import {
  hasWords,
  nextHint,
  shownDraft,
  SIDE_HUES,
  verdict,
  type Writing,
} from "./suggestions";

/** as they stand from left to right, and below a question that is open */
const COLUMNS: readonly Side[] = ["against", "for", "limits"];
/** the column of the keys for what stands beside other passages */
const RIGHT = 4;
/** a comment this short is a label: "主要终点" says less than the passage */
const LABEL = 3;

type Papers = Entry<Evidence>[][];
interface Shown {
  question: Question;
  sides: Record<Side, Papers>;
  /** what a model would put there */
  hints: Record<Side, Entry[]>;
}
const filled = ({ question, hints }: Shown) =>
  question.evidence.length > 0 || Object.values(hints).flat().length > 0;

/** What the arrow keys stop at, and what it does. */
interface Place extends Stop {
  /** Enter */
  enter(): void;
  /** Space, or a click */
  press?(): void;
  /** F2 */
  edit?(): void;
  /** the passage it stands for, if it can be shown */
  row?: MatrixRow;
  question?: Question;
  /** what it stands for there */
  one?: Evidence;
  /** or what is only suggested there */
  hint?: Loose;
  /** yes or no to what a model has written */
  decide?(accepted: boolean): void;
}

/** How much there is to read, to give it its share of the width. */
const wordCount = (entries: Entry[]) =>
  entries.reduce(
    (sum, { one, row }) =>
      sum + (row ? row.text.length + row.comment.length + 20 : one.was.length),
    0,
  );

/** Not "吗？" alone on a line: the last few characters stay together. */
function together(node: HTMLElement, text: string) {
  const [tail] = /[\u3001-\u9fff\uff00-\uffef]{5}$/.exec(text) ?? [""];
  const last = node.ownerDocument!.createElement("span");
  last.className = "zest-question-tail";
  last.textContent = tail;
  node.append(
    text.slice(0, text.length - tail.length),
    ...(tail ? [last] : []),
  );
  return node;
}

/**
 * 证据分布: a line per question, what speaks against it and for it on either
 * side of the middle, every paper once on a side. The passages themselves open
 * below, and everything is written where it stands. 证据详情 has the same
 * questions with all their passages in sight, and no cells.
 */
export function createQuestions(
  win: Window,
  context: WorkbenchContext,
  page: ReturnType<typeof pageFrame>,
  {
    isDetail,
    opened,
    sorting,
    deeds,
    aim,
    gather,
    act,
    lost,
    elsewhere,
    note,
    ai,
  }: {
    /** 证据详情 is in front, not 证据分布 */
    isDetail(): boolean;
    /** the questions whose passages are in sight */
    opened: Set<string>;
    sorting: Sorting;
    deeds: PassageDeeds;
    /** the reader is at this question: what comes next is for it */
    aim(id: string): void;
    /** go and pick passages, for this question */
    gather(question?: Question): void;
    /** changes something, and tells what it answers; `show`: in sight too */
    act(change: () => string, show: boolean): void;
    /** what was written there is gone: these words were not kept */
    lost(text: string): void;
    /** another field of the page is being written in, and tells when it's over */
    elsewhere(): boolean;
    /** makes a note of this question alone; none where Zotero can't */
    note?(question: Question): void;
    /** AI 起草 and AI 检查, which are asked above the list */
    ai: {
      readonly busy: boolean;
      write(question: string, task: Writing): void;
    };
  },
) {
  const doc = win.document;
  const { el, action, search } = pageElements(doc);
  const node = el("div", "zest-questions");
  node.setAttribute("role", "grid");
  const keys = new GridKeys<Place>(node);
  const paint = afterPress(node, draw);
  const awaitLibrary = libraryWaiter(() => changed());
  let active = false;
  let disposed = false;
  /** the field that was opened last */
  let field: HTMLTextAreaElement | undefined;
  /** the change is a letter in it, or the last of it as it is left */
  let typing = false;
  /**
   * Nothing is drawn while something is being written. The keyboard says so:
   * a field that never got it, or lost it unheard, holds nothing up.
   */
  const writing = () =>
    !!field?.isConnected &&
    doc.activeElement === field &&
    field.dataset.untouched === undefined;
  /** the view that is drawn */
  let drawn: boolean | undefined;
  let query = "";
  /** the passage that was asked for in its cell above */
  let wanted = "";
  /** the items whose changes are seen here */
  let sources = new Set<number>();
  let missing = false;
  const find = search(
    (next) => {
      query = next;
      changed();
    },
    {
      hint: getString("synthesis-search-questions"),
      tip: getString("matrix-search-help"),
    },
  );
  page.main.append(node);

  const { now, change } = sorting;
  const { open } = deeds;
  /** the questions in sight, from the top */
  let order: string[] = [];

  /* ---- drawing ---- */

  function changed() {
    if (active && !disposed) paint();
  }

  function draw() {
    if (writing() || disposed) return;
    const synthesis = now();
    const { questions } = synthesis;
    const loose = synthesis.loose.map(look);
    const all = questions.map((question): Shown => {
      const each = <T>(of: (side: Side) => T) => ({
        for: of("for"),
        against: of("against"),
        limits: of("limits"),
      });
      return {
        question,
        sides: each((side) => papersOf(question, side)),
        hints: each((side) =>
          loose.filter(({ one }) => {
            const hint = shownHint(synthesis, one);
            return hint?.question === question.id && hint.side === side;
          }),
        ),
      };
    });
    follow([
      ...all.flatMap(({ sides }) => Object.values(sides).flat(2)),
      ...loose,
    ]);
    const shown = all.filter((each) => matchesText(wordsOf(each), query));
    order = shown.map(({ question }) => question.id);
    const { scrollTop } = node;
    const turned = drawn !== undefined && drawn !== isDetail();
    drawn = isDetail();
    const before = keys.tab?.node.dataset.focus ?? "";
    const { again, focus } = keys.reset();
    node.setAttribute(
      "aria-label",
      getString(`synthesis-view-${drawn ? "detail" : "map"}`),
    );
    node.textContent = "";
    node.hidden = !shown.length && !!questions.length;
    if (questions.length) {
      if (!drawn) node.append(head());
      for (const each of shown) node.append(line(each));
      node.append(adding());
    } else node.append(first());
    node.scrollTop = scrollTop;
    again();
    if (turned) {
      const same = named(before);
      if (same) keys.enter(same);
      keys.tab?.node.scrollIntoView?.({ block: "nearest" });
    }
    if (!keys.tab) keys.enter(keys.lines[0]?.flat()[0]);
    focus();
    if (wanted) {
      const target = named(wanted);
      wanted = "";
      if (target) go(target);
    }
    page.say();
    if (node.hidden)
      page.say(
        getString("synthesis-question-none"),
        "",
        action(getString("workbench-search-clear"), {
          name: "clear search",
          run: find.clear,
        }),
      );
    context.arrived();
  }

  /**
   * 证据详情 has no cells, and in a narrow window an open question has its
   * limits only below it.
   */
  function named(name: string): Place | undefined {
    const each = (wantedName: string) =>
      keys.lines
        .flat(2)
        .find(({ node: box }) => box.dataset.focus === wantedName);
    const found = each(name);
    return found && !hidden(found)
      ? found
      : (each(name.replace(/^proof/, "passage")) ?? found);
  }

  /** What is in sight, how much it is, and whether it is all there. */
  function follow(entries: Entry[]) {
    const papers = new Set<string>();
    sources = new Set();
    missing = false;
    for (const { one, row, why } of entries) {
      if (!row) {
        missing = true;
        if (why === "unread") void awaitLibrary(libraryAt(one.ref));
        continue;
      }
      papers.add(row.itemIdentity);
      sources.add(row.annotation.id).add(row.attachment.id).add(row.itemID);
    }
    const count = new Set(entries.map(({ one }) => one.ref)).size;
    page.note.textContent = count
      ? getString("synthesis-holds", { args: { papers: papers.size, count } })
      : "";
  }

  const wordsOf = ({ question, sides, hints }: Shown) =>
    [
      question.text,
      question.conclusion,
      ...[...Object.values(sides).flat(2), ...Object.values(hints).flat()].map(
        ({ one, row }: Entry<Loose | Evidence>) =>
          row
            ? `${paperName(row)} ${row.searchText} ${("figure" in one && one.figure) || ""}`
            : one.was,
      ),
    ].join(" ");

  function head() {
    const line = el("div", "zest-question-row zest-questions-head");
    line.setAttribute("role", "row");
    for (const text of [
      "synthesis-col-question",
      ...COLUMNS.map((side) => `synthesis-side-${side}` as const),
    ] as const) {
      const cell = el("span", "", getString(text));
      cell.setAttribute("role", "columnheader");
      line.append(cell);
    }
    return line;
  }

  /** A place that the keys can reach; its name brings them back to it. */
  function stop(
    line: Place[][],
    column: number,
    place: Omit<Place, "at">,
    name: string,
  ) {
    place.node.dataset.focus = name;
    keys.add(line, column, place, keys.lines.length);
  }

  function line(shown: Shown) {
    const { question, sides, hints } = shown;
    const { id } = question;
    const stops: Place[][] = [[], [], [], []];
    const some = filled(shown);
    const isOpen = (isDetail() || opened.has(id)) && some;
    const box = el("section", `zest-question${isOpen ? " open" : ""}`);
    box.setAttribute("role", "rowgroup");
    const row = el("div", "zest-question-row");
    row.setAttribute("role", "row");
    row.append(asked(stops, shown, some, isOpen));
    box.append(row);
    if (isDetail()) {
      row.classList.add("zest-question-alone");
      if (!isOpen) row.append(nothing(stops, question, 0));
      keys.lines.push(stops);
      if (isOpen) box.append(passages(shown));
      return box;
    }
    for (const side of COLUMNS) {
      const cell = el("div", `zest-question-side zest-question-${side}`);
      cell.setAttribute("role", "gridcell");
      for (const entries of sides[side])
        cell.append(proof(stops, question, side, entries));
      for (const entry of hints[side])
        cell.append(suggested(stops, question, side, entry));
      if (!some && side === "for") cell.append(nothing(stops, question, 2));
      row.append(cell);
    }
    keys.lines.push(stops);
    if (isOpen) box.append(passages(shown));
    return box;
  }

  /** Where a model would put it, until the reader says yes or no. */
  function suggested(
    stops: Place[][],
    question: Question,
    side: Side,
    entry: Entry,
  ) {
    const card = el("div", "zest-proof zest-hint");
    setHue(card, SIDE_HUES[side]);
    const part = piece(question, side, entry, false, true);
    stop(
      stops,
      COLUMNS.indexOf(side) + 1,
      { ...part, question, hint: entry.one },
      `proof-${question.id}-${entry.one.ref}`,
    );
    card.append(part.node, verdictOn(part.node));
    return card;
  }
  const verdictOn = (node: HTMLElement) =>
    verdict(doc, (accepted) => {
      const at = keys.of(node);
      if (isHinted(at)) decide(accepted, at);
    });

  /** What one paper has to say on a side. */
  function proof(
    stops: Place[][],
    question: Question,
    side: Side,
    entries: Entry<Evidence>[],
  ) {
    const card = el("div", "zest-proof");
    if (entries.some(({ row }) => row)) setHue(card, SIDE_HUES[side]);
    entries.forEach((entry, i) => {
      const part = piece(question, side, entry, i > 0);
      card.append(part.node);
      stop(
        stops,
        COLUMNS.indexOf(side) + 1,
        { ...part, question, one: entry.one },
        `proof-${question.id}-${entry.one.ref}`,
      );
    });
    return card;
  }

  /** The question and what the answer is. */
  function asked(
    stops: Place[][],
    shown: Shown,
    some: boolean,
    isOpen: boolean,
  ) {
    const { question } = shown;
    const { id, text } = question;
    const box = el("div", "zest-question-asked");
    box.setAttribute("role", "rowheader");
    const title = together(el("h3", "zest-question-text"), text);
    title.title = isDetail()
      ? `${getString("synthesis-question-edit")} (F2)`
      : getString("synthesis-question-tip");
    title.setAttribute("role", "button");
    if (some && !isDetail())
      title.setAttribute("aria-expanded", String(isOpen));
    const reword = () =>
      edit(title, {
        value: text,
        label: "synthesis-question",
        hint: "synthesis-question-hint",
        // a question can't go by being emptied
        save: (one, next) => write(one, id, { text: next.trim() || text }),
        gone: without(id),
      });
    const turn = () => {
      // all of it is open there
      if (isDetail()) return reword();
      if (!some) return;
      if (!opened.delete(id)) opened.add(id);
      changed();
    };
    stop(
      stops,
      0,
      {
        node: title,
        question,
        enter: turn,
        press: turn,
        edit: reword,
      },
      `question-${id}`,
    );
    const draft = shownDraft(question);
    const answer = draft?.parts
      ? drafted(stops, shown, draft)
      : concluded(stops, shown);
    const more = iconButton(
      doc,
      "more",
      getString("synthesis-more"),
      "zest-btn zest-question-more",
      15,
    );
    // the keyboard has the menu key for it
    more.tabIndex = -1;
    more.setAttribute("aria-haspopup", "menu");
    more.addEventListener(
      "click",
      guard("question menu", () => {
        const at = keys.of(title);
        if (!at) return;
        go(at);
        openPopup(win, menuOf(at), { anchor: more });
      }),
    );
    box.append(title, more, answer);
    draft?.gaps?.forEach((gap, i) =>
      box.append(lacking(stops, question, gap, i)),
    );
    return box;
  }

  /** What the answer is, or the way to one. */
  function concluded(stops: Place[][], shown: Shown) {
    const { question } = shown;
    const { id, conclusion } = question;
    const answer = el("p", "zest-question-conclusion");
    answer.setAttribute("role", "button");
    const words = el(
      "span",
      conclusion ? "" : "zest-question-blank",
      conclusion || getString("synthesis-conclusion-hint"),
    );
    answer.append(
      el("span", "zest-page-note", getString("synthesis-conclusion")),
      " ",
      words,
    );
    const conclude = () =>
      edit(words, {
        value: conclusion,
        label: "synthesis-conclusion",
        hint: "synthesis-conclusion-hint",
        save: (one, next) => write(one, id, { conclusion: next }),
        gone: without(id),
      });
    stop(
      stops,
      0,
      {
        node: answer,
        question,
        enter: conclude,
        press: conclude,
        edit: conclude,
      },
      `conclusion-${id}`,
    );
    if (!canDraft(shown)) return answer;
    const line = el("div", "zest-question-answer");
    const run = () => ai.write(id, "draft");
    const button = el(
      "button",
      "zest-link zest-question-write",
      getString("synthesis-ai-draft"),
    );
    button.type = "button";
    button.title = getString("synthesis-ai-draft-tip");
    stop(
      stops,
      0,
      { node: button, question, enter: run, press: run },
      `draft-${id}`,
    );
    line.append(answer, button);
    syncWrite(button);
    return line;
  }

  const syncWrite = (button: Element) =>
    button.setAttribute("aria-disabled", String(ai.busy));

  /** There is an answer on some side, and nothing to decide before. */
  const canDraft = ({ question, sides, hints }: Shown) =>
    aiEnabled() &&
    !question.conclusion.trim() &&
    [...sides.for, ...sides.against].flat().some(hasWords) &&
    !Object.values(hints).flat().length;
  const canCheck = ({ conclusion, evidence }: Question) =>
    aiEnabled() &&
    !!conclusion.trim() &&
    evidence.some((one) => hasWords(look(one)));

  /* ---- what a model has written ---- */

  /** Words, and after them in gray the papers that they rest on. */
  function claim(question: Question, text: string, refs: readonly string[]) {
    const [, words, end] = /^([^]*?)([\s.,;:。，；：！？]*)$/.exec(text)!;
    const [open, between = "", close = ""] = getString(
      "synthesis-ai-sources",
    ).split("|");
    const names = new Map<string, HTMLElement>();
    for (const ref of refs) {
      const one = question.evidence.find((each) => each.ref === ref);
      if (!one) continue;
      const name = sourceOf(look(one));
      if (names.has(name)) continue;
      const link = el("button", "zest-link", name);
      link.type = "button";
      link.tabIndex = -1;
      link.title = getString("synthesis-ai-source");
      link.addEventListener(
        "click",
        guard("draft source", () => point(question.id, ref)),
      );
      names.set(name, link);
    }
    // no bracket or comma stands alone at the end or the beginning of a line
    const sources = el("span", "zest-page-note", /^\s/.test(open) ? " " : "");
    const links = [...names.values()];
    links.forEach((link, i) => {
      const last = i === links.length - 1;
      const one = el("span", "zest-draft-source", i ? "" : open.trim());
      one.append(link, last ? close : between.trim());
      if (last) one.append(el("span", "", end));
      sources.append(one, ...(last || !/\s$/.test(between) ? [] : [" "]));
    });
    return [words, sources];
  }

  const sourceOf = ({ one, row }: Entry) =>
    row
      ? paperName(row)
      : one.was.split(/ · |: |：/)[0] || getString("matrix-untitled");

  /** Its passage below, or in 证据详情. */
  function point(id: string, ref: string) {
    opened.add(id);
    wanted = `passage-${id}-${ref}`;
    changed();
  }

  /** The papers on either side that a draft says nothing of. */
  function unused({ question, sides }: Shown, { parts = [] }: Draft) {
    const used = new Set(parts.flatMap(({ refs }) => refs));
    const paperOf = ({ one, row }: Entry) => row?.itemIdentity ?? one.ref;
    const papers = new Set(
      question.evidence
        .filter(({ ref }) => used.has(ref))
        .map((one) => paperOf(look(one))),
    );
    const names = [...sides.for, ...sides.against]
      .filter(([first]) => first.row && !papers.has(paperOf(first)))
      .map(([first]) => sourceOf(first));
    return [...new Set(names)];
  }

  /** Something a model wrote, as the keys reach it. */
  function written(name: FluentMessageId, text: string) {
    const label = getString(name);
    const node = el("div", "zest-draft-text");
    node.setAttribute("role", "group");
    node.setAttribute(
      "aria-label",
      [getString("synthesis-ai-suggested"), label, text].join(", "),
    );
    node.append(el("span", "zest-page-note", label), " ");
    return node;
  }

  /** A conclusion that waits for the reader, in the place of the conclusion. */
  function drafted(stops: Place[][], shown: Shown, draft: Draft) {
    const { question } = shown;
    const { id } = question;
    const text = draftText(draft);
    const left = unused(shown, draft);
    const omits = left.length
      ? getString("synthesis-ai-unused", { args: { names: listed(left) } })
      : "";
    const box = el("div", "zest-hint zest-draft");
    const line = written(
      "synthesis-ai-draft-label",
      [text, omits].filter(Boolean).join(" "),
    );
    const words = el("span");
    let all = "";
    for (const { text: part, refs } of draft.parts!) {
      const next = follows(all, part);
      words.append(...claim(question, next, refs));
      all += next;
    }
    line.append(words);
    const decide = (accepted: boolean) => {
      wanted = `conclusion-${id}`;
      act(() => {
        change((one) =>
          accepted ? takeDraft(one, id) : setDraft(one, id, undefined),
        );
        return accepted
          ? getString("synthesis-ai-written")
          : getString("synthesis-ai-ignored", { args: { count: 1 } });
      }, false);
    };
    const compose = () =>
      edit(words, {
        value: text,
        label: "synthesis-conclusion",
        hint: "synthesis-conclusion-hint",
        save: (one, next) =>
          write(takeDraft(one, id), id, { conclusion: next }),
        gone: without(id),
        // as it is, it is what the reader wants
        whole: true,
        // what was sorted meanwhile stays
        back: (one) => restoreWords(one, question),
      });
    stop(
      stops,
      0,
      { node: line, question, enter: compose, edit: compose, decide },
      `conclusion-${id}`,
    );
    const acts = el("div", "zest-draft-acts");
    for (const [name, key, run] of [
      ["accept", "A", () => decide(true)],
      ["edit", "F2", compose],
      ["ignore", "X", () => decide(false)],
    ] as const) {
      const label = getString(`synthesis-ai-${name}`);
      const button = el("button", `zest-btn zest-draft-${name}`, label);
      button.type = "button";
      button.title = `${label} (${key})`;
      button.tabIndex = -1;
      button.addEventListener("click", guard("draft", run));
      acts.append(button);
    }
    box.append(
      line,
      ...(omits ? [el("div", "zest-page-note zest-draft-unused", omits)] : []),
      acts,
    );
    return box;
  }

  /** What a conclusion may have left out: to be added, or not wanted. */
  function lacking(
    stops: Place[][],
    question: Question,
    gap: { text: string; ref: string },
    i: number,
  ) {
    const { id } = question;
    const name = `gap-${id}-${i}`;
    const box = el("div", "zest-hint zest-draft zest-draft-gap");
    const line = written("synthesis-ai-gap-label", gap.text);
    line.append(...claim(question, gap.text, [gap.ref]));
    const decide = (accepted: boolean) => {
      const left = (shownDraft(question)?.gaps?.length ?? 1) - 1;
      wanted = left ? `gap-${id}-${Math.min(i, left - 1)}` : `conclusion-${id}`;
      act(() => {
        change((one) => decideGap(one, id, gap, accepted));
        return accepted
          ? getString("synthesis-ai-written")
          : getString("synthesis-ai-ignored", { args: { count: 1 } });
      }, false);
    };
    stop(
      stops,
      0,
      { node: line, question, enter: () => point(id, gap.ref), decide },
      name,
    );
    box.append(line, verdict(doc, decide));
    return box;
  }

  /** Where the evidence of a question will be, as long as there is none. */
  function nothing(stops: Place[][], question: Question, column: number) {
    const run = () => gather(question);
    const button = action(getString("synthesis-gather"), {
      name: "gather",
      run,
    });
    const name = `gather-${question.id}`;
    stop(stops, column, { node: button, question, enter: run }, name);
    return button;
  }

  /** One passage in the cell of its paper: who says it, and the key figure. */
  function piece(
    { id }: Question,
    side: Side,
    { one, row, why }: Entry<Loose | Evidence>,
    /** of the paper that is named above */
    more: boolean,
    /** a model says so */
    hint = false,
  ): Omit<Place, "at"> {
    const line = el("div", "zest-proof-line");
    line.setAttribute("role", "button");
    const show = () => point(id, one.ref);
    const label = (...parts: string[]) => {
      line.setAttribute(
        "aria-label",
        [
          hint && getString("synthesis-ai-suggested"),
          getString(`synthesis-side-${side}`),
          ...parts,
        ]
          .filter(Boolean)
          .join(", "),
      );
      line.title = parts.filter(Boolean).join("\n");
    };
    if (!row) {
      // "Forde 2022 · 1973 页：Median…"
      const [name] = one.was.split(/ · |: |：/);
      const reason = absenceText(why);
      line.classList.add("zest-proof-gone");
      line.append(
        el("b", "", name || reason || getString("matrix-untitled")),
        " ",
        el("span", "", name && reason),
      );
      label(one.was, reason);
      return { node: line, enter: show, press: show };
    }
    const { text, comment, type, page: at } = row;
    const name = more ? shortPage(at) : paperName(row);
    const words = text || comment || wordless(type);
    const found = side === "limits" ? "" : keyFigure(text, comment);
    const own = "figure" in one ? one.figure : undefined;
    const figure = el(
      "span",
      "",
      side === "limits"
        ? comment.trim().length > LABEL
          ? comment
          : words
        : (own ?? found),
    );
    if (more && side === "limits") line.append(figure);
    else line.append(el(more ? "span" : "b", "", name), " ", figure);
    label(
      `${paperName(row)} · ${shortPage(at)}`,
      side === "limits" ? "" : (own ?? found),
      words,
    );
    return {
      node: line,
      row,
      enter: () => open(row),
      press: show,
      edit:
        side === "limits" || hint
          ? undefined
          : () => edit(figure, figureEdit(id, one as Evidence, row)),
    };
  }

  function figureEdit(id: string, one: Evidence, row: MatrixRow): Edit {
    const found = keyFigure(row.text, row.comment);
    return {
      value: one.figure ?? found,
      label: "synthesis-figure",
      // what the passage says itself goes on following it
      save: (all, next) =>
        setFigure(all, id, one.ref, next.trim() === found ? undefined : next),
      gone: without(id, one.ref),
    };
  }

  /**
   * The passages of a question in full. What speaks for and against it is side
   * by side, each on the ground of its side and as wide as it has words.
   */
  function passages({ question, sides, hints }: Shown) {
    const box = el("div", "zest-question-passages");
    box.setAttribute("role", "row");
    // below the cells it is as they are; alone it begins with what is for it
    const facing = (isDetail() ? SIDES : COLUMNS).filter(
      (side) => side !== "limits" && (sides[side].length || hints[side].length),
    );
    const part = (stops: Place[][], column: number, side: Side) => {
      const papers = sides[side];
      const group = el("div", "zest-question-part");
      if (papers.length)
        group.append(block(stops, column, question, side, papers));
      for (const entry of hints[side])
        group.append(suggestedPassage(stops, column, question, side, entry));
      return group;
    };
    if (facing.length) {
      const stops: Place[][] = [[], [], [], [], []];
      const pair = el("div", "zest-question-facing");
      const [left, right] = facing.map((side) =>
        wordCount([...sides[side].flat(), ...hints[side]]),
      );
      if (right)
        pair.style.setProperty(
          "--zest-share",
          `${Math.round(100 * Math.min(0.68, Math.max(0.32, left / (left + right))))}%`,
        );
      facing.forEach((side, i) =>
        pair.append(part(stops, i ? RIGHT : 0, side)),
      );
      box.append(pair);
      keys.lines.push(stops);
    }
    if (sides.limits.length || hints.limits.length) {
      const stops: Place[][] = [[]];
      box.append(part(stops, 0, "limits"));
      keys.lines.push(stops);
    }
    return box;
  }

  function block(
    stops: Place[][],
    column: number,
    question: Question,
    side: Side,
    papers: Papers,
  ) {
    const box = el("div", `zest-question-block zest-question-block-${side}`);
    box.setAttribute("role", "gridcell");
    setHue(box, SIDE_HUES[side]);
    const list = el("div");
    for (const entry of papers.flat())
      list.append(passage(stops, column, question, side, entry));
    box.append(
      el("span", "zest-question-label", getString(`synthesis-side-${side}`)),
      list,
    );
    return box;
  }

  function suggestedPassage(
    stops: Place[][],
    column: number,
    question: Question,
    side: Side,
    entry: Entry,
  ) {
    const { one, row } = entry;
    const box = el("div", "zest-hint zest-hint-passage");
    box.setAttribute("role", "gridcell");
    setHue(box, SIDE_HUES[side]);
    const text = words(entry);
    const name = getString(`synthesis-side-${side}`);
    text.prepend(
      el("b", "", side === "limits" ? getString("synthesis-ai-limits") : name),
      " ",
    );
    text.setAttribute("role", "button");
    text.setAttribute(
      "aria-label",
      [
        getString("synthesis-ai-suggested"),
        name,
        row
          ? [
              `${paperName(row)} · ${shortPage(row.page)}`,
              row.text,
              row.comment,
            ]
          : one.was,
      ]
        .flat()
        .filter(Boolean)
        .join(", "),
    );
    stop(
      stops,
      column,
      { node: text, row, question, hint: one, enter: () => row && open(row) },
      `passage-${question.id}-${one.ref}`,
    );
    box.append(text, verdictOn(text));
    return box;
  }

  /** Where it is from, in the colour of its side, and what it says. */
  function words({ one, row, why }: Entry) {
    const box = el("p", "zest-question-passage");
    if (!row) {
      const reason = [one.was, absenceText(why)].filter(Boolean).join(" · ");
      box.append(el("span", "zest-page-note", reason));
      return box;
    }
    const { text, comment, type } = row;
    const source = sourceButton(doc, row);
    source.tabIndex = -1;
    // here a colour says nothing else
    source.classList.add("zest-annot-source");
    box.append(source, " ", text || comment || wordless(type));
    if (text && comment) box.append(" ", el("span", "zest-page-note", comment));
    return box;
  }

  function passage(
    stops: Place[][],
    column: number,
    question: Question,
    side: Side,
    entry: Entry<Evidence>,
  ) {
    const { one, row } = entry;
    const { id } = question;
    const box = words(entry);
    // below the cells the figure stands above
    let change = () => named(`proof-${id}-${one.ref}`)?.edit?.();
    if (row && isDetail() && side !== "limits") {
      // the passage has its own; only what the reader wrote is to be added
      const figure = el("span", "", one.figure);
      const line = el("span", "zest-question-figure");
      line.hidden = !one.figure;
      line.append(
        el("span", "zest-page-note", getString("synthesis-figure")),
        " ",
        figure,
      );
      box.append(" ", line);
      change = () => {
        line.hidden = false;
        edit(figure, figureEdit(id, one, row));
      };
    }
    stop(
      stops,
      column,
      {
        node: box,
        row,
        question,
        one,
        enter: () => row && open(row),
        edit: change,
      },
      `passage-${id}-${one.ref}`,
    );
    return box;
  }

  /* ---- writing ---- */

  interface Edit {
    value: string;
    label: FluentMessageId;
    hint?: FluentMessageId;
    save(one: Synthesis, text: string): Synthesis;
    /** what is written about can have gone, in another window */
    gone?(one: Synthesis): boolean;
    /** what Escape brings back, if that is more than the value */
    back?(one: Synthesis): Synthesis;
    /** Enter keeps the value, also when nothing was typed */
    whole?: boolean;
    /** there is nothing that Escape could take back */
    empty?(): boolean;
    /** where the keys go afterwards, if not to where they came from */
    name?(): string;
  }

  const without = (id: string, ref?: string) => (all: Synthesis) =>
    !all.questions.some(
      (one) =>
        one.id === id &&
        (!ref || one.evidence.some((each) => each.ref === ref)),
    );

  /** Every letter is kept at once; all of it is one step to take back. */
  function writer(
    { value, label, hint, save, gone, empty, name, back, whole }: Edit,
    /** what stands here when nobody writes */
    words: HTMLElement = el("span"),
  ) {
    const step = Symbol("writing");
    let cancelled = false;
    const line = editLine(doc, {
      value,
      label: getString(label),
      hint: hint && getString(hint),
      typed(text) {
        delete line.input.dataset.untouched;
        field = line.input;
        typing = true;
        change((one) => save(one, text), step);
        typing = false;
      },
      cancel() {
        if (empty?.()) return false;
        cancelled = true;
        change((one) => (back ? back(one) : save(one, value)));
      },
      done(here, text) {
        if (disposed) return;
        field = undefined;
        if (whole && here && !cancelled) change((one) => save(one, text));
        if (text !== value && gone?.(now())) lost(text);
        if (here && name) line.input.dataset.focus = name();
        if (!here) {
          // left for something else that may begin before all is drawn anew
          words.textContent = text || words.textContent;
          line.node.replaceWith(words);
          // what the keyboard goes to has to be there until it has arrived
          win.setTimeout(paint);
        } else paint();
      },
    });
    return line;
  }

  function edit(words: HTMLElement, options: Edit) {
    const place = words.closest("[data-focus]") as HTMLElement | null;
    if (writing() || !place?.isConnected) return;
    const line = writer(options, words);
    line.input.dataset.focus = place.dataset.focus;
    field = line.input;
    words.replaceWith(line.node);
    line.focus();
  }

  /** What is typed here is a question from its first letter on. */
  function asking(name: "first" | "new") {
    const { id, save } = newQuestion();
    const there = (one: Synthesis) => one.questions.some((q) => q.id === id);
    const line = writer({
      value: "",
      label: "synthesis-question",
      hint: "synthesis-question-hint",
      save(one, text) {
        aim(id);
        return save(one, text);
      },
      // the only field of an empty page is left, not closed
      empty: () => name === "first" && !line.input.value,
      name: () => (there(now()) ? `question-${id}` : name),
    });
    line.input.dataset.focus = name;
    // as long as it is, there is nothing in it to take back
    if (name === "first") line.input.dataset.untouched = "";
    return line;
  }

  function adding() {
    const row = el("div", "zest-question-add");
    row.setAttribute("role", "row");
    const button = el("button", "zest-btn");
    button.type = "button";
    button.title = `${getString("synthesis-question-new")} (N)`;
    button.append(
      icon(doc, "plus", 15),
      el("span", "", getString("synthesis-question-new")),
    );
    const cell = el("div");
    cell.setAttribute("role", "gridcell");
    cell.append(button);
    row.append(cell);
    const ask = () => {
      if (writing()) return;
      const line = asking("new");
      field = line.input;
      cell.replaceChildren(line.node);
      line.focus();
      row.scrollIntoView?.({ block: "nearest" });
    };
    const stops: Place[][] = [[]];
    stop(stops, 0, { node: button, enter: ask, press: ask }, "new");
    keys.lines.push(stops);
    return row;
  }

  /** Nothing is asked yet: the page is one field to do so. */
  function first() {
    const box = el("div", "zest-question-first");
    const button = action(getString("synthesis-first-marks"), {
      name: "gather",
      focus: "first-marks",
      run: () => gather(),
    });
    button.classList.add("zest-btn-fill");
    box.append(
      asking("first").node,
      el("p", "zest-page-note", getString("synthesis-first-how")),
      button,
    );
    return box;
  }

  /* ---- keys and the mouse ---- */

  /** The reader went there: its paper is the chosen one everywhere. */
  function go(stop: Place, preventScroll = false) {
    keys.enter(stop);
    stop.node.focus({ preventScroll });
    if (stop.question) aim(stop.question.id);
    const item = stop.row && Zotero.Items.get(stop.row.itemID);
    if (item) context.paper.choose(item);
  }

  const hidden = ({ node: each }: Place) => each.checkVisibility?.() === false;

  const pressed = guard("question key", (event: KeyboardEvent) => {
    const stop = keys.of(event.target as Node);
    const { key, metaKey, ctrlKey, altKey, shiftKey } = event;
    if (!stop || metaKey || ctrlKey || shiftKey) return;
    if (altKey) {
      const by = { ArrowUp: -1, ArrowDown: 1 }[key];
      if (!by || !stop.question) return;
      event.preventDefault();
      shift(stop.question, by);
      return;
    }
    if (key === "Enter") stop.enter();
    else if (key === " ") (stop.press ?? stop.enter)();
    else if (key === "F2") stop.edit?.();
    else {
      let to = keys.next(stop.at, key);
      const [at, column] = stop.at;
      const leaves = !to || to.at[0] !== at || to.at[1] !== column;
      // above and below passages that are side by side is what both share
      if (column === RIGHT && leaves && !/^Arrow(Left|Right)/.test(key))
        to = keys.next([at, 0, key === "ArrowUp" ? 0 : Infinity], key);
      // in a narrow window an open question has no column of limits
      while (to && hidden(to) && /^Arrow/.test(key)) to = keys.next(to.at, key);
      if (!to || hidden(to)) return;
      go(to);
    }
    event.preventDefault();
  });
  /** A button inside a place does what it says. */
  const stopOf = ({ target }: Event) =>
    keys.of((target as Element).closest?.("button, textarea, [data-focus]"));
  node.addEventListener("keydown", pressed as EventListener);
  /**
   * What the first press of a double click was on. The first click opens the
   * passages and brings one in sight, so the second may be over something else.
   */
  let began: Place | undefined;
  const moved = (event: Event) =>
    (event as MouseEvent).detail > 1 &&
    !!began?.row &&
    !(event.target as Element).closest("textarea") &&
    stopOf(event)?.node.dataset.focus !== began.node.dataset.focus;
  node.addEventListener("mousedown", (event) => {
    if (moved(event)) return event.preventDefault();
    const stop = stopOf(event);
    if ((event as MouseEvent).detail < 2) began = stop;
    // what moved under the pointer would not get the click
    if (stop) go(stop, true);
  });
  node.addEventListener(
    "click",
    (event) => {
      // nor does a button there do what it says
      if (moved(event)) event.stopPropagation();
    },
    true,
  );
  node.addEventListener(
    "click",
    guard("question click", (event: Event) => {
      // drawn anew by the second one, its place would not hear of the double
      if ((event as MouseEvent).detail < 2) stopOf(event)?.press?.();
    }),
  );
  node.addEventListener(
    "dblclick",
    guard("question open", (event: Event) => {
      const { row } = began ?? stopOf(event) ?? {};
      if (row) open(row);
    }),
  );
  node.addEventListener(
    "contextmenu",
    guard("question menu", (event: Event) => {
      const target = event.target as Element;
      if (target.closest("textarea")) return;
      const at =
        keys.of(target.closest("[data-focus]")) ??
        // beside everything the question itself is meant
        keys.of(
          target
            .closest(".zest-question")
            ?.querySelector(".zest-question-text"),
        );
      const lines = at ? menuOf(at) : [];
      if (!lines.length) return;
      event.preventDefault();
      go(at!);
      const { screenX, screenY } = event as MouseEvent;
      openPopup(win, lines, { screenX, screenY });
    }),
  );
  const stopFollowing = syntheses.onChange((news) => {
    // all of it for every letter would be felt; it is drawn when that is over
    if (news === "file" || typing || (news === "typing" && elsewhere())) return;
    changed();
  });

  /* ---- what can be done with a question and its evidence ---- */

  type Held = Place & { question: Question; one: Evidence };
  const isHeld = (stop: Place | undefined): stop is Held =>
    !!stop?.question && !!stop.one;

  /** the evidence that has the keyboard */
  function held() {
    const stop = keys.of(doc.activeElement);
    return isHeld(stop) ? stop : undefined;
  }

  type Hinted = Place & { question: Question; hint: Loose };
  const isHinted = (stop: Place | undefined): stop is Hinted =>
    aiEnabled() && !!stop?.question && !!stop.hint;

  /**
   * Yes, no, or yes but on another side: the keyboard goes on to the next
   * suggestion, or stays when there is none.
   */
  function decide(verdict: boolean | Side, at: Place | undefined) {
    if (!isHinted(at)) return;
    const { question, hint: one } = at;
    const list = keys.lines
      .flat(2)
      .filter((each) => each === at || (each.hint && !hidden(each)));
    const next = nextHint<Place>(list, at, ({ hint }) => hint!.ref) ?? at;
    wanted = next.node.dataset.focus!;
    const side = verdict === true ? one.hint!.side : verdict;
    act(
      () => (side ? sorting.put(question, one, side) : sorting.ignore(one.ref)),
      false,
    );
  }

  /** To another side of its question; the keyboard goes along. */
  function move(side: Side, at = held()) {
    if (!at || at.one.side === side) return;
    const name = at.node.dataset.focus!;
    act(() => sorting.put(at.question, at.one, side), false);
    const now = named(name);
    if (now) go(now);
  }

  function putBack(at = held()) {
    if (!at) return;
    const { ref } = at.one;
    act(() => {
      const other = sorting.putBack(at.question, ref);
      const one = other?.evidence.find((each) => each.ref === ref);
      return other && one
        ? filedText(other, one.side)
        : getString("synthesis-put-back");
    }, true);
  }

  /** the one that a question would change places with */
  const beside = ({ id }: Question, by: number): string | undefined =>
    order[order.indexOf(id) + by];

  /** Past the next question in sight; the search may hide some between. */
  function shift(question: Question, by: number) {
    const next = beside(question, by);
    if (!next) return;
    const at = (id: string) => now().questions.findIndex((q) => q.id === id);
    const to = at(next);
    act(() => {
      change((one) => moveQuestion(one, question.id, to - at(question.id)));
      return getString("synthesis-question-moved", { args: { at: to + 1 } });
    }, false);
    doc.activeElement
      ?.closest(".zest-question")
      ?.scrollIntoView?.({ block: "nearest" });
  }

  function remove({ id }: Question) {
    const before = now().loose.length;
    act(() => {
      change((one) => removeQuestion(one, id));
      return getString("synthesis-question-deleted", {
        args: { count: now().loose.length - before },
      });
    }, true);
    if (!node.contains(doc.activeElement)) focus();
  }

  /** All may have been drawn anew under the menu: what stands there now. */
  const again = ({ node: { dataset } }: Place) => named(dataset.focus!);

  const verdictLines = (run: (accepted: boolean) => void): MenuLines => [
    {
      label: getString("synthesis-ai-accept"),
      key: "A",
      run: () => run(true),
    },
    {
      label: getString("synthesis-ai-ignore"),
      key: "X",
      run: () => run(false),
    },
    "separator",
  ];

  const menuOf = (stop: Place): MenuLines =>
    isHeld(stop)
      ? evidenceLines(stop)
      : isHinted(stop)
        ? hintLines(stop)
        : stop.question
          ? linesOf(stop, stop.question)
          : [];

  const sidesBut = (here: Side, run: (side: Side) => unknown) =>
    sideLines(
      run,
      (side) =>
        getString("synthesis-to-side", {
          args: { side: getString(`synthesis-side-${side}`) },
        }),
      true,
    ).filter((_, i) => SIDES[i] !== here);

  const hintLines = (stop: Hinted): MenuLines => [
    ...passageLines(stop.row, deeds),
    ...verdictLines((accepted) => decide(accepted, again(stop))),
    ...sidesBut(stop.hint.hint!.side, (side) => decide(side, again(stop))),
    {
      label: getString("synthesis-file-in"),
      menu: questionLines(now().questions, (question, side) =>
        act(() => sorting.put(question, stop.hint, side), true),
      ),
    },
  ];

  function evidenceLines(stop: Held): MenuLines {
    const { question, one, row } = stop;
    const { id } = question;
    const { ref, side: here } = one;
    const { questions } = now();
    const others = questions.filter((each) => each.id !== id);
    const without = others.filter(
      ({ evidence }) => !evidence.some((each) => each.ref === ref),
    );
    const to = (
      label: FluentMessageId,
      list: Question[],
      run: (question: Question, side: Side) => string,
    ) => ({
      label: getString(label),
      disabled: !list.length,
      menu: questionLines(list, (other, side) =>
        act(() => run(other, side), true),
      ),
    });
    const lines: MenuLines = [
      ...passageLines(row, deeds),
      ...sidesBut(here, (side) => move(side, stop)),
      to("synthesis-to-question", others, (other, side) =>
        sorting.move(question, ref, other, side),
      ),
      to("synthesis-also-in", without, (other, side) =>
        sorting.put(other, { ref, was: one.was }, side),
      ),
      {
        label: getString("synthesis-to-pool"),
        key: removalKey(),
        run: () => putBack(stop),
      },
    ];
    if (row && here !== "limits") {
      lines.push("separator", {
        label: getString("synthesis-figure-edit"),
        key: "F2",
        run: () => again(stop)?.edit?.(),
      });
      if (one.figure !== undefined)
        lines.push({
          label: getString("synthesis-figure-own"),
          run: () =>
            act(() => {
              change((all) => setFigure(all, id, ref, undefined));
              return keyFigure(row.text, row.comment);
            }, false),
        });
    }
    return lines;
  }

  function linesOf(stop: Place, question: Question): MenuLines {
    const alt = Zotero.isMac ? "⌥" : "Alt+";
    const title = `question-${question.id}`;
    const lines: MenuLines = [
      ...(stop.decide
        ? verdictLines((accepted) => again(stop)?.decide?.(accepted))
        : []),
      {
        label: getString("synthesis-question-edit"),
        key: stop.node.dataset.focus === title ? "F2" : undefined,
        run: () => named(title)?.edit?.(),
      },
      {
        label: getString("synthesis-question-up"),
        key: `${alt}↑`,
        disabled: !beside(question, -1),
        run: () => shift(question, -1),
      },
      {
        label: getString("synthesis-question-down"),
        key: `${alt}↓`,
        disabled: !beside(question, 1),
        run: () => shift(question, 1),
      },
    ];
    if (note)
      lines.push("separator", {
        label: getString("synthesis-question-note"),
        run() {
          const as = now().questions.find(({ id }) => id === question.id);
          if (as) note(as);
        },
      });
    if (canCheck(question))
      lines.push("separator", {
        label: getString("synthesis-ai-check"),
        disabled: ai.busy,
        run: () => ai.write(question.id, "check"),
      });
    lines.push("separator", {
      label: getString("synthesis-question-delete"),
      run: () => remove(question),
    });
    return lines;
  }

  function focus() {
    const field = node.querySelector<HTMLElement>('[data-focus="first"]');
    (field ?? keys.tab?.node)?.focus();
  }

  return {
    node,
    find,
    /** Show what stands for an annotation in a question, and go there. */
    show({ question, ref }: Placed) {
      wanted = `proof-${question.id}-${ref}`;
      changed();
    },
    move(side: Side) {
      const at = keys.of(doc.activeElement);
      if (isHinted(at)) decide(side, at);
      else move(side);
    },
    decide(accepted: boolean) {
      const at = keys.of(doc.activeElement);
      if (at?.decide) {
        if (aiEnabled()) at.decide(accepted);
      } else decide(accepted, at);
    },
    /**
     * To the first suggestion, or where something was asked for a question;
     * false when none is in sight.
     */
    toHint(id?: string) {
      const places = keys.lines.flat(2).filter((each) => !hidden(each));
      const at = (name: string) => (each: Place) =>
        each.node.dataset.focus === name;
      const open = places.filter(({ hint, decide }) => hint || decide);
      const first = id
        ? (open.find(({ question }) => question?.id === id) ??
          places.find(at(`draft-${id}`)) ??
          places.find(at(`conclusion-${id}`)))
        : open[0];
      if (first) go(first);
      return !!first;
    },
    /** whether a draft can be asked for now may be another answer */
    syncWrite() {
      for (const button of node.querySelectorAll(".zest-question-write"))
        syncWrite(button);
    },
    putBack: () => putBack(),
    paint: changed,
    /** false while what is asked for can be seen from here */
    concerns: (ids: Set<number>) =>
      missing || [...ids].some((id) => sources.has(id)),
    /** the paper of the passage at hand */
    chosen: () =>
      keys.tab?.row &&
      (Zotero.Items.get(keys.tab.row.itemID) as Zotero.Item | undefined),
    focus,
    /** A new question, which the search would hide. */
    ask() {
      find.clear();
      const last = keys.lines.at(-1)?.[0][0];
      (last?.node.dataset.focus === "new" ? last.press : focus)?.();
    },
    setActive(value: boolean) {
      active = value;
      changed();
    },
    dispose() {
      disposed = true;
      stopFollowing();
      paint.dispose();
      node.remove();
    },
  };
}

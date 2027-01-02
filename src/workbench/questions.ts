import type { FluentMessageId } from "../../typings/i10n";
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
  moveQuestion,
  removeQuestion,
  setFigure,
  SIDES,
  write,
  type Evidence,
  type Question,
  type Side,
  type Synthesis,
} from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import { setHue, type Hue } from "../ui/hues";
import { icon, iconButton } from "../ui/icons";
import { openPopup, type MenuLines } from "../ui/popup";
import { afterPress } from "../ui/press";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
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
  sideLines,
  type PassageDeeds,
  type Placed,
  type Sorting,
} from "./sorting";

/** as they stand from left to right, and below a question that is open */
const COLUMNS: readonly Side[] = ["against", "for", "limits"];
const SIDE_HUES: Partial<Record<Side, Hue>> = {
  for: "blue",
  against: "orange",
};
/** the column of the keys for what stands beside other passages */
const RIGHT = 4;
/** a comment this short is a label: "主要终点" says less than the passage */
const LABEL = 3;

type Papers = Entry<Evidence>[][];
interface Shown {
  question: Question;
  sides: Record<Side, Papers>;
}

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
}

/** How much there is to read, to give it its share of the width. */
const wordCount = (papers: Papers) =>
  papers
    .flat()
    .reduce(
      (sum, { one, row }) =>
        sum +
        (row ? row.text.length + row.comment.length + 20 : one.was.length),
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
    const { questions, loose } = now();
    const all = questions.map((question): Shown => {
      const of = (side: Side) => papersOf(question, side);
      return {
        question,
        sides: { for: of("for"), against: of("against"), limits: of("limits") },
      };
    });
    follow([
      ...all.flatMap(({ sides }) => Object.values(sides).flat(2)),
      ...loose.map(look),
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

  const wordsOf = ({ question, sides }: Shown) =>
    [
      question.text,
      question.conclusion,
      ...Object.values(sides)
        .flat(2)
        .map(({ one, row }) =>
          row
            ? `${paperName(row)} ${row.searchText} ${one.figure ?? ""}`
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

  function line({ question, sides }: Shown) {
    const { id, evidence } = question;
    const stops: Place[][] = [[], [], [], []];
    const isOpen = (isDetail() || opened.has(id)) && evidence.length > 0;
    const box = el("section", `zest-question${isOpen ? " open" : ""}`);
    box.setAttribute("role", "rowgroup");
    const row = el("div", "zest-question-row");
    row.setAttribute("role", "row");
    row.append(asked(stops, question, isOpen));
    box.append(row);
    if (isDetail()) {
      row.classList.add("zest-question-alone");
      if (!isOpen) row.append(nothing(stops, question, 0));
      keys.lines.push(stops);
      if (isOpen) box.append(passages(question, sides));
      return box;
    }
    for (const side of COLUMNS) {
      const cell = el("div", `zest-question-side zest-question-${side}`);
      cell.setAttribute("role", "gridcell");
      for (const entries of sides[side])
        cell.append(proof(stops, question, side, entries));
      if (!evidence.length && side === "for")
        cell.append(nothing(stops, question, 2));
      row.append(cell);
    }
    keys.lines.push(stops);
    if (isOpen) box.append(passages(question, sides));
    return box;
  }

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
  function asked(stops: Place[][], question: Question, isOpen: boolean) {
    const { id, text, conclusion, evidence } = question;
    const box = el("div", "zest-question-asked");
    box.setAttribute("role", "rowheader");
    const title = together(el("h3", "zest-question-text"), text);
    title.title = isDetail()
      ? `${getString("synthesis-question-edit")} (F2)`
      : getString("synthesis-question-tip");
    title.setAttribute("role", "button");
    if (evidence.length && !isDetail())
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
      if (!evidence.length) return;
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
    { one, row, why }: Entry<Evidence>,
    /** of the paper that is named above */
    more: boolean,
  ): Omit<Place, "at"> {
    const line = el("div", "zest-proof-line");
    line.setAttribute("role", "button");
    const point = () => {
      opened.add(id);
      wanted = `passage-${id}-${one.ref}`;
      changed();
    };
    const label = (...parts: string[]) => {
      line.setAttribute(
        "aria-label",
        [getString(`synthesis-side-${side}`), ...parts]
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
      return { node: line, enter: point, press: point };
    }
    const { text, comment, type, page: at } = row;
    const name = more ? shortPage(at) : paperName(row);
    const words = text || comment || wordless(type);
    const found = side === "limits" ? "" : keyFigure(text, comment);
    const figure = el(
      "span",
      "",
      side === "limits"
        ? comment.trim().length > LABEL
          ? comment
          : words
        : (one.figure ?? found),
    );
    if (more && side === "limits") line.append(figure);
    else line.append(el(more ? "span" : "b", "", name), " ", figure);
    label(
      `${paperName(row)} · ${shortPage(at)}`,
      side === "limits" ? "" : (one.figure ?? found),
      words,
    );
    return {
      node: line,
      row,
      enter: () => open(row),
      press: point,
      edit:
        side === "limits"
          ? undefined
          : () => edit(figure, figureEdit(id, one, row)),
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
  function passages(question: Question, sides: Shown["sides"]) {
    const box = el("div", "zest-question-passages");
    box.setAttribute("role", "row");
    // below the cells it is as they are; alone it begins with what is for it
    const facing = (isDetail() ? SIDES : COLUMNS).filter(
      (side) => side !== "limits" && sides[side].length,
    );
    if (facing.length) {
      const stops: Place[][] = [[], [], [], [], []];
      const pair = el("div", "zest-question-facing");
      const [left, right] = facing.map((side) => wordCount(sides[side]));
      if (right)
        pair.style.setProperty(
          "--zest-share",
          `${Math.round(100 * Math.min(0.68, Math.max(0.32, left / (left + right))))}%`,
        );
      facing.forEach((side, i) =>
        pair.append(block(stops, i ? RIGHT : 0, question, side, sides[side])),
      );
      box.append(pair);
      keys.lines.push(stops);
    }
    if (sides.limits.length) {
      const stops: Place[][] = [[]];
      box.append(block(stops, 0, question, "limits", sides.limits));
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

  function passage(
    stops: Place[][],
    column: number,
    question: Question,
    side: Side,
    { one, row, why }: Entry<Evidence>,
  ) {
    const { id } = question;
    const box = el("p", "zest-question-passage");
    // below the cells the figure stands above
    let change = () => named(`proof-${id}-${one.ref}`)?.edit?.();
    if (row) {
      const { text, comment, type } = row;
      const source = sourceButton(doc, row);
      source.tabIndex = -1;
      // in the colour of its side: here a colour says nothing else
      source.classList.add("zest-annot-source");
      box.append(source, " ", text || comment || wordless(type));
      if (text && comment)
        box.append(" ", el("span", "zest-page-note", comment));
      if (isDetail() && side !== "limits") {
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
    } else
      box.append(
        el(
          "span",
          "zest-page-note",
          [one.was, absenceText(why)].filter(Boolean).join(" · "),
        ),
      );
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
    { value, label, hint, save, gone, empty, name }: Edit,
    /** what stands here when nobody writes */
    words: HTMLElement = el("span"),
  ) {
    const step = Symbol("writing");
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
      cancel: () => !empty?.() && change((one) => save(one, value)),
      done(here, text) {
        if (disposed) return;
        field = undefined;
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

  const menuOf = (stop: Place): MenuLines =>
    isHeld(stop)
      ? evidenceLines(stop)
      : stop.question
        ? linesOf(stop, stop.question)
        : [];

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
      ...sideLines(
        (side) => move(side, stop),
        (side) =>
          getString("synthesis-to-side", {
            args: { side: getString(`synthesis-side-${side}`) },
          }),
        true,
      ).filter((_, i) => SIDES[i] !== here),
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
    move: (side: Side) => move(side),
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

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
  setFigure,
  write,
  type Evidence,
  type Question,
  type Side,
  type Synthesis,
} from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import { hueOf, setHue, type Hue } from "../ui/hues";
import { icon } from "../ui/icons";
import { afterPress } from "../ui/press";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { libraryAt } from "../views/places";
import { pageElements, type pageFrame } from "./dom";
import { editLine } from "./editLine";
import { GridKeys, type Stop } from "./gridKeys";
import type { WorkbenchContext } from "./page";
import { paperName, shortPage, sourceButton } from "./passages";
import { newQuestion, type Placed, type Sorting } from "./sorting";

/** as they stand from left to right, and below a question that is open */
const COLUMNS: readonly Side[] = ["against", "for", "limits"];
const SIDE_HUES: Partial<Record<Side, Hue>> = {
  for: "blue",
  against: "orange",
};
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

/**
 * 证据分布: a line per question, what speaks against it and for it on either
 * side of the middle, every paper once on a side. The passages themselves open
 * below, and everything is written where it stands.
 */
export function createQuestions(
  win: Window,
  context: WorkbenchContext,
  page: ReturnType<typeof pageFrame>,
  {
    opened,
    sorting,
    aim,
    open,
    gather,
    sorted,
  }: {
    /** the questions whose passages are in sight */
    opened: Set<string>;
    sorting: Sorting;
    /** the reader is at this question: what comes next is for it */
    aim(id: string): void;
    open(row: MatrixRow): void;
    /** go and pick passages, for this question */
    gather(question?: Question): void;
    /** what has happened to a passage; `away`: it can't be seen here now */
    sorted(text: string, away: boolean): void;
  },
) {
  const doc = win.document;
  const { el, action, search } = pageElements(doc);
  const node = el("div", "zest-questions");
  node.setAttribute("role", "grid");
  node.setAttribute("aria-label", getString("synthesis-view-map"));
  const keys = new GridKeys<Place>(node);
  const paint = afterPress(node, draw);
  const awaitLibrary = libraryWaiter(() => changed());
  let active = false;
  let disposed = false;
  /** something is being written: nothing is drawn until that is over */
  let writing = false;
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

  /* ---- drawing ---- */

  function changed() {
    if (active && !disposed) paint();
  }

  function draw() {
    if (writing || disposed) return;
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
    const { scrollTop } = node;
    const { again, focus } = keys.reset();
    node.textContent = "";
    node.hidden = !shown.length && !!questions.length;
    if (questions.length) {
      node.append(head());
      for (const each of shown) node.append(line(each));
      node.append(adding());
    } else node.append(first());
    node.scrollTop = scrollTop;
    again();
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

  /** In a narrow window an open question has its limits only below it. */
  function named(name: string): Place | undefined {
    const each = (wantedName: string) =>
      keys.lines
        .flat(2)
        .find(({ node: box }) => box.dataset.focus === wantedName);
    const found = each(name);
    return found && hidden(found)
      ? (each(name.replace(/^proof/, "passage")) ?? found)
      : found;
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
    const isOpen = opened.has(id) && evidence.length > 0;
    const box = el("section", `zest-question${isOpen ? " open" : ""}`);
    box.setAttribute("role", "rowgroup");
    const row = el("div", "zest-question-row");
    row.setAttribute("role", "row");
    row.append(asked(stops, question, isOpen));
    for (const side of COLUMNS) {
      const cell = el("div", `zest-question-side zest-question-${side}`);
      cell.setAttribute("role", "gridcell");
      for (const entries of sides[side])
        cell.append(proof(stops, question, side, entries));
      if (!evidence.length && side === "for")
        cell.append(nothing(stops, question));
      row.append(cell);
    }
    box.append(row);
    if (isOpen) box.append(passages(stops, question, sides));
    keys.lines.push(stops);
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
    const title = el("h3", "zest-question-text", text);
    title.title = getString("synthesis-question-tip");
    title.setAttribute("role", "button");
    if (evidence.length) title.setAttribute("aria-expanded", String(isOpen));
    const turn = () => {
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
        edit: () =>
          edit(title, {
            value: text,
            label: "synthesis-question",
            hint: "synthesis-question-hint",
            // a question can't go by being emptied
            save: (one, next) => write(one, id, { text: next.trim() || text }),
          }),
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
    box.append(title, answer);
    return box;
  }

  /** Where the evidence of a question will be, as long as there is none. */
  function nothing(stops: Place[][], question: Question) {
    const run = () => gather(question);
    const button = action(getString("synthesis-gather"), {
      name: "gather",
      run,
    });
    const name = `gather-${question.id}`;
    stop(stops, 2, { node: button, question, enter: run }, name);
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
      // "Forde 2022 · 1973 页: Median…"
      const [name] = one.was.split(/ · |: /);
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
          : () =>
              edit(figure, {
                value: one.figure ?? found,
                label: "synthesis-figure",
                // what the passage says itself goes on following it
                save: (all, next) =>
                  setFigure(
                    all,
                    id,
                    one.ref,
                    next.trim() === found ? undefined : next,
                  ),
              }),
    };
  }

  /** The passages of a question in full, side by side with nothing. */
  function passages(
    stops: Place[][],
    question: Question,
    sides: Shown["sides"],
  ) {
    const { id } = question;
    const line = el("div", "zest-question-passages");
    line.setAttribute("role", "row");
    const cell = el("div");
    cell.setAttribute("role", "gridcell");
    line.append(cell);
    for (const side of COLUMNS)
      sides[side].flat().forEach(({ one, row, why }, i) => {
        const box = el("p", "zest-question-passage");
        if (!i)
          box.append(
            el(
              "span",
              "zest-page-note",
              getString(
                side === "limits"
                  ? "synthesis-limits"
                  : `synthesis-side-${side}`,
              ),
            ),
            " ",
          );
        if (row) {
          const { text, comment, type, color } = row;
          const source = sourceButton(doc, row);
          source.tabIndex = -1;
          source.classList.add("zest-annot-source");
          setHue(source, hueOf(color));
          box.append(source, " ", text || comment || wordless(type));
          if (text && comment)
            box.append(" ", el("span", "zest-page-note", comment));
        } else {
          box.append(
            el(
              "span",
              "zest-page-note",
              [one.was, absenceText(why)].filter(Boolean).join(" · "),
            ),
          );
        }
        cell.append(box);
        stop(
          stops,
          0,
          { node: box, row, question, one, enter: () => row && open(row) },
          `passage-${id}-${one.ref}`,
        );
      });
    return line;
  }

  /* ---- writing ---- */

  interface Edit {
    value: string;
    label: FluentMessageId;
    hint?: FluentMessageId;
    save(one: Synthesis, text: string): Synthesis;
    /** there is nothing that Escape could take back */
    empty?(): boolean;
    /** where the keys go afterwards, if not to where they came from */
    name?(): string;
  }

  /** Every letter is kept at once; all of it is one step to take back. */
  function field(
    { value, label, hint, save, empty, name }: Edit,
    /** what stands here when nobody writes */
    words: HTMLElement = el("span"),
  ) {
    const step = Symbol("writing");
    const line = editLine(doc, {
      value,
      label: getString(label),
      hint: hint && getString(hint),
      typed(text) {
        writing = true;
        change((one) => save(one, text), step);
      },
      cancel: () => !empty?.() && change((one) => save(one, value)),
      done(here, text) {
        if (disposed) return;
        writing = false;
        if (here && name) line.input.dataset.focus = name();
        if (!here) {
          // left for something else that may begin before all is drawn anew
          words.textContent = text || words.textContent;
          line.node.replaceWith(words);
        }
        paint();
      },
    });
    return line;
  }

  function edit(words: HTMLElement, options: Edit) {
    if (writing) return;
    const line = field(options, words);
    const place = words.closest("[data-focus]") as HTMLElement;
    line.input.dataset.focus = place.dataset.focus;
    writing = true;
    words.replaceWith(line.node);
    line.focus();
  }

  /** What is typed here is a question from its first letter on. */
  function asking(name: "first" | "new") {
    const { id, save } = newQuestion();
    const there = (one: Synthesis) => one.questions.some((q) => q.id === id);
    const line = field({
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
    return line;
  }

  function adding() {
    const line = el("div", "zest-question-add");
    line.setAttribute("role", "row");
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
    line.append(cell);
    const ask = () => {
      if (writing) return;
      const field = asking("new");
      writing = true;
      cell.replaceChildren(field.node);
      field.focus();
      line.scrollIntoView?.({ block: "nearest" });
    };
    const stops: Place[][] = [[]];
    stop(stops, 0, { node: button, enter: ask, press: ask }, "new");
    keys.lines.push(stops);
    return line;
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
  function go(stop: Place) {
    keys.enter(stop);
    stop.node.focus();
    if (stop.question) aim(stop.question.id);
    const item = stop.row && Zotero.Items.get(stop.row.itemID);
    if (item) context.paper.choose(item);
  }

  const hidden = ({ node: each }: Place) => each.checkVisibility?.() === false;

  const pressed = guard("question key", (event: KeyboardEvent) => {
    const stop = keys.of(event.target as Node);
    const { key, metaKey, ctrlKey, altKey, shiftKey } = event;
    if (!stop || metaKey || ctrlKey || altKey || shiftKey) return;
    if (key === "Enter") stop.enter();
    else if (key === " ") (stop.press ?? stop.enter)();
    else if (key === "F2") stop.edit?.();
    else {
      let to = keys.next(stop.at, key);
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
  node.addEventListener("mousedown", (event) => {
    const stop = stopOf(event);
    if (stop) go(stop);
  });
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
      const { row } = stopOf(event) ?? {};
      if (row) open(row);
    }),
  );
  const stopFollowing = syntheses.onChange((news) => {
    if (news !== "file") changed();
  });

  /** the evidence that has the keyboard */
  function held() {
    const stop = keys.of(doc.activeElement);
    return stop?.question && stop.one
      ? {
          question: stop.question,
          one: stop.one,
          name: stop.node.dataset.focus,
        }
      : undefined;
  }

  return {
    node,
    find,
    /** Show what stands for an annotation in a question, and go there. */
    show({ question, ref }: Placed) {
      wanted = `proof-${question.id}-${ref}`;
      changed();
    },
    /** To another side of its question; the keyboard goes along. */
    move(side: Side) {
      const at = held();
      if (!at || at.one.side === side) return;
      const text = sorting.put(at.question, at.one, side);
      const now = named(at.name!);
      if (now) go(now);
      sorted(text, false);
    },
    putBack() {
      const at = held();
      if (!at) return;
      const other = sorting.putBack(at.question, at.one.ref);
      const one = other?.evidence.find(({ ref }) => ref === at.one.ref);
      sorted(
        other && one
          ? filedText(other, one.side)
          : getString("synthesis-put-back"),
        true,
      );
    },
    paint: changed,
    /** false while what is asked for can be seen from here */
    concerns: (ids: Set<number>) =>
      missing || [...ids].some((id) => sources.has(id)),
    /** the paper of the passage at hand */
    chosen: () =>
      keys.tab?.row &&
      (Zotero.Items.get(keys.tab.row.itemID) as Zotero.Item | undefined),
    focus() {
      const field = node.querySelector<HTMLElement>('[data-focus="first"]');
      (field ?? keys.tab?.node)?.focus();
    },
    ask() {
      const last = keys.lines.at(-1)?.[0][0];
      (last?.node.dataset.focus === "new" ? last.press : this.focus)?.();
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

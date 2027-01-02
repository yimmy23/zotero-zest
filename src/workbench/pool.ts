import {
  aiCard,
  askAI,
  dropResult,
  newSession,
  redrawResult,
  stopSession,
} from "../ai/card";
import { aiEnabled } from "../ai/service";
import { GROUPS } from "../ai/tasks";
import type { MatrixRow } from "../annots/matrixModel";
import { picksOf } from "../annots/picks";
import { canCreateNote } from "../annots/toNote";
import { annotationCard, openAnnotation } from "../panes/annotSection";
import {
  absenceText,
  byPaper,
  libraryWaiter,
  type Entry,
} from "../synthesis/evidence";
import { dropLoose, type Loose, type Side } from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import { hueOf, setHue } from "../ui/hues";
import { icon, iconButton, menuIcon } from "../ui/icons";
import type { NoticeStack } from "../ui/notices";
import { openPopup, type MenuLines } from "../ui/popup";
import { afterPress } from "../ui/press";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { libraryAt } from "../views/places";
import {
  citedRows,
  comparisonText,
  prepareComparison,
  type Compared,
} from "./compare";
import { pageElements } from "./dom";
import { editLine } from "./editLine";
import type { createExporter } from "./exporter";
import { GridKeys, type Stop } from "./gridKeys";
import type { Notes } from "./notes";
import type { WorkbenchContext } from "./page";
import { sourceButton } from "./passages";
import {
  newQuestion,
  passageLines,
  questionLines,
  removalKey,
  shortQuestion,
  SIDE_KEYS,
  sideLines,
  type PassageDeeds,
  type Sorting,
} from "./sorting";

interface Place extends Stop {
  entry: Entry;
}

/**
 * 未归类: the annotations that no question has yet, beside every view, and the
 * question they are given to. They may be from papers outside the scope.
 */
export function createPool(
  win: Window,
  context: WorkbenchContext,
  {
    notices,
    exporter,
    notes,
    sorting,
    deeds,
    file,
    aimed,
    leave,
    unfold,
    written,
    act,
  }: {
    notices: NoticeStack;
    exporter: ReturnType<typeof createExporter>;
    notes: Notes;
    sorting: Sorting;
    deeds: PassageDeeds;
    file(one: Loose, side: Side): void;
    /** another question is the one they are given to */
    aimed(): void;
    /** the keyboard has nothing left to stand on here */
    leave(): void;
    /** bring it in sight, as something is to be written here */
    unfold(): void;
    /** a question is no longer being written here */
    written(): void;
    /** changes something, and tells what it answers; `show`: in sight too */
    act(change: () => string, show: boolean): void;
  },
) {
  const doc = win.document;
  const { el, action } = pageElements(doc);
  const picks = picksOf(context.host);
  const session = newSession<Compared>();
  let entries: Entry[] = [];
  /** it is out of sight, and not read again until it is needed */
  let stale = true;
  let disposed = false;
  let field: ReturnType<typeof editLine> | undefined;
  /** what waits for the question that is written there */
  let after: (() => void) | undefined;
  const awaitLibrary = libraryWaiter(() => {
    if (!disposed) refresh();
  });

  const node = el("aside", "zest-inspector zest-pool");
  node.hidden = true;
  node.setAttribute("aria-label", getString("synthesis-pool"));
  const title = el("h2");
  const more = iconButton(
    doc,
    "more",
    getString("synthesis-more"),
    "zest-btn",
    15,
  );
  more.setAttribute("aria-haspopup", "menu");
  const head = el("div", "zest-pool-head");
  head.append(title, more);
  const body = el("div", "zest-pool-body");
  // what scrolls would be a Tab stop of its own
  body.tabIndex = -1;
  const empty = el("p", "zest-pool-empty", getString("synthesis-pool-empty"));
  const list = el("div", "zest-pool-list");
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", getString("synthesis-pool"));
  const comparison = el("section", "zest-compare");
  comparison.setAttribute("aria-label", getString("ai-compare-title"));
  body.append(empty, list, comparison);
  const foot = el("div", "zest-pool-foot");
  node.append(head, body, foot);
  const keys = new GridKeys<Place>(list);
  const paint = afterPress(list, draw);

  const rows = () => {
    if (stale) read();
    return entries.flatMap(({ row }) => row ?? []);
  };

  /* ---- what can be done with all of them ---- */

  function clear() {
    const count = picks.ids.length;
    act(() => {
      picks.clear();
      return getString("synthesis-cleared", { args: { count } });
    }, true);
    leave();
  }

  function moreLines(): MenuLines {
    const from = rows();
    const disabled = !from.length;
    const lines: MenuLines = [
      {
        label: getString("matrix-copy-md"),
        image: menuIcon("copy"),
        disabled,
        run: () => exporter.run("copy", from),
      },
    ];
    if (canCreateNote())
      lines.push({
        label: getString("synthesis-note"),
        image: menuIcon("note"),
        disabled,
        run: () => notes.fromRows(from),
      });
    if (aiEnabled())
      lines.push({
        label: getString("ai-compare"),
        image: menuIcon("ai"),
        disabled,
        run: () => askAI(session, () => prepareComparison(rows())),
      });
    lines.push("separator", {
      label: getString("synthesis-clear"),
      image: menuIcon("close"),
      disabled: !picks.ids.length,
      run: clear,
    });
    return lines;
  }
  more.addEventListener(
    "click",
    guard(
      "pool menu",
      () => void openPopup(win, moreLines(), { anchor: more }),
    ),
  );

  /* ---- the list ---- */

  function read() {
    stale = false;
    entries = byPaper(sorting.now().loose).flat();
    for (const { one, why } of entries)
      if (why === "unread") void awaitLibrary(libraryAt(one.ref));
  }

  function refresh() {
    if (node.hidden) {
      stale = true;
      return;
    }
    read();
    paint();
    redrawResult(session);
  }

  function draw() {
    if (disposed) return;
    const { scrollTop } = body;
    const held = list.contains(doc.activeElement);
    const { again, focus } = keys.reset();
    title.textContent = entries.length
      ? getString("synthesis-pool-count", { args: { count: entries.length } })
      : getString("synthesis-pool");
    list.textContent = "";
    for (const entry of entries) list.append(card(entry));
    list.hidden = !entries.length;
    empty.hidden = !list.hidden;
    body.scrollTop = scrollTop;
    again();
    enter(keys.tab ?? keys.lines[0]?.[0][0]);
    focus();
    if (held) keys.tab?.node.scrollIntoView?.({ block: "nearest" });
    paintFoot();
    if (held && !entries.length) leave();
  }

  function card(entry: Entry) {
    const { one, row, why } = entry;
    let box: HTMLElement;
    if (row) box = annotationCard(doc, row, sourceButton(doc, row));
    else {
      box = el("div", "zest-annot-card zest-pool-gone");
      box.append(el("div", "zest-annot-text", one.was));
      const reason = absenceText(why);
      if (reason) box.append(el("div", "zest-annot-comment", reason));
    }
    const actions = el("div", "zest-annot-actions");
    actions.append(
      iconButton(
        doc,
        "close",
        getString("synthesis-unpick"),
        "zest-btn zest-pool-remove",
        14,
      ),
    );
    box.append(actions);
    box.setAttribute("role", "listitem");
    box.dataset.focus = `pool-${one.ref}`;
    // one Tab stop for all; the keys do what these do
    for (const button of box.querySelectorAll("button")) button.tabIndex = -1;
    const line: Place[][] = [[]];
    keys.add(line, 0, { node: box, entry }, keys.lines.length);
    keys.lines.push(line);
    return box;
  }

  /** The one that the buttons below are about, also without the keyboard. */
  function enter(stop: Place | undefined) {
    keys.tab?.node.removeAttribute("aria-current");
    keys.enter(stop);
    stop?.node.setAttribute("aria-current", "true");
  }

  function go(stop: Place) {
    enter(stop);
    const item = stop.entry.row && Zotero.Items.get(stop.entry.row.itemID);
    if (item) context.paper.choose(item);
  }

  function remove(stop = keys.tab) {
    if (!stop) return;
    act(() => {
      sorting.change((one) => dropLoose(one, stop.entry.one.ref));
      return getString("synthesis-unpicked");
    }, false);
  }

  const stopOf = (event: Event) =>
    keys.of((event.target as Element).closest?.(".zest-annot-card"));
  list.addEventListener("mousedown", (event) => {
    const stop = stopOf(event);
    if (stop) go(stop);
  });
  list.addEventListener("focusin", (event: Event) => {
    const stop = stopOf(event);
    if (stop && stop !== keys.tab) enter(stop);
  });
  list.addEventListener(
    "click",
    guard("pool remove", (event: Event) => {
      const stop = stopOf(event);
      if (!stop || !(event.target as Element).closest(".zest-pool-remove"))
        return;
      // from the row itself the keyboard finds what takes its place
      stop.node.focus();
      remove(stop);
    }),
  );
  const open = ({ entry: { row } }: Place) => row && void openAnnotation(row);
  list.addEventListener(
    "dblclick",
    guard("pool open", (event: Event) => {
      const stop = stopOf(event);
      if (stop && !(event.target as Element).closest("button")) open(stop);
    }),
  );
  /** To any question, without making it the one the buttons are for. */
  function menuOf(stop: Place): MenuLines {
    const { one, row } = stop.entry;
    const { questions } = sorting.now();
    return [
      ...passageLines(row, deeds),
      {
        label: getString("synthesis-file-in"),
        menu: questions.length
          ? questionLines(questions, (question, side) =>
              act(() => sorting.put(question, one, side), true),
            )
          : // it is asked for first
            sideLines((side) => file(one, side)),
      },
      {
        label: getString("synthesis-unpick"),
        key: removalKey(),
        run: () => remove(stop),
      },
    ];
  }
  list.addEventListener(
    "contextmenu",
    guard("pool menu", (event: Event) => {
      const stop = stopOf(event);
      if (!stop) return;
      event.preventDefault();
      go(stop);
      stop.node.focus();
      const { screenX, screenY } = event as MouseEvent;
      openPopup(win, menuOf(stop), { screenX, screenY });
    }),
  );
  list.addEventListener(
    "keydown",
    guard("pool key", (event: Event) => {
      const { key, metaKey, ctrlKey, altKey } = event as KeyboardEvent;
      const stop = keys.of(event.target as Node);
      if (!stop || metaKey || ctrlKey || altKey) return;
      if (key === "Enter") open(stop);
      else if (key === " ")
        stop.node
          .querySelector<HTMLButtonElement>(".zest-annot-expand")
          ?.click();
      else {
        const to = keys.next(stop.at, key);
        if (!to) return;
        go(to);
        to.node.focus();
      }
      event.preventDefault();
    }) as EventListener,
  );

  /* ---- the question they are given to ---- */

  const aim = el("button", "zest-pool-target");
  aim.type = "button";
  aim.dataset.focus = "pool-target";
  aim.setAttribute("aria-haspopup", "menu");
  const asked = el("span");
  aim.append(asked, icon(doc, "chevron", 14));
  aim.addEventListener(
    "click",
    guard("pool target", () => choose(aim)),
  );
  const sides = el("div", "zest-pool-sides");
  const buttons = Object.entries(SIDE_KEYS).map(([key, side]) => {
    const text = getString(`synthesis-side-${side}`);
    const button = action(text, { name: side, run: () => fileThis(side) });
    button.classList.add("zest-btn-fill");
    button.title = `${text} (${key})`;
    return button;
  });
  sides.append(...buttons);
  foot.append(aim, sides);

  function paintFoot() {
    for (const button of buttons) button.disabled = !keys.tab;
    if (field) return;
    const text = sorting.target()?.text;
    asked.textContent = text ?? getString("synthesis-question-hint");
    aim.title = `${getString("synthesis-target")} (Q)${text ? `\n${text}` : ""}`;
    aim.setAttribute(
      "aria-label",
      getString("synthesis-colon", {
        args: {
          before: getString("synthesis-target"),
          after: asked.textContent!,
        },
      }),
    );
  }

  function fileThis(side: Side) {
    const stop = keys.tab;
    if (!stop) return;
    file(stop.entry.one, side);
    if (!keys.tab && node.contains(doc.activeElement)) leave();
  }

  /** Choose the question, or write the first one. */
  function choose(anchor: HTMLElement) {
    const { questions } = sorting.now();
    if (!questions.length) return ask();
    const current = sorting.target();
    openPopup(
      win,
      [
        ...questions.map((question) => ({
          label: shortQuestion(question),
          type: "radio" as const,
          checked: question.id === current?.id,
          run: () => {
            sorting.aim(question.id);
            aimed();
          },
        })),
        "separator",
        { label: getString("synthesis-question-new"), run: () => ask() },
      ],
      { anchor },
    );
  }

  /** `then` is what waits for the question; it is off when none is written. */
  function ask(then?: () => void) {
    // out of sight, the field would be there without the keyboard
    unfold();
    after = then ?? (field && after);
    if (field) return field.focus();
    const before = doc.activeElement as HTMLElement | null;
    const step = Symbol("question");
    const { id, save } = newQuestion();
    const line = (field = editLine(doc, {
      value: "",
      label: getString("synthesis-question"),
      hint: getString("synthesis-question-hint"),
      typed(text) {
        sorting.change((one) => save(one, text), step);
        sorting.aim(id);
      },
      // a step of its own: what was typed can be had back
      cancel: () => sorting.change((one) => save(one, "")),
      done(here, text) {
        if (disposed) return;
        field = undefined;
        const next = after;
        after = undefined;
        line.node.replaceWith(aim);
        aimed();
        if (here) {
          if (before?.isConnected && before !== doc.body) before.focus();
          else if (keys.tab) keys.tab.node.focus();
          else leave();
        }
        written();
        if (text) next?.();
      },
    }));
    aim.replaceWith(line.node);
    line.focus();
  }

  /* ---- 异同 ---- */

  function points(result: Compared, box: HTMLElement) {
    const { rows: sent, comparison: found } = result;
    const line = el("div", "zest-pane-head");
    line.append(
      el("h2", "", getString("ai-compare-title")),
      el("span", "zest-pane-count"),
    );
    const cited = citedRows(result);
    const quiet = (
      text: string,
      name: "copy" | "note" | "close",
      run: () => unknown,
    ) =>
      action(text, {
        name: `compare ${name}`,
        icon: name,
        quiet: true,
        focus: `compare-${name}`,
        run,
      });
    if (cited.length) {
      if (canCreateNote())
        line.append(
          quiet(getString("ai-compare-note"), "note", () =>
            notes.fromRows(cited, comparisonText(result)),
          ),
        );
      line.append(
        quiet(getString("ai-compare-copy"), "copy", () => {
          Zotero.Utilities.Internal.copyTextToClipboard(comparisonText(result));
          notices.show("copy", {
            kind: "done",
            text: getString("matrix-copied"),
            timeout: 3000,
          });
        }),
      );
    }
    line.append(
      quiet(getString("ai-compare-close"), "close", () => {
        dropResult(session);
        more.focus();
      }),
    );
    box.append(line);
    if (cited.length) {
      const table = el("div", "zest-compare-points");
      for (const group of GROUPS)
        found[group].forEach(({ point, sources }, i) => {
          const text = el("p", "zest-info-copyable", `${point} `);
          for (const source of sources) text.append(sourceLink(sent[source]));
          table.append(
            el("span", "", i ? "" : getString(`ai-compare-${group}`)),
            text,
          );
        });
      box.append(table);
    }
    box.append(
      el(
        "p",
        "zest-page-note",
        cited.length
          ? getString("ai-compare-found", { args: { count: sent.length } })
          : getString("ai-compare-none"),
      ),
    );
  }

  /** Written as at the head of its passage above, in the same colour. */
  function sourceLink(row: MatrixRow) {
    const link = sourceButton(doc, row);
    link.classList.add("zest-annot-source");
    setHue(link, hueOf(row.color));
    return link;
  }

  comparison.append(
    aiCard(doc, session, {
      button: getString("ai-compare"),
      headless: "bare",
      prepare: () => prepareComparison(rows()),
      show: points,
    }),
  );

  // a question is being reworded somewhere: its name here goes along
  const stopFollowing = syntheses.onChange((change) => {
    if (change === "typing" && !node.hidden) paintFoot();
  });

  return {
    node,
    get rows() {
      return rows();
    },
    /** the paper of the annotation at hand */
    chosen() {
      const row = keys.tab?.entry.row;
      return row && (Zotero.Items.get(row.itemID) as Zotero.Item | undefined);
    },
    /** the keyboard is in the field for a question */
    get writing() {
      return !!field && doc.activeElement === field.input;
    },
    get holdsFocus() {
      return node.contains(doc.activeElement);
    },
    show(open: boolean) {
      if (node.hidden === !open) return;
      const held = node.contains(doc.activeElement);
      node.hidden = !open;
      if (open && stale) refresh();
      else if (open) paintFoot();
      else if (held) leave();
    },
    /** whether one of these items is a passage here, its file or its paper */
    concerns: (ids: Set<number>) =>
      entries.some(
        ({ row }) =>
          // one that has gone can come back with anything
          !row ||
          ids.has(row.annotation.id) ||
          ids.has(row.attachment.id) ||
          ids.has(row.itemID),
      ),
    /** The list, or something in it, has changed. */
    refresh,
    paintFoot,
    /** These are of another synthesis: what was compared is not. */
    renew() {
      dropResult(session);
      paintFoot();
    },
    choose: (anchor?: HTMLElement) => choose(anchor ?? aim),
    ask,
    file: fileThis,
    remove: () => remove(),
    dispose() {
      disposed = true;
      stopFollowing();
      paint.dispose();
      stopSession(session);
      node.remove();
    },
  };
}

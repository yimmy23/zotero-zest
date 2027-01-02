import type { FluentMessageId } from "../../typings/i10n";
import type { MatrixRow } from "../annots/matrixModel";
import { looseOf, onPicksChange, pickIDOf, picksOf } from "../annots/picks";
import { paperCommands } from "../modules/paperMenu";
import { openAnnotation } from "../panes/annotSection";
import { openNotesFor } from "../panes/notesForm";
import { canCreateNote } from "../annots/toNote";
import type { Loose, Side, Synthesis } from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import type { NoticeStack } from "../ui/notices";
import { openPopup, type MenuLines } from "../ui/popup";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { continuePaper, copyPassage, revealPaper } from "./actions";
import { pageElements, pageFrame } from "./dom";
import { createChooser } from "./chooser";
import { createExporter, type ExportKind } from "./exporter";
import { pageKeys } from "./keys";
import { createMarks } from "./marksView";
import { createNotes } from "./notes";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import type { PassageTarget } from "./passages";
import { createPool } from "./pool";
import { createQuestions } from "./questions";
import {
  createSorting,
  SIDE_KEYS,
  type PassageDeeds,
  type Placed,
} from "./sorting";
import { createSuggestions } from "./suggestions";
import { watchPapers } from "./watch";

type View = "map" | "detail" | "marks";
const VIEWS: readonly View[] = ["map", "detail", "marks"];

interface Seen {
  view: View;
  /** the questions whose passages are in sight */
  opened: Set<string>;
  /** where 未归类 was opened or closed by the reader: beside a view, or below */
  pool: Partial<Record<View | `${View}-narrow`, boolean>>;
  /** the question that annotations are given to */
  target?: string;
}
/** What a main window was looking at, for when it opens the workbench again. */
const seen = new WeakMap<Window, Seen>();

/** how many annotations it has, each of them once */
const heldBy = ({ questions, loose }: Synthesis) =>
  new Set(
    [...questions.flatMap(({ evidence }) => evidence), ...loose].map(
      ({ ref }) => ref,
    ),
  ).size;

/** px: in a narrower window 未归类 is below, and only when asked for */
const NARROW = 760;

/**
 * 证据综合 / Evidence Synthesis: questions, and what several papers say for and
 * against an answer. 证据分布 shows all of it at a glance, 证据详情 what the
 * passages say; 标注 is where they are found and picked. Only the view in front does anything.
 */
export function mountSynthesis(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { el, action, separator, choice } = pageElements(doc);
  const page = pageFrame(win, "synthesis", getString("matrix-title"));
  const { notices } = page;
  const picks = picksOf(context.host);
  const exporter = createExporter(win, notices);
  const notes = createNotes(context, notices);
  const state: Seen = seen.get(context.host) ?? {
    view: "map",
    opened: new Set(),
    pool: {},
  };
  seen.set(context.host, state);
  let active = true;
  let disposed = false;
  const sorting = createSorting(context.host, state);
  let picked = new Set<string>();
  let placed = new Map<string, Placed>();

  /* ---- actions ---- */

  const failed = (name: string, text: FluentMessageId) =>
    notices.show(name, { kind: "error", text: getString(text), timeout: 8000 });
  const reveal = async (item = (pool.holdsFocus ? pool : front()).chosen()) => {
    if (item && !(await revealPaper(context, item)))
      failed("reveal", "reading-not-shown");
  };
  const open = async ({ row, item }: PassageTarget) => {
    if (row) await openAnnotation(row);
    else if (!(await continuePaper(context, item)))
      failed("resume", "reading-no-file");
  };
  const commands = paperCommands({
    notes: async (item) => {
      // the form is in the item pane, below the paper itself
      if (await revealPaper(context, item)) openNotesFor(context.host, item);
      else failed("reveal", "reading-not-shown");
    },
    reveal,
  });

  const deeds: PassageDeeds = {
    open: (row) => openAnnotation(row),
    reveal: ({ itemID }) => reveal(Zotero.Items.get(itemID) as Zotero.Item),
    copy: (row) => copyPassage(notices, row),
  };

  /* ---- the parts ---- */

  const marks = createMarks(win, context, page, {
    picks,
    isPicked: (id) => picked.has(id),
    placed(id) {
      const found = placed.get(id);
      return (
        found && { ...found, aimed: found.question.id === sorting.target()?.id }
      );
    },
    goTo,
    open: (target) => void open(target),
    reveal: (item) => void reveal(item),
    commands,
    arrived: () => recount(),
    painted: () => syncSave(),
  });
  const questions = createQuestions(win, context, page, {
    isDetail: () => state.view === "detail",
    opened: state.opened,
    sorting,
    aim(id) {
      sorting.aim(id);
      pool.paintFoot();
    },
    deeds,
    gather(question) {
      if (question) sorting.aim(question.id);
      turn("marks", true);
    },
    act,
    lost(text) {
      notices.show("lost", {
        kind: "error",
        text: getString("synthesis-lost", { args: { text } }),
        action: {
          label: getString("synthesis-lost-copy"),
          icon: "copy",
          run() {
            Zotero.Utilities.Internal.copyTextToClipboard(text);
            notices.hide("lost");
          },
        },
      });
    },
    elsewhere: () => pool.writing || chooser.writing,
    note: canCreateNote()
      ? (question) =>
          notes.fromQuestions({ ...sorting.now(), questions: [question] })
      : undefined,
    ai: {
      get busy() {
        return suggestions.busy;
      },
      write: (question, task) => suggestions.write(question, task),
    },
  });
  const front = () => (state.view === "marks" ? marks : questions);
  const pool = createPool(win, context, {
    exporter,
    notes,
    sorting,
    deeds,
    file,
    aimed() {
      pool.paintFoot();
      // what 标注 says of an annotation depends on it
      if (active && state.view === "marks") remark();
    },
    leave: () => front().focus(),
    unfold,
    written: questions.paint,
    act,
    suggest: {
      canAsk: (list, anew) => suggestions.canAsk(list, anew),
      get busy() {
        return suggestions.busy;
      },
      ask: (anew) => suggestions.ask(anew),
    },
  });
  const suggestions: ReturnType<typeof createSuggestions> = createSuggestions(
    win,
    page,
    {
      sorting,
      act,
      changed() {
        pool.paintSort();
        questions.syncWrite();
      },
      switched() {
        pool.refresh();
        questions.paint();
      },
      leave(question) {
        const found =
          state.view === "marks" ? pool.toHint() : questions.toHint(question);
        if (!found) front().focus();
      },
    },
  );
  const chooser = createChooser(
    win,
    context.host,
    page.bar.querySelector("h1")!,
    {
      switched() {
        sorting.aim(undefined);
        questions.find.clear();
        questions.node.scrollTop = 0;
        pool.renew();
        suggestions.follow();
        notices.hide("sorted");
        live.textContent = sorting.now().name;
      },
      written: questions.paint,
      removed(name, restore) {
        tell(getString("synthesis-deleted", { args: { name } }), true, restore);
      },
    },
  );
  const live = el("div", "zest-visually-hidden");
  live.setAttribute("role", "status");
  page.root.append(pool.node, live);
  const views = choice<View>(
    getString("synthesis-view"),
    VIEWS.map((value) => ({
      value,
      text: getString(`synthesis-view-${value}`),
    })),
    () => state.view,
    (view) => turn(view),
  );
  page.start.append(separator(), views.node, marks.layout);
  page.end.before(marks.applied);
  const save = action(getString("matrix-export"), {
    name: "export",
    icon: "download",
    run: () => void openPopup(win, exportLines(), { anchor: save }),
  });
  save.setAttribute("aria-haspopup", "menu");
  const toggle = action(getString("synthesis-pool"), {
    name: "pool",
    icon: "tray",
    focus: "pool",
    run() {
      state.pool[layout()] = !isOpen();
      placePool();
    },
  });
  /** Of the questions, or without any, of what is in 未归类. */
  const note = action(getString("synthesis-note-make"), {
    name: "note",
    icon: "note",
    primary: true,
    focus: "note",
    async run() {
      const now = sorting.now();
      const { rows } = pool;
      if (!now.questions.length && !rows.length)
        return notices.show("note", {
          kind: "info",
          text: getString("synthesis-note-nothing"),
          timeout: 8000,
        });
      note.setAttribute("aria-busy", "true");
      await (now.questions.length
        ? notes.fromQuestions(now, now.loose.length)
        : notes.fromRows(rows));
      note.removeAttribute("aria-busy");
    },
  });
  note.hidden = !canCreateNote();
  page.end.append(toggle, save, note, marks.filter);

  /* ---- 未归类, and giving passages to questions ---- */

  const isNarrow = () => (win.top ?? win).innerWidth < NARROW;
  const layout = () =>
    isNarrow() ? (`${state.view}-narrow` as const) : state.view;
  const isOpen = () =>
    state.pool[layout()] ?? /^(marks|detail)$/.test(layout());

  function placePool() {
    page.root.classList.toggle("zest-page-stacked", isNarrow());
    toggle.setAttribute("aria-pressed", String(isOpen()));
    pool.show(isOpen());
  }
  function unfold() {
    state.pool[layout()] = true;
    placePool();
  }

  /** what the notice that offers to take it back is about */
  let offered: Synthesis | undefined;
  /** what brings back a synthesis that has just been deleted */
  let restoring: (() => void) | undefined;

  /** Aloud for everyone, in sight only where the page doesn't show it. */
  function tell(
    text: string,
    show: boolean,
    undo: boolean | (() => void) = false,
  ) {
    live.textContent = "";
    withdraw();
    if (!show) {
      live.textContent = text;
      return;
    }
    if (undo) offered = sorting.now();
    if (typeof undo === "function") restoring = undo;
    notices.show("sorted", {
      kind: "done",
      text,
      timeout: undo ? 10_000 : 5000,
      action: undo
        ? {
            label: getString("notice-undo"),
            icon: "undo",
            run: () => turnBack("undo"),
          }
        : undefined,
    });
  }

  const withdraw = () => {
    offered = restoring = undefined;
    notices.hide("sorted");
  };

  /** One change, and what it answers is told. Shown, it can be taken back. */
  function act(change: () => string, show: boolean) {
    const before = sorting.now();
    const text = change();
    tell(text, show, sorting.now() !== before);
  }

  function turnBack(which: "undo" | "redo") {
    // what it changes is beside 标注, or in another view
    const show = state.view === "marks";
    const restore = which === "undo" && restoring;
    if (restore) {
      restore();
      tell(getString("notice-undone"), show);
      return;
    }
    if (syntheses[which](sorting.now().id))
      tell(
        getString(which === "undo" ? "notice-undone" : "synthesis-redone"),
        show,
      );
  }

  function file(one: Loose, side: Side) {
    const question = sorting.target();
    if (question) return act(() => sorting.put(question, one, side), !isOpen());
    // nothing can be given to a question before there is one
    pool.ask(() => file(one, side));
  }

  function sort(side: Side) {
    if (pool.holdsFocus) pool.file(side);
    else if (state.view !== "marks") questions.move(side);
    else if (marks.at) file(looseOf(pickIDOf(marks.at)), side);
  }
  const decide = (accepted: boolean) => {
    if (pool.holdsFocus) pool.decide(accepted);
    else if (state.view !== "marks") questions.decide(accepted);
  };
  const back = () => {
    if (pool.holdsFocus) pool.remove();
    else if (state.view !== "marks") questions.putBack();
  };

  function goTo(found: Placed) {
    notices.hide("sorted");
    turn("map");
    questions.show(found);
  }

  /** Another view comes to the front, and the last one rests. */
  function turn(view: View, focus = false) {
    if (view === state.view) return;
    front().find.clear();
    state.view = view;
    views.update();
    arrange();
    if (focus) front().focus();
  }

  function arrange() {
    const asked = state.view !== "marks";
    page.say();
    questions.node.hidden = !asked;
    // each view has a search of its own
    (asked ? marks : questions).find.node.remove();
    page.end.append(front().find.node);
    for (const node of [marks.layout, marks.applied, marks.filter])
      node.hidden = asked;
    if (asked) marks.hide();
    placePool();
    if (active) recount();
    questions.setActive(active && asked);
    marks.setActive(active && !asked);
  }

  function exportLines(): MenuLines {
    // Fixed now: the menu may stay open while the list goes on changing.
    const { listed, partial } = marks;
    const all = sorting.now();
    const lines = (what: MatrixRow[] | Synthesis): MenuLines =>
      (
        [
          ["copy", "matrix-copy-md"],
          ["md", "matrix-export-md"],
          ["csv", "matrix-export-csv"],
        ] as const satisfies Array<[ExportKind, FluentMessageId]>
      ).map(([kind, label]) => ({
        label: getString(label),
        run: () => exporter.run(kind, what),
      }));
    if (state.view !== "marks") return lines(all);
    const count = heldBy(all);
    if (!count) return lines(listed);
    return [
      {
        label: getString("synthesis-export-all", { args: { count } }),
        menu: lines(all),
      },
      {
        label: getString("synthesis-export-listed", {
          args: { count: listed.length },
        }),
        disabled: !listed.length || partial,
        menu: lines(listed),
      },
    ];
  }

  /* ---- keeping up ---- */

  const syncSave = () => {
    save.disabled =
      !heldBy(sorting.now()) &&
      (state.view !== "marks" || !marks.listed.length || marks.partial);
  };
  function remark() {
    placed = sorting.placed();
    marks.mark();
  }
  const recount = () => {
    picked = new Set(picks.ids);
    const count = picked.size;
    const text = count
      ? getString("synthesis-pool-count", { args: { count } })
      : getString("synthesis-pool");
    toggle.lastElementChild!.textContent = toggle.title = text;
    pool.refresh();
    syncSave();
    if (state.view === "marks") remark();
  };
  const catchUp = () => {
    if (active) recount();
  };
  const stopPicks = onPicksChange(catchUp);
  /** Also while a question is typed: the first letter makes one. */
  const syncNote = () => {
    const { questions, loose } = sorting.now();
    note.disabled = !questions.length && !loose.length;
    syncSave();
  };
  syncNote();
  const stopSteps = syntheses.onChange((change) => {
    if (change === "file") return;
    syntheses.stay(context.host);
    syncNote();
    // what the button takes back is the last change, and that is another now
    if (!offered || sorting.now() === offered) return;
    withdraw();
  });
  syntheses.stay(context.host);
  const trouble = followFile(notices);
  const stopWatching = watchPapers("synthesis", (ids) => {
    if (state.view !== "marks" && questions.concerns(ids)) questions.paint();
    marks.changed(ids);
    // whatever 标注 does with it: that may be out of sight, and a passage in
    // 未归类 may be from a paper that isn't in its list
    if (pool.concerns(ids)) catchUp();
    suggestions.recount();
  });
  const resized = guard("synthesis resize", placePool);
  win.addEventListener("resize", resized);
  const key = pageKeys(doc, {
    ...Object.fromEntries(
      Object.entries(SIDE_KEYS).map(([name, side]) => [name, () => sort(side)]),
    ),
    a: () => decide(true),
    x: () => decide(false),
    Undo: () => turnBack("undo"),
    Redo: () => turnBack("redo"),
    q: () => pool.choose(isOpen() ? undefined : toggle),
    Delete: back,
    Backspace: Zotero.isMac ? back : undefined,
    l: () => void reveal(),
    n: () => state.view !== "marks" && questions.ask(),
    "/": () => front().find.focus(),
    Escape: () => {
      if (front().find.clear()) return;
      if (state.view !== "marks" || !marks.widen()) context.close();
    },
  });
  arrange();
  suggestions.follow();
  return {
    notices,
    key,
    refresh: marks.load,
    scoped: () => turn("marks"),
    returned: () => {
      // a group can have gone, and nobody says so
      recount();
      suggestions.follow();
      if (state.view !== "marks") questions.paint();
      else if (marks.dirty || context.scope.live()) marks.load();
      // the settings may have been open: names of colours, the AI
      else marks.renamed();
    },
    focus: () => front().focus(),
    chosen: marks.choose,
    setActive(value) {
      if (value) trouble.shown();
      if (active === value) return;
      active = value;
      arrange();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      exporter.stop();
      chooser.dispose();
      stopPicks();
      stopSteps();
      trouble.stop();
      stopWatching();
      win.removeEventListener("resize", resized);
      suggestions.dispose();
      pool.dispose();
      questions.dispose();
      marks.dispose();
      page.dispose();
    },
  };
}

/** Says what is wrong with the file of the syntheses, as long as it is. */
function followFile(notices: NoticeStack) {
  const { news } = syntheses;
  if (news) {
    const { id, name } = news;
    notices.show("news", {
      kind: "error",
      text: getString(id, { args: { name, kept: String(!!name) } }),
    });
  }
  const tell = () => {
    const { trouble } = syntheses;
    if (!trouble) return notices.hide("file");
    notices.show("file", {
      kind: "error",
      text: getString(trouble),
      action:
        trouble === "synthesis-unsaved"
          ? {
              label: getString("workbench-retry"),
              run: () => void syntheses.flush(),
            }
          : undefined,
    });
  };
  tell();
  return {
    /** The page is in front: what it says of the reading needs no other. */
    shown() {
      if (news && syntheses.news === news) syntheses.news = undefined;
    },
    stop: syntheses.onChange((change) => {
      if (change === "file") tell();
    }),
  };
}

import type { FluentMessageId } from "../../typings/i10n";
import type { MatrixRow } from "../annots/matrixModel";
import { onPicksChange, picksOf } from "../annots/picks";
import { paperCommands } from "../modules/paperMenu";
import { openAnnotation } from "../panes/annotSection";
import { openNotesFor } from "../panes/notesForm";
import { syntheses } from "../synthesis/store";
import type { NoticeStack } from "../ui/notices";
import { openPopup, type MenuLines } from "../ui/popup";
import { getString } from "../utils/locale";
import { continuePaper, revealPaper } from "./actions";
import { pageElements, pageFrame } from "./dom";
import { createExporter, type ExportKind } from "./exporter";
import { pageKeys } from "./keys";
import { createMarks } from "./marksView";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import type { PassageTarget } from "./passages";
import { createPicked } from "./picked";
import { createQuestions } from "./questions";
import { watchPapers } from "./watch";

type View = "map" | "marks";
const VIEWS: readonly View[] = ["map", "marks"];

/** What a main window was looking at, for when it opens the workbench again. */
const seen = new WeakMap<Window, { view: View; opened: Set<string> }>();

/**
 * 证据综合 / Evidence Synthesis: questions, and what several papers say for and
 * against an answer. 证据分布 shows all of it at a glance; 标注 is where
 * passages are found and picked. Only the view in front does anything.
 */
export function mountSynthesis(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { action, separator, choice } = pageElements(doc);
  const page = pageFrame(win, "synthesis", getString("matrix-title"));
  const { notices } = page;
  const picks = picksOf(context.host);
  const exporter = createExporter(win, notices);
  const state = seen.get(context.host) ?? {
    view: "map",
    opened: new Set<string>(),
  };
  seen.set(context.host, state);
  let active = true;
  let disposed = false;
  /** 已选 changed while nobody was looking */
  let stale = true;

  /* ---- actions ---- */

  const failed = (name: string, text: FluentMessageId) =>
    notices.show(name, { kind: "error", text: getString(text), timeout: 8000 });
  const reveal = async (item = front().chosen()) => {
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

  /* ---- the parts ---- */

  const marks = createMarks(win, context, page, {
    picks,
    isPicked: (id) => picked.has(id),
    open: (target) => void open(target),
    reveal: (item) => void reveal(item),
    commands,
    arrived: () => picked.refresh(),
    painted: () => syncSave(),
  });
  const questions = createQuestions(win, context, page, {
    opened: state.opened,
    open: (row) => void openAnnotation(row),
    gather: () => turn("marks", true),
  });
  const front = () => (state.view === "map" ? questions : marks);
  const picked = createPicked(win, context, {
    notices,
    exporter,
    leave: () => marks.focus(),
    reread: () => catchUp(),
  });
  page.root.append(picked.node);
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
  page.end.append(save, marks.filter);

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
    const map = state.view === "map";
    page.say();
    questions.node.hidden = !map;
    // each view has a search of its own
    (map ? marks : questions).find.node.remove();
    page.end.append(front().find.node);
    for (const node of [
      marks.layout,
      marks.applied,
      marks.filter,
      save,
      picked.node,
    ])
      node.hidden = map;
    if (map) marks.hide();
    if (active && !map && stale) recount();
    questions.setActive(active && map);
    marks.setActive(active && !map);
  }

  function exportLines(): MenuLines {
    const all = picked.rows;
    // Fixed now: the menu may stay open while the list goes on changing.
    const { listed, partial } = marks;
    const lines = (from: MatrixRow[]): MenuLines =>
      (
        [
          ["copy", "matrix-copy-md"],
          ["md", "matrix-export-md"],
          ["csv", "matrix-export-csv"],
        ] as const satisfies Array<[ExportKind, FluentMessageId]>
      ).map(([kind, label]) => ({
        label: getString(label),
        run: () => exporter.run(kind, from),
      }));
    if (!all.length) return lines(listed);
    return [
      {
        label: getString("synthesis-export-picked", {
          args: { count: all.length },
        }),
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
      !picked.rows.length && (!marks.listed.length || marks.partial);
  };
  const recount = () => {
    stale = false;
    picked.refresh();
    marks.mark();
    syncSave();
  };
  const catchUp = () => {
    if (active && state.view === "marks") recount();
    else stale = true;
  };
  const stopPicks = onPicksChange(catchUp);
  const stopFile = followFile(notices);
  const stopWatching = watchPapers("synthesis", (ids) => {
    if (state.view === "map" && questions.concerns(ids)) questions.paint();
    // a passage in 已选 may be from a paper that isn't in this list
    if (!marks.changed(ids) && picked.concerns(ids)) catchUp();
  });
  const key = pageKeys(doc, {
    l: () => void reveal(),
    n: () => state.view === "map" && questions.ask(),
    "/": () => front().find.focus(),
    Escape: () => {
      if (front().find.clear()) return;
      if (state.view === "map" || !marks.widen()) context.close();
    },
  });
  arrange();
  return {
    notices,
    key,
    refresh: marks.load,
    scoped: () => turn("marks"),
    returned: () => {
      // a group can have gone, and nobody says so
      if (state.view === "map") questions.paint();
      else if (marks.dirty || context.scope.live()) marks.load();
      else {
        // the settings may have been open: names of colours, the AI
        marks.renamed();
        recount();
      }
    },
    focus: () => front().focus(),
    chosen: marks.choose,
    setActive(value) {
      if (active === value) return;
      active = value;
      arrange();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      exporter.stop();
      stopPicks();
      stopFile();
      stopWatching();
      picked.dispose();
      questions.dispose();
      marks.dispose();
      page.dispose();
    },
  };
}

/** Says what is wrong with the file of the syntheses, as long as it is. */
function followFile(notices: NoticeStack): () => void {
  const { news } = syntheses;
  if (news) {
    const { id, name } = news;
    notices.show("news", {
      kind: "error",
      text: getString(id, { args: { name } }),
    });
    syntheses.news = undefined;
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
  return syntheses.onChange((change) => {
    if (change === "file") tell();
  });
}

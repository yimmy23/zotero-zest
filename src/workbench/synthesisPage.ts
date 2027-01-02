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
import { watchPapers } from "./watch";

/**
 * 证据综合 / Evidence Synthesis: what several papers say, side by side under
 * what each colour stands for. A click puts a passage in 已选, and 已选 becomes
 * a Zotero note.
 */
export function mountSynthesis(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { action, separator } = pageElements(doc);
  const page = pageFrame(win, "synthesis", getString("matrix-title"));
  const { notices } = page;
  const picks = picksOf(context.host);
  const exporter = createExporter(win, notices);
  let active = true;
  let disposed = false;
  /** 已选 changed while nobody was looking */
  let stale = false;

  /* ---- actions ---- */

  const failed = (name: string, text: FluentMessageId) =>
    notices.show(name, { kind: "error", text: getString(text), timeout: 8000 });
  const reveal = async (item = marks.chosen()) => {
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
  const picked = createPicked(win, context, {
    notices,
    exporter,
    leave: () => marks.focus(),
    reread: () => catchUp(),
  });
  page.root.append(picked.node);
  page.start.append(separator(), marks.layout);
  page.end.before(marks.applied);
  const save = action(getString("matrix-export"), {
    name: "export",
    icon: "download",
    run: () => void openPopup(win, exportLines(), { anchor: save }),
  });
  save.setAttribute("aria-haspopup", "menu");
  page.end.append(save, marks.filter, marks.find.node);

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
    picked.refresh();
    marks.mark();
    syncSave();
  };
  const catchUp = () => {
    if (active) recount();
    else stale = true;
  };
  const stopPicks = onPicksChange(catchUp);
  const stopFile = followFile(notices);
  const stopWatching = watchPapers("synthesis", (ids) => {
    // a passage in 已选 may be from a paper that isn't in this list
    if (!marks.changed(ids) && picked.concerns(ids)) catchUp();
  });
  const key = pageKeys(doc, {
    l: () => void reveal(),
    "/": marks.find.focus,
    Escape: () => {
      if (!marks.find.clear() && !marks.widen()) context.close();
    },
  });
  picked.refresh();
  marks.load();
  return {
    notices,
    key,
    refresh: marks.load,
    returned: () => {
      if (marks.dirty || context.scope.live()) marks.load();
      else {
        // the settings may have been open: names of colours, the AI
        marks.renamed();
        recount();
      }
    },
    focus: marks.focus,
    chosen: marks.choose,
    setActive(value) {
      if (active === value) return;
      active = value;
      if (active && stale) recount();
      if (active) stale = false;
      marks.setActive(value);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      exporter.stop();
      stopPicks();
      stopFile();
      stopWatching();
      picked.dispose();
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

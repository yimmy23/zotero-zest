import { markdownLabels } from "../annots/actions";
import { formatExport, type MatrixRow } from "../annots/matrixModel";
import type { NoticeStack } from "../ui/notices";
import { getString } from "../utils/locale";

export type ExportKind = "copy" | "md" | "csv";

/** from here on it takes long enough to be told, and to be stopped */
const MANY = 3000;

async function askPath(win: Window, kind: "md" | "csv") {
  const FilePicker = ztoolkit.FilePicker as any;
  const path = await new FilePicker(
    getString("matrix-title"),
    "save",
    kind === "csv" ? [["CSV", "*.csv"]] : [["Markdown", "*.md"]],
    `annotations.${kind}`,
    win.top ?? win,
  ).open();
  return path ? String(path) : undefined;
}

/**
 * Copies or saves passages, one export at a time. What is written was fixed
 * when it was asked for: the list may go on changing meanwhile.
 */
export function createExporter(win: Window, notices: NoticeStack) {
  let running: object | undefined;
  const stop = () => {
    if (!running) return;
    running = undefined;
    notices.hide("export");
  };
  return {
    stop,
    async run(kind: ExportKind, asked: MatrixRow[]) {
      if (running || !asked.length) return;
      const rows = [...asked];
      const count = rows.length;
      const mine = (running = {});
      const stopped = () => running !== mine;
      try {
        const path = kind === "copy" ? "" : await askPath(win, kind);
        if (stopped() || path === undefined) return;
        if (count >= MANY)
          notices.show("export", {
            kind: "busy",
            text: getString("matrix-exporting", { args: { count } }),
            action: { label: getString("batch-stop"), run: stop },
          });
        const text = await formatExport(
          rows,
          kind === "csv" ? "csv" : "md",
          markdownLabels(),
          stopped,
        );
        if (text === undefined) return;
        if (path) await Zotero.File.putContentsAsync(path, text);
        else Zotero.Utilities.Internal.copyTextToClipboard(text);
        if (stopped()) return;
        notices.show("export", {
          kind: "done",
          text: getString(path ? "matrix-exported" : "matrix-copied-md", {
            args: { count },
          }),
          timeout: 5000,
        });
      } catch (e) {
        ztoolkit.log("[synthesis] export failed", e);
        if (!stopped())
          notices.show("export", {
            kind: "error",
            text: getString(
              kind === "copy" ? "matrix-copy-failed" : "matrix-export-failed",
            ),
            timeout: 8000,
          });
      } finally {
        if (!stopped()) running = undefined;
      }
    },
  };
}

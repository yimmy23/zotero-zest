import { markdownLabels } from "../annots/actions";
import { assemble, formatExport, type MatrixRow } from "../annots/matrixModel";
import { synthesisExport } from "../synthesis/export";
import type { Synthesis } from "../synthesis/model";
import type { NoticeStack } from "../ui/notices";
import { getString } from "../utils/locale";

export type ExportKind = "copy" | "md" | "csv";

/** from here on it takes long enough to be told, and to be stopped */
const MANY = 3000;

async function askPath(win: Window, kind: "md" | "csv", name: string) {
  const FilePicker = ztoolkit.FilePicker as any;
  const path = await new FilePicker(
    getString("matrix-title"),
    "save",
    kind === "csv" ? [["CSV", "*.csv"]] : [["Markdown", "*.md"]],
    `${name}.${kind}`,
    win.top ?? win,
  ).open();
  return path ? String(path) : undefined;
}

/** A synthesis is saved under its name. */
const fileName = (what: MatrixRow[] | Synthesis) =>
  ("name" in what && what.name.replace(/[\\/:*?"<>|]+/g, " ").trim()) ||
  "annotations";

/**
 * Copies or saves passages or a whole synthesis, one export at a time. What is written was fixed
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
    async run(kind: ExportKind, asked: MatrixRow[] | Synthesis) {
      if (running || (Array.isArray(asked) && !asked.length)) return;
      const what = Array.isArray(asked) ? [...asked] : (asked as Synthesis);
      const mine = (running = {});
      const stopped = () => running !== mine;
      try {
        const path =
          kind === "copy" ? "" : await askPath(win, kind, fileName(what));
        if (stopped() || path === undefined) return;
        const all = Array.isArray(what)
          ? undefined
          : await synthesisExport(what);
        if (stopped()) return;
        const count = all?.count ?? (what as MatrixRow[]).length;
        if (count >= MANY)
          notices.show("export", {
            kind: "busy",
            text: getString("matrix-exporting", { args: { count } }),
            action: { label: getString("batch-stop"), run: stop },
          });
        const text = await (all
          ? assemble(
              kind === "csv" ? all.csv() : all.markdown(markdownLabels()),
              stopped,
            )
          : formatExport(
              what as MatrixRow[],
              kind === "csv" ? "csv" : "md",
              markdownLabels(),
              stopped,
            ));
        if (text === undefined) return;
        if (path) await Zotero.File.putContentsAsync(path, text);
        else Zotero.Utilities.Internal.copyTextToClipboard(text);
        if (stopped()) return;
        const done = getString(path ? "matrix-exported" : "matrix-copied-md", {
          args: { count },
        });
        const missing = all?.missing ?? 0;
        notices.show("export", {
          kind: "done",
          text: missing
            ? getString("synthesis-export-missing", { args: { done, missing } })
            : done,
          timeout: missing ? 10_000 : 5000,
        });
      } catch (e) {
        ztoolkit.log("[synthesis] export failed", e);
        if (!stopped())
          notices.show("export", {
            kind: "error",
            text: getString(
              kind === "copy" ? "matrix-copy-failed" : "export-failed",
            ),
            timeout: 8000,
          });
      } finally {
        if (!stopped()) running = undefined;
      }
    },
  };
}

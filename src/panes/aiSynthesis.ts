import { aiCard, AIStop, type AISession } from "../ai/card";
import {
  checkComparison,
  comparePrompt,
  GROUPS,
  pageLabel,
  type Comparison,
} from "../ai/tasks";
import type { MatrixRow } from "../annots/matrixModel";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";

export interface Compared {
  /** the passages that were sent; source numbers refer to these */
  rows: MatrixRow[];
  comparison: Comparison;
  /** the reader's own version of the text, once touched */
  draft?: string;
}

const sourceName = (row: MatrixRow) =>
  [row.itemTitle || getString("matrix-untitled"), pageLabel(row.page)]
    .filter(Boolean)
    .join(", ");

/** Plain text to rewrite, each point followed by where it comes from. */
export function comparisonText({ rows, comparison }: Compared): string {
  return GROUPS.filter((group) => comparison[group].length)
    .map((group) =>
      [
        getString(`ai-compare-${group}`),
        ...comparison[group].map(
          ({ point, sources }) =>
            `${point} (${sources.map((i) => sourceName(rows[i])).join("; ")})`,
        ),
      ].join("\n"),
    )
    .join("\n\n");
}

/** 综合异同: only from the ticked passages, every point with its sources. */
export function buildComparison(
  doc: Document,
  session: AISession<Compared>,
  options: {
    picked(): MatrixRow[];
    open(row: MatrixRow, source: HTMLButtonElement): void;
    save(text: string, rows: MatrixRow[]): Promise<boolean>;
  },
): HTMLElement {
  return aiCard(doc, session, {
    button: getString("ai-compare"),
    tip: getString("ai-compare-tip"),
    prepare: async () => {
      const rows = options
        .picked()
        .filter((row) => row.text.trim() || row.comment.trim());
      if (new Set(rows.map((row) => row.itemIdentity)).size < 2)
        throw new AIStop(getString("ai-need-papers"));
      const marks = rows.map((row) => ({
        text: row.text,
        comment: row.comment,
        page: row.page,
        // Same titles exist; the identity keeps two papers two papers.
        paper: `${row.itemTitle || "Untitled"} [${row.itemIdentity}]`,
      }));
      return {
        prompt: comparePrompt(marks),
        what: getString("ai-what-marks", { args: { count: rows.length } }),
        check: (reply): Compared => ({
          rows,
          comparison: checkComparison(reply, marks),
        }),
      };
    },
    show: (result, box) => {
      const { rows, comparison } = result;
      const tag = doc.createElement("div");
      tag.className = "zest-ai-tag";
      const found = GROUPS.some((group) => comparison[group].length);
      tag.textContent = getString(
        found ? "ai-compare-found" : "ai-compare-none",
      );
      box.append(tag);
      if (!found) return;
      const columns = doc.createElement("div");
      columns.className = "zest-ai-columns";
      for (const group of GROUPS) {
        const column = doc.createElement("section");
        const title = doc.createElement("h3");
        title.textContent = getString(`ai-compare-${group}`);
        column.append(title);
        const list = doc.createElement("ul");
        for (const { point, sources } of comparison[group]) {
          const entry = doc.createElement("li");
          const words = doc.createElement("div");
          words.className = "zest-ai-quote";
          words.textContent = point;
          const from = doc.createElement("div");
          from.className = "zest-ai-sources";
          for (const i of sources) {
            const link = doc.createElement("button");
            link.type = "button";
            link.className = "zest-link";
            link.textContent = `[${i + 1}]`;
            link.title = sourceName(rows[i]);
            link.setAttribute("aria-label", `${i + 1}: ${link.title}`);
            link.addEventListener(
              "click",
              guard("ai source", () => options.open(rows[i], link)),
            );
            from.append(link);
          }
          entry.append(words, from);
          list.append(entry);
        }
        if (comparison[group].length) column.append(list);
        else {
          const none = doc.createElement("p");
          none.className = "zest-ai-note";
          none.textContent = getString("ai-compare-empty");
          column.append(none);
        }
        columns.append(column);
      }
      const rewrite = doc.createElement("details");
      rewrite.className = "zest-ai-rewrite";
      const summary = doc.createElement("summary");
      summary.textContent = getString("ai-rewrite");
      const editor = doc.createElement("textarea");
      editor.className = "zest-field zest-ai-reply";
      editor.rows = 9;
      editor.value = result.draft ?? comparisonText(result);
      editor.setAttribute("aria-label", getString("ai-rewrite"));
      editor.addEventListener("input", () => {
        result.draft = editor.value;
      });
      const save = doc.createElement("button");
      save.type = "button";
      save.className = "zest-btn zest-btn-primary";
      save.textContent = getString("ai-rewrite-save");
      save.addEventListener(
        "click",
        guard("ai note", async () => {
          if (!editor.value.trim()) return;
          save.disabled = true;
          const used = new Set(
            GROUPS.flatMap((group) =>
              comparison[group].flatMap((claim) => claim.sources),
            ),
          );
          try {
            await options.save(
              editor.value,
              rows.filter((_row, i) => used.has(i)),
            );
          } finally {
            save.disabled = false;
          }
        }),
      );
      rewrite.append(summary, editor, save);
      box.append(columns, rewrite);
    },
  });
}

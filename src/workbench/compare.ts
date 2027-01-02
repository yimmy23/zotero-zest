import { AIStop } from "../ai/card";
import {
  checkComparison,
  comparePrompt,
  GROUPS,
  type Comparison,
} from "../ai/tasks";
import type { MatrixRow } from "../annots/matrixModel";
import { getString } from "../utils/locale";

/** 比较异同: only from the passages in 未归类, every point with its sources. */
export interface Compared {
  /** the passages that were sent; source numbers refer to these */
  rows: MatrixRow[];
  comparison: Comparison;
}

export async function prepareComparison(picked: MatrixRow[]) {
  const rows = picked.filter(({ text, comment }) => `${text}${comment}`.trim());
  if (new Set(rows.map(({ itemIdentity }) => itemIdentity)).size < 2)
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
    check: (reply: unknown): Compared => ({
      rows,
      comparison: checkComparison(reply, marks),
    }),
  };
}

export const sourceName = ({ itemTitle, page }: MatrixRow) =>
  [
    itemTitle || getString("matrix-untitled"),
    page && getString("matrix-page", { args: { page } }),
  ]
    .filter(Boolean)
    .join(", ");

/** The passages that some point rests on. */
export function citedRows({ rows, comparison }: Compared): MatrixRow[] {
  const used = new Set(
    GROUPS.flatMap((group) =>
      comparison[group].flatMap(({ sources }) => sources),
    ),
  );
  return rows.filter((_row, i) => used.has(i));
}

/** Plain text to go on writing from, each point followed by its sources. */
export function comparisonText({ rows, comparison }: Compared): string {
  const parts = GROUPS.filter((group) => comparison[group].length).map(
    (group) =>
      [
        getString(`ai-compare-${group}`),
        ...comparison[group].map(
          ({ point, sources }) =>
            `${point} (${sources.map((i) => sourceName(rows[i])).join("; ")})`,
        ),
      ].join("\n"),
  );
  return [getString("ai-compare-draft"), ...parts].join("\n\n");
}

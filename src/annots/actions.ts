import { getString } from "../utils/locale";
import { iconButton } from "../ui/icons";
import type { MarkdownLabels } from "./matrixModel";

/** The card and the synthesis copy the same plain text, without markup. */
export function annotationCopyText(row: {
  text: string;
  comment: string;
  sourceURL?: string;
}): string {
  return (
    [row.text, row.comment].filter((part) => part.trim()).join("\n\n") ||
    row.sourceURL ||
    ""
  );
}

/** The words around the reader's own in copied and exported Markdown. */
export const markdownLabels = (): MarkdownLabels => ({
  comment: getString("matrix-comment"),
  page: getString("matrix-col-page"),
  tags: getString("matrix-col-tags"),
  source: getString("matrix-open"),
});

/** The same two buttons on every annotation, wherever it is shown. */
export const annotationActionButton = (
  doc: Document,
  kind: "copy" | "open",
  className: string,
): HTMLButtonElement =>
  iconButton(
    doc,
    kind,
    getString(kind === "copy" ? "anno-copy" : "matrix-open"),
    `zest-btn ${className}`,
  );

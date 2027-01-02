import {
  csvHead,
  csvLine,
  inlineText,
  passageBlock,
  type MarkdownLabels,
  type MatrixRow,
} from "../annots/matrixModel";
import { getString } from "../utils/locale";
import { libraryAt } from "../views/places";
import { paperName } from "../workbench/passages";
import { byPaper, papersOf, type Entry } from "./evidence";
import { keyFigure } from "./figure";
import {
  SIDES,
  type Evidence,
  type Question,
  type Side,
  type Synthesis,
} from "./model";

interface Part {
  /** none for what has no question yet */
  question?: Question;
  /** none for a question without evidence */
  side?: Side;
  rows: Array<{ row: MatrixRow; one: Partial<Evidence> }>;
}

const sideName = (side: Side) => getString(`synthesis-side-${side}`);

/**
 * A synthesis as it is written to a file: question by question and side by
 * side, then what has no question yet. `missing`: what can't be shown now.
 */
export async function synthesisExport({ name, questions, loose }: Synthesis) {
  const refs = new Set(
    [...questions.flatMap(({ evidence }) => evidence), ...loose].map(
      ({ ref }) => ref,
    ),
  );
  for (const libraryID of new Set([...refs].map(libraryAt)))
    if (libraryID)
      await (Zotero.Libraries.get(libraryID) as any).waitForDataLoad("item");

  const shown = (papers: Entry[][]) =>
    papers.flat().flatMap(({ one, row }) => (row ? [{ row, one }] : []));
  const parts: Part[] = [];
  for (const question of questions) {
    const sides = SIDES.map((side) => ({
      question,
      side,
      rows: shown(papersOf(question, side)),
    })).filter(({ rows }) => rows.length);
    parts.push(...(sides.length ? sides : [{ question, rows: [] }]));
  }
  const rest = shown(byPaper(loose));
  if (rest.length) parts.push({ rows: rest });
  const count = new Set(
    parts.flatMap(({ rows }) => rows.map(({ one }) => one.ref)),
  ).size;

  function* csv() {
    yield csvHead("question", "conclusion", "side", "keyFigure");
    for (const { question, side, rows } of parts)
      for (const { row, one } of rows)
        yield csvLine(
          row,
          question?.text ?? "",
          question?.conclusion ?? "",
          side ? sideName(side) : "",
          // as in the cells of 证据分布
          !side || side === "limits"
            ? ""
            : (one.figure ?? keyFigure(row.text, row.comment)),
        );
  }

  function* markdown(labels: MarkdownLabels) {
    yield `# ${inlineText(name || getString("matrix-title"))}\n`;
    let last: Question | undefined | null = null;
    for (const { question, side, rows } of parts) {
      if (question !== last) {
        yield `## ${inlineText(question?.text ?? getString("synthesis-pool"))}\n`;
        if (question)
          yield question.conclusion
            ? `**${inlineText(question.conclusion)}**\n`
            : `${inlineText(getString("synthesis-no-conclusion"))}\n`;
      }
      last = question;
      if (side) yield `### ${sideName(side)}\n`;
      for (const { row, one } of rows) {
        const author = paperName(row);
        yield passageBlock(
          row,
          labels,
          author === row.itemTitle ? [author] : [author, row.itemTitle],
        );
        // what the passage says itself is in it
        if (one.figure)
          yield `${inlineText(getString("synthesis-note-figure", { args: { figure: one.figure } }))}\n`;
      }
    }
  }
  return { count, missing: refs.size - count, csv, markdown };
}

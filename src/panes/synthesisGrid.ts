import { colorNames, nameColor, sortColors } from "../annots/colorNames";
import type { MatrixRow } from "../annots/matrixModel";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import type { createPicking } from "./matrixPicking";
import { USE_LABELS } from "./useLabels";

export interface PaperRow {
  key: string;
  rows: MatrixRow[];
}

/** One entry per paper, in the order its first annotation comes. */
export function groupByPaper(rows: MatrixRow[]): PaperRow[] {
  const papers = new Map<string, PaperRow>();
  for (const row of rows) {
    const paper = papers.get(row.itemIdentity);
    if (paper) paper.rows.push(row);
    else papers.set(row.itemIdentity, { key: row.itemIdentity, rows: [row] });
  }
  return [...papers.values()];
}

/**
 * 证据综合 side by side: papers down, what each colour stands for across.
 * Ticked passages get the number they carry in the exported text.
 */
export function renderGrid(
  doc: Document,
  papers: PaperRow[],
  options: {
    /** every colour of the filtered result, so columns hold still when paging */
    colors: Iterable<string>;
    picking: ReturnType<typeof createPicking>;
    typeLabel(type: string): string;
    locate(row: MatrixRow): void;
    open(row: MatrixRow, button: HTMLButtonElement): void;
    renamed(): void;
  },
): { node: HTMLElement; syncNumbers(): void } {
  const { picking } = options;
  const nameOf = colorNames();
  const colors = sortColors(options.colors);
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = "",
    text = "",
  ) => {
    const node = doc.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const button = (cls: string, text: string, name: string, run: () => void) => {
    const node = el("button", cls, text);
    node.type = "button";
    node.addEventListener("click", guard(`synthesis ${name}`, run));
    return node;
  };
  const numbers: Array<[MatrixRow, HTMLElement]> = [];
  const table = el("table", "zest-synth");
  const head = el("tr");
  const corner = el("th", "zest-synth-paper", getString("matrix-col-item"));
  corner.setAttribute("scope", "col");
  head.append(corner);
  for (const color of colors) {
    const cell = el("th");
    cell.setAttribute("scope", "col");
    if (color) cell.style.setProperty("--annotation-color", color);
    head.append(cell);
    if (color) heading(cell, color);
    else cell.append(el("span", "zest-synth-name", nameOf(color)));
  }
  const thead = el("thead");
  thead.append(head);
  const body = el("tbody");
  for (const paper of papers) body.append(paperRow(paper));
  table.append(thead, body);

  function heading(cell: HTMLElement, color: string) {
    const show = () => {
      cell.textContent = "";
      const name = button("zest-synth-name", nameOf(color), "rename", edit);
      name.title = getString("synthesis-rename-tip");
      cell.append(name);
      return name;
    };
    const edit = () => {
      cell.textContent = "";
      const input = el("input", "zest-flat-input zest-synth-rename");
      input.value = nameOf(color);
      input.setAttribute("aria-label", getString("synthesis-rename-tip"));
      let done = false;
      const finish = (save: boolean) => {
        if (done) return;
        done = true;
        if (save && input.value.trim() !== nameOf(color)) {
          nameColor(color, input.value);
          options.renamed();
        } else show().focus();
      };
      input.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.isComposing) return;
        if (event.key === "Enter") finish(true);
        else if (event.key === "Escape") finish(false);
        else return;
        event.preventDefault();
        event.stopPropagation();
      });
      input.addEventListener("blur", () => finish(true));
      cell.append(input);
      input.focus();
      input.select();
    };
    show();
  }

  function paperRow({ rows }: PaperRow) {
    const line = el("tr", "zest-synth-row");
    const [first] = rows;
    const source = el("th", "zest-synth-paper");
    source.setAttribute("scope", "row");
    const title = button(
      "zest-synth-title",
      first.itemTitle || getString("matrix-untitled"),
      "locate",
      () => options.locate(first),
    );
    title.title = getString("stats-resume-locate");
    source.append(title);
    if (first.remark) source.append(el("p", "zest-synth-remark", first.remark));
    if (first.use)
      source.append(
        el("span", "zest-synth-use", getString(USE_LABELS[first.use])),
      );
    line.append(source);
    for (const color of colors) {
      const cell = el("td");
      for (const row of rows) if (row.color === color) cell.append(mark(row));
      line.append(cell);
    }
    return line;
  }

  function mark(row: MatrixRow) {
    const node = el("div", "zest-synth-mark");
    const meta = el("div", "zest-synth-meta");
    picking.addControl(meta, row, true);
    const number = el("span", "zest-synth-number");
    numbers.push([row, number]);
    meta.append(number);
    const page = button(
      "zest-synth-page",
      row.page
        ? getString("matrix-page", { args: { page: row.page } })
        : getString("matrix-open"),
      "open",
      () => options.open(row, page),
    );
    page.title = getString("matrix-open");
    meta.append(page);
    const text = row.text.trim();
    const comment = row.comment.trim();
    const words = el(
      "p",
      "zest-synth-text",
      text || (comment ? "" : options.typeLabel(row.type)),
    );
    if (text) words.title = text;
    node.append(meta);
    if (words.textContent) node.append(words);
    if (comment) {
      const note = el("p", "zest-synth-comment", comment);
      note.title = comment;
      node.append(note);
    }
    return node;
  }

  function syncNumbers() {
    for (const [row, node] of numbers) {
      const number = picking.numberOf(row);
      node.textContent = number ? String(number) : "";
    }
  }
  syncNumbers();
  return { node: table, syncNumbers };
}

import type { CardAnnotation } from "../panes/annotSection";
import type { PaperUse } from "../tags/uses";
import { csvRow } from "../utils/csv";

/** A read-only snapshot: filtering never looks up Zotero items again. */
export interface MatrixRow extends CardAnnotation {
  itemTitle: string;
  itemYear: string;
  itemID: number;
  itemIdentity: string;
  attachmentTitle: string;
  sourceURL: string;
  searchText: string;
  /** the paper's own one-line finding and use, when the reader kept them */
  remark?: string;
  use?: PaperUse;
}

/** Within one kind any of the values will do; an empty set narrows nothing. */
export interface Filters {
  query: string;
  /** as they are in the library; "" for marks without one */
  colors: Set<string>;
  tags: Set<string>;
  types: Set<string>;
  commentsOnly: boolean;
  /** "source" is the order the papers came in */
  sort: "source" | "title" | "year";
}

export const emptyFilters = (): Filters => ({
  query: "",
  colors: new Set(),
  tags: new Set(),
  types: new Set(),
  commentsOnly: false,
  sort: "source",
});

type SearchRow = Pick<CardAnnotation, "text" | "comment" | "tags"> & {
  itemTitle: string;
  attachmentTitle?: string;
  searchText?: string;
};

interface Term {
  text: string;
  exclude: boolean;
}

/** Whitespace ANDs terms; pipes OR neighbours; quotes keep a phrase together. */
function compileQuery(query: string): Term[][] {
  const tokens: Array<Term | "|"> = [];
  let text = "";
  let quoted = false;
  const push = () => {
    if (!text) return;
    const exclude = text.startsWith("-");
    const value = exclude ? text.slice(1) : text;
    if (value) tokens.push({ text: value.toLowerCase(), exclude });
    text = "";
  };
  for (let i = 0; i < query.length; i++) {
    const char = query[i];
    if (char === "\\" && /["\\]/.test(query[i + 1] || "")) {
      text += query[++i];
    } else if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && char === "|") {
      push();
      tokens.push("|");
    } else if (!quoted && /\s/.test(char)) {
      push();
    } else {
      text += char;
    }
  }
  push();
  const groups: Term[][] = [];
  let alternative = false;
  for (const token of tokens) {
    if (token === "|") {
      alternative = true;
    } else {
      if (alternative && groups.length) groups[groups.length - 1].push(token);
      else groups.push([token]);
      alternative = false;
    }
  }
  return groups;
}

function searchText(row: SearchRow): string {
  return (
    row.searchText ??
    [
      row.text,
      row.comment,
      row.itemTitle,
      row.attachmentTitle,
      row.tags.join(" "),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
  );
}

function matchesCompiled(text: string, groups: Term[][]): boolean {
  return groups.every((group) =>
    group.some((term) =>
      term.exclude ? !text.includes(term.text) : text.includes(term.text),
    ),
  );
}

/** The same way of asking, for a text of any kind. */
export const matchesText = (text: string, query: string): boolean =>
  matchesCompiled(text.toLowerCase(), compileQuery(query));

/** Kept for scripts using the original matrix search API. */
export function matchesQuery(row: SearchRow, query: string): boolean {
  return matchesCompiled(searchText(row), compileQuery(query));
}

export function filterRows(
  rows: MatrixRow[],
  { query, colors, tags, types, commentsOnly, sort }: Filters,
): MatrixRow[] {
  const terms = compileQuery(query);
  const result = rows.filter(
    (row) =>
      (!colors.size || colors.has(row.color)) &&
      (!tags.size || row.tags.some((tag) => tags.has(tag))) &&
      (!types.size || types.has(row.type)) &&
      (!commentsOnly || !!row.comment.trim()) &&
      matchesCompiled(searchText(row), terms),
  );
  // A stable sort: ties stay in the order they are read in.
  if (sort !== "source") {
    const { compare } = new Intl.Collator(undefined, { numeric: true });
    result.sort((a, b) =>
      sort === "title"
        ? compare(a.itemTitle, b.itemTitle)
        : compare(b.itemYear, a.itemYear),
    );
  }
  return result;
}

function* csvLines(rows: MatrixRow[]) {
  // Keep the original six columns first for existing spreadsheet workflows.
  yield "item,page,text,comment,color,tags,type,attachment,sourceURL,itemIdentity,key";
  for (const row of rows) {
    yield csvRow([
      row.itemTitle,
      row.page,
      row.text,
      row.comment,
      row.color,
      row.tags.join("; "),
      row.type,
      row.attachmentTitle,
      row.sourceURL,
      row.itemIdentity,
      row.key,
    ]);
  }
}

export function toCSV(rows: MatrixRow[]): string {
  return Array.from(csvLines(rows)).join("\n");
}

export interface MarkdownLabels {
  comment?: string;
  page?: string;
  tags?: string;
  source?: string;
}

/** Exported text is content, never Markdown/HTML supplied by an annotation. */
function markdownText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\`*_{}[\]()#+.!|~-]/g, "\\$&");
}

function inlineText(value: string): string {
  return markdownText(value).replace(/\r\n?|\n/g, " ");
}

function quote(value: string): string {
  return markdownText(value)
    .split(/\r\n?|\n/)
    .map((line) => `> ${line}  `)
    .join("\n");
}

function safeSourceURL(url: string): string {
  return /^zotero:\/\/(?:open|open-pdf)\/(?:library|groups\/\d+)\/items\/[A-Z0-9]+(?:\?[^\s<>()[\]"']*)?$/.test(
    url,
  )
    ? url
    : "";
}

/** Null marks a grouping checkpoint. Each output block ends with a newline. */
function* markdownBlocks(
  rows: MatrixRow[],
  labels: MarkdownLabels,
): Generator<string | null> {
  const groups = new Map<string, MatrixRow[]>();
  for (const row of rows) {
    const key = row.itemIdentity;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
    yield null;
  }
  const linkLabel = inlineText(labels.source || "↗");
  const commentLabel = inlineText(labels.comment || "↳");
  const tagsLabel = inlineText(labels.tags || "#");
  for (const group of groups.values()) {
    yield `## ${inlineText(group[0].itemTitle)}\n`;
    for (const row of group) {
      const source = [
        row.attachmentTitle,
        row.page ? `${labels.page || "§"} ${row.page}` : "",
        row.type,
      ]
        .filter(Boolean)
        .map(inlineText)
        .join(" · ");
      const url = safeSourceURL(row.sourceURL);
      const out = [`- ${source}${url ? ` · [${linkLabel}](${url})` : ""}`, ""];
      if (row.text) out.push(quote(row.text), "");
      if (row.comment) {
        out.push(`${commentLabel}:`, "", quote(row.comment), "");
      }
      if (row.tags.length) {
        out.push(`${tagsLabel}: ${row.tags.map(inlineText).join(" · ")}`, "");
      }
      yield out.join("\n");
    }
  }
}

export function toMarkdown(
  rows: MatrixRow[],
  labels: MarkdownLabels = {},
): string {
  const out: string[] = [];
  for (const block of markdownBlocks(rows, labels)) {
    if (block !== null) out.push(block);
  }
  return out.join("\n");
}

/** Finish the whole snapshot before the caller writes a file or clipboard. */
export async function formatExport(
  rows: MatrixRow[],
  kind: "md" | "csv",
  labels: MarkdownLabels,
  cancelled: () => boolean,
): Promise<string | undefined> {
  if (cancelled()) return undefined;
  const blocks = kind === "md" ? markdownBlocks(rows, labels) : csvLines(rows);
  const out: string[] = [];
  const sliceMs = 8;
  let deadline = Date.now() + sliceMs;
  for (const block of blocks) {
    if (block !== null) out.push(block);
    if (Date.now() < deadline) continue;
    await Zotero.Promise.delay(0);
    if (cancelled()) return undefined;
    deadline = Date.now() + sliceMs;
  }
  return cancelled() ? undefined : out.join("\n");
}

import { parseJCRRank, sanitizeJCRMetadata } from "../impactFactor";
import { JOURNAL_LOOKUP_VERSION, normalizeJournal } from "../normalize";
import type { JCRMetadata, RankValue } from "../types";
import type { DatasetRow } from "./localDataset";
import {
  quartilesBestFirst,
  SHOWJCR_FIELDS,
  SHOWJCR_TABLES,
  type ShowJCRTable,
} from "./showjcr";

/**
 * ShowJCR's tables as they are kept and looked up. 23,000 journals three times
 * over are read at every start, on the main thread, so a journal is one short
 * array and becomes an object only when somebody asks about it:
 *
 *   [title, key, "issn issn", ...values]
 *
 * `key` is the normalised title, made when the table is saved; 0 where it is
 * the title in lower case. The values are those of SHOWJCR_FIELDS, in order,
 * without the empty ones at the end. JCR has two more: "CATEGORY|Q1|1/167;…"
 * and whether these make a graph of percentiles.
 */
export type CompactRow = [string, string | 0, string, ...(string | number)[]];

export interface CompactTable {
  v: 2;
  name: string;
  /** the normalising rules the keys were made with */
  keys: number;
  rows: CompactRow[];
}

/** A journal in one of the tables. */
export interface TableRow {
  table: ShowJCRTable;
  name: string;
  key: string;
  issns: string[];
  values: RankValue[];
  jcr?: JCRMetadata;
}

interface IndexedTable {
  year: number;
  rows: number;
  /** null: several journals have this title */
  byName: Map<string, CompactRow | null>;
  byISSN: Map<string, CompactRow>;
}

const tables = new Map<ShowJCRTable, IndexedTable>();
const expanded = new Map<CompactRow, TableRow>();

export interface TableInfo {
  year: number;
  rows: number;
}

/** What is there to be looked up; a file that can't be read isn't. */
export const tableInfo = (table: ShowJCRTable): TableInfo | undefined =>
  tables.get(table);

export const anyTable = () => tables.size > 0;

const keyOf = (row: CompactRow) => row[1] || row[0].toLowerCase();

function compactKey(name: string): string | 0 {
  const key = normalizeJournal(name);
  return key === name.toLowerCase() ? 0 : key;
}

/** From the rows of a download, an import, or the file that 2.0.0 kept. */
export function compactTable(
  table: ShowJCRTable,
  name: string,
  rows: DatasetRow[],
): CompactTable {
  return {
    v: 2,
    name,
    keys: JOURNAL_LOOKUP_VERSION,
    rows: rows.map((row) => {
      const title = row.name ?? "";
      const values: (string | number)[] = SHOWJCR_FIELDS[table].map(
        (field) => row.fields[field] ?? "",
      );
      if (table === "jcr") {
        values[0] = quartilesBestFirst(String(values[0]).split(" / "));
        values.push(categoriesOf(row), row.jcr ? 1 : 0);
      }
      while (values.length && !values.at(-1)) values.pop();
      return [
        title,
        compactKey(title),
        (row.issn ?? "").replaceAll(", ", " "),
        ...values,
      ];
    }),
  };
}

/** "MICROBIOLOGY|Q1|1/167;…" from the columns of the original. */
function categoriesOf({ fields, jcr }: DatasetRow): string {
  if (jcr)
    return jcr.categories
      .map(({ name, quartile, rank }) =>
        [name, quartile ?? "", rank ?? ""].join("|"),
      )
      .join(";");
  const year = Object.keys(fields)
    .map((field) => /^IF (?:Quartile|Rank)\((\d{4})\)_/i.exec(field)?.[1])
    .find(Boolean);
  return Object.entries(fields)
    .flatMap(([field, name]) => {
      const n = /^Category_(\d+)$/i.exec(field)?.[1];
      return n
        ? [
            [
              name,
              fields[`IF Quartile(${year})_${n}`] ?? "",
              fields[`IF Rank(${year})_${n}`] ?? "",
            ].join("|"),
          ]
        : [];
    })
    .join(";");
}

/**
 * Undefined when this isn't such a file. `stale`: the titles were normalised
 * by older rules; the keys have been made again and want saving.
 */
export function readCompactTable(
  parsed: any,
): (CompactTable & { stale: boolean }) | undefined {
  if (parsed?.v !== 2 || !Array.isArray(parsed.rows) || !parsed.rows.length)
    return undefined;
  const name = String(parsed.name ?? "");
  const stale = parsed.keys !== JOURNAL_LOOKUP_VERSION;
  const rows = (parsed.rows as CompactRow[]).filter(
    (row) =>
      Array.isArray(row) &&
      typeof row[0] === "string" &&
      typeof row[2] === "string",
  );
  if (!rows.length || !yearOf(name)) return undefined;
  if (stale) for (const row of rows) row[1] = compactKey(row[0]);
  return { v: 2, name, keys: JOURNAL_LOOKUP_VERSION, rows, stale };
}

const yearOf = (name: string) => Number(/(\d{4})$/.exec(name)?.[1] ?? 0);

export function indexTable(table: ShowJCRTable, compact: CompactTable) {
  const steps = indexing(table, compact);
  while (!steps.next().done);
}

/** The same in steps, for whoever has to keep the window moving meanwhile. */
export function* indexing(
  table: ShowJCRTable,
  { name, rows }: CompactTable,
): Generator<void, void> {
  const byName = new Map<string, CompactRow | null>();
  const byISSN = new Map<string, CompactRow>();
  let left = 8000;
  for (const row of rows) {
    if (!left--) {
      yield;
      left = 8000;
    }
    const key = keyOf(row);
    if (key) byName.set(key, byName.has(key) ? null : row);
    if (row[2]) for (const id of row[2].split(" ")) byISSN.set(id, row);
  }
  tables.set(table, { year: yearOf(name), rows: rows.length, byName, byISSN });
  expanded.clear();
}

export function dropTable(table: ShowJCRTable) {
  tables.delete(table);
  expanded.clear();
}

export function dropAllTables() {
  tables.clear();
  expanded.clear();
}

function expand(table: ShowJCRTable, row: CompactRow): TableRow {
  const known = expanded.get(row);
  if (known) return known;
  const { year } = tables.get(table)!;
  const [, , issns, ...rest] = row;
  const values = SHOWJCR_FIELDS[table].flatMap((field, at): RankValue[] =>
    rest[at]
      ? [
          {
            field,
            value: String(rest[at]),
            source: "dataset",
            provider: "showjcr",
            year,
          },
        ]
      : [],
  );
  const result: TableRow = {
    table,
    name: row[0],
    key: keyOf(row),
    issns: issns ? issns.split(" ") : [],
    values,
  };
  if (table === "jcr") {
    const categories = String(rest[2] ?? "")
      .split(";")
      .filter(Boolean)
      .map((entry) => {
        const [name, quartile, rank] = entry.split("|");
        return { name, quartile, rank };
      });
    const quartile = values.find(({ field }) => field === "sci");
    if (quartile) {
      quartile.subjects = categories
        .filter((category) => /^Q[1-4]$/.test(category.quartile))
        .map((category) => `${category.name} ${category.quartile}`);
    }
    if (rest[3])
      result.jcr = sanitizeJCRMetadata({
        year,
        impactFactor: Number(rest[1]),
        source: "dataset",
        provider: "showjcr",
        percentileMethod: "rank",
        categories: categories.map((category) => ({
          ...category,
          percentile: parseJCRRank(category.rank)?.percentile,
        })),
      });
  }
  expanded.set(row, result);
  return result;
}

/**
 * The rows of one journal, at most one of each table. First each table by
 * itself, with `strict`; what that leaves out is then found through the other
 * tables. Two rows are the same journal when they share an ISSN, or when they
 * have the same title and no other row of either table has it. No table has an
 * ISSN twice, and no row leads to two rows of another table.
 */
export function rowsOfJournal(
  strict: (index: {
    byName(key: string): TableRow | null | undefined;
    byISSN(id: string): TableRow | undefined;
  }) => TableRow | undefined,
  required: string[],
  aliases: string[],
): TableRow[] {
  const found = new Map<ShowJCRTable, TableRow>();
  const open = (table: ShowJCRTable, row: CompactRow | null | undefined) =>
    row ? expand(table, row) : row;
  for (const [table, index] of tables) {
    const row = strict({
      byName: (key) => open(table, index.byName.get(key)),
      byISSN: (id) => open(table, index.byISSN.get(id)) ?? undefined,
    });
    if (row) found.set(table, row);
  }
  if (found.size < tables.size) {
    const linked = linkedRows([...found.values()], required, aliases);
    for (const [table, row] of linked ?? [])
      if (!found.has(table)) found.set(table, row);
  }
  return SHOWJCR_TABLES.flatMap((table) => found.get(table) ?? []);
}

/** undefined when the identifiers don't all belong to one journal */
function linkedRows(
  found: TableRow[],
  required: string[],
  aliases: string[],
): Map<ShowJCRTable, TableRow> | undefined {
  const group = new Map<ShowJCRTable, TableRow>();
  const queue = [...found];
  // one of the identifiers may be missing in every single table
  if (!queue.length)
    for (const [table, index] of tables)
      for (const id of required) {
        const row = index.byISSN.get(id);
        if (row) queue.push(expand(table, row));
      }
  for (let row = queue.shift(); row; row = queue.shift()) {
    const before = group.get(row.table);
    if (before === row) continue;
    if (before) return undefined;
    group.set(row.table, row);
    for (const [table, index] of tables) {
      if (table === row.table) continue;
      const others = new Set(row.issns.map((id) => index.byISSN.get(id)));
      if (row.key && tables.get(row.table)!.byName.get(row.key))
        others.add(index.byName.get(row.key) ?? undefined);
      for (const other of others) if (other) queue.push(expand(table, other));
    }
  }
  const ids = new Set([...group.values()].flatMap(({ issns }) => issns));
  const verified = aliases.some((id) => ids.has(id));
  return required.every(
    (id) => ids.has(id) || (verified && aliases.includes(id)),
  )
    ? group
    : undefined;
}

/** What the tables that are there speak for, in lower case. */
export const answeredFields = (): string[] =>
  [...tables.keys()].flatMap((table) =>
    SHOWJCR_FIELDS[table].map((field) => field.toLowerCase()),
  );

import type { DatasetRow, ParsedDataset } from "./localDataset";
import { normalizeISSN } from "../normalize";
import { parseJCRRank, sanitizeJCRMetadata } from "../impactFactor";

/** The three tables of ShowJCR that Zest keeps, in the order they are named. */
export const SHOWJCR_TABLES = ["xr", "cas", "jcr"] as const;
export type ShowJCRTable = (typeof SHOWJCR_TABLES)[number];

/**
 * What each table speaks for, under the names easyScholar uses for the same
 * thing. A table that has a journal has said all it knows about these: no Top
 * mark means it isn't one, and no quartile means that JCR gives none.
 */
export const SHOWJCR_FIELDS: Record<ShowJCRTable, readonly string[]> = {
  xr: ["xr", "xrSmall", "xrTop", "xrWarn"],
  cas: ["sciUp", "sciUpSmall", "sciUpTop"],
  jcr: ["sci", "sciif"],
};

interface SubjectColumns {
  suffix: string;
  category: number;
  quartile: number;
  rank: number;
}

/** Check, but never repair, identifiers supplied by the third-party dataset. */
function validISSN(raw: string): string {
  const normalized = normalizeISSN(raw);
  if (!normalized) return "";
  const digits = normalized.replace("-", "");
  const sum = [...digits].reduce(
    (total, character, index) =>
      total + (character === "X" ? 10 : Number(character)) * (8 - index),
    0,
  );
  return sum % 11 === 0 ? normalized : "";
}

/** Every quartile a journal has, the best first. */
export const quartilesBestFirst = (quartiles: Iterable<string>) =>
  [...new Set(quartiles)].sort().join(" / ");

/** Where each column is; null when two columns share a name. */
function columnsOf(header: string[]): Map<string, number> | null {
  const indexes = new Map<string, number>();
  for (let index = 0; index < header.length; index++) {
    const key = header[index].toLowerCase();
    if (key && indexes.has(key)) return null;
    if (key) indexes.set(key, index);
  }
  return indexes;
}

/**
 * Rows that no other row contradicts. Identifier conflicts are not resolved by
 * first-row or highest-IF wins: both rows go. A row that is there twice stays once.
 */
function withoutConflicts(rows: DatasetRow[]): DatasetRow[] {
  const identifiers = new Map<string, { fingerprint: string; row: number }>();
  const excluded = new Set<number>();
  rows.forEach((row, index) => {
    if (!row.issn) return;
    const fingerprint = JSON.stringify(row);
    for (const id of row.issn.split(", ")) {
      const previous = identifiers.get(id);
      if (!previous) identifiers.set(id, { fingerprint, row: index });
      else {
        if (previous.fingerprint !== fingerprint) excluded.add(previous.row);
        excluded.add(index);
      }
    }
  });
  return rows.filter((_row, index) => !excluded.has(index));
}

/** Any of ShowJCR's three tables, told apart by their columns. */
export function parseShowJCRTable(input: string[][]): ParsedDataset | null {
  return parseShowJCRRows(input) ?? parseZoneRows(input);
}

/** The columns of the two tables of zones; `n` stands for a subject's number. */
const ZONE_LAYOUTS = [
  {
    table: "xr",
    name: "XR",
    issn: ["ISSN", "EISSN"],
    // two journals are in two fields at once
    fields: [
      ["大类中文名", "大类新锐分区"],
      ["大类2中文名", "大类2新锐分区"],
    ],
    subject: ["小类n中文名", "小类n新锐分区"],
    top: "Top",
    warning: "预警标记",
  },
  {
    table: "cas",
    name: "CAS",
    // "ISSN" alone before 2025
    issn: ["ISSN/EISSN", "ISSN"],
    fields: [["大类", "大类分区"]],
    subject: ["小类n", "小类n分区"],
    top: "Top",
    warning: undefined,
  },
] as const;

/**
 * XinRui's and the Chinese Academy of Sciences' zones, written the way
 * easyScholar writes them: "医学1区", "医学TOP". A zone that isn't 1 to 4 is
 * left out rather than guessed.
 */
function parseZoneRows(input: string[][]): ParsedDataset | null {
  if (!input.length || input[0].length > 200) return null;
  const header = input[0].map((entry) => entry.trim().replace(/^\uFEFF/, ""));
  const columns = columnsOf(header);
  const layout = ZONE_LAYOUTS.find(
    ({ issn, fields, top }) =>
      ["Journal", "年份", ...fields[0], top].every((name) =>
        columns?.has(name.toLowerCase()),
      ) && issn.some((name) => columns?.has(name.toLowerCase())),
  );
  if (!columns || !layout) return null;
  const [field, small, top, warning] = SHOWJCR_FIELDS[layout.table];
  const subjects = [1, 2, 3, 4, 5, 6].map((n) =>
    layout.subject.map((name) => name.replace("n", String(n))),
  );
  const years = new Set<string>();
  const rows: DatasetRow[] = [];
  for (const line of input.slice(1)) {
    const read = (name: string) =>
      (line[columns.get(name.toLowerCase()) ?? -1] || "").trim();
    const zones = (pairs: readonly (readonly string[])[]) =>
      pairs.flatMap(([nameColumn, zoneColumn]) => {
        // "4 区", "4", or "4 [625/778]" with the place in the field
        const zone = /^([1-4])\s*(?:区|\[\d+\/\d+\])?$/.exec(read(zoneColumn));
        // "HISTORY 历史学": the Chinese name is the one easyScholar gives
        const name = read(nameColumn).replace(
          /^[\x20-\x7e]+(?=[^\x20-\x7e])/,
          "",
        );
        return zone && name ? [{ name, zone: zone[1] }] : [];
      });
    const text = (found: ReturnType<typeof zones>) =>
      found.map(({ name, zone }) => `${name}${zone}区`).join(" / ");
    const main = zones(layout.fields);
    const name = read("Journal");
    const ids = [
      ...new Set(
        layout.issn
          .flatMap((column) => read(column).split("/"))
          .map(validISSN)
          .filter(Boolean),
      ),
    ];
    if (!main.length || (!name && !ids.length)) continue;
    years.add(read("年份"));
    const values: Record<string, string> = { [field]: text(main) };
    const detail = text(zones(subjects));
    if (detail) values[small] = detail;
    if (/^(?:top|是)$/i.test(read(layout.top)))
      values[top] = `${main[0].name}TOP`;
    if (layout.warning && read(layout.warning))
      values[warning] = read(layout.warning);
    rows.push({
      ...(name ? { name } : {}),
      ...(ids.length ? { issn: ids.join(", ") } : {}),
      fields: values,
    });
  }
  const [year] = years;
  if (years.size !== 1 || !/^20\d{2}$/.test(year)) return null;
  return {
    table: layout.table,
    name: `ShowJCR ${layout.name} ${year}`,
    rows: withoutConflicts(rows),
    fields: [...SHOWJCR_FIELDS[layout.table]],
  };
}

/**
 * A pure adapter for ShowJCR's explicit IF(year)/Category_n schema. No fetching,
 * no filename-based year inference, and no re-ranking rounded impact factors.
 * A null result means unrecognised or ambiguous headers; callers must not
 * report a successful ShowJCR import in that case.
 */
export function parseShowJCRRows(input: string[][]): ParsedDataset | null {
  if (!input.length || input[0].length > 200) return null;
  const header = input[0].map((entry) => entry.trim().replace(/^\uFEFF/, ""));
  const indexes = columnsOf(header);
  if (!indexes) return null;
  const journalColumn = indexes.get("journal");
  const issnColumn = indexes.get("issn");
  const eissnColumn = indexes.get("eissn");
  const impactColumns = header.flatMap((entry, index) => {
    const match = /^IF\((\d{4})\)$/i.exec(entry);
    return match ? [{ index, year: Number(match[1]) }] : [];
  });
  if (
    journalColumn === undefined ||
    (issnColumn === undefined && eissnColumn === undefined) ||
    impactColumns.length !== 1
  )
    return null;
  const { year, index: impactColumn } = impactColumns[0];
  if (year < 1975 || year > new Date().getFullYear()) return null;
  const subjects: SubjectColumns[] = [];
  for (let index = 0; index < header.length; index++) {
    const category = /^Category_([1-9]\d*)$/i.exec(header[index]);
    if (category) {
      const suffix = category[1];
      if (Number(suffix) > 50) return null;
      const quartile = indexes.get(`if quartile(${year})_${suffix}`);
      const rank = indexes.get(`if rank(${year})_${suffix}`);
      if (quartile === undefined || rank === undefined) return null;
      subjects.push({ suffix, category: index, quartile, rank });
      continue;
    }
    if (/^Category_/i.test(header[index])) return null;
    const metric = /^IF (?:Quartile|Rank)\((\d{4})\)_([1-9]\d*)$/i.exec(
      header[index],
    );
    if (/^IF (?:Quartile|Rank)/i.test(header[index]) && !metric) return null;
    if (
      metric &&
      (Number(metric[1]) !== year || !indexes.has(`category_${metric[2]}`))
    )
      return null;
  }
  if (!subjects.length || subjects.length > 50) return null;
  subjects.sort((a, b) => Number(a.suffix) - Number(b.suffix));
  const rows: DatasetRow[] = [];
  const subjectTotals = new Map<string, number>();
  const conflictingSubjects = new Set<string>();
  for (const line of input.slice(1)) {
    if (
      line.length > header.length &&
      line.slice(header.length).some((entry) => entry.trim())
    )
      return null;
    const read = (index: number | undefined) =>
      index === undefined ? "" : (line[index] || "").trim();
    const name = read(journalColumn);
    const ids = [
      ...new Set(
        [validISSN(read(issnColumn)), validISSN(read(eissnColumn))].filter(
          Boolean,
        ),
      ),
    ];
    if (!name && !ids.length) continue;
    const fields: Record<string, string> = {};
    const impact = read(impactColumn);
    if (impact) fields.sciif = impact;
    const numericIF = /^\d+(?:\.\d+)?$/.test(impact)
      ? Number(impact)
      : undefined;
    const quartiles = new Set<string>();
    const categories: Array<{
      name: string;
      percentile?: number;
      quartile?: string;
      rank: string;
    }> = [];
    let invalid = false;
    for (const subject of subjects) {
      const category = read(subject.category);
      const quartile = read(subject.quartile).toUpperCase();
      const rank = read(subject.rank);
      // Retain every source category/Q/rank even when no graph can be drawn.
      for (const index of [subject.category, subject.quartile, subject.rank]) {
        const raw = read(index);
        if (raw) fields[header[index]] = raw;
      }
      if (!category) {
        if (quartile || rank) invalid = true;
        continue;
      }
      if (/^Q[1-4]$/.test(quartile)) quartiles.add(quartile);
      const position = parseJCRRank(rank);
      if (position) {
        const key = category.normalize("NFKC").toLowerCase();
        const total = subjectTotals.get(key);
        if (total !== undefined && total !== position.total)
          conflictingSubjects.add(key);
        else subjectTotals.set(key, position.total);
      }
      if (!position || !/^Q[1-4]$/.test(quartile)) invalid = true;
      categories.push({
        name: category,
        percentile: position?.percentile,
        quartile,
        rank,
      });
    }
    if (quartiles.size) fields.sci = quartilesBestFirst(quartiles);
    const jcr =
      !invalid && numericIF !== undefined && Number.isFinite(numericIF)
        ? sanitizeJCRMetadata({
            year,
            impactFactor: numericIF,
            source: "dataset",
            provider: "showjcr",
            percentileMethod: "rank",
            categories,
          })
        : undefined;
    rows.push({
      ...(name ? { name } : {}),
      ...(ids.length ? { issn: ids.join(", ") } : {}),
      fields,
      ...(jcr ? { jcr } : {}),
    });
  }
  const accepted = withoutConflicts(rows);
  // A same-year subject must have one denominator. Disable the whole journal's
  // graph when any subject conflicts, so the remaining subjects cannot look
  // like a complete range. Its IF/Q and all original category fields survive.
  for (const row of accepted) {
    if (
      row.jcr?.categories.some((category) =>
        conflictingSubjects.has(category.name.normalize("NFKC").toLowerCase()),
      )
    )
      delete row.jcr;
  }
  const fields = [
    ...new Set(accepted.flatMap((row) => Object.keys(row.fields))),
  ];
  return { table: "jcr", name: `ShowJCR ${year}`, rows: accepted, fields };
}

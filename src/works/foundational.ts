import { cleanDOI } from "../cite/sources";
import { http, politeParam, type HttpResult } from "../core/http";
import { cache } from "../core/storage";

/**
 * 奠基文献 / Foundational Works: which studies do the papers in a collection
 * rest on. It counts how many of them cite the same work (OpenAlex reference
 * lists) and reports facts only: no score, and nothing is asked for until the
 * reader presses the button.
 */

export interface FoundationalWork {
  /** OpenAlex ID, W… */
  id: string;
  doi: string;
  title: string;
  /** the first author's full name */
  author: string;
  /** there are more */
  others: boolean;
  year?: number;
  type: string;
  venue: string;
  issn: string;
  /** papers of the collection that cite it */
  count: number;
  /** which ones: places in `citing`, the first of them only */
  by: number[];
  citedBy: number;
  /** citations in this calendar year and the one before */
  recent: number;
  top?: 1 | 10;
}

export interface FoundationalResult {
  /** papers looked at */
  papers: number;
  /** papers whose reference list OpenAlex has */
  covered: number;
  /** the DOIs of those papers */
  citing: string[];
  at: number;
  works: FoundationalWork[];
}

export type FoundationalOutcome =
  | { kind: "ok"; value: FoundationalResult }
  | { kind: Exclude<HttpResult["kind"], "ok" | "not-found"> | "no-identifier" };

const API = "https://api.openalex.org/works";
const BATCH = 50;
/** papers asked about in one run: 20 requests */
export const MAX_PAPERS = 1_000;
const MAX_WORKS = 60;
const MIN_COUNT = 2;
/** citing papers remembered for one work */
const MAX_BY = 100;
const DETAILS =
  "id,doi,title,publication_year,type,authorships,primary_location," +
  "cited_by_count,citation_normalized_percentile,counts_by_year";

const NS = "foundational-works";
cache.configure(NS, 200);

const workID = (value: unknown) =>
  typeof value === "string" ? (value.match(/\bW\d+$/)?.[0] ?? "") : "";

async function fetchWorks(
  filter: "doi" | "openalex",
  values: string[],
  select: string,
  { shouldContinue, fresh }: Pick<LookupOptions, "shouldContinue" | "fresh">,
): Promise<HttpResult<any>> {
  const url =
    `${API}?filter=${filter}:${values.map(encodeURIComponent).join("|")}` +
    `&select=${select}&per_page=${BATCH}${politeParam("&")}`;
  return http.requestResult("GET", url, {
    responseType: "json",
    timeout: 30_000,
    noCache: fresh,
    shouldContinue,
  });
}

function* batches<T>(values: T[]): Generator<T[]> {
  for (let i = 0; i < values.length; i += BATCH)
    yield values.slice(i, i + BATCH);
}

interface LookupOptions {
  shouldContinue?: () => boolean;
  onProgress?: (done: number, total: number) => void;
  /**
   * gets what is known so far after 1, 2, 4, 8… requests, so that a long
   * lookup has something to show and stopping it loses nothing
   */
  onPartial?: (value: FoundationalResult) => void;
  /** ask again, whatever was answered a while ago */
  fresh?: boolean;
  now?: Date;
}

export async function findFoundationalWorks(
  items: Zotero.Item[],
  options: LookupOptions = {},
): Promise<FoundationalOutcome> {
  const { onProgress, onPartial, now = new Date() } = options;
  const papers = items
    .filter((item) => item.isRegularItem() && !item.deleted)
    .slice(0, MAX_PAPERS);
  // `|` and `,` separate values in an OpenAlex filter and cannot be escaped.
  const dois = [
    ...new Set(
      papers
        .map((item) => cleanDOI(item).toLowerCase())
        .filter((doi) => doi && !/[|,]/.test(doi)),
    ),
  ];
  if (!dois.length) return { kind: "no-identifier" };
  const citedBy = new Map<string, number[]>();
  const seen = new Set<string>();
  const citing: string[] = [];
  /** null: OpenAlex has nothing more to say about it */
  const details = new Map<string, any>();

  async function describe(): Promise<FoundationalOutcome> {
    const top = [...citedBy]
      .filter(([, by]) => by.length >= MIN_COUNT)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, MAX_WORKS);
    const unknown = top.map(([id]) => id).filter((id) => !details.has(id));
    for (const batch of batches(unknown)) {
      const result = await fetchWorks("openalex", batch, DETAILS, options);
      const failed = failure(result);
      if (failed) return failed;
      for (const id of batch) details.set(id, null);
      for (const raw of result.value.results) details.set(workID(raw?.id), raw);
    }
    const works = top.flatMap(
      ([id, by]) => parseWork(details.get(id), by, now.getFullYear()) ?? [],
    );
    works.sort((a, b) => b.count - a.count || b.citedBy - a.citedBy);
    return {
      kind: "ok",
      value: {
        papers: papers.length,
        covered: citing.length,
        citing: [...citing],
        at: now.getTime(),
        works,
      },
    };
  }

  let requests = 0;
  let done = 0;
  onProgress?.(0, dois.length);
  for (const batch of batches(dois)) {
    const result = await fetchWorks(
      "doi",
      batch,
      "id,doi,referenced_works",
      options,
    );
    const failed = failure(result);
    if (failed) return failed;
    for (const work of result.value.results) {
      const id = workID(work?.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const references = new Set<string>(
        (Array.isArray(work.referenced_works) ? work.referenced_works : [])
          .map(workID)
          .filter(Boolean),
      );
      if (!references.size) continue;
      const at = citing.push(plainDOI(work.doi).toLowerCase()) - 1;
      for (const reference of references) {
        const by = citedBy.get(reference);
        if (by) by.push(at);
        else citedBy.set(reference, [at]);
      }
    }
    done += batch.length;
    requests++;
    onProgress?.(done, dois.length);
    if (done === dois.length || !onPartial || requests & (requests - 1))
      continue;
    const partial = await describe();
    if (partial.kind !== "ok") return partial;
    onPartial(partial.value);
  }
  return describe();
}

const plainDOI = (value: unknown) =>
  String(value || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");

function failure(
  result: HttpResult<any>,
): Exclude<FoundationalOutcome, { kind: "ok" }> | undefined {
  if (result.kind === "not-found") return { kind: "error" };
  if (result.kind !== "ok") return { kind: result.kind };
  return Array.isArray(result.value?.results) ? undefined : { kind: "error" };
}

function parseWork(
  raw: any,
  by: number[],
  year: number,
): FoundationalWork | null {
  if (typeof raw?.title !== "string" || !raw.title) return null;
  const names = (Array.isArray(raw.authorships) ? raw.authorships : [])
    .map((row: any) => row?.author?.display_name)
    .filter((name: unknown) => typeof name === "string" && name);
  const percentile = raw.citation_normalized_percentile;
  const source = raw.primary_location?.source;
  return sanitizeWork({
    id: raw.id,
    doi: plainDOI(raw.doi),
    title: raw.title.replace(/<[^>]*>/g, ""),
    author: names[0],
    others: names.length > 1,
    year: raw.publication_year,
    type: raw.type,
    venue: source?.display_name,
    issn: [source?.issn_l, source?.issn].flat().filter(Boolean).join(" "),
    count: by.length,
    by,
    citedBy: raw.cited_by_count,
    recent: (Array.isArray(raw.counts_by_year) ? raw.counts_by_year : [])
      .filter((row: any) => row?.year === year || row?.year === year - 1)
      .reduce(
        (sum: number, row: any) => sum + (Number(row.cited_by_count) || 0),
        0,
      ),
    top: percentile?.is_in_top_1_percent
      ? 1
      : percentile?.is_in_top_10_percent
        ? 10
        : undefined,
  });
}

const whole = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0;
const string = (value: unknown, max = 600) =>
  typeof value === "string" ? value.slice(0, max) : "";

function sanitizeWork(raw: any): FoundationalWork | null {
  const id = workID(raw?.id);
  const title = string(raw?.title);
  if (!id || !title) return null;
  return {
    id,
    doi: /^10\.\d{4,9}\/\S+$/.test(raw.doi) ? raw.doi : "",
    title,
    author: string(raw.author, 200),
    others: raw.others === true,
    year: whole(raw.year) || undefined,
    type: string(raw.type, 40),
    venue: string(raw.venue, 300),
    issn: string(raw.issn, 100),
    count: whole(raw.count),
    by: (Array.isArray(raw.by) ? raw.by : []).slice(0, MAX_BY).map(whole),
    citedBy: whole(raw.citedBy),
    recent: whole(raw.recent),
    top: raw.top === 1 || raw.top === 10 ? raw.top : undefined,
  };
}

function sanitizeResult(raw: any): FoundationalResult | null {
  if (!Array.isArray(raw?.works)) return null;
  return {
    papers: whole(raw.papers),
    covered: whole(raw.covered),
    citing: (Array.isArray(raw.citing) ? raw.citing : [])
      .slice(0, MAX_PAPERS)
      .map((doi: unknown) => string(doi, 300)),
    at: whole(raw.at),
    works: raw.works
      .slice(0, MAX_WORKS)
      .map(sanitizeWork)
      .filter(Boolean) as FoundationalWork[],
  };
}

/** The last answer for a collection, so opening the page asks nothing. */
export const savedFoundationalWorks = (key: string) =>
  cache.get(NS, key, sanitizeResult)?.data;
export const keepFoundationalWorks = (key: string, value: FoundationalResult) =>
  cache.set(NS, key, value);

/** lower-case DOI → item, for one whole library */
export async function doiIndex(
  libraryID: number,
): Promise<Map<string, number>> {
  const rows = (await Zotero.DB.queryAsync(
    "SELECT itemID, value FROM items JOIN itemData USING (itemID) " +
      "JOIN itemDataValues USING (valueID) WHERE libraryID=? AND fieldID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
    [libraryID, Zotero.ItemFields.getID("DOI") as number],
  )) as Array<{ itemID: number; value: string }> | undefined;
  const index = new Map<string, number>();
  for (const { itemID, value } of rows || [])
    index.set(plainDOI(value.trim()).toLowerCase(), itemID);
  return index;
}

/** Add one work by DOI with Zotero's own lookup, as "Add by identifier" does. */
export async function addByDOI(
  doi: string,
  libraryID: number,
  collectionID?: number,
): Promise<Zotero.Item | undefined> {
  const search = new (Zotero as any).Translate.Search();
  search.setIdentifier({ DOI: doi });
  const translators = await search.getTranslators();
  if (!translators?.length) return undefined;
  search.setTranslator(translators);
  const added = await search.translate({
    libraryID,
    collections: collectionID ? [collectionID] : false,
    saveAttachments: Zotero.Prefs.get("downloadAssociatedFiles") !== false,
  });
  return added?.[0];
}

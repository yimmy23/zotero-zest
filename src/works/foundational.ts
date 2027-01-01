import { cleanDOI } from "../cite/sources";
import { http, politeParam, type HttpResult } from "../core/http";
import { cache } from "../core/storage";
import {
  namesFromRefs,
  savedReferences,
  type Reference,
  type ReferenceList,
} from "../links/refs";
import {
  bySource,
  nameOf,
  says,
  Tally,
  type Source,
  type Sources,
  type TalliedWork,
} from "./tally";

/**
 * 奠基文献 / Foundational Works: which studies do the papers in a collection
 * rest on. It counts how many of them cite the same work and reports facts
 * only: no score, and nothing is asked for until the reader presses the button.
 *
 * What a paper cites comes from two places: the lists that the Refs plugin has
 * read, should it be there, and OpenAlex. Both are put together (works/tally).
 */

export interface FoundationalWork {
  /** OpenAlex ID (W…), or else another name of it: "doi:…", "title:…" */
  id: string;
  doi: string;
  pmid: string;
  arxiv: string;
  title: string;
  /** the first author's name */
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
  /** who says so */
  from: Sources;
  /** all citations it has; not known for a work that OpenAlex doesn't have */
  citedBy?: number;
  /** citations in this calendar year and the one before */
  recent?: number;
  top?: 1 | 10;
  /** the library's own copy, should Refs know one: "libraryID/key" */
  held?: string;
}

export interface FoundationalResult {
  /** papers looked at; one that is there twice counts once */
  papers: number;
  /** papers whose references are known */
  covered: number;
  from: Sources;
  /** those papers: "libraryID/key" */
  citing: string[];
  at: number;
  works: FoundationalWork[];
}

export type Failure =
  Exclude<HttpResult["kind"], "ok" | "not-found"> | "no-identifier";

export type FoundationalOutcome =
  /** `failed`: OpenAlex could not be asked, so this is what Refs knows */
  | { kind: "ok"; value: FoundationalResult; failed?: Failure }
  | { kind: Failure };

const API = "https://api.openalex.org/works";
const BATCH = 50;
/** papers asked about in one run: 20 requests */
export const MAX_PAPERS = 1_000;
const MAX_WORKS = 60;
/** works looked at when two names of one may still become one work */
const MAX_NAMED = 100;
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

/** Lower case, without an address, and not as an address would write it. */
function plainDOI(value: unknown): string {
  const doi = String(value || "")
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .toLowerCase();
  try {
    return /%[0-9a-f]{2}/.test(doi) ? decodeURIComponent(doi) : doi;
  } catch {
    return doi;
  }
}
/** `|` and `,` separate values in an OpenAlex filter and cannot be escaped. */
const askable = (value: string) => !!value && !/[|,]/.test(value);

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
   * gets what is known so far: what Refs has before anything is asked, then
   * after 1, 2, 4, 8… requests, so that a long lookup has something to show
   * and stopping it loses nothing
   */
  onPartial?: (value: FoundationalResult) => void;
  /** ask again, whatever was answered a while ago */
  fresh?: boolean;
  now?: Date;
}

interface Paper {
  item: Zotero.Item;
  doi: string;
  /** more than one when the library has it twice */
  ids: number[];
}

function papersIn(items: Zotero.Item[]): Paper[] {
  const papers = new Map<string | number, Paper>();
  for (const item of items) {
    if (!item.isRegularItem() || item.deleted) continue;
    const doi = plainDOI(cleanDOI(item));
    const twin = papers.get(doi || item.id);
    if (twin) twin.ids.push(item.id);
    else papers.set(doi || item.id, { item, doi, ids: [item.id] });
  }
  return [...papers.values()].slice(0, MAX_PAPERS);
}
const nameOfItem = ({ libraryID, key }: Zotero.Item) => `${libraryID}/${key}`;

/** The papers whose references this answer doesn't know. */
export function papersWithout(
  items: Zotero.Item[],
  { citing }: FoundationalResult,
): Zotero.Item[] {
  const known = new Set(citing);
  return papersIn(items)
    .map(({ item }) => item)
    .filter((item) => !known.has(nameOfItem(item)));
}

export async function findFoundationalWorks(
  items: Zotero.Item[],
  options: LookupOptions = {},
): Promise<FoundationalOutcome> {
  const { onProgress, onPartial, shouldContinue, now = new Date() } = options;
  const papers = papersIn(items);
  const tally = new Tally();
  /** paper → who has its references */
  const known = new Map<number, number>();
  /** what OpenAlex says about a work, by each name of it; null: nothing */
  const details = new Map<string, any>();

  function cites(
    at: number,
    source: Source,
    works: Iterable<{ names: string[]; told?: Reference }>,
  ) {
    for (const { names, told } of works) {
      tally.add(at, source, names, told);
      known.set(at, (known.get(at) ?? 0) | says(source));
    }
  }

  const lists = await savedReferences(
    papers.flatMap(({ ids }) => ids),
    shouldContinue,
  );
  if (shouldContinue?.() === false) return { kind: "cancelled" };
  if (lists) readLists(lists);
  const fromRefs = known.size > 0;

  function readLists(all: ReferenceList[]) {
    let next = 0;
    papers.forEach(({ ids }, at) => {
      for (const list of all.slice(next, (next += ids.length)))
        cites(
          at,
          "refs",
          (list?.references ?? []).map((told) => ({ names: told.names, told })),
        );
    });
  }

  /** Ask about the works at the top that nothing is known of yet. */
  async function look(): Promise<Failure | undefined> {
    const unknown = { openalex: [] as string[], doi: [] as string[] };
    for (const work of tally.top(MIN_COUNT, fromRefs ? MAX_NAMED : MAX_WORKS)) {
      const id = nameOf(work, "openalex");
      const kind = id ? "openalex" : "doi";
      const name = id || nameOf(work, "doi");
      if (askable(name) && !details.has(`${kind}:${name}`))
        unknown[kind].push(name);
    }
    for (const kind of ["openalex", "doi"] as const)
      for (const batch of batches(unknown[kind])) {
        const result = await fetchWorks(kind, batch, DETAILS, options);
        const failed = failure(result);
        if (failed) return failed;
        for (const name of batch) details.set(`${kind}:${name}`, null);
        for (const raw of result.value.results) learn(raw);
      }
    return undefined;
  }

  /** Under which other names is this work in the lists? */
  function learn(raw: any) {
    const id = workID(raw?.id);
    if (!id) return;
    const doi = plainDOI(raw.doi);
    const names = [`openalex:${id}`, ...(doi ? [`doi:${doi}`] : [])];
    for (const name of names) details.set(name, raw);
    tally.join([
      ...names,
      ...namesFromRefs({
        doi,
        openAlex: id,
        title: titleOf(raw),
        authors: authorsOf(raw),
        year: raw.publication_year,
      }),
    ]);
  }

  function value(): FoundationalResult {
    const covered = [...known.keys()].sort((a, b) => a - b);
    const places = new Map(covered.map((at, place) => [at, place]));
    const works = tally
      .top(MIN_COUNT, fromRefs ? MAX_NAMED : MAX_WORKS)
      .flatMap((work) => describe(work, details, places, now) ?? []);
    works.sort(
      (a, b) => b.count - a.count || (b.citedBy ?? 0) - (a.citedBy ?? 0),
    );
    return {
      papers: papers.length,
      covered: covered.length,
      from: bySource(known.values()),
      citing: covered.map((at) => nameOfItem(papers[at].item)),
      at: now.getTime(),
      works: works.slice(0, MAX_WORKS),
    };
  }

  const end = (failed?: Failure): FoundationalOutcome =>
    failed && (failed === "cancelled" || !fromRefs)
      ? { kind: failed }
      : { kind: "ok", value: value(), failed };

  const numbers = new Map(papers.map(({ doi }, at) => [doi, at]));
  numbers.delete("");
  const dois = papers.map(({ doi }) => doi).filter(askable);
  if (!dois.length && !lists) return { kind: "no-identifier" };
  let requests = 0;
  let done = 0;
  onProgress?.(0, dois.length);
  if (fromRefs) onPartial?.(value());
  for (const batch of batches(dois)) {
    const result = await fetchWorks(
      "doi",
      batch,
      "id,doi,referenced_works",
      options,
    );
    const failed = failure(result);
    if (failed) return end(failed);
    for (const raw of result.value.results) {
      const at = numbers.get(plainDOI(raw?.doi));
      if (at === undefined || !Array.isArray(raw.referenced_works)) continue;
      const ids = new Set<string>(raw.referenced_works.map(workID));
      ids.delete("");
      cites(
        at,
        "openAlex",
        [...ids].map((id) => ({ names: [`openalex:${id}`] })),
      );
    }
    done += batch.length;
    requests++;
    onProgress?.(done, dois.length);
    if (done === dois.length || !onPartial || requests & (requests - 1))
      continue;
    const stuck = await look();
    if (stuck) return end(stuck);
    onPartial(value());
  }
  return end(await look());
}

function failure(result: HttpResult<any>): Failure | undefined {
  if (result.kind === "not-found") return "error";
  if (result.kind !== "ok") return result.kind;
  return Array.isArray(result.value?.results) ? undefined : "error";
}

/** What there is to say about a work: by OpenAlex, else as the papers cite it. */
function describe(
  work: TalliedWork,
  details: Map<string, any>,
  places: Map<number, number>,
  now: Date,
): FoundationalWork | null {
  const { names, by, told, itemID } = work;
  const raw = [...names]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => details.get(name))
    .find((each) => titleOf(each));
  const own = itemID && (Zotero.Items.get(itemID) as Zotero.Item | false);
  const doi = nameOf(work, "doi");
  return sanitizeWork({
    ...(raw ? recordOf(raw, now.getFullYear(), told) : told),
    id: workID(raw?.id) || nameOf(work, "openalex") || [...names.keys()][0],
    doi: plainDOI(raw?.doi) || doi,
    pmid: nameOf(work, "pmid"),
    arxiv: nameOf(work, "arxiv"),
    count: by.size,
    by: [...by.keys()].map((at) => places.get(at)),
    from: bySource(by.values()),
    held: own ? nameOfItem(own) : undefined,
  });
}

const titleOf = (raw: any): string =>
  typeof raw?.title === "string"
    ? raw.title.replace(/<\/?[a-z][^<>]*>/gi, "")
    : "";
const authorsOf = (raw: any): string[] =>
  (Array.isArray(raw?.authorships) ? raw.authorships : [])
    .map((row: any) => row?.author?.display_name)
    .filter((name: unknown) => typeof name === "string" && name);

/** What OpenAlex says about a work; `told` is for what it leaves out. */
function recordOf(raw: any, year: number, told?: Reference) {
  const names = authorsOf(raw);
  const percentile = raw.citation_normalized_percentile;
  const source = raw.primary_location?.source;
  return {
    title: titleOf(raw),
    author: names[0] || told?.author,
    others: names.length ? names.length > 1 : told?.others,
    year: raw.publication_year || told?.year,
    type: raw.type,
    venue: source?.display_name || told?.venue,
    issn:
      [source?.issn_l, source?.issn].flat().filter(Boolean).join(" ") ||
      told?.issn,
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
  };
}

/** not known is not the same as none */
const figure = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;
const whole = (value: unknown) => figure(value) ?? 0;
const string = (value: unknown, max = 600) =>
  typeof value === "string" ? value.slice(0, max) : "";
const matching = (value: unknown, form: RegExp) =>
  typeof value === "string" && form.test(value) ? value : "";
const ITEM = /^\d+\/\w+$/;
const sources = (raw: any): Sources => ({
  openAlex: whole(raw?.openAlex),
  refs: whole(raw?.refs),
});

function sanitizeWork(raw: any): FoundationalWork | null {
  const id = matching(raw?.id, /^(W\d+|[a-z]+:\S.*)$/);
  const title = string(raw?.title);
  if (!id || !title) return null;
  return {
    id,
    doi: matching(raw.doi, /^10\.\d{4,9}\/\S+$/),
    pmid: matching(raw.pmid, /^\d+$/),
    arxiv: matching(raw.arxiv, /^[\w./-]+$/),
    title,
    author: string(raw.author, 200),
    others: raw.others === true,
    year: whole(raw.year) || undefined,
    type: string(raw.type, 40),
    venue: string(raw.venue, 300),
    issn: string(raw.issn, 100),
    count: whole(raw.count),
    by: (Array.isArray(raw.by) ? raw.by : []).slice(0, MAX_BY).map(whole),
    from: sources(raw.from),
    citedBy: figure(raw.citedBy),
    recent: figure(raw.recent),
    top: raw.top === 1 || raw.top === 10 ? raw.top : undefined,
    held: matching(raw.held, ITEM) || undefined,
  };
}

function sanitizeResult(raw: any): FoundationalResult | null {
  if (!Array.isArray(raw?.works)) return null;
  const citing: string[] = (Array.isArray(raw.citing) ? raw.citing : []).slice(
    0,
    MAX_PAPERS,
  );
  // which papers they are is half of the answer
  if (!citing.every((name) => matching(name, ITEM))) return null;
  return {
    papers: whole(raw.papers),
    covered: whole(raw.covered),
    from: sources(raw.from),
    citing,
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

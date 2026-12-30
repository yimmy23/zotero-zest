import { clearInterval, setInterval } from "../utils/timers";

/**
 * The sibling plugin Refs, as far as Zest uses it: the reference lists it has
 * read, through the read-only interface it has for other plugins.
 *
 * Refs can be missing, switched off, older or replaced at any moment. So it is
 * looked up at every use and never kept, what it answers is checked like the
 * answer of any other service, and nothing here throws: without Refs the
 * answer is `undefined`, and Zest does what it does on its own.
 */

/** A work, as the references of a paper name it. */
export interface Reference {
  /** every name it goes by: "doi:…", "openalex:W…", "pmid:…", "title:…" */
  names: string[];
  title: string;
  /** the first author */
  author: string;
  /** there are more */
  others: boolean;
  year?: number;
  venue: string;
  issn: string;
  citedBy?: number;
  /** the same work in the library of the paper that cites it */
  itemID?: number;
}

/** What one paper cites; `null` where Refs has no list. */
export type ReferenceList = {
  /** false: something could not be read, so another try may find more */
  complete: boolean;
  references: Reference[];
} | null;

interface RefsInterface {
  version: number;
  savedReferences(itemIDs: number[]): Promise<unknown>;
  readReferences?(
    itemIDs: number[],
    options: {
      onProgress(done: number, total: number): void;
      signal: { readonly aborted: boolean };
    },
  ): Promise<unknown>;
  keysOf?(work: Record<string, unknown>): unknown;
}

/** papers asked about at a time, so that a stop is heard in between */
const PORTION = 100;

function refs(): RefsInterface | undefined {
  try {
    const api = (Zotero as any).Refs?.api;
    return api?.version >= 1 && typeof api.savedReferences === "function"
      ? api
      : undefined;
  } catch {
    return undefined;
  }
}

/** Refs is there and new enough. */
export const refsIsThere = () => !!refs();
/** Refs can also look for a list that it doesn't have. */
export const refsCanRead = () => typeof refs()?.readReferences === "function";

/**
 * The lists Refs has already, one answer per paper. Nothing is asked online
 * and no PDF is read. Ends early once `wanted` says no.
 */
export async function savedReferences(
  itemIDs: number[],
  wanted: () => boolean = () => true,
): Promise<ReferenceList[] | undefined> {
  if (!refsIsThere()) return undefined;
  const lists: ReferenceList[] = [];
  for (let at = 0; at < itemIDs.length && wanted(); at += PORTION) {
    const some = itemIDs.slice(at, at + PORTION);
    const answer = await ask(some, (api) => api.savedReferences(some));
    lists.push(...(answer ?? some.map(() => null)));
  }
  return lists;
}

/**
 * Have Refs read the lists it lacks, from PDFs that are open and from its
 * online sources. This sends requests: only for somebody who asked for it.
 * `undefined` as well when Refs was switched off or updated on the way.
 */
export async function readReferences(
  itemIDs: number[],
  {
    onProgress,
    shouldContinue,
  }: {
    onProgress(done: number, total: number): void;
    shouldContinue(): boolean;
  },
): Promise<ReferenceList[] | undefined> {
  if (!refsCanRead()) return undefined;
  return ask(itemIDs, (api) =>
    api.readReferences!(itemIDs, {
      onProgress,
      signal: {
        get aborted() {
          return !shouldContinue();
        },
      },
    }),
  );
}

/** The names Refs gives a work that comes from somewhere else. */
export function namesFromRefs(work: {
  doi?: string;
  openAlex?: string;
  title?: string;
  authors?: string[];
  year?: number;
}): string[] {
  try {
    return namesIn(refs()?.keysOf?.(work));
  } catch (e) {
    ztoolkit.log("[links] Refs could not name a work", e);
    return [];
  }
}

async function ask(
  itemIDs: number[],
  question: (api: RefsInterface) => Promise<unknown>,
): Promise<ReferenceList[] | undefined> {
  try {
    const api = refs();
    const answer = api && (await whileThere(api, question(api)));
    if (!Array.isArray(answer)) return undefined;
    return itemIDs.map((_, at) => listIn(answer[at]));
  } catch (e) {
    ztoolkit.log("[links] Refs did not answer", e);
    return undefined;
  }
}

/** A Refs that is switched off or updated meanwhile may never answer. */
function whileThere(api: RefsInterface, answer: Promise<unknown>) {
  return new Promise<unknown>((resolve, reject) => {
    const timer = setInterval(() => {
      if (refs() === api) return;
      clearInterval(timer);
      resolve(undefined);
    }, 500);
    Promise.resolve(answer)
      .then(resolve, reject)
      .finally(() => clearInterval(timer));
  });
}

/* ---- what it says, checked and copied: nothing of Refs is kept ---- */

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const whole = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;
const listOf = (value: unknown): any[] =>
  Array.isArray(value) ? [...value] : [];
const namesIn = (value: unknown): string[] =>
  listOf(value)
    .filter((name) => /^[a-z]+:\S/.test(name) && name.length <= 500)
    .slice(0, 12);

function listIn(raw: any): ReferenceList {
  if (!Array.isArray(raw?.refs)) return null;
  return {
    complete: raw.complete === true,
    references: listOf(raw.refs).flatMap((entry) => referenceIn(entry) ?? []),
  };
}

/** The citation itself, without the number it has in its list. */
const printed = ({ text: line, number }: any) =>
  text(line, 600).replace(
    whole(number)
      ? new RegExp(`^[\\s[(（【]*${number}[\\s\\])）】.．、]*`)
      : /^\s*/,
    "",
  );

/** One without a name can't be told from others: "Data on file". */
function referenceIn(raw: any): Reference | undefined {
  const names = namesIn(raw?.keys);
  if (!names.length) return undefined;
  const authors = listOf(raw.authors);
  return {
    names,
    title: text(raw.title, 600) || printed(raw),
    author: text(authors[0], 200),
    others: authors.length > 1 || raw.moreAuthors === true,
    year: whole(raw.year) || undefined,
    venue: text(raw.venue, 300),
    issn: text(raw.issn, 100),
    citedBy: whole(raw.citedBy),
    itemID: whole(raw.itemID) || undefined,
  };
}

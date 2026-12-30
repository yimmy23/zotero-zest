import type { Reference } from "../links/refs";

/** Who says that a paper cites a work. One paper's answers are added up. */
const SAYS = { openAlex: 1, refs: 2 } as const;
export type Source = keyof typeof SAYS;
/** How many papers each of them knows about; many are known to both. */
export type Sources = Record<Source, number>;

/** One work, under every name it was given. */
export interface TalliedWork {
  /** name → how often it was used */
  names: Map<string, number>;
  /** paper → who says that it cites the work */
  by: Map<number, number>;
  /** the fullest description among the references */
  told?: Reference;
  /** the library's own copy, should Refs know one */
  itemID?: number;
}

/**
 * Counts papers per work. One list names a work by its DOI, another by its
 * OpenAlex ID and a third only by its title: works that share a name are one,
 * and a paper that cites a work twice, or in two lists, is counted once.
 */
export class Tally {
  private readonly works = new Map<string, TalliedWork>();

  /** Paper `at` cites the work that goes by these names. */
  add(at: number, source: Source, names: string[], told?: Reference) {
    if (!names.length) return;
    let work = this.join(names);
    if (!work) {
      work = { names: new Map(), by: new Map() };
      for (const name of names) this.works.set(name, work);
    }
    for (const name of names)
      work.names.set(name, (work.names.get(name) ?? 0) + 1);
    work.by.set(at, (work.by.get(at) ?? 0) | SAYS[source]);
    work.told = fuller(work.told, told);
    work.itemID ??= told?.itemID;
  }

  /** These are names of one work; `undefined` when no paper cites it. */
  join(names: string[]): TalliedWork | undefined {
    const known = new Set<TalliedWork>();
    for (const name of names) {
      const work = this.works.get(name);
      if (work) known.add(work);
    }
    if (!known.size) return undefined;
    const [work, ...others] = [...known].sort((a, b) => b.by.size - a.by.size);
    for (const other of others) {
      for (const [name, times] of other.names) {
        work.names.set(name, (work.names.get(name) ?? 0) + times);
        this.works.set(name, work);
      }
      for (const [at, says] of other.by)
        work.by.set(at, (work.by.get(at) ?? 0) | says);
      work.told = fuller(work.told, other.told);
      work.itemID ??= other.itemID;
    }
    for (const name of names) {
      if (this.works.has(name)) continue;
      work.names.set(name, 0);
      this.works.set(name, work);
    }
    return work;
  }

  /** Those that at least `least` papers cite, the most cited first. */
  top(least: number, most: number): TalliedWork[] {
    return [...new Set(this.works.values())]
      .filter(({ by }) => by.size >= least)
      .sort(
        (a, b) =>
          b.by.size - a.by.size ||
          (b.told?.citedBy ?? 0) - (a.told?.citedBy ?? 0),
      )
      .slice(0, most);
  }
}

/** Which of the papers in `by` each source knows about. */
export function bySource(by: Iterable<number>): Sources {
  const known: Sources = { openAlex: 0, refs: 0 };
  for (const says of by)
    for (const source of Object.keys(SAYS) as Source[])
      if (says & SAYS[source]) known[source]++;
  return known;
}
export const says = (source: Source): number => SAYS[source];

/** The name of this kind that most papers use: "doi" → "10.1056/…" */
export function nameOf({ names }: TalliedWork, kind: string): string {
  let best = "";
  let most = -1;
  for (const [name, times] of names)
    if (times > most && name.startsWith(`${kind}:`))
      [best, most] = [name.slice(kind.length + 1), times];
  return best;
}

/** Of two descriptions of one work, the one that says more. */
function fuller(a?: Reference, b?: Reference): Reference | undefined {
  const said = (one?: Reference) =>
    one
      ? (one.title ? 4 : 0) +
        (one.author ? 2 : 0) +
        (one.year ? 2 : 0) +
        (one.venue ? 1 : 0) +
        (one.citedBy === undefined ? 0 : 1)
      : -1;
  return said(b) > said(a) ? b : a;
}

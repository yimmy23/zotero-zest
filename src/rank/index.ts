import { http } from "../core/http";
import { cache } from "../core/storage";
import { getPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import {
  JOURNAL_LOOKUP_VERSION,
  journalLookupName,
  normalizeJournal,
} from "./normalize";
import { askedFor, openSources, type OnlineSource } from "./open";
import { validatedRank } from "./rank";
import {
  cachedRecord,
  incomparable,
  journalKeyOf,
  journalView,
  needsLookupUpgrade,
  NS,
  requestCacheKey,
  verifiedISSNsOf,
} from "./records";
import { easyScholarBlocked, fetchEasyScholar } from "./sources/easyscholar";
import { datasetsLoaded } from "./sources/localDataset";
import {
  fetchOpenAlexByDOI,
  fetchOpenAlexByISSN,
  fetchOpenAlexByName,
  type OpenAlexJournal,
} from "./sources/openalex";
import type { JournalRecord, RankValue } from "./types";

export {
  getJournalRecord,
  journalForCitation,
  journalKeyOf,
  journalRequestKeyOf,
} from "./records";
export {
  displayValues,
  displayValuesForUI,
  type UIJournalRankValue,
} from "./shown";

/**
 * Journal ranks, one record per JOURNAL (not per item).
 *
 * Identity chain: the item's ISSN → its DOI (free OpenAlex singleton) →
 * the normalised journal name.
 * Metric chain, for each field by itself: the reader's own tables → ShowJCR's
 * tables, once downloaded → easyScholar (needs a key) → OpenAlex (keyless,
 * citation average labelled as such). The network is asked only for what is
 * shown and still open (open.ts); a journal the tables have costs nothing.
 *
 * What the network says is cached in zest-cache.json under the ISSN (or exact
 * normalised name when an ISSN is absent), so a library with 400 papers in 60
 * journals does 60 lookups at most, and none at all on the next launch. What
 * the tables say is never in there: they can come, go and change.
 */

/** how long a "looked, found nothing" answer suppresses another lookup */
const MISS_TTL = 12 * 3600 * 1000;
/** how long a FAILED lookup (offline, rate limited) suppresses a retry */
const FAILURE_TTL = 10 * 60 * 1000;

let onReady: ((itemIDs: number[]) => void) | undefined;
/** cacheKey → epoch ms of the last attempt that failed for network reasons */
const failures = new Map<string, number>();
const queue = new Map<string, Set<number>>();
let queueTimer: number | undefined;
let fetching = false;
let serviceEpoch = 0;
let stopped = false;

export function startRankService(refresh: (itemIDs: number[]) => void) {
  stopped = false;
  onReady = refresh;
  cache.configure(NS, 4000);
}

export function stopRankService() {
  stopped = true;
  serviceEpoch++;
  onReady = undefined;
  if (queueTimer) {
    clearTimeout(queueTimer);
    queueTimer = undefined;
  }
  queue.clear();
  refreshPartial.clear();
}

/**
 * Return current local values over the cache. What is still open queues a
 * background lookup only when auto-fetch is enabled and back-off permits it.
 */
export function requestJournalRecord(
  item: Zotero.Item,
): JournalRecord | undefined {
  const identity = journalKeyOf(item);
  const cached = cachedRecord(identity);
  const hit = cached?.data;
  const { record: visible, local } = journalView(identity, hit);
  if (!getPref("rank.autoFetch") || !identity.key || stopped) return visible;
  const age = cached?.age;
  // a record built while one source was throttled or offline is shown as
  // it is, and re-asked once the back-off is over — not after 30 days
  const again =
    !!hit &&
    (needsLookupUpgrade(hit) ||
      (age !== undefined &&
        ((!!hit.partial && age > FAILURE_TTL) ||
          (!visible?.values.length && age > MISS_TTL))));
  if (!openSources(visible, local, again ? [] : askedFor(hit)).size)
    return visible;
  const cacheKey = requestCacheKey(identity);
  const failedAt = failures.get(cacheKey);
  // local values survive a previous network failure
  if (failedAt !== undefined && Date.now() - failedAt < FAILURE_TTL)
    return visible;
  if (again) refreshPartial.add(cacheKey);
  enqueue(cacheKey, item.id);
  return visible;
}

/** Whether updating this paper's journal would ask anybody anything. */
export function journalIsOpen(item: Zotero.Item): boolean {
  const identity = journalKeyOf(item);
  if (!identity.key) return false;
  const { record, local } = journalView(identity, cachedRecord(identity)?.data);
  return openSources(onlyLocal(record), local).size > 0;
}

/** An update asks again for what only the network has said so far. */
const onlyLocal = (record: JournalRecord | undefined) =>
  record && {
    ...record,
    values: record.values.filter(({ source }) => source === "dataset"),
  };

/** journals whose cached record is partial and due for another try */
const refreshPartial = new Set<string>();

function enqueue(cacheKey: string, itemID: number) {
  let ids = queue.get(cacheKey);
  if (!ids) {
    ids = new Set();
    queue.set(cacheKey, ids);
  }
  ids.add(itemID);
  scheduleDrain();
}

function scheduleDrain() {
  if (queueTimer || fetching) return;
  queueTimer = setTimeout(() => {
    queueTimer = undefined;
    void drain();
  }, 400);
}

async function drain() {
  if (fetching) return;
  fetching = true;
  const epoch = serviceEpoch;
  const valid = () =>
    !stopped && epoch === serviceEpoch && !!getPref("rank.autoFetch");
  try {
    // a local dataset is the highest-priority source and loads asynchronously
    // at startup; fetching before it lands would cache "no Chinese ranking"
    // for 30 days on journals the user's own file answers
    await datasetsLoaded();
    while (queue.size && valid()) {
      const [cacheKey, itemIDs] = queue.entries().next().value as [
        string,
        Set<number>,
      ];
      queue.delete(cacheKey);
      const first = Zotero.Items.get([...itemIDs][0]) as Zotero.Item | false;
      if (!first) continue;
      try {
        const again = refreshPartial.delete(cacheKey);
        const rec = await lookupJournal(first, again, valid);
        if (rec && valid()) onReady?.([...itemIDs]);
      } catch (e) {
        ztoolkit.log("[rank] lookup failed", e);
      }
      // Local datasets stay available during an outage. Only remote lookups
      // need the pacing gap; a zero delay still yields for large local lists.
      const online =
        getPref("rank.useEasyScholar") || getPref("rank.useOpenAlex");
      await Zotero.Promise.delay(online && !rankSourceThrottled() ? 250 : 0);
    }
  } finally {
    fetching = false;
    // Rendering will enqueue the current selection again when it is wanted.
    // Stale or throttled work must not accumulate behind the user's next action.
    if (epoch === serviceEpoch && !valid()) {
      queue.clear();
      refreshPartial.clear();
    }
    if (queue.size && !stopped && getPref("rank.autoFetch")) scheduleDrain();
  }
}

/** the whole chain for one item's journal */
export async function lookupJournal(
  item: Zotero.Item,
  force = false,
  shouldContinue: () => boolean = () => true,
): Promise<JournalRecord | null> {
  const epoch = serviceEpoch;
  const valid = () => !stopped && epoch === serviceEpoch && shouldContinue();
  if (!valid()) return null;
  const identity = journalKeyOf(item);
  const {
    key: cacheKey,
    nameKey,
    name,
    queryName,
    issn,
    issns,
    catalogISSNs,
  } = identity;
  if (!cacheKey) return null;
  const requestKey = requestCacheKey(identity);
  // Local imports may still be loading. Even the non-force cache fast path
  // must wait before overlaying their current values.
  await datasetsLoaded();
  if (!valid()) return null;
  const before = cachedRecord(identity)?.data;
  const again = force || (!!before && needsLookupUpgrade(before));
  const asked: OnlineSource[] = again ? [] : askedFor(before);

  /** what the sources have said; replaced source by source */
  const said: Record<OnlineSource, RankValue[]> = {
    easyscholar: [],
    openalex: [],
  };
  for (const value of before?.values ?? [])
    if (value.source !== "dataset") said[value.source].push(value);
  const misses = new Set(before?.misses ?? []);
  const confirmed = verifiedISSNsOf(before);
  const verifiedISSNs = new Set([...catalogISSNs, ...confirmed]);
  let resolvedISSN = issn || (confirmed.length && before?.issn) || "";
  // "the source said no" vs "we could not reach the source" — only the first
  // may be cached for the full TTL, otherwise one offline launch would hide
  // every journal badge for a month
  let titleKey = before?.titleKey;
  let unreachable = !again && !!before?.partial;

  const soFar = (): JournalRecord => ({
    lookupVersion: JOURNAL_LOOKUP_VERSION,
    requestedISSNs: issns,
    key: cacheKey,
    name,
    issn: resolvedISSN || undefined,
    issns: verifiedISSNs.size ? [...verifiedISSNs] : undefined,
    values: [...said.easyscholar, ...said.openalex].map((value) => ({
      ...value,
      rank: validatedRank(value.field, value.value, value.rank),
    })),
    titleKey,
    updated: Date.now(),
    misses: misses.size ? [...misses] : undefined,
    // something answered while another source (easyScholar throttled, offline)
    // could not be asked: cache what we have, flagged, so it is re-asked after
    // the back-off instead of standing for 30 days as "no Chinese ranking"
    partial: unreachable ? true : undefined,
  });
  const view = () => journalView(identity, soFar());
  const open = () => {
    const { record, local } = view();
    return openSources(again ? answeredNow(record!) : record, local, asked);
  };
  /** an update takes nothing that was said before for an answer */
  const answeredNow = (record: JournalRecord) => ({
    ...record,
    values: record.values.filter(
      ({ source }) =>
        source === "dataset" || asked.includes(source as OnlineSource),
    ),
  });
  const settle = (source: OnlineSource, values: RankValue[]) => {
    said[source] = values;
    misses.delete(source);
    if (!values.length) misses.add(source);
  };
  /** not asked, or no answer: what it said before still stands */
  const fail = (source: OnlineSource) => {
    misses.add(source);
    unreachable = true;
  };

  /** the names easyScholar may know the journal by */
  let names = [queryName];
  let ownTitle = false;
  /**
   * The tables have the journal by its ISSN, under another title: the paper
   * abbreviates it, or has the ISSN of another journal. Either way the
   * paper's title is not the one to ask with.
   */
  const otherTitle = () => {
    const { known } = view().local;
    return known?.some(
      ({ name, key }) => key === nameKey || incomparable(name, queryName),
    )
      ? undefined
      : known?.[0].name;
  };

  const askOpenAlex = async () => {
    asked.push("openalex");
    let failed = false;
    const oa = openAlexPaused()
      ? null
      : await findInOpenAlex(identity, again, valid, () => (failed = true));
    if (!valid()) return;
    if (oa) {
      resolvedISSN = issn || oa.issn || "";
      for (const id of oa.issns) verifiedISSNs.add(id);
      const canonicalName = catalogISSNs.length
        ? queryName
        : journalLookupName(oa.name);
      // OpenAlex has many Chinese journals under their pinyin or English
      // title. easyScholar knows them by the one on the paper.
      ownTitle = !!canonicalName && incomparable(canonicalName, queryName);
      // An identifier-verified canonical name resolves an abbreviation or
      // punctuation miss. Never ask for fuzzy suggestions.
      if (canonicalName && !ownTitle) {
        const key = normalizeJournal(canonicalName);
        titleKey = key && key !== nameKey ? key : undefined;
        names = titleKey
          ? [canonicalName]
          : [...new Set([canonicalName, queryName])];
      }
    }
    if (oa?.values.length) settle("openalex", oa.values);
    else if (failed || openAlexPaused()) fail("openalex");
    // OpenAlex may just not match this spelling; only treat it as a real miss
    // when something else already answered
    else {
      settle("openalex", []);
      inDoubt = true;
    }
  };
  let inDoubt = false;

  if (!open().size) return view().record!;

  // The tables don't have it: an identifier OpenAlex confirms may still find it
  // there, and its title is the one to ask easyScholar with.
  const tableTitle = otherTitle();
  if (tableTitle) names = [tableTitle];
  if (
    (!view().local.known || (tableTitle && open().has("easyscholar"))) &&
    getPref("rank.useOpenAlex") &&
    !asked.includes("openalex")
  ) {
    await askOpenAlex();
    if (!valid()) return null;
  }
  if (open().has("easyscholar")) {
    asked.push("easyscholar");
    for (const title of names.filter(Boolean)) {
      if (easyScholarPaused()) {
        // we did not even ask: the record must not be cached for 30 days as
        // "this journal has no Chinese ranking"
        fail("easyscholar");
        break;
      }
      const es = await fetchEasyScholar(title, valid);
      if (!valid()) return null;
      if (es.error === "network" || es.error === "rate") fail("easyscholar");
      // a refused key says nothing about the journal
      else settle("easyscholar", es.error ? said.easyscholar : es.values);
      if (es.values.length || es.error) break;
    }
  }
  if (open().has("openalex")) {
    await askOpenAlex();
    if (!valid()) return null;
  }
  const { record } = view();
  if (inDoubt && !record!.values.length) unreachable = true;

  const rec = soFar();
  if (!rec.values.length && unreachable) {
    // remember the failure in memory only: nothing is written to the cache, so
    // the next launch (or the next ten minutes) tries again
    failures.set(requestKey, Date.now());
    return view().record!;
  }
  if (rec.partial) failures.set(requestKey, Date.now());
  else failures.delete(requestKey);
  // Until a catalogue or source corroborates the title/ID relationship, keep
  // the result attached to this exact input. This also caches dual-ISSN misses
  // once without publishing their unverified IDs as journal aliases.
  const storageKey =
    ownTitle || (issns.length && !issns.every((id) => verifiedISSNs.has(id)))
      ? requestKey
      : cacheKey;
  cache.set(NS, storageKey, rec);
  if (ownTitle) return view().record!;
  if (issns.length && storageKey !== requestKey) cache.remove(NS, requestKey);
  for (const id of verifiedISSNs) {
    if (cacheKey !== `issn:${id}`) cache.set(NS, `issn:${id}`, rec);
  }
  return view().record!;
}

/** Singleton lookups, then exact-name autocomplete if necessary. */
async function findInOpenAlex(
  {
    nameKey,
    queryName,
    issns,
    catalogISSNs,
    doi,
  }: ReturnType<typeof journalKeyOf>,
  noCache: boolean,
  valid: () => boolean,
  onFailure: () => void,
): Promise<OpenAlexJournal | null> {
  const matches = (result: OpenAlexJournal | null) =>
    !!result &&
    (issns.length
      ? issns.every((id) => result.issns.includes(id))
      : normalizeJournal(result.name) === nameKey &&
        (!catalogISSNs.length ||
          catalogISSNs.some((id) => result.issns.includes(id))));
  const wanted = () => valid() && !openAlexPaused();
  const options = { noCache, shouldContinue: wanted, onFailure };
  for (const id of new Set([...issns, ...catalogISSNs])) {
    if (!wanted()) return null;
    const candidate = await fetchOpenAlexByISSN(id, options);
    if (matches(candidate)) return candidate;
  }
  if (doi && wanted()) {
    // Without an ISSN the DOI must corroborate the title. A mistyped DOI
    // must not move title-based rankings into an unrelated ISSN cache.
    const byDoi = await fetchOpenAlexByDOI(doi, options);
    if (matches(byDoi)) return byDoi;
  }
  if (queryName && wanted()) {
    // last resort, still free: exact-name autocomplete → ISSN → singleton
    const byName = await fetchOpenAlexByName(queryName, options);
    if (matches(byName)) return byName;
  }
  return null;
}

/** force a refresh for one item (cell context menu) */
export async function refreshJournal(item: Zotero.Item) {
  const rec = await lookupJournal(item, true);
  onReady?.([item.id]);
  return rec;
}

const easyScholarPaused = () =>
  easyScholarBlocked() ||
  http.recentlyUnreachable("https://www.easyscholar.cc/");

const openAlexPaused = () =>
  http.recentlyUnreachable("https://api.openalex.org/") ||
  http.throttledFor("https://api.openalex.org/") > 0;

/**
 * The enabled sources that are not to be asked just now, each with whether it
 * could not be reached at all.
 */
export function silentRankSources(): {
  names: Map<string, boolean>;
  /** nobody is left to ask */
  all: boolean;
} {
  const names = new Map<string, boolean>();
  const easyScholar = !!getPref("rank.useEasyScholar");
  const openAlex = !!getPref("rank.useOpenAlex");
  if (easyScholar && easyScholarPaused())
    names.set("easyScholar", !easyScholarBlocked());
  if (openAlex && openAlexPaused())
    names.set("OpenAlex", !http.throttledFor("https://api.openalex.org/"));
  return {
    names,
    all: names.size > 0 && names.size === +easyScholar + +openAlex,
  };
}

export const rankSourceThrottled = () => silentRankSources().names.size > 0;

export function clearRankCache() {
  // A request that started before an import/clear must not refill the cache
  // with old local values when its remote response arrives later.
  serviceEpoch++;
  if (queueTimer) {
    clearTimeout(queueTimer);
    queueTimer = undefined;
  }
  queue.clear();
  refreshPartial.clear();
  cache.clear(NS);
  failures.clear();
  // Source/HTTP throttle state is deliberately untouched.
}

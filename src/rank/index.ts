import { http } from "../core/http";
import { cache } from "../core/storage";
import { getPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { matchingJCRMetadata } from "./impactFactor";
import {
  JOURNAL_LOOKUP_VERSION,
  journalLookupName,
  normalizeJournal,
} from "./normalize";
import { validatedRank } from "./rank";
import {
  cachedRecord,
  journalKeyOf,
  needsEasyScholar,
  needsLookupUpgrade,
  NS,
  requestCacheKey,
  wasPassedOver,
  withLocalDataset,
} from "./records";
import { easyScholarBlocked, fetchEasyScholar } from "./sources/easyscholar";
import { datasetsLoaded, lookupDatasetRecord } from "./sources/localDataset";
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
 * Metric chain: the reader's own tables → ShowJCR's tables, once downloaded
 * (XinRui, CAS, JCR) → easyScholar (needs a key; asked only for what those
 * leave open) → OpenAlex (keyless, citation average labelled as such).
 *
 * Everything is cached in zest-cache.json under the ISSN (or exact normalised
 * name when an ISSN is absent), so a
 * library with 400 papers in 60 journals does 60 lookups, not 400 — and none
 * at all on the next launch. Column dataProviders read the local dataset
 * index and memory cache; only remote cache misses depend on auto-fetch.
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
 * Return current local values over the cache. A remote miss queues a
 * background lookup only when auto-fetch is enabled and back-off permits it.
 */
export function requestJournalRecord(
  item: Zotero.Item,
): JournalRecord | undefined {
  const identity = journalKeyOf(item);
  const cached = cachedRecord(identity);
  const hit = cached?.data;
  const visible = withLocalDataset(identity, hit);
  if (!getPref("rank.autoFetch")) return visible;
  if (!identity.key) return visible;
  const cacheKey = requestCacheKey(identity);
  const age = cached?.age;
  if (hit) {
    // a record built while one source was throttled or offline is shown as
    // it is, and re-asked once the back-off is over — not after 30 days
    if (
      needsLookupUpgrade(hit) ||
      wasPassedOver(identity, hit) ||
      (age !== undefined &&
        ((hit.partial && age > FAILURE_TTL) ||
          (!hit.values.length && age > MISS_TTL)))
    ) {
      const failedAt = failures.get(cacheKey);
      if (failedAt === undefined || Date.now() - failedAt >= FAILURE_TTL) {
        refreshPartial.add(cacheKey);
        enqueue(cacheKey, item.id);
      }
    }
    return visible;
  }
  const failedAt = failures.get(cacheKey);
  if (failedAt !== undefined && Date.now() - failedAt < FAILURE_TTL) {
    return visible; // local values survive a previous network failure
  }
  if (stopped) return visible;
  enqueue(cacheKey, item.id);
  return visible;
}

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
    doi,
  } = identity;
  if (!cacheKey) return null;
  const requestKey = requestCacheKey(identity);
  // Local imports may still be loading. Even the non-force cache fast path
  // must wait before overlaying their current values.
  await datasetsLoaded();
  if (!valid()) return null;
  let upgrade = false;
  if (!force) {
    const hit = cachedRecord(identity);
    if (hit) {
      upgrade =
        needsLookupUpgrade(hit.data) || wasPassedOver(identity, hit.data);
      if (!upgrade) return withLocalDataset(identity, hit.data) || hit.data;
    }
  }

  const values: RankValue[] = [];
  const misses: JournalRecord["misses"] = [];
  // "the source said no" vs "we could not reach the source" — only the first
  // may be cached for the full TTL, otherwise one offline launch would hide
  // every journal badge for a month
  let unreachable = false;
  const seen = new Set<string>();
  const push = (list: RankValue[]) => {
    for (const v of list) {
      const k = v.field.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      values.push({ ...v, rank: validatedRank(v.field, v.value, v.rank) });
    }
  };

  // 1. the tables on this computer always win
  const requiredISSNs = issns.join(", ");
  let local = lookupDatasetRecord(
    nameKey,
    requiredISSNs,
    catalogISSNs,
    !!catalogISSNs.length,
  );
  let es: Awaited<ReturnType<typeof fetchEasyScholar>> | undefined;

  // a pause that was on before this journal; OpenAlex failing below is no
  // reason to leave easyScholar out
  const paused = rankSourceThrottled();
  /** the names easyScholar may know the journal by */
  let names = [queryName];

  // 2. OpenAlex singleton lookups, then exact-name autocomplete if necessary.
  // It comes before easyScholar because the identifiers it confirms can find
  // the journal in a local table, and then there is nothing left to ask.
  let resolvedISSN = issn;
  const verifiedISSNs = new Set(catalogISSNs);
  let oa: OpenAlexJournal | null = null;
  if (getPref("rank.useOpenAlex")) {
    const matches = (result: OpenAlexJournal) =>
      issns.length
        ? issns.every((id) => result.issns.includes(id))
        : normalizeJournal(result.name) === nameKey &&
          (!catalogISSNs.length ||
            catalogISSNs.some((id) => result.issns.includes(id)));
    const networkWanted = () => valid() && !rankSourceThrottled();
    const options = {
      noCache: force || upgrade,
      shouldContinue: networkWanted,
    };
    for (const id of new Set([...issns, ...catalogISSNs])) {
      if (!networkWanted()) break;
      const candidate = await fetchOpenAlexByISSN(id, options);
      if (!valid()) return null;
      if (candidate && matches(candidate)) {
        oa = candidate;
        break;
      }
    }
    if (!valid()) return null;
    if (!oa && doi && networkWanted()) {
      const byDoi = await fetchOpenAlexByDOI(doi, options);
      if (!valid()) return null;
      if (byDoi) {
        // Without an ISSN the DOI must corroborate the title. A mistyped DOI
        // must not move title-based rankings into an unrelated ISSN cache.
        if (matches(byDoi)) {
          oa = byDoi;
          resolvedISSN = issn || byDoi.issn || "";
        }
      }
    }
    if (!oa && queryName && networkWanted()) {
      // last resort, still free: exact-name autocomplete → ISSN → singleton
      const byName = await fetchOpenAlexByName(queryName, options);
      if (!valid()) return null;
      if (byName) {
        if (matches(byName)) {
          oa = byName;
          resolvedISSN = issn || byName.issn || "";
        }
      }
    }
    if (oa) {
      resolvedISSN = issn || oa.issn || "";
      for (const id of oa.issns) verifiedISSNs.add(id);
      const canonicalName = catalogISSNs.length
        ? queryName
        : journalLookupName(oa.name);
      // Resolve print/electronic dataset rows with IDs verified on the source.
      local = lookupDatasetRecord(
        normalizeJournal(canonicalName) || nameKey,
        requiredISSNs,
        oa.issns,
        !!catalogISSNs.length,
      );
      // An identifier-verified canonical name resolves an abbreviation or
      // punctuation miss. Never ask for fuzzy suggestions.
      if (canonicalName)
        names =
          normalizeJournal(canonicalName) !== nameKey
            ? [canonicalName]
            : [...new Set([queryName, canonicalName])];
    }
  }

  // 3. easyScholar, for what is shown and still missing (needs a key)
  const wanted = needsEasyScholar(local);
  for (const name of wanted ? names.filter(Boolean) : []) {
    if (paused || easyScholarPaused()) {
      // we did not even ask: the record must not be cached for 30 days as
      // "this journal has no Chinese ranking"
      if (!es) misses.push("easyscholar");
      unreachable = true;
      break;
    }
    es = await fetchEasyScholar(name, valid);
    if (!valid()) return null;
    if (es.values.length || es.error) break;
  }

  if (getPref("rank.useOpenAlex") && !oa?.values.length) {
    misses.push("openalex");
    // a keyless OpenAlex miss can equally mean "offline"; only treat it as a
    // real miss when something else already answered
    if ((!local.values.length && !es?.values.length) || rankSourceThrottled())
      unreachable = true;
  }
  if (es && !es.values.length) {
    if (!misses.includes("easyscholar")) misses.push("easyscholar");
    if (es.error === "network" || es.error === "rate") unreachable = true;
  }
  push(local.values);
  if (es) push(es.values);
  if (oa) push(oa.values);

  const rec: JournalRecord = {
    lookupVersion: JOURNAL_LOOKUP_VERSION,
    requestedISSNs: issns,
    key: cacheKey,
    name,
    issn: resolvedISSN || undefined,
    issns: verifiedISSNs.size ? [...verifiedISSNs] : undefined,
    values,
    jcr: matchingJCRMetadata(local.jcr, values),
    updated: Date.now(),
    misses: misses.length ? misses : undefined,
    // something answered while another source (easyScholar throttled, offline)
    // could not be asked: cache what we have, flagged, so it is re-asked after
    // the back-off instead of standing for 30 days as "no Chinese ranking"
    partial: values.length && unreachable ? true : undefined,
    unasked: getPref("rank.useEasyScholar") && !wanted ? true : undefined,
  };
  if (!valid()) return null;
  if (!values.length && unreachable) {
    // remember the failure in memory only: nothing is written to the cache, so
    // the next launch (or the next ten minutes) tries again
    failures.set(requestKey, Date.now());
    return rec;
  }
  if (rec.partial) failures.set(requestKey, Date.now());
  else failures.delete(requestKey);
  // Until a catalogue or source corroborates the title/ID relationship, keep
  // the result attached to this exact input. This also caches dual-ISSN misses
  // once without publishing their unverified IDs as journal aliases.
  const storageKey =
    issns.length && !issns.every((id) => verifiedISSNs.has(id))
      ? requestCacheKey(identity)
      : cacheKey;
  cache.set(NS, storageKey, rec);
  if (issns.length && storageKey !== requestKey) cache.remove(NS, requestKey);
  for (const id of verifiedISSNs) {
    if (cacheKey !== `issn:${id}`) cache.set(NS, `issn:${id}`, rec);
  }
  return rec;
}

/** force a refresh for one item (cell context menu) */
export async function refreshJournal(item: Zotero.Item) {
  const rec = await lookupJournal(item, true);
  onReady?.([item.id]);
  return rec;
}

function easyScholarPaused(): boolean {
  return (
    easyScholarBlocked() ||
    http.recentlyUnreachable("https://www.easyscholar.cc/")
  );
}

/** Manual network batches stop on refusals from enabled rank sources only. */
export function rankSourceThrottled(): boolean {
  return (
    (!!getPref("rank.useEasyScholar") && easyScholarPaused()) ||
    (!!getPref("rank.useOpenAlex") &&
      (http.recentlyUnreachable("https://api.openalex.org/") ||
        http.throttledFor("https://api.openalex.org/") > 0))
  );
}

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

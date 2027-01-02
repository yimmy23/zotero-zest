import { cache } from "../core/storage";
import { getNumPref, getPref } from "../utils/prefs";
import { matchingJCRMetadata, sanitizeJCRMetadata } from "./impactFactor";
import {
  allISSNs,
  JOURNAL_LOOKUP_VERSION,
  journalCatalogIdentity,
  journalLookupName,
  legacyJournalNameKey,
  normalizeISSN,
  normalizeJournal,
  rankableVenueOf,
} from "./normalize";
import { validatedRank } from "./rank";
import { lookupDatasetRecord, type LocalAnswer } from "./sources/localDataset";
import type { JournalRecord, RankValue } from "./types";

/**
 * Which journal a paper is in, and what is known about it on this computer:
 * the tables that are here, over what the sources on the network have said.
 * Only the latter is in the cache. Nothing here asks the network.
 */

export const NS = "rank";
/** v1 separated verified aliases from requested IDs; newer lookup rules retain that evidence. */
const VERIFIED_ISSN_CACHE_VERSION = 1;

/** The identifiers a source has confirmed for a record. */
export const verifiedISSNsOf = (record?: JournalRecord): string[] =>
  (record?.lookupVersion || 0) >= VERIFIED_ISSN_CACHE_VERSION
    ? record?.issns || []
    : [];

function ttlMs(): number {
  return Math.max(1, getNumPref("rank.ttlDays", 30)) * 24 * 3600 * 1000;
}

function sanitizeRecord(raw: unknown): JournalRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as any;
  if (typeof r.key !== "string" || !r.key) return null;
  const values: RankValue[] = [];
  let jifSource: unknown;
  if (Array.isArray(r.values)) {
    for (const v of r.values.slice(0, 80)) {
      if (!v || typeof v.field !== "string" || typeof v.value !== "string")
        continue;
      if (v.field.length > 60 || v.value.length > 120) continue;
      // 2.0.0 kept what the tables said as well; they are asked every time
      if (!["easyscholar", "openalex"].includes(v.source)) continue;
      // no papers of the last two years to count by, which 2.1.0 kept as 0.00
      if (v.field === "oa2yr" && !Number(v.value)) continue;
      if (
        v.field.toLowerCase() === "sciif" &&
        !values.some((entry) => entry.field.toLowerCase() === "sciif")
      )
        jifSource = v.source;
      values.push({
        field: v.field,
        value: v.value,
        rank: validatedRank(v.field, v.value, v.rank),
        source: v.source,
      });
    }
  }
  const jcr = sanitizeJCRMetadata(r.jcr);
  return {
    key: r.key,
    name: typeof r.name === "string" ? r.name : r.key,
    issn: typeof r.issn === "string" ? r.issn : undefined,
    issns: Array.isArray(r.issns)
      ? ([
          ...new Set(
            r.issns
              .slice(0, 20)
              .map((id: unknown) =>
                typeof id === "string" ? normalizeISSN(id) : "",
              )
              .filter(Boolean),
          ),
        ] as string[])
      : undefined,
    values,
    jcr:
      jcr?.source === jifSource ? matchingJCRMetadata(jcr, values) : undefined,
    updated: Number(r.updated) || 0,
    misses: Array.isArray(r.misses) ? r.misses.slice(0, 4) : undefined,
    partial: r.partial === true ? true : undefined,
    titleKey:
      typeof r.titleKey === "string" && r.titleKey.length < 300
        ? r.titleKey
        : undefined,
    lookupVersion: Number.isInteger(r.lookupVersion) ? r.lookupVersion : 0,
    requestedISSNs: Array.isArray(r.requestedISSNs)
      ? ([
          ...new Set(
            r.requestedISSNs
              .slice(0, 20)
              .filter((id: unknown) => typeof id === "string")
              .map(normalizeISSN)
              .filter(Boolean),
          ),
        ] as string[])
      : undefined,
  };
}

/** identity of an item's journal, computed synchronously from its fields */
export function journalKeyOf(item: Zotero.Item): {
  key: string;
  nameKey: string;
  name: string;
  /** conservative name sent to external journal services */
  queryName: string;
  issn: string;
  issns: string[];
  catalogISSNs: string[];
  doi: string;
} {
  let name = "";
  let issns: string[] = [];
  let doi = "";
  try {
    name = rankableVenueOf(item);
    issns = allISSNs((item.getField("ISSN") as string) || "");
    doi = String(item.getField("DOI") || "").trim();
  } catch {
    // unloaded item
  }
  return journalIdentity(name, issns, doi);
}

function journalIdentity(name: string, issns: string[], doi: string) {
  const issn = issns[0] || "";
  let queryName = journalLookupName(name);
  const rawCatalog = journalCatalogIdentity(name);
  const catalog = journalCatalogIdentity(queryName);
  const catalogMatches =
    catalog && issns.every((id) => catalog.issns.includes(id));
  // A known title with contradictory identifiers cannot identify a journal:
  // neither its title's metrics nor the other ISSN's metrics are trustworthy.
  // An empty key blocks local/cache reads, remote requests and batch queues.
  const conflictingIdentity =
    (!!catalog && !catalogMatches) ||
    // Removing official-journal boilerplate is not evidence that a historical
    // raw title belongs to the current catalogue entry with that short name.
    (!!catalog && rawCatalog === undefined && !issns.length);
  if (conflictingIdentity) queryName = "";
  const nameKey = normalizeJournal(name);
  return {
    key: conflictingIdentity
      ? ""
      : issn
        ? `issn:${issn}`
        : nameKey
          ? `name:${nameKey}`
          : "",
    nameKey,
    name,
    queryName,
    issn,
    issns,
    catalogISSNs: catalogMatches ? [...catalog.issns] : [],
    doi,
  };
}

/** One title in Chinese characters and one without can't be compared. */
export const incomparable = (a: string, b: string): boolean =>
  /\p{Script=Han}/u.test(a) !== /\p{Script=Han}/u.test(b);

export function requestCacheKey(identity: ReturnType<typeof journalKeyOf>) {
  const queryNameKey = normalizeJournal(identity.queryName) || identity.nameKey;
  return `query:${queryNameKey}:${[...identity.issns].sort().join(",")}`;
}

/** Identity used by queues and manual batches before source verification. */
export function journalRequestKeyOf(item: Zotero.Item): string {
  const identity = journalKeyOf(item);
  return identity.key ? requestCacheKey(identity) : "";
}

export function cachedRecord(identity: ReturnType<typeof journalKeyOf>) {
  const { key, nameKey, issn, issns } = identity;
  if (!key) return undefined;
  const accepts = (raw: unknown) => {
    const record = sanitizeRecord(raw);
    if (!record) return null;
    // Legacy records and aliases can have come from the old name-first cache.
    // Reuse them only when their stored identity proves they are this journal.
    if (issn) {
      if ((record.lookupVersion || 0) >= VERIFIED_ISSN_CACHE_VERSION) {
        if (issns.every((id) => record.issns?.includes(id))) return record;
        // Reuse the same unverified input without treating its p/eISSNs as
        // proven aliases or assigning name-only ranks to a different title.
        return normalizeJournal(record.name) === nameKey &&
          issns.length === record.requestedISSNs?.length &&
          issns.every((id) => record.requestedISSNs?.includes(id))
          ? record
          : null;
      }
      const known = [normalizeISSN(record.issn), ...(record.issns || [])];
      // Legacy records did not distinguish input IDs from source evidence.
      // Their title must agree too; an old mistyped ISSN is not an alias proof.
      return normalizeJournal(record.name) === nameKey &&
        issns.every((id) => known.includes(id))
        ? record
        : null;
    }
    if (identity.catalogISSNs.length) {
      const explicitRecordIDs = [
        ...allISSNs(record.issn),
        ...(record.issns || []),
      ];
      const recordIDs = new Set(
        explicitRecordIDs.length
          ? explicitRecordIDs
          : journalCatalogIdentity(record.name)?.issns || [],
      );
      if (!identity.catalogISSNs.some((id) => recordIDs.has(id))) return null;
    }
    return normalizeJournal(record.name) === nameKey ? record : null;
  };
  const legacyKeys = [
    identity.name,
    ...(journalCatalogIdentity(identity.queryName)?.aliases || []),
  ]
    .map(legacyJournalNameKey)
    .filter(Boolean);
  const queryHit = cache.get<JournalRecord>(
    NS,
    requestCacheKey(identity),
    accepts,
    ttlMs(),
  );
  const keys = new Set([
    key,
    ...issns.map((id) => `issn:${id}`),
    ...(nameKey ? [`name:${nameKey}`, nameKey] : []),
    ...legacyKeys.flatMap((legacy) => [`name:${legacy}`, legacy]),
  ]);
  for (const candidate of keys) {
    const hit = cache.get<JournalRecord>(NS, candidate, accepts, ttlMs());
    // easyScholar was asked with another title there; a Chinese journal it
    // has under its Chinese one only would seem to have no ranks
    if (
      hit &&
      /\p{Script=Han}/u.test(identity.name) &&
      incomparable(hit.data.name, identity.name)
    )
      continue;
    if (hit)
      return !queryHit || hit.data.updated >= queryHit.data.updated
        ? hit
        : queryHit;
  }
  return queryHit;
}

/** Keep trustworthy old values visible while retrying old negative answers. */
export function needsLookupUpgrade(record: JournalRecord): boolean {
  const version = record.lookupVersion || 0;
  // 2 lost what easyScholar said about a Chinese title; its other answers stand
  if (version === 2)
    return (
      /\p{Script=Han}/u.test(record.name) &&
      !!record.misses?.includes("easyscholar")
    );
  return (
    version < 2 &&
    (!record.values.length ||
      !!record.partial ||
      !!record.misses?.length ||
      (!!getPref("rank.useEasyScholar") &&
        !record.values.some((value) => value.source !== "openalex")))
  );
}

/** What the tables on this computer say about a journal. */
function localAnswer(
  identity: ReturnType<typeof journalKeyOf>,
  aliases: string[],
  titleKey?: string,
): LocalAnswer {
  const ask = (nameKey: string) =>
    lookupDatasetRecord(
      nameKey,
      identity.issns.join(", "),
      aliases,
      !!identity.catalogISSNs.length,
      titleKey,
    );
  const answer = ask(identity.nameKey);
  // a table may have the journal under its full title only, and no ISSN
  return titleKey && !answer.values.length && !answer.known
    ? ask(titleKey)
    : answer;
}

/**
 * Local data is immediately available even when automatic network requests are
 * off. Both column callbacks use this view, so sorting, text and percentile
 * provenance agree without writing a cache entry during rendering.
 */
export function journalView(
  identity: ReturnType<typeof journalKeyOf>,
  cached?: JournalRecord,
): { record?: JournalRecord; local: LocalAnswer } {
  if (!identity.key) return { record: cached, local: { values: [] } };
  // Only catalogue/source evidence joins identifiers. An item's two ISSNs,
  // or the requestedISSNs echoed by an old lookup, do not establish aliases.
  const verifiedAliases = [
    ...new Set([...identity.catalogISSNs, ...verifiedISSNsOf(cached)]),
  ];
  const local = localAnswer(identity, verifiedAliases, cached?.titleKey);
  if (!local.values.length && !local.known) return { record: cached, local };
  const values: RankValue[] = [];
  const seen = new Set<string>();
  const add = (value: RankValue) => {
    const key = value.field.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    values.push({
      ...value,
      rank: validatedRank(value.field, value.value, value.rank),
    });
  };
  local.values.forEach(add);
  // A zone of this year and a Top mark of another don't belong together: what
  // a table here has spoken for isn't filled in from elsewhere.
  for (const value of cached?.values ?? [])
    if (!local.answered?.has(value.field.toLowerCase())) add(value);
  // Replacing a JIF also replaces its metadata, even when the new number is
  // identical. A different local file cannot borrow old/remote percentiles.
  const localJIF = local.values.some(
    (value) => value.field.toLowerCase() === "sciif",
  );
  return {
    local,
    record: {
      ...(cached || {
        key: identity.key,
        name: identity.name,
        issn: identity.issn || undefined,
        issns: verifiedAliases.length ? verifiedAliases : undefined,
        requestedISSNs: identity.issns,
        lookupVersion: JOURNAL_LOOKUP_VERSION,
        updated: 0,
      }),
      values,
      jcr: matchingJCRMetadata(localJIF ? local.jcr : cached?.jcr, values),
    },
  };
}

/** Look up a citation without creating a library item or queuing requests. */
export function journalForCitation(name: string, issn: string) {
  const identity = journalIdentity(name.trim(), allISSNs(issn), "");
  if (!identity.key) return undefined;
  return journalView(identity, cachedRecord(identity)?.data).record;
}

/** Synchronous local index/cache read — safe in dataProvider/renderCell. */
export function getJournalRecord(item: Zotero.Item): JournalRecord | undefined {
  const identity = journalKeyOf(item);
  return journalView(identity, cachedRecord(identity)?.data).record;
}

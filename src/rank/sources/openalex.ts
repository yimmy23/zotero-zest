import type { RequestOptions } from "../../core/http";
import { askOpenAlex } from "../../core/openalex";
import { normalizeISSN, normalizeJournal } from "../normalize";
import { parseRankNumber, type RankValue } from "../types";

/**
 * OpenAlex — the fallback that needs no key. Since February 2026 it bills by
 * credits, and the cost differs enormously per endpoint:
 *
 *   /sources/issn:XXXX-XXXX   singleton  0 credits
 *   /works/doi:10.xxxx/yyy    singleton  0 credits
 *   /sources?filter=ids...    list       1 credit  (up to 50 ISSNs in one OR)
 *   /sources?search=...       search     10 credits
 *
 * A keyless client only gets 1000 credits a day, so Zest only ever uses the
 * singleton lookups: ISSN first, DOI second. A final autocomplete request can
 * resolve an exact title to an ISSN; paid fuzzy source search is never used.
 *
 * What OpenAlex gives is a citation average, not an impact factor; it is
 * surfaced under its own field name (`oa2yr`) and labelled as such.
 */

interface OaSource {
  id?: string;
  display_name?: string;
  issn_l?: string;
  issn?: string[];
  summary_stats?: {
    "2yr_mean_citedness"?: number;
    h_index?: number;
    i10_index?: number;
  };
  works_count?: number;
}

export interface OpenAlexJournal {
  values: RankValue[];
  name?: string;
  issn?: string;
  /** All identifiers verified on the resolved source, including eISSNs. */
  issns: string[];
}

function sourceISSNs(src: OaSource): string[] {
  return [
    ...new Set(
      [src.issn_l, ...(Array.isArray(src.issn) ? src.issn : [])]
        .map((id) => (typeof id === "string" ? normalizeISSN(id) : ""))
        .filter(Boolean),
    ),
  ];
}

function valuesFrom(src: OaSource): RankValue[] {
  const out: RankValue[] = [];
  const two = src.summary_stats?.["2yr_mean_citedness"];
  // 0 is what OpenAlex gives a journal it has no papers of the last years of
  if (typeof two === "number" && two > 0 && parseRankNumber(two)) {
    out.push({ field: "oa2yr", value: two.toFixed(2), source: "openalex" });
  }
  const h = src.summary_stats?.h_index;
  if (
    typeof h === "number" &&
    parseRankNumber(h) !== undefined &&
    Number.isInteger(h)
  ) {
    out.push({ field: "oahindex", value: String(h), source: "openalex" });
  }
  return out;
}

export interface LookupOptions extends RequestOptions {
  /**
   * OpenAlex gave no answer. Without this call, null means that it doesn't have
   * the journal.
   */
  onFailure?: () => void;
}

async function ask<T = any>(
  path: string,
  { onFailure, ...options }: LookupOptions,
): Promise<T | null> {
  const { kind, value } = await askOpenAlex<T>(path, options);
  if (kind !== "ok" && kind !== "not-found") onFailure?.();
  return value;
}

/** free singleton lookup by ISSN; validates that the answer is that journal */
export async function fetchOpenAlexByISSN(
  issn: string,
  options: LookupOptions = {},
): Promise<OpenAlexJournal | null> {
  const clean = normalizeISSN(issn);
  if (!clean) return null;
  const src = await ask<OaSource>(`sources/issn:${clean}`, options);
  if (!src || typeof src !== "object") return null;
  // a wrong ISSN still answers 200 with a junk record — check it is ours
  const known = sourceISSNs(src);
  if (!known.includes(clean)) return null;
  return {
    values: valuesFrom(src),
    name: src.display_name,
    issn: normalizeISSN(src.issn_l) || clean,
    issns: known,
  };
}

/**
 * Free name resolution: `/autocomplete/sources` costs 0 credits and returns an
 * `external_id` that is the ISSN-L, which we can then look up through the (also
 * free) ISSN singleton. The name must match after normalisation — OpenAlex
 * cannot resolve abbreviations ("J Clin Oncol" finds nothing, "Adv Mater"
 * finds the wrong journal), so a fuzzy hit is refused rather than guessed.
 */
export async function fetchOpenAlexByName(
  name: string,
  options: LookupOptions = {},
): Promise<OpenAlexJournal | null> {
  const wanted = normalizeJournal(name);
  if (!wanted || wanted.length < 4) return null;
  const res = await ask(
    `autocomplete/sources?q=${encodeURIComponent(name)}`,
    options,
  );
  const hits = (Array.isArray(res?.results) ? res.results : []).filter(
    (r: any) => normalizeJournal(r?.display_name || "") === wanted,
  );
  const identifiers = new Set<string>(
    hits.map((hit: any) =>
      normalizeISSN(String(hit?.external_id || "").replace(/^.*\//, "")),
    ),
  );
  // Homonymous sources need an identifier; result order is not evidence.
  if (identifiers.size !== 1 || identifiers.has("")) return null;
  const issn = [...identifiers][0];
  const full = await fetchOpenAlexByISSN(issn, options);
  return full && normalizeJournal(full.name) === wanted ? full : null;
}

/** free singleton lookup by DOI → the work's host source (journal) */
export async function fetchOpenAlexByDOI(
  doi: string,
  options: LookupOptions = {},
): Promise<OpenAlexJournal | null> {
  const clean = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  if (!/^10\.\d{4,9}\//.test(clean)) return null;
  const work = await ask(
    `works/doi:${encodeURIComponent(clean)}?select=id,primary_location`,
    options,
  );
  const src: OaSource | undefined = work?.primary_location?.source;
  if (!src) return null;
  const issn = src.issn_l || src.issn?.[0];
  // the work endpoint returns a trimmed source without summary_stats, so
  // follow up with the (also free) source singleton when we have an ISSN
  if (issn) {
    const full = await fetchOpenAlexByISSN(issn, options);
    if (full)
      return {
        ...full,
        issn: normalizeISSN(issn),
        // Only the full source record verifies aliases for cache writes.
        issns: full.issns,
      };
  }
  return {
    values: valuesFrom(src),
    name: src.display_name,
    issn,
    issns: sourceISSNs(src),
  };
}

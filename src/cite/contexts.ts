import { http, type HttpResult } from "../core/http";
import { getSecret } from "../core/secrets";
import { cleanDOI, pmidOf } from "./sources";

/**
 * How later papers cite this one, in their own sentences (Semantic Scholar).
 * Asked for only when the reader clicks; nothing is written to the library.
 */

export interface CitationContext {
  text: string;
  title: string;
  authors: string;
  year?: number;
  url: string;
  influential: boolean;
  /** Semantic Scholar's own labels: background, methodology, result */
  intents: string[];
}

export interface CitationContexts {
  /** citing papers read, with or without a quotable sentence */
  papers: number;
  /** more citing papers exist than were read */
  more: boolean;
  contexts: CitationContext[];
}

export type ContextsResult =
  | { kind: "ok"; value: CitationContexts }
  | { kind: Exclude<HttpResult["kind"], "ok"> | "no-identifier" };

const LIMIT = 500;
const MAX_CHARS = 1_200;

export async function citationContexts(
  item: Zotero.Item,
  shouldContinue?: () => boolean,
): Promise<ContextsResult> {
  const doi = cleanDOI(item);
  const pmid = pmidOf(item);
  const id = doi ? `DOI:${doi}` : pmid ? `PMID:${pmid}` : "";
  if (!id) return { kind: "no-identifier" };
  const key = await getSecret("semanticscholar");
  if (shouldContinue?.() === false) return { kind: "cancelled" };
  const url =
    `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(id)}/citations` +
    `?fields=contexts,intents,isInfluential,title,year,authors,url&limit=${LIMIT}`;
  const result = await http.requestResult("GET", url, {
    responseType: "json",
    headers: key ? { "x-api-key": key } : undefined,
    secret: !!key,
    displayURL: key ? `${url} (with key)` : undefined,
    timeout: 30_000,
    shouldContinue,
  });
  if (result.kind !== "ok") return { kind: result.kind };
  const value = parseContexts(result.value);
  return value ? { kind: "ok", value } : { kind: "error" };
}

/** Untrusted service text: keep plain strings only, drop anything else. */
export function parseContexts(body: any): CitationContexts | null {
  if (!Array.isArray(body?.data)) return null;
  const contexts: CitationContext[] = [];
  for (const row of body.data) {
    const paper = row?.citingPaper;
    if (!paper || !Array.isArray(row.contexts)) continue;
    const seen = new Set<string>();
    for (const raw of row.contexts) {
      if (typeof raw !== "string") continue;
      const text = raw.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      const names = Array.isArray(paper.authors)
        ? paper.authors
            .map((author: any) => author?.name)
            .filter((name: unknown) => typeof name === "string" && name)
        : [];
      contexts.push({
        text,
        title: typeof paper.title === "string" ? paper.title : "",
        authors: names.length > 1 ? `${names[0]} et al.` : (names[0] ?? ""),
        year: Number.isInteger(paper.year) ? paper.year : undefined,
        url: /^https:\/\/www\.semanticscholar\.org\//.test(paper.url)
          ? paper.url
          : "",
        influential: row.isInfluential === true,
        intents: Array.isArray(row.intents)
          ? row.intents.filter((x: unknown) => typeof x === "string")
          : [],
      });
    }
  }
  // Papers that build on this one first, then the most recent.
  contexts.sort(
    (a, b) =>
      Number(b.influential) - Number(a.influential) ||
      (b.year ?? 0) - (a.year ?? 0),
  );
  return {
    papers: body.data.length,
    more: Number.isInteger(body.next),
    contexts,
  };
}

/**
 * One row of places to open the paper. Identifier-based where there is one
 * (DOI, PMID, arXiv), title search otherwise — the same ladder the sibling
 * Refs plugin uses. Zotero's own "View Online" and Locate menu cover DOI and
 * Google Scholar too; the row exists so that every destination is one click
 * from the same place.
 */
export interface OutboundLink {
  label: string;
  url: string;
}

export function openLinks(item: Zotero.Item): OutboundLink[] {
  let doi = "";
  let title = "";
  let pmid = "";
  let arxiv = "";
  try {
    doi = String(item.getField("DOI") || "")
      .trim()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    title = String(item.getField("title") || "").trim();
    pmid = String(item.getField("PMID") || "").trim();
    const extra = String(item.getField("extra") || "");
    if (!/^\d+$/.test(pmid)) pmid = extra.match(/^PMID:\s*(\d+)/im)?.[1] || "";
    arxiv =
      String(item.getField("archiveID") || "").match(/^arXiv:\s*(\S+)/i)?.[1] ||
      extra.match(/^arXiv:\s*(\S+)/im)?.[1] ||
      "";
  } catch {
    // unloaded
  }
  return linksFor({ doi, title, pmid, arxiv });
}

export const scholarSearch = (title: string) =>
  `https://scholar.google.com/scholar?q=${encodeURIComponent(title)}`;

/** The same row for a paper that isn't in the library. */
export function linksFor({
  doi,
  title,
  pmid,
  arxiv,
}: {
  doi: string;
  title: string;
  pmid?: string;
  arxiv?: string;
}): OutboundLink[] {
  const out: OutboundLink[] = [];
  const q = encodeURIComponent(title);
  const hasCJK = /[\u3400-\u9fff]/.test(title);
  if (doi) out.push({ label: "DOI", url: `https://doi.org/${doi}` });
  if (pmid) {
    out.push({
      label: "PubMed",
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    });
  } else if (title && !hasCJK) {
    out.push({
      label: "PubMed",
      url: `https://pubmed.ncbi.nlm.nih.gov/?term=${q}`,
    });
  }
  if (arxiv)
    out.push({ label: "arXiv", url: `https://arxiv.org/abs/${arxiv}` });
  if (title) out.push({ label: "Google Scholar", url: scholarSearch(title) });
  if (doi) {
    out.push({
      label: "Semantic Scholar",
      url: `https://www.semanticscholar.org/search?q=${encodeURIComponent(doi)}`,
    });
    out.push({
      label: "OpenAlex",
      url: `https://openalex.org/works/doi:${encodeURIComponent(doi)}`,
    });
  } else if (title) {
    out.push({
      label: "Semantic Scholar",
      url: `https://www.semanticscholar.org/search?q=${q}`,
    });
    out.push({
      label: "OpenAlex",
      url: `https://openalex.org/works?search=${q}`,
    });
  }
  if (title) {
    out.push({
      label: "Connected Papers",
      url: `https://www.connectedpapers.com/search?q=${q}`,
    });
  }
  return out;
}

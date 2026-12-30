/**
 * The Refs plugin as Zest meets it: version 1 of the interface that Refs
 * describes in its docs/api.md, over lists that a test makes up.
 */
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** every name a work goes by, the most certain one first */
function keysOf({ doi, openAlex, pmid, arxiv, title, authors = [], year }) {
  const family = plain((authors[0] ?? "").split(" ").at(-1));
  return [
    doi && `doi:${doi.toLowerCase()}`,
    openAlex && `openalex:${openAlex}`,
    pmid && `pmid:${pmid}`,
    arxiv && `arxiv:${arxiv}`,
    title && year && `title:${year}:${family}:${plain(title)}`,
  ].filter(Boolean);
}

/** one entry of a reference list */
const entry = (known) => ({
  keys: keysOf(known),
  authors: [],
  inPDF: true,
  ...known,
});
const list = (refs, more) => ({
  at: 1_798_618_062_060,
  complete: true,
  fromPDF: true,
  sources: ["pdf", "openalex"],
  refs: refs.map(entry),
  ...more,
});

/**
 * `saved`: item ID → list; `online`: what it finds when it is told to look;
 * `wait`: called for each paper it looks for.
 */
function refsPlugin({ saved = {}, online = {}, wait } = {}) {
  const asked = [];
  const read = [];
  return {
    asked,
    read,
    saved,
    api: {
      version: 1,
      keysOf,
      async savedReferences(ids) {
        asked.push([...ids]);
        return ids.map((id) => saved[id] ?? null);
      },
      async readReferences(ids, { onProgress, signal }) {
        read.push([...ids]);
        const missing = ids.filter((id) => !saved[id]);
        let done = 0;
        for (const id of missing) {
          await wait?.(id);
          if (signal.aborted) break;
          if (online[id]) saved[id] = online[id];
          onProgress(++done, missing.length);
        }
        return ids.map((id) => saved[id] ?? null);
      },
      onChange: () => () => {},
    },
  };
}

module.exports = { refsPlugin, keysOf, entry, list };

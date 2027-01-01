import type { FoundationalWork } from "./foundational";

/** Which works a library has, and how one that it lacks is added. */

type Wanted = Pick<FoundationalWork, "id" | "doi" | "title" | "year" | "held">;

/** titles read before Zotero gets a turn: about 10 ms */
const PORTION = 1_000;

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/;

/**
 * A title without what differs from one place to the next: case, accents,
 * punctuation, markup. Empty when it is too short to stand for one work.
 */
function plainTitle(title: string): string {
  const short = CJK.test(title) ? 8 : 20;
  const plain = title
    .replace(/<\/?[a-z][^<>]*>/gi, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return plain.length < short ? "" : plain;
}

/** One field of every item in a library, those in the trash left out. */
async function fieldOf(
  libraryID: number,
  field: string,
): Promise<Array<{ itemID: number; value: string }>> {
  const rows = await Zotero.DB.queryAsync(
    "SELECT itemID, value FROM items JOIN itemData USING (itemID) " +
      "JOIN itemDataValues USING (valueID) WHERE libraryID=? AND fieldID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
    [libraryID, Zotero.ItemFields.getID(field) as number],
  );
  return (rows ?? []) as Array<{ itemID: number; value: string }>;
}

export class Holdings {
  /** works that were just added, by their name in the answer */
  private readonly added = new Map<string, number>();

  private constructor(
    private readonly byDOI = new Map<string, number>(),
    private readonly byTitle = new Map<string, number[]>(),
  ) {}

  static readonly none = new Holdings();

  static async of(libraryID: number): Promise<Holdings> {
    const dois = new Map<string, number>();
    for (const { itemID, value } of await fieldOf(libraryID, "DOI"))
      dois.set(
        value
          .trim()
          .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
          .toLowerCase(),
        itemID,
      );
    const titles = new Map<string, number[]>();
    let read = 0;
    for (const { itemID, value } of await fieldOf(libraryID, "title")) {
      const title = plainTitle(value);
      if (title) titles.set(title, [...(titles.get(title) ?? []), itemID]);
      if (++read % PORTION === 0) await Zotero.Promise.delay(0);
    }
    return new Holdings(dois, titles);
  }

  add({ id }: Wanted, item: Zotero.Item) {
    this.added.set(id, item.id);
  }

  /**
   * The library's own copy: by DOI, as Refs recognised it, or by its title and
   * year, for a book has no DOI and an old paper is often kept without one.
   */
  copyOf({ id, doi, title, year, held }: Wanted): Zotero.Item | undefined {
    const known =
      present(this.added.get(id)) ??
      present(this.byDOI.get(doi.toLowerCase())) ??
      itemNamed(held);
    if (known) return known;
    for (const other of this.byTitle.get(plainTitle(title)) ?? []) {
      const item = present(other);
      const own = item && Number(item.getField("year"));
      if (item && (!own || !year || Math.abs(own - year) <= 1)) return item;
    }
    return undefined;
  }
}

function present(id: number | undefined): Zotero.Item | undefined {
  const item = id && (Zotero.Items.get(id) as Zotero.Item | false);
  return item && item.isRegularItem() && !item.deleted ? item : undefined;
}

/** "libraryID/key", as an answer that is kept names a paper. */
export function itemNamed(name = ""): Zotero.Item | undefined {
  const [libraryID, key] = name.split("/");
  if (!key) return undefined;
  const item = Zotero.Items.getByLibraryAndKey(Number(libraryID), key) as
    Zotero.Item | false;
  return present(item ? item.id : undefined);
}

/** What Zotero's own "Add by identifier" can start from. */
export function identifierOf({
  doi,
  pmid,
  arxiv,
}: Pick<FoundationalWork, "doi" | "pmid" | "arxiv">):
  Record<string, string> | undefined {
  if (doi) return { DOI: doi };
  if (pmid) return { PMID: pmid };
  return arxiv ? { arXiv: arxiv } : undefined;
}

/** Add one work with Zotero's own lookup, as "Add by identifier" does. */
export async function addByIdentifier(
  identifier: Record<string, string>,
  libraryID: number,
  collectionID?: number,
): Promise<Zotero.Item | undefined> {
  const search = new (Zotero as any).Translate.Search();
  search.setIdentifier(identifier);
  const translators = await search.getTranslators();
  if (!translators?.length) return undefined;
  search.setTranslator(translators);
  const added = await search.translate({
    libraryID,
    collections: collectionID ? [collectionID] : false,
    saveAttachments: Zotero.Prefs.get("downloadAssociatedFiles") !== false,
  });
  return added?.[0];
}

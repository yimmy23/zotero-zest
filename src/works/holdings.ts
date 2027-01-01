import { isTelling, plainDOI, plainTitle, yearsAgree } from "../kit/names";
import type { FoundationalWork } from "./foundational";

/** Which works a library has, and how one that it lacks is added. */

type Wanted = Pick<FoundationalWork, "id" | "doi" | "title" | "year" | "held"> &
  Partial<Pick<FoundationalWork, "author">>;

/** titles read before Zotero gets a turn: about 10 ms */
const PORTION = 1_000;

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
    for (const { itemID, value } of await fieldOf(libraryID, "DOI")) {
      const doi = plainDOI(value);
      if (doi) dois.set(doi, itemID);
    }
    const titles = new Map<string, number[]>();
    let read = 0;
    for (const { itemID, value } of await fieldOf(libraryID, "title")) {
      const title = plainTitle(value);
      if (isTelling(title))
        titles.set(title, [...(titles.get(title) ?? []), itemID]);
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
   * A first author who is someone else makes it another work, as in Refs.
   */
  copyOf({
    id,
    doi,
    title,
    author,
    year,
    held,
  }: Wanted): Zotero.Item | undefined {
    const known =
      present(this.added.get(id)) ??
      present(this.byDOI.get(plainDOI(doi))) ??
      itemNamed(held);
    if (known) return known;
    for (const other of this.byTitle.get(plainTitle(title)) ?? []) {
      const item = present(other);
      if (!item || !yearsAgree(Number(item.getField("year")), year)) continue;
      if (!isBy(item, author)) continue;
      // Two numbers are two works, whatever their titles say.
      const own = plainDOI(item.getField("DOI"));
      if (!own || !plainDOI(doi) || own === plainDOI(doi)) return item;
    }
    return undefined;
  }
}

const LATIN = /^[\p{Script=Latin}\p{M}\p{N}-]+$/u;

/**
 * Can this be the item's first author? Names come as "Kaplan EL", "Edward L.
 * Kaplan" or "王小明", so the family name has to stand at one end. What is not
 * known, or written in another script, speaks neither for it nor against.
 */
function isBy(item: Zotero.Item, author = ""): boolean {
  const creators = item.getCreators();
  const type = Zotero.CreatorTypes.getPrimaryIDForType(item.itemTypeID);
  const first = creators.find(({ creatorTypeID }) => creatorTypeID === type);
  const family = plainTitle(first?.lastName ?? "");
  const name = plainTitle(author);
  if (!family || !name || LATIN.test(family) !== LATIN.test(name)) return true;
  return name.startsWith(family) || name.endsWith(family);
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

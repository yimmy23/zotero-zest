import type { CollectionLayout } from "../core/config";

/**
 * Where a layout can belong: a library, or one of its collections with
 * everything below it. Groups have another library ID on every computer, so a
 * place is named after the group itself.
 */
export type Place = string;

export function libraryPlace(libraryID: number): Place | undefined {
  const type = (Zotero.Libraries.get(libraryID) as any)?.libraryType;
  if (type === "user") return "user";
  if (type !== "group") return undefined;
  const group = Zotero.Groups.getGroupIDFromLibraryID(libraryID);
  return group ? `group-${group}` : undefined;
}

/** Its number on this computer, if the library is here. */
export function libraryAt(place: Place): number | undefined {
  const library = place.split("/")[0];
  return (
    (library === "user"
      ? Zotero.Libraries.userLibraryID
      : Zotero.Groups.getLibraryIDFromGroupID(Number(library.slice(6)))) ||
    undefined
  );
}

/** The place that a row of the collections list stands for, if it is one. */
export function placeOf(row: any): Place | undefined {
  const library = libraryPlace(row?.ref?.libraryID);
  if (!library) return undefined;
  if (row.isCollection?.()) return `${library}/${row.ref.key}`;
  return row.isLibrary?.(true) ? library : undefined;
}

/** From a row upwards to its library. Trash and searches have the last only. */
function* placesAbove(row: any): Generator<Place> {
  const library = libraryPlace(row?.ref?.libraryID);
  if (!library) return;
  if (row.isCollection?.())
    for (
      let collection = row.ref;
      collection;
      collection =
        collection.parentID && Zotero.Collections.get(collection.parentID)
    )
      yield `${library}/${collection.key}`;
  yield library;
}

/** What the rows have been given, when it is the same for all of them. */
export function assignedTo(
  rows: readonly any[],
  all: readonly CollectionLayout[],
  skip?: Place,
): CollectionLayout | undefined {
  if (!all.length || !rows.length) return undefined;
  const found = rows.map((row) => {
    for (const place of placesAbove(row)) {
      const one = place !== skip && all.find((entry) => entry.place === place);
      if (one) return one;
    }
    return undefined;
  });
  return found.every((one) => one === found[0]) ? found[0] : undefined;
}

/** "Thesis / Methods", or nothing when it isn't on this computer. */
export function placeName(place: Place): string | undefined {
  try {
    const [library, key] = place.split("/");
    const libraryID = libraryAt(place);
    if (!libraryID) return undefined;
    const name = (Zotero.Libraries.get(libraryID) as any)?.name as string;
    if (!key) return name || undefined;
    let collection: any = Zotero.Collections.getByLibraryAndKey(libraryID, key);
    if (!collection) return undefined;
    const names: string[] = [];
    for (; collection; collection = Zotero.Collections.get(collection.parentID))
      names.unshift(collection.name);
    return (library === "user" ? names : [name, ...names]).join(" / ");
  } catch {
    return undefined;
  }
}

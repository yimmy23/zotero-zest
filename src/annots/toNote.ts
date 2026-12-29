import type { MatrixRow } from "./matrixModel";

type CreateNote = (annotations: Zotero.Item[]) => Promise<Zotero.Item>;

function creator(): CreateNote | undefined {
  const editor = (Zotero as any).EditorInstance;
  return typeof editor?.createNoteFromAnnotations === "function"
    ? (annotations) => editor.createNoteFromAnnotations(annotations)
    : undefined;
}

export const canCreateNote = () => !!creator();

/** Zotero's note links work inside one library only. */
export const sameLibrary = (rows: MatrixRow[]) =>
  new Set(rows.map((row) => row.annotation!.libraryID)).size === 1;

/**
 * A standalone Zotero note from the ticked passages, with Zotero's own links
 * and citations. Zotero builds it, so it stays an ordinary note.
 */
export async function createNoteFrom(
  rows: MatrixRow[],
  collection?: Zotero.Collection,
): Promise<Zotero.Item> {
  const create = creator();
  if (!create) throw new Error("Zotero cannot create annotation notes");
  const note = await create(rows.map((row) => row.annotation!));
  if (collection && collection.libraryID === note.libraryID) {
    note.addToCollection(collection.id);
    await note.saveTx();
  }
  return note;
}

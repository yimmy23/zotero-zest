import type { MatrixRow } from "./matrixModel";

type CreateNote = (
  annotations: Zotero.Item[],
  options?: { noSave: boolean; noHeader: boolean },
) => Promise<Zotero.Item>;

export function noteCreator(): CreateNote | undefined {
  const editor = (Zotero as any).EditorInstance;
  return typeof editor?.createNoteFromAnnotations === "function"
    ? (...args) => editor.createNoteFromAnnotations(...args)
    : undefined;
}

export const canCreateNote = () => !!noteCreator();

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
  const create = noteCreator();
  if (!create) throw new Error("Zotero cannot create annotation notes");
  const note = await create(rows.map((row) => row.annotation!));
  const filed = !!collection && collection.libraryID === note.libraryID;
  if (filed) note.addToCollection(collection.id);
  if (filed) await note.saveTx();
  return note;
}

/** The reader's own words as HTML. */
export const escaped = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

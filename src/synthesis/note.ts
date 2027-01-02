import { escaped, noteCreator } from "../annots/toNote";
import { getString } from "../utils/locale";
import { libraryAt } from "../views/places";
import { papersOf } from "./evidence";
import { SIDES, sourcesOf, type Synthesis } from "./model";

/** Zotero's server takes no note with more characters. */
const LONGEST = 500_000;

/** the one div around a note: what it cites, and the version of its format */
const NOTE =
  /^\s*<div data-citation-items="([^"]*)" data-schema-version="(\d+)">([^]*)<\/div>\s*$/;
/** a picture that is not a file yet */
const PICTURE = /(<img [^>]*?)src="(data:[^"]*)"/g;

let giveUp = false;
/** Zotero won't wait any longer: one that is half done goes again. */
export const giveUpNotes = () => void (giveUp = true);

/** The bytes that a data: URL of Zotero holds. */
function pictureOf(url: string): Blob {
  const [, type, data] = /^data:([^;,]*);base64,(.*)$/.exec(url) ?? [];
  if (!data) throw new Error("Zotero writes its pictures in another way");
  const win = Zotero.getMainWindow() as any;
  const bytes = Uint8Array.from(win.atob(data) as string, (c) =>
    c.charCodeAt(0),
  );
  return new win.Blob([bytes], { type });
}

/** An annotation as Zotero writes it: "" when it has nothing to write. */
async function quote(annotation: Zotero.Item) {
  const create = noteCreator();
  if (!create) throw new Error("Zotero cannot create annotation notes");
  const note = await create([annotation], { noSave: true, noHeader: true });
  if (note.id) {
    await note.eraseTx();
    throw new Error("Zotero has saved a note that it was not to save");
  }
  const found = NOTE.exec(note.getNote());
  if (!found) throw new Error("Zotero writes its notes in another way");
  const [, works, version, html] = found;
  return {
    works: JSON.parse(decodeURIComponent(works)) as Array<{ uris: string[] }>,
    version: Number(version),
    // above an annotation in a file without a paper stands the file's name
    html: (annotation.parentItem?.parentItemID
      ? html
      : html.replace(/^\s*<h3>[^<]*<\/h3>/, "")
    ).trim(),
  };
}

/**
 * Nobody hears of the note before it is whole: an editor in the item pane
 * would make files of its pictures too.
 */
async function save(
  html: string,
  libraryID: number,
  collection?: Zotero.Collection,
): Promise<Zotero.Item> {
  const notifierQueue = new (Zotero.Notifier as any).Queue();
  const options = { notifierQueue, skipSelect: true };
  const note = new Zotero.Item("note");
  note.libraryID = libraryID;
  if (collection?.libraryID === libraryID) note.addToCollection(collection.id);
  try {
    // one file for a picture, however many questions it is in
    const files = new Map<string, string>();
    for (const [, , data] of html.matchAll(PICTURE)) {
      if (files.has(data)) continue;
      if (giveUp) throw new Error("no time left");
      if (!note.id) await note.saveTx(options);
      const file = await (Zotero.Attachments as any).importEmbeddedImage({
        blob: pictureOf(data),
        parentItemID: note.id,
        saveOptions: options,
      });
      files.set(data, file.key);
    }
    note.setNote(
      html.replace(
        PICTURE,
        (_, before, data) =>
          `${before}data-attachment-key="${files.get(data)}"`,
      ),
    );
    await note.saveTx(options);
  } catch (e) {
    if (note.id)
      await note
        .eraseTx(options as object)
        .catch((e) => ztoolkit.log("[synthesis] half a note is left", e));
    throw e;
  }
  await (Zotero.Notifier as any).commit(notifierQueue);
  return note;
}

/** Each service and model once, with the days on which it was asked. */
function named(ai: readonly string[]) {
  const days = new Map<string, string[]>();
  for (const by of ai) {
    const [, name, day] = /^(.*) · (.*)$/.exec(by) ?? ["", by, ""];
    days.set(name, [...(days.get(name) ?? []), day]);
  }
  return [...days]
    .map(([name, all]) => `${name} · ${all.join(", ")}`)
    .join(getString("synthesis-ai-sources").split("|")[1]);
}

/**
 * A new Zotero note of the questions, each with its conclusion and what stands
 * on its sides. `missing`: evidence that could not be shown or had nothing to
 * show. `long`: the note can't be synced.
 */
export async function createSynthesisNote(
  { name, questions }: Synthesis,
  collection?: Zotero.Collection,
): Promise<{
  note: Zotero.Item;
  used: number;
  missing: number;
  long: boolean;
}> {
  const refs = new Set(
    questions.flatMap(({ evidence }) => evidence.map(({ ref }) => ref)),
  );
  for (const libraryID of new Set([...refs].map(libraryAt)))
    if (libraryID)
      await (Zotero.Libraries.get(libraryID) as any).waitForDataLoad("item");

  const parts = [`<h1>${escaped(name || getString("matrix-title"))}</h1>`];
  const works = new Map<string, unknown>();
  const used = new Set<string>();
  const libraries = new Set<number>();
  let version = 0;
  for (const question of questions) {
    parts.push(
      `<h2>${escaped(question.text)}</h2>`,
      question.conclusion
        ? `<p><strong>${escaped(question.conclusion)}</strong></p>`
        : `<p>${getString("synthesis-no-conclusion")}</p>`,
    );
    for (const side of SIDES) {
      const quotes: string[] = [];
      for (const { one, row } of papersOf(question, side).flat()) {
        const found = row && (await quote(row.annotation));
        if (!found?.html) continue;
        quotes.push(found.html);
        if (one.figure)
          quotes.push(
            `<p>${escaped(getString("synthesis-note-figure", { args: { figure: one.figure } }))}</p>`,
          );
        for (const work of found.works)
          if (!works.has(work.uris[0])) works.set(work.uris[0], work);
        version = Math.max(version, found.version);
        used.add(one.ref);
        libraries.add(row!.annotation.libraryID);
      }
      if (quotes.length)
        parts.push(
          `<h3>${getString(`synthesis-side-${side}`)}</h3>`,
          ...quotes,
        );
    }
  }
  // only who has a part in what stands above
  const ai = sourcesOf(
    questions.map((question) => ({
      ...question,
      evidence: question.evidence.filter(({ ref }) => used.has(ref)),
    })),
  );
  if (ai.length)
    parts.push(
      `<p>${escaped(getString("synthesis-note-ai", { args: { names: named(ai) } }))}</p>`,
    );
  const body = parts.join("\n");
  const html = version
    ? `<div data-citation-items="${encodeURIComponent(JSON.stringify([...works.values()]))}" data-schema-version="${version}">${body}</div>`
    : body;

  const [only] = libraries;
  const library = libraries.size === 1 && (Zotero.Libraries.get(only) as any);
  const fits =
    library?.editable && (library.filesEditable || !html.match(PICTURE));
  const note = await save(
    html,
    fits ? only : Zotero.Libraries.userLibraryID,
    collection,
  );
  return {
    note,
    used: used.size,
    missing: refs.size - used.size,
    long: note.getNote().length > LONGEST,
  };
}

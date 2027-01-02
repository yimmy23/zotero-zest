import type { MatrixRow } from "../annots/matrixModel";
import { createNoteFrom, sameLibrary } from "../annots/toNote";
import { selectedCollectionOf } from "../host/library";
import type { Synthesis } from "../synthesis/model";
import { createSynthesisNote, giveUpNotes } from "../synthesis/note";
import type { NoticeStack } from "../ui/notices";
import { getString } from "../utils/locale";
import { clearTimeout, setTimeout } from "../utils/timers";
import { revealPaper } from "./actions";
import type { WorkbenchContext } from "./page";

/** ms: a note that is there sooner needs no word before */
const SLOW = 400;

/** ms: how long Zotero waits for a note when it closes; then it takes it away */
const PATIENCE = 8000;
const LAST = 2000;

/** the notes that are being made, in any window */
const making = new Set<Promise<unknown>>();

/** Zotero is closing, or the plugin: no note is left with half its pictures. */
export async function finishNotes() {
  const done = () => Promise.allSettled(making);
  if (!making.size) return;
  await Promise.race([done(), Zotero.Promise.delay(PATIENCE)]);
  giveUpNotes();
  await Promise.race([done(), Zotero.Promise.delay(LAST)]);
}

/** Zotero notes made on this page: one at a time, and what became of it. */
export function createNotes(context: WorkbenchContext, notices: NoticeStack) {
  let busy = false;
  const collection = () =>
    context.scope.collection() ?? selectedCollectionOf(context.library());
  const failed = (text: string) =>
    notices.show("note", { kind: "error", text, timeout: 8000 });

  async function make(
    create: () => Promise<{ note: Zotero.Item; text: string }>,
  ) {
    if (busy) return;
    busy = true;
    const slow = setTimeout(() => {
      if (!notices.gone)
        notices.show("note", {
          kind: "busy",
          text: getString("synthesis-note-making"),
        });
    }, SLOW);
    let made: Awaited<ReturnType<typeof create>> | undefined;
    const work = create();
    making.add(work);
    try {
      made = await work;
    } catch (e) {
      ztoolkit.log("[synthesis] note failed", e);
    }
    making.delete(work);
    clearTimeout(slow);
    busy = false;
    if (notices.gone) return;
    if (!made) return failed(getString("synthesis-note-failed"));
    const { note, text } = made;
    notices.show("note", {
      kind: "done",
      text,
      timeout: 20_000,
      action: {
        label: getString("workbench-reveal"),
        icon: "reveal",
        run: () => {
          revealPaper(context, note).then(
            (shown) => {
              if (!shown) failed(getString("reading-not-shown"));
            },
            (e) => ztoolkit.log("[synthesis] note not shown", e),
          );
        },
      },
    });
  }

  return {
    /** Of these passages; `lead`: words to stand above them. */
    async fromRows(rows: MatrixRow[], lead?: string) {
      if (!sameLibrary(rows))
        return failed(getString("synthesis-note-libraries"));
      await make(async () => ({
        note: await createNoteFrom(rows, collection(), lead),
        text: getString("synthesis-note-made", {
          args: { count: rows.length },
        }),
      }));
    },
    /** Of the questions; `left`: how many annotations have none yet. */
    fromQuestions: (synthesis: Synthesis, left = 0) =>
      make(async () => {
        const { note, used, missing, long } = await createSynthesisNote(
          synthesis,
          collection(),
        );
        return {
          note,
          text: getString("synthesis-note-result", {
            args: { used, left, missing, long: String(long) },
          }),
        };
      }),
  };
}
export type Notes = ReturnType<typeof createNotes>;

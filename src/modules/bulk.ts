import { citableItems, SilentSources, updateCitations } from "../cite";
import { hasIdentifier } from "../cite/sources";
import { RATING_KEYS, setRating } from "../columns/rating";
import { activeHost, itemsViewOf } from "../host/library";
import {
  journalRequestKeyOf,
  journalIsOpen,
  refreshJournal,
  silentRankSources,
} from "../rank";
import { datasetsLoaded } from "../rank/sources/localDataset";
import {
  setReadStatus,
  STATUS_DATE_KEYS,
  STATUS_KEYS,
  statusLabel,
} from "../reading/status";
import { forgetAutoStatus } from "../reading/statusAuto";
import { readingStore } from "../reading/store";
import { readingTracker } from "../reading/tracker";
import { runBatch, type BatchResult } from "../ui/batch";
import { confirmAction } from "../ui/confirm";
import type { Notice } from "../ui/notices";
import { pageInFront, say } from "../ui/say";
import { ExtraUndo, undoAction } from "../ui/undo";
import { getString } from "../utils/locale";

/**
 * What the menus and the pickers do to the chosen papers. In Zotero's list a
 * single paper shows the change where it is drawn, and that is all. For
 * several papers, and in the workbench also for one, a line above the list says
 * what happened and takes it back; only what can't be taken back is asked first.
 */

const editable = (items: Zotero.Item[]) =>
  items.filter((item) => item.isRegularItem() && item.isEditable());

/** Write one owned line in every paper; `done` says how many it changed. */
async function changeExtra(
  name: string,
  items: Zotero.Item[],
  owned: string[][],
  write: (item: Zotero.Item) => Promise<unknown>,
  busy: string,
  done: (count: number) => string,
) {
  const targets = editable(items);
  // In a list sorted by status a paper that changes also moves away.
  if (targets.length === 1 && !pageInFront())
    return void (await write(targets[0]));
  const undo = new ExtraUndo(owned);
  await runBatch(
    name,
    targets,
    (item) => undo.change(item, () => write(item)),
    {
      busy,
      done: ({ fail, cancelled }) => {
        if (fail)
          return {
            kind: "error",
            text: getString("bulk-failed", { args: { count: fail } }),
            action: undo.count ? undoAction(name, undo) : undefined,
          };
        if (!undo.count && !cancelled) return undefined;
        return {
          kind: "done",
          text: done(undo.count),
          timeout: 12_000,
          action: undo.count ? undoAction(name, undo) : undefined,
        };
      },
    },
  );
}

/** `null` hands the papers back to what their reading record says. */
export const setStatusForAll = (items: Zotero.Item[], status: string | null) =>
  changeExtra(
    "status",
    items,
    [STATUS_KEYS, STATUS_DATE_KEYS],
    (item) => setReadStatus(item, status),
    getString("bulk-status-busy"),
    (count) =>
      status
        ? getString("bulk-status-done", {
            args: { count, status: statusLabel(status) },
          })
        : getString("bulk-status-cleared", { args: { count } }),
  );

/** 0 takes the rating away. */
export const setRatingForAll = (items: Zotero.Item[], stars: number) =>
  changeExtra(
    "rating",
    items,
    [RATING_KEYS],
    (item) => setRating(item, stars),
    getString("bulk-rating-busy"),
    (count) =>
      stars
        ? getString("bulk-rating-done", { args: { count, stars } })
        : getString("bulk-rating-cleared", { args: { count } }),
  );

/* ------------------------------------------------------------------ */
/* citations and journal data                                          */

/** One paper of every journal, by the identity the rank service asks with. */
function onePerJournal(items: Zotero.Item[]): Zotero.Item[] {
  const found = new Map<string, Zotero.Item>();
  for (const item of items) {
    try {
      const key = journalRequestKeyOf(item);
      if (key && !found.has(key)) found.set(key, item);
    } catch {
      // unloaded item
    }
  }
  return [...found.values()];
}

export interface RefreshTally {
  papers: number;
  journals: number;
  notFound: number;
  failed: number;
  /** not asked because its source has stopped answering */
  left: number;
  cancelled: boolean;
}

/**
 * Ask the sources again for the chosen papers. When one source stops
 * answering, the others go on; only what none of them could say is left.
 */
export async function refreshDataFor(
  items: Zotero.Item[],
): Promise<RefreshTally | undefined> {
  const papers = items.filter((item) => item.isRegularItem());
  const missing = editable(papers).filter((item) => !hasIdentifier(item));
  // the tables on this computer have come with the file as a whole; a journal
  // they have all of is up to date
  await datasetsLoaded();
  const journals = onePerJournal(papers);
  const openJournals = journals.filter(journalIsOpen);
  const tasks = [
    ...citableItems(papers, false).map((item) => ({ item, cite: true })),
    ...openJournals.map((item) => ({ item, cite: false })),
  ];
  const upToDate = journals.length - openJournals.length;
  if (!tasks.length) {
    if (upToDate)
      say("refresh", {
        kind: "done",
        text: getString("refresh-up-to-date"),
        timeout: 8000,
      });
    else if (papers.length)
      say("refresh", {
        kind: "info",
        text: getString("refresh-nothing"),
        timeout: 8000,
      });
    return undefined;
  }
  const tally = { papers: 0, journals: upToDate, notFound: 0, failed: 0 };
  const left = new Set<Zotero.Item>();
  const silent = new SilentSources();
  const result = await runBatch(
    "refresh",
    tasks,
    async ({ item, cite }, _index, shouldContinue) => {
      if (!cite) {
        // With nobody to ask, the journal would be remembered as a miss.
        const record = silentRankSources().all
          ? undefined
          : await refreshJournal(item);
        const { names, all } = silentRankSources();
        if (names.size && (!record || record.partial || all)) {
          for (const [name, offline] of names) silent.named.set(name, offline);
          left.add(item);
        } else if (record?.partial) tally.failed++;
        else if (record?.values.length) tally.journals++;
        return;
      }
      const { status } = await updateCitations(
        item,
        true,
        shouldContinue,
        silent,
      );
      if (status === "cancelled") return "cancelled";
      if (status === "throttled") left.add(item);
      else if (status === "not-found") tally.notFound++;
      else if (status === "failed") tally.failed++;
      else tally.papers++;
    },
    {
      busy: getString("refresh-busy"),
      done: (batch) =>
        refreshed(batch, tally, [...left], missing, silent.named),
    },
  );
  if (!result) return undefined;
  return {
    ...tally,
    failed: tally.failed + result.fail,
    left: left.size,
    cancelled: !!result.cancelled,
  };
}

function refreshed(
  { cancelled, fail }: BatchResult,
  tally: { papers: number; journals: number; notFound: number; failed: number },
  left: Zotero.Item[],
  missing: Zotero.Item[],
  silent: Map<string, boolean>,
): Notice {
  const text = getString("refresh-done", {
    args: {
      ...tally,
      failed: tally.failed + fail,
      missing: missing.length,
      stopped: String(!!cancelled),
    },
  });
  if (left.length && !cancelled)
    return {
      kind: "error",
      text: getString(
        [...silent.values()].every(Boolean)
          ? "refresh-unreachable"
          : "refresh-silent",
        {
          args: {
            sources: [...silent.keys()].join(" / "),
            papers: tally.papers,
            count: left.length,
          },
        },
      ),
      action: {
        label: getString("notice-retry"),
        icon: "refresh",
        run: () => void refreshDataFor(left),
      },
    };
  return {
    kind: missing.length ? "info" : "done",
    text,
    timeout: missing.length ? 15_000 : 6000,
    action: missing.length
      ? {
          label: getString("refresh-show-missing", {
            args: { count: missing.length },
          }),
          run: () => selectPapers(missing),
        }
      : undefined,
  };
}

function selectPapers(items: Zotero.Item[]) {
  const win = Zotero.getMainWindow() as unknown as Window | null;
  void itemsViewOf(win ? activeHost(win) : undefined)?.selectItems?.(
    items.map(({ id }) => id),
  );
}

/* ------------------------------------------------------------------ */
/* the reading record                                                  */

export async function clearReadingData(
  items: Zotero.Item[],
  win = Zotero.getMainWindow() as unknown as Window | null,
) {
  if (!items.length) return;
  const args = { count: items.length };
  if (
    !confirmAction(
      win,
      getString("clear-reading-title", { args }),
      getString("clear-reading-text"),
      getString("clear-reading-button"),
    )
  )
    return;
  await runBatch(
    "clear-reading",
    items,
    async (item) => {
      await readingStore.clearItem(item.libraryID, item.key);
      // the record is gone; the session caches must forget it too, or the
      // auto status never re-triggers while the tab stays open
      forgetAutoStatus(item);
      readingTracker.forgetItemSession(item);
    },
    {
      busy: getString("clear-reading-busy"),
      done: ({ ok, fail }) =>
        fail
          ? {
              kind: "error",
              text: getString("bulk-failed", { args: { count: fail } }),
            }
          : {
              kind: "done",
              text: getString("clear-reading-done", { args: { count: ok } }),
              timeout: 5000,
            },
    },
  );
}

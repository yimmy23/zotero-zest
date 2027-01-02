import { journalRowsChanged } from "../columns";
import { refreshInfoSections } from "../panes/paneState";
import { allHosts, windowOf } from "../host/library";
import { displayFields } from "../rank/rank";
import { tableInfo } from "../rank/sources/journalTables";
import {
  datasetsLoaded,
  onTablesChange,
  ownFields,
} from "../rank/sources/localDataset";
import {
  SHOWJCR_FIELDS,
  SHOWJCR_TABLES,
  type ShowJCRTable,
} from "../rank/sources/showjcr";
import { downloadShowJCR, SHOWJCR_PAGE } from "../rank/sources/showjcrDownload";
import { hideNotice, showNotice } from "../ui/notices";
import { noticeLine } from "../ui/say";
import { getString, listed } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";

/**
 * Downloading the journal tables, from the settings, from the item pane and
 * from the line above the list that says they are missing.
 * What was looked up online before stays: the tables only go over it.
 */

/** a number with separators, the way this language writes it */
export const amount = (value: number) => value.toLocaleString(Zotero.locale);

export const tableName = (table: ShowJCRTable) =>
  getString(`set-tables-${table}`);

/** "XinRui 2026 (22,299), CAS 2025 (21,772) and JCR 2025 (22,643)" */
export const tablesHere = (of: readonly ShowJCRTable[] = SHOWJCR_TABLES) =>
  listed(
    SHOWJCR_TABLES.flatMap((table) => {
      const info = of.includes(table) ? tableInfo(table) : undefined;
      return info
        ? getString("set-tables-one", {
            args: {
              name: tableName(table),
              year: String(info.year),
              count: amount(info.rows),
            },
          })
        : [];
    }),
  );

/** The tables have changed: everything that shows a journal is drawn again. */
export function journalsChanged() {
  journalRowsChanged();
  refreshInfoSections();
}

/** `counts`: say at the end how the citation counts come, too. */
export async function downloadTables(win: Window, counts = false) {
  asked = true;
  offerTables();
  const line = noticeLine("showjcr", win);
  const { done, failed, unreachable, cancelled } = await downloadShowJCR(
    (table, at, total) => {
      // a table is shown as soon as it is there
      if (at > 1) journalsChanged();
      line.show({
        kind: "busy",
        text: getString("set-tables-busy", {
          args: { name: tableName(table), at, total },
        }),
      });
    },
  );
  if (cancelled) return;
  if (done.length) journalsChanged();
  if (!failed.length) {
    line.show({
      kind: "done",
      text: counts
        ? getString("tables-offer-done")
        : getString("set-tables-done", { args: { tables: tablesHere() } }),
      timeout: counts ? 15_000 : 8000,
    });
    return;
  }
  line.show({
    kind: "error",
    text: getString(
      unreachable ? "set-tables-unreachable" : "set-tables-failed",
      { args: { tables: listed(failed.map(tableName)) } },
    ),
    action: {
      label: getString("notice-retry"),
      icon: "refresh",
      run: () => void downloadTables(win, counts),
    },
    ...(unreachable
      ? {
          other: {
            label: getString("set-tables-browser"),
            run: () => Zotero.launchURL(SHOWJCR_PAGE),
          },
        }
      : {}),
  });
}

/* ---- the line that says they are missing ---- */

const OFFER = "journal-tables";
/** what decides whether there is anything to offer */
export const OFFER_PREFS = [
  "rank.offerTables",
  "rank.fields",
  "column.pubtags.enable",
  "column.if.enable",
];

/** the tables that were saved have been read, so a missing one is missing */
let ready = false;
/** A download was started. How that ended has a line of its own, and what is
 *  still missing then is offered again at the next start. */
let asked = false;

/**
 * The tables that a column in use reads and that aren't here. What a table of
 * the reader's own answers is not missing. The impact factor column falls back
 * to that of JCR, whatever it was told to prefer.
 */
function missingTables(): ShowJCRTable[] {
  const own = ownFields();
  const fields = [
    ...(getPref("column.pubtags.enable") ? displayFields() : []),
    ...(getPref("column.if.enable") ? ["sciif"] : []),
  ]
    .map((field) => field.toLowerCase())
    .filter((field) => !own.has(field));
  return SHOWJCR_TABLES.filter(
    (table) =>
      !tableInfo(table) &&
      SHOWJCR_FIELDS[table].some((name) => fields.includes(name.toLowerCase())),
  );
}

/**
 * Says above the list that journal data is missing, and takes that back when
 * it no longer is. Nothing is downloaded before the button is pressed.
 */
export function offerTables(hosts = allHosts()) {
  if (!ready) return;
  const wanted =
    !asked && getPref("rank.offerTables") !== false && !!missingTables().length;
  const some = SHOWJCR_TABLES.some((table) => tableInfo(table));
  for (const host of hosts) {
    if (!wanted) {
      hideNotice(host, OFFER);
      continue;
    }
    showNotice(host, OFFER, {
      kind: "info",
      text: getString(some ? "tables-offer-partly" : "tables-offer"),
      action: {
        label: getString(some ? "set-tables-complete" : "set-tables-get"),
        run: () =>
          void downloadTables(
            windowOf(host),
            !!getPref("column.citations.enable"),
          ),
      },
      other: { label: getString("tables-offer-no"), run: declineTables },
    });
  }
}

/** For good, in every window: the settings still have the button. */
export function declineTables() {
  setPref("rank.offerTables", false);
  offerTables();
}

export function startTableOffer(): () => void {
  let stopped = false;
  asked = false;
  const unwatch = onTablesChange(() => offerTables());
  void datasetsLoaded()
    .catch(() => undefined)
    .then(() => {
      if (stopped || !addon.data.alive) return;
      ready = true;
      offerTables();
    });
  return () => {
    stopped = true;
    ready = false;
    unwatch();
  };
}

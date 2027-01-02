import { journalRowsChanged } from "../columns";
import { refreshInfoSections } from "../panes/paneState";
import { tableInfo } from "../rank/sources/journalTables";
import { SHOWJCR_TABLES, type ShowJCRTable } from "../rank/sources/showjcr";
import { downloadShowJCR, SHOWJCR_PAGE } from "../rank/sources/showjcrDownload";
import { noticeLine } from "../ui/say";
import { getString, listed } from "../utils/locale";

/**
 * Downloading the journal tables, from the settings and from the item pane.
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

export async function downloadTables(win: Window) {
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
      text: getString("set-tables-done", { args: { tables: tablesHere() } }),
      timeout: 8000,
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
      run: () => void downloadTables(win),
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

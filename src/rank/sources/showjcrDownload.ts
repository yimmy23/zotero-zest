import { http } from "../../core/http";
import type { DatasetMeta } from "../../core/config";
import { tableInfo } from "./journalTables";
import { parseCsvRows, saveShowJCRDataset } from "./localDataset";
import { parseShowJCRTable, type ShowJCRTable } from "./showjcr";

// Pin the reviewed snapshot so an upstream schema/coverage change cannot
// silently replace a complete table. A new annual table is a new revision
// here, its year, file and number of journals below, and a release.
export const SHOWJCR_REVISION = "c8da202c1d39373abdb5b5f936de712bb182ce0b";
export const SHOWJCR_SOURCES: Record<
  ShowJCRTable,
  { year: number; file: string; rows: number }
> = {
  xr: { year: 2026, file: "XR2026-UTF8.csv", rows: 22299 },
  cas: { year: 2025, file: "FQBJCR2025-UTF8.csv", rows: 21772 },
  jcr: { year: 2025, file: "JCR2025-UTF8.csv", rows: 22643 },
};
/** The one most asked for first, the slowest to arrive last. */
const ORDER: readonly ShowJCRTable[] = ["xr", "jcr", "cas"];

const FOLDER = encodeURIComponent("中科院分区表及JCR原始数据文件");
/** The same files for a browser, for whoever can't be reached from here. */
export const SHOWJCR_PAGE = `https://github.com/hitfyd/ShowJCR/tree/${SHOWJCR_REVISION}/${FOLDER}`;
export const showJCRURL = (table: ShowJCRTable) =>
  `https://raw.githubusercontent.com/hitfyd/ShowJCR/${SHOWJCR_REVISION}/${FOLDER}/${SHOWJCR_SOURCES[table].file}`;

/**
 * The tables worth a download: those that aren't here, and older years. The
 * revision is fixed, so fetching one again would bring the same bytes.
 */
export const tablesToGet = (): ShowJCRTable[] =>
  ORDER.filter(
    (table) => (tableInfo(table)?.year ?? 0) < SHOWJCR_SOURCES[table].year,
  );

export interface DownloadReport {
  done: ShowJCRTable[];
  failed: ShowJCRTable[];
  /** the host can't be reached, so the rest wasn't tried */
  unreachable: boolean;
  /** the plugin is being switched off */
  cancelled: boolean;
}

type Progress = (table: ShowJCRTable, at: number, total: number) => void;

let running: Promise<DownloadReport> | undefined;
const watching = new Set<Progress>();

/**
 * Explicit user action only. Browsing and startup never call this function.
 * One table after the other, each of use as soon as it is saved. There is only
 * one run at a time: a second window that asks for it follows the first.
 */
export function downloadShowJCR(progress?: Progress): Promise<DownloadReport> {
  if (progress) watching.add(progress);
  running ??= downloadAll(tablesToGet()).finally(() => {
    running = undefined;
    watching.clear();
  });
  return running;
}

async function downloadAll(tables: ShowJCRTable[]): Promise<DownloadReport> {
  const report: DownloadReport = {
    done: [],
    failed: [],
    unreachable: false,
    cancelled: false,
  };
  // whoever asks in this same moment hears of the first table as well
  await Promise.resolve();
  for (const [index, table] of tables.entries()) {
    for (const tell of watching) tell(table, index + 1, tables.length);
    try {
      await download(table);
      report.done.push(table);
    } catch (e) {
      if (!addon.data.alive) {
        report.cancelled = true;
        break;
      }
      ztoolkit.log(`[rank] ShowJCR ${table} failed`, e);
      if (e instanceof Unreachable) {
        report.unreachable = true;
        report.failed.push(...tables.slice(index));
        break;
      }
      report.failed.push(table);
    }
  }
  return report;
}

class Unreachable extends Error {}

async function download(table: ShowJCRTable): Promise<DatasetMeta> {
  const valid = () => addon.data.alive;
  const response = await http.requestResult<string>("GET", showJCRURL(table), {
    responseType: "text",
    noCache: true,
    retries: 0,
    // 4 MB from a host that is slow to reach from some places
    timeout: 120000,
    shouldContinue: valid,
  });
  if (!valid() || response.kind === "cancelled")
    throw new Error("ShowJCR download cancelled");
  if (response.kind === "unreachable" || response.kind === "throttled")
    throw new Unreachable(`ShowJCR ${response.kind}`);
  if (response.kind !== "ok" || typeof response.value !== "string")
    throw new Error(
      `ShowJCR download failed (${response.kind}, ${response.status})`,
    );
  if (response.value.length > 16 * 1024 * 1024)
    throw new Error("ShowJCR file exceeds the size limit");
  const parsed = parseShowJCRTable(parseCsvRows(response.value));
  if (
    parsed?.table !== table ||
    parsed.rows.length !== SHOWJCR_SOURCES[table].rows
  )
    throw new Error("Invalid ShowJCR data; previous table retained");
  if (!valid()) throw new Error("ShowJCR download cancelled");
  return saveShowJCRDataset(parsed);
}

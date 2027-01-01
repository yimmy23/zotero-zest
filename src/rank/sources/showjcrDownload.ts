import { http } from "../../core/http";
import { parseCsvRows, saveShowJCRDataset } from "./localDataset";
import { parseShowJCRTable, type ShowJCRTable } from "./showjcr";
import type { DatasetMeta } from "../../core/config";

// Pin the reviewed snapshot so an upstream schema/coverage change cannot
// silently replace a complete table. A newer annual table needs an adapter review.
export const SHOWJCR_REVISION = "c8da202c1d39373abdb5b5f936de712bb182ce0b";
export const SHOWJCR_SOURCES: Record<
  ShowJCRTable,
  { year: number; file: string; rows: number }
> = {
  xr: { year: 2026, file: "XR2026-UTF8.csv", rows: 22299 },
  cas: { year: 2025, file: "FQBJCR2025-UTF8.csv", rows: 21772 },
  jcr: { year: 2025, file: "JCR2025-UTF8.csv", rows: 22643 },
};

export const showJCRURL = (table: ShowJCRTable) =>
  `https://raw.githubusercontent.com/hitfyd/ShowJCR/${SHOWJCR_REVISION}/` +
  encodeURIComponent("中科院分区表及JCR原始数据文件") +
  `/${SHOWJCR_SOURCES[table].file}`;

const pending = new Map<ShowJCRTable, Promise<DatasetMeta>>();

/** Explicit user action only. Browsing and startup never call this function. */
export function downloadShowJCR(table: ShowJCRTable): Promise<DatasetMeta> {
  const running = pending.get(table);
  if (running) return running;
  const next = download(table).finally(() => pending.delete(table));
  pending.set(table, next);
  return next;
}

async function download(table: ShowJCRTable): Promise<DatasetMeta> {
  const valid = () => addon.data.alive;
  const response = await http.requestResult<string>("GET", showJCRURL(table), {
    responseType: "text",
    noCache: true,
    retries: 0,
    // 6 MB from a host that is slow to reach from some places
    timeout: 120000,
    shouldContinue: valid,
  });
  if (!valid() || response.kind === "cancelled")
    throw new Error("ShowJCR download cancelled");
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

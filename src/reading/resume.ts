import {
  isTrackedItem,
  openAttachment,
  recordedAttachment,
} from "../utils/items";
import { effectiveStatus } from "./status";
import { readingStore, splitKey, type ItemReading } from "./store";

/** Open a paper where it was left, in the file its reading record is about. */
export async function resumePaper(item: Zotero.Item) {
  const attachment = item.isAttachment()
    ? item
    : recordedAttachment(item, readingStore.getForItem(item)?.primaryAtt);
  if (attachment) await openAttachment(attachment);
}

export interface ResumeEntry {
  key: string;
  item: Zotero.Item;
  title: string;
  record: ItemReading;
}

/** The item behind a reading record, while it is still being read. */
export function resumeItem(key: string): Zotero.Item | undefined {
  try {
    const [libraryID, itemKey] = splitKey(key);
    const library = Zotero.Libraries.get(libraryID);
    if (!library || library.archived) return;
    const item = Zotero.Items.getByLibraryAndKey(libraryID, itemKey);
    if (
      !item ||
      !item.id ||
      item.deleted ||
      item.libraryID !== libraryID ||
      item.key !== itemKey ||
      !isTrackedItem(item) ||
      effectiveStatus(item).status !== "In Progress"
    )
      return;
    return item;
  } catch {
    // Removed libraries and unloaded items keep their historical time only.
  }
}

/**
 * The papers in progress, most recently read first. Only the newest records
 * are looked up as items, so a long history costs one pass over plain numbers.
 */
export function recentReading(
  limit = 20,
  candidates = 64,
  now = Date.now(),
): ResumeEntry[] {
  if (!readingStore.loaded) return [];
  const until = now / 1000;
  const recent: { key: string; record: ItemReading }[] = [];
  for (const [key, record] of readingStore.entries()) {
    const { lastRead, total } = record;
    if (
      !Number.isSafeInteger(lastRead) ||
      lastRead <= 0 ||
      lastRead > until ||
      !(total > 0) ||
      (recent.length === candidates &&
        lastRead < recent[candidates - 1].record.lastRead)
    )
      continue;
    const i = recent.findIndex(
      (other) =>
        lastRead > other.record.lastRead ||
        (lastRead === other.record.lastRead && key < other.key),
    );
    recent.splice(i < 0 ? recent.length : i, 0, { key, record });
    if (recent.length > candidates) recent.pop();
  }
  const entries: ResumeEntry[] = [];
  for (const { key, record } of recent) {
    const item = resumeItem(key);
    const title = item && String(item.getField("title") || "").trim();
    if (item && title) entries.push({ key, item, title, record });
    if (entries.length === limit) break;
  }
  return entries;
}

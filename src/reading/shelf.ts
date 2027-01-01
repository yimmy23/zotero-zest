import { getExtraLine, getExtraLineText } from "../utils/extra";
import { isTrackedItem } from "../utils/items";
import { effectiveStatus, STATUS_DATE_KEYS, STATUS_KEYS } from "./status";
import { readingStore, splitKey, type ItemReading } from "./store";

/**
 * The papers on the desk: being read, or read. A paper is here because its
 * status says so, wherever that came from, so this list and the Status column
 * never disagree.
 */
export interface ShelfEntry {
  item: Zotero.Item;
  status: "In Progress" | "Read";
  record?: ItemReading;
  /** when it was last read or its status set, epoch seconds; 0 if unknown */
  at: number;
}

/** What the shelf knows about one paper; nothing when it isn't on it. */
export function shelfEntry(
  item: Zotero.Item,
  now = Date.now(),
): ShelfEntry | undefined {
  try {
    if (item.deleted || !isTrackedItem(item)) return undefined;
    const { status, source } = effectiveStatus(item);
    if (status !== "In Progress" && status !== "Read") return undefined;
    const record = readingStore.getForItem(item);
    const marked = source === "manual" ? markedAt(item) : 0;
    const times = [record?.lastRead, lastOpened(item), marked].filter(
      (time): time is number => !!time && time > 0 && time <= now / 1000,
    );
    return { item, status, record, at: Math.max(0, ...times) };
  } catch {
    // an item whose data isn't loaded can't be judged
    return undefined;
  }
}

/** Zotero's own stamp: set on any device when a file is opened. */
function lastOpened(item: Zotero.Item): number {
  try {
    return Number((item as any).getItemLastRead?.()) || 0;
  } catch {
    return 0;
  }
}

const seconds = (date: string | undefined) =>
  (date && Date.parse(date) / 1000) || 0;
const markedAt = (item: Zotero.Item) =>
  seconds(getExtraLine(item, STATUS_DATE_KEYS)?.value);

/** Newest first; a tie keeps the order the papers came in. */
export const newestFirst = (a: ShelfEntry, b: ShelfEntry) => b.at - a.at;

/** How many papers are looked at before other work gets its turn. */
const STRETCH = 500;

/** The shelf of these papers. Nothing when it is no longer wanted. */
export async function readingShelf(
  items: Zotero.Item[],
  wanted: () => boolean,
): Promise<ShelfEntry[] | undefined> {
  const shelf: ShelfEntry[] = [];
  for (let i = 0; i < items.length; i++) {
    if (i % STRETCH === STRETCH - 1) {
      await Zotero.Promise.delay(0);
      if (!wanted()) return undefined;
    }
    const entry = shelfEntry(items[i]);
    if (entry) shelf.push(entry);
  }
  return shelf.sort(newestFirst);
}

/**
 * How many papers were finished since the first of the month, in every
 * library: marked by hand, or read far enough by Zest's own measure.
 */
export async function finishedThisMonth(now = new Date()): Promise<number> {
  const from = new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000;
  const until = now.getTime() / 1000;
  const done = new Set<number>();
  for (const [key, { lastRead }] of readingStore.entries()) {
    if (lastRead < from || lastRead > until) continue;
    const [libraryID, itemKey] = splitKey(key);
    const library = Zotero.Libraries.get(libraryID);
    if (!library) continue;
    // a group that nobody opened yet has no items, and asking for one throws
    await library.waitForDataLoad("item");
    const item = Zotero.Items.getByLibraryAndKey(libraryID, itemKey);
    if (!item || item.deleted) continue;
    const { status, source } = effectiveStatus(item);
    if (status === "Read" && source === "auto") done.add(item.id);
  }
  const marked = (await Zotero.DB.queryAsync(
    "SELECT itemID, value FROM itemData JOIN itemDataValues USING (valueID) " +
      "WHERE fieldID=? AND value LIKE ? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
    [Zotero.ItemFields.getID("extra") as number, "%Read_Status_Date%"],
  )) as Array<{ itemID: number; value: string }> | undefined;
  for (const { itemID, value } of marked || []) {
    if (getExtraLineText(value, STATUS_KEYS)?.value.trim() !== "Read") continue;
    const at = seconds(getExtraLineText(value, STATUS_DATE_KEYS)?.value);
    if (at >= from && at <= until) done.add(itemID);
  }
  return done.size;
}

import { openAttachment, recordedAttachment } from "../utils/items";
import { readingStore } from "./store";

/**
 * Open a paper where it was left, in the file its reading record is about.
 * False when it has no file to open.
 */
export async function resumePaper(item: Zotero.Item): Promise<boolean> {
  const attachment = item.isAttachment()
    ? item
    : recordedAttachment(item, readingStore.getForItem(item)?.primaryAtt);
  if (!attachment) return false;
  await openAttachment(attachment);
  return true;
}

import type { Page } from "../ai/tasks";
import { AIStop } from "../ai/card";
import { getString } from "../utils/locale";
import { openAttachmentAt } from "../utils/items";

/**
 * The text of a paper's PDF, page by page.
 * Only read on request; nothing is stored.
 */

function pdfOf(item: Zotero.Item): Zotero.Item | undefined {
  return (Zotero.Items.get(item.getAttachments()) as Zotero.Item[]).find(
    (attachment) =>
      attachment &&
      !attachment.deleted &&
      attachment.attachmentContentType === "application/pdf" &&
      attachment.isFileAttachment(),
  );
}

const openReaders = () => ((Zotero.Reader as any)._readers || []) as any[];

function readerFor(item: Zotero.Item): any {
  const ids = new Set(item.getAttachments());
  const mine = openReaders().filter(
    (reader) => reader?.type === "pdf" && ids.has(reader.itemID),
  );
  // Several PDFs of one paper may be open: the one in front is being read.
  return (
    mine.find(
      (reader) => reader._window?.Zotero_Tabs?.selectedID === reader.tabID,
    ) ?? mine[0]
  );
}

/**
 * Zotero's own PDF worker extracts the text. The reader's document is out of
 * reach: its methods are not visible from the plugin's side.
 */
export async function readPages(
  item: Zotero.Item,
): Promise<{ attachment: Zotero.Item; pages: Page[] }> {
  const open = readerFor(item);
  const attachment = open
    ? (Zotero.Items.get(open.itemID) as Zotero.Item)
    : pdfOf(item);
  if (!attachment) throw new AIStop(getString("ai-no-pdf"));
  if (!(await attachment.fileExists())) {
    // Opening it is how Zotero downloads a file that is not here yet.
    await openAttachmentAt(attachment, {});
    if (!(await attachment.fileExists()))
      throw new AIStop(getString("ai-pdf-not-ready"));
  }
  const { text, totalPages } = await (Zotero as any).PDFWorker.getFullText(
    attachment.id,
    null,
  );
  // Pages are separated by form feeds, and empty ones keep their place.
  const parts = String(text || "").split("\f");
  while (parts.length > 1 && !parts[parts.length - 1].trim()) parts.pop();
  if (totalPages && parts.length > totalPages)
    throw new Error("Page breaks do not match the PDF");
  const pages: Page[] = parts
    .map((part, index) => ({ index, text: part.trim() }))
    .filter((page) => page.text);
  // A scan has a watermark or a stamp at most.
  if (pages.reduce((sum, page) => sum + page.text.length, 0) < 500)
    throw new AIStop(getString("ai-no-text"));
  return { attachment, pages };
}

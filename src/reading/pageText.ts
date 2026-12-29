import type { Page } from "../ai/tasks";
import { AIStop } from "../ai/card";
import { getString } from "../utils/locale";
import { openAttachmentAt } from "../utils/items";

/**
 * The text of an open PDF, page by page, as Zotero's own reader extracts it.
 * Only read on request; nothing is stored.
 */

const READY_TRIES = 50;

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

const documentOf = (reader: any) => {
  try {
    return reader?._internalReader?._primaryView?._iframeWindow
      ?.PDFViewerApplication?.pdfDocument;
  } catch {
    return undefined;
  }
};

export async function readPages(
  item: Zotero.Item,
): Promise<{ attachment: Zotero.Item; pages: Page[] }> {
  let reader = readerFor(item);
  if (!reader) {
    const attachment = pdfOf(item);
    if (!attachment) throw new AIStop(getString("ai-no-pdf"));
    await openAttachmentAt(attachment, {});
  }
  let pdf: any;
  for (let i = 0; i < READY_TRIES; i++) {
    reader ??= readerFor(item);
    pdf = documentOf(reader);
    if (pdf?.numPages) break;
    await Zotero.Promise.delay(200);
  }
  if (!pdf?.numPages) throw new AIStop(getString("ai-pdf-not-ready"));
  const attachment = Zotero.Items.get(reader.itemID) as Zotero.Item;
  const pages: Page[] = [];
  for (let index = 0; index < pdf.numPages; index++) {
    const content = await (await pdf.getPage(index + 1)).getTextContent();
    let text = "";
    for (const part of content.items)
      text += (part.str || "") + (part.hasEOL ? "\n" : "");
    if (text.trim()) pages.push({ index, text: text.trim() });
  }
  // A scan has a watermark or a stamp at most.
  if (pages.reduce((sum, page) => sum + page.text.length, 0) < 500)
    throw new AIStop(getString("ai-no-text"));
  return { attachment, pages };
}

import { paneShown, revealPane, type PaneID } from "./paneState";

/** Select a paper in the library and turn the item pane to a section of it. */
export async function showPaper(
  item: Zotero.Item,
  pane: PaneID,
): Promise<boolean> {
  const win = Zotero.getMainWindow() as unknown as Window | null;
  const library = (win as any)?.ZoteroPane;
  if (!win || win.closed || !library?.selectItem || !paneShown(pane))
    return false;
  if ((await library.selectItem(item.id)) === false) return false;
  win.focus();
  revealPane(win, pane);
  return true;
}

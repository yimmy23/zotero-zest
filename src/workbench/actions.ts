import { resumePaper } from "../reading/resume";
import type { WorkbenchContext } from "./page";

/** What every page does with a paper. False when it couldn't. */

/** Show it in the library, where Zotero's own commands are. */
export async function revealPaper(
  { host }: WorkbenchContext,
  item: Zotero.Item,
): Promise<boolean> {
  const pane = (host as any).ZoteroPane;
  if (host.closed || !pane?.selectItem) return false;
  if ((await pane.selectItem(item.id)) === false) return false;
  host.focus();
  return true;
}

/** Open it where it was left. */
export async function continuePaper(
  { host }: WorkbenchContext,
  item: Zotero.Item,
): Promise<boolean> {
  if (host.closed || !(await resumePaper(item))) return false;
  host.focus();
  return true;
}

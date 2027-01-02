import { setTimeout } from "../utils/timers";

/** The file is there, and the disk doesn't hand it out. */
export const UNREAD = Symbol("unread");

/** ms: a file that another program holds is often free a moment later */
const TRIES = [200, 800];

/**
 * The text of a file, undefined without one. That a try fails says nothing
 * about the file: only one whose bytes can be had, and are no text, is broken,
 * and answers with "".
 */
export async function textOf(
  path: string,
): Promise<string | undefined | typeof UNREAD> {
  for (const wait of [...TRIES, 0])
    try {
      if (!(await IOUtils.exists(path))) return undefined;
      return (await Zotero.File.getContentsAsync(path)) as string;
    } catch (e) {
      ztoolkit.log(`[files] can't be read: ${path}`, e);
      if (wait) await new Promise<void>((done) => setTimeout(done, wait));
    }
  try {
    await IOUtils.read(path);
    return "";
  } catch {
    return UNREAD;
  }
}

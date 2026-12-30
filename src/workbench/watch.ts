import { config } from "../../package.json";
import { guard } from "../utils/guard";
import { clearTimeout, setTimeout } from "../utils/timers";

/** Changes arrive in bursts, and a sync brings one burst after another. */
const SETTLE = 150;
const SETTLE_LIST = 1000;

const MOVES = ["add", "remove", "trash", "delete", "refresh"];

/**
 * Tell a page which papers have changed, a burst at a time. A file, note or
 * annotation stands for its paper as well. `list` when papers have come or
 * gone, in the library or in a collection. Returns the way out.
 */
export function watchPapers(
  name: string,
  changed: (ids: Set<number>, list: boolean) => void,
): () => void {
  const waiting = new Set<number>();
  let list = false;
  let timer: number | undefined;
  const tell = guard(`workbench ${name} changes`, () => {
    timer = undefined;
    const ids = new Set(waiting);
    const moved = list;
    waiting.clear();
    list = false;
    changed(ids, moved);
  });
  let observer: string | undefined;
  try {
    observer = Zotero.Notifier.registerObserver(
      {
        notify: (event: string, type: string, ids: Array<number | string>) => {
          const moves = type !== "item-tag" && MOVES.includes(event);
          if (!moves && event !== "modify" && type !== "item-tag") return;
          list ||= moves;
          for (const each of ids) {
            // "item-tag": the item comes first; "collection-item": last
            const parts = String(each).split("-").map(Number);
            const id = type === "item-tag" ? parts[0] : parts[parts.length - 1];
            waiting.add(id);
            const item = Zotero.Items.get(id) as Zotero.Item | false;
            const paper = item && item.topLevelItem;
            if (paper) waiting.add(paper.id);
          }
          timer ??= setTimeout(tell, moves ? SETTLE_LIST : SETTLE);
        },
      },
      ["item", "item-tag", "collection-item"],
      `${config.addonRef}-workbench-${name}`,
    );
  } catch (e) {
    ztoolkit.log(`[workbench] ${name} observer unavailable`, e);
  }
  return () => {
    clearTimeout(timer);
    if (observer) Zotero.Notifier.unregisterObserver(observer);
    observer = undefined;
  };
}

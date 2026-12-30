import { config } from "../../package.json";
import { guard } from "../utils/guard";
import { clearTimeout, setTimeout } from "../utils/timers";

/** Changes arrive in bursts, and a sync brings one burst after another. */
const SETTLE = 150;
const SETTLE_LIST = 1000;

/**
 * Tell a page which papers have changed, a burst at a time. A file, note or
 * annotation stands for its paper as well. `list` when papers have come or
 * gone. Returns the way out.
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
          const moves = ["add", "trash", "delete"].includes(event);
          if (type !== "item" || !(moves || event === "modify")) return;
          list ||= moves;
          for (const id of ids.map(Number)) {
            waiting.add(id);
            const item = Zotero.Items.get(id) as Zotero.Item | false;
            const paper = item && item.topLevelItem;
            if (paper) waiting.add(paper.id);
          }
          timer ??= setTimeout(tell, moves ? SETTLE_LIST : SETTLE);
        },
      },
      ["item"],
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

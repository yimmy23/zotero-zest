import type { FluentMessageId } from "../../typings/i10n";
import { getString } from "../utils/locale";
import type { pageFrame } from "./dom";
import { scopeName, type ScopeSource } from "./scope";

/** longer than this, and the page says that it is reading */
const PATIENCE = 150;

/**
 * The last list never stands under the name of the next one: if that one isn't
 * there in a moment, `nodes` go and a word takes their place. A list that is
 * only read again stays where it is.
 */
export function listArrival(
  win: Window,
  page: ReturnType<typeof pageFrame>,
  scope: ScopeSource,
  nodes: HTMLElement[],
  word: FluentMessageId = "workbench-loading",
) {
  let shown: string | undefined;
  let asked: string | undefined;
  let timer: number | undefined;
  return {
    /** Start reading; true when it is another list than the one in sight. */
    ask(): boolean {
      win.clearTimeout(timer);
      asked = scope.place();
      if (asked === shown) return false;
      timer = win.setTimeout(() => {
        for (const node of nodes) node.hidden = true;
        page.note.textContent = scopeName(scope.current());
        page.say("", getString(word));
      }, PATIENCE);
      return true;
    },
    /** It is there, or it couldn't be read. */
    end(there = true) {
      win.clearTimeout(timer);
      shown = there ? asked : undefined;
    },
  };
}

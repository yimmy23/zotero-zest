import type { WorkbenchContext, WorkbenchPage } from "./page";
import { post } from "../kit/messages";
import { guard } from "../utils/guard";

/** how often, and how long, a page that says nothing is told again */
const AGAIN = 250;
const PATIENCE = 40;

/**
 * A page of another plugin in the workbench. It is a document of its own;
 * the two know nothing of each other but the messages that Refs describes in
 * its docs/api.md: which paper to look at, which one was chosen there, and
 * that the other plugin has stopped.
 */
export function mountGuest(
  win: Window,
  context: WorkbenchContext,
  /** it has nothing to show any more */
  gone: () => void,
): WorkbenchPage {
  const bench = win.parent!;
  let active = false;
  /** the paper both of them know of */
  let told: number | undefined;
  /** it has said something, so it listens */
  let heard = false;
  let timer: number | undefined;
  const tell = () => {
    const id = context.paper.current()?.id;
    if (!active || !id || id === told) return;
    told = id;
    post(bench, win, { type: "paper", itemID: id });
    if (!heard) again();
  };
  /**
   * What is said before the page listens is lost, and so is the "ready" of a
   * Refs that still sends it without a sender. Hearing of the same paper twice
   * changes nothing there.
   */
  function again(left = PATIENCE) {
    bench.clearTimeout(timer);
    timer = bench.setTimeout(() => {
      timer = undefined;
      if (heard || !left) return;
      if (active && told) post(bench, win, { type: "paper", itemID: told });
      again(left - 1);
    }, AGAIN);
  }
  const hear = guard("workbench guest message", (event: MessageEvent) => {
    if (event.source !== win || typeof event.data !== "string") return;
    const { type, itemID } = JSON.parse(event.data) ?? {};
    heard = true;
    if (type === "bye") gone();
    else if (type === "ready") {
      // what was said before nobody has heard
      told = undefined;
      tell();
      context.arrived();
    } else if (type === "paper") {
      const item = Zotero.Items.get(Number(itemID)) as Zotero.Item | false;
      if (!item) return;
      told = item.id;
      context.paper.choose(item);
    }
  });
  const key = guard("workbench guest key", (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    context.close();
  });
  bench.addEventListener("message", hear);
  win.addEventListener("keydown", key);
  return {
    refresh: tell,
    chosen: tell,
    setActive(value) {
      active = value;
      tell();
    },
    focus: () => win.focus(),
    dispose() {
      bench.clearTimeout(timer);
      bench.removeEventListener("message", hear);
      win.removeEventListener("keydown", key);
    },
  };
}

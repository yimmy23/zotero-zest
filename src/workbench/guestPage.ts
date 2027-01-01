import type { WorkbenchContext, WorkbenchPage } from "./page";
import { post } from "../kit/messages";
import { guard } from "../utils/guard";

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
  const tell = () => {
    const id = context.paper.current()?.id;
    if (!active || !id || id === told) return;
    told = id;
    post(bench, win, { type: "paper", itemID: id });
  };
  const hear = guard("workbench guest message", (event: MessageEvent) => {
    if (event.source !== win || typeof event.data !== "string") return;
    const { type, itemID } = JSON.parse(event.data) ?? {};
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
      bench.removeEventListener("message", hear);
      win.removeEventListener("keydown", key);
    },
  };
}

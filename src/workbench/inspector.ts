import { paperTitle, yearOf } from "../panes/infoSection";
import { embedPane, type PaneID } from "../panes/paneState";
import { venueOf } from "../rank/normalize";
import { getString } from "../utils/locale";
import { keepFocus, pageElements } from "./dom";
import type { WorkbenchContext } from "./page";

/** Moving through a list with the arrow keys draws only where it stops. */
const SETTLE = 60;
const PANES: PaneID[] = ["reading", "annots", "info"];

/**
 * The right-hand column: the selected paper, with the very sections the item
 * pane shows. Nothing here has a second implementation.
 */
export function createInspector(
  win: Window,
  context: WorkbenchContext,
  /** the page's own toolbar has the actions of 阅读, so it needs no header */
  { bare = false } = {},
) {
  const doc = win.document;
  const { el } = pageElements(doc);
  const node = el("aside", "zest-inspector");
  node.setAttribute("aria-label", getString("workbench-inspector"));
  const empty = el("p", "zest-page-empty", getString("workbench-no-selection"));
  const lead = el("div", "zest-inspector-lead");
  const extra = el("div", "zest-inspector-extra");
  node.append(empty, lead, extra);
  const home = { main: context.host, library: context.library };
  const sections = PANES.map((id) => {
    const wrap = el("section", "zest-inspector-section");
    if (bare && id === "reading") wrap.classList.add("zest-inspector-bare");
    node.append(wrap);
    return { id, wrap, pane: embedPane(id, wrap, home) };
  });
  let timer: number | undefined;
  let shown: Zotero.Item | undefined;
  let next: { item?: Zotero.Item; more?: () => HTMLElement } = {};

  function heading(item: Zotero.Item) {
    const { title, original } = paperTitle(item);
    const authors = String(item.getField("firstCreator") || "");
    lead.append(el("h2", "zest-info-title", title));
    if (original) lead.append(el("p", "zest-info-original", original));
    const source = [authors, yearOf(item), venueOf(item)];
    lead.append(el("p", "zest-page-note", source.filter(Boolean).join(" · ")));
  }

  function paint() {
    if (timer !== undefined) win.clearTimeout(timer);
    timer = undefined;
    const { item, more } = next;
    empty.hidden = !!item || !!more;
    lead.textContent = "";
    if (item) heading(item);
    lead.hidden = !item;
    keepFocus(doc, () => {
      extra.textContent = "";
      if (more) extra.append(more());
    });
    extra.hidden = !more;
    // The sections follow changes to their paper by themselves.
    if (shown === item) return;
    node.scrollTop = 0;
    shown = item;
    // A file without a paper has a reading record, but nothing to assess.
    const paper = item?.isRegularItem() ? item : undefined;
    for (const { wrap, pane } of sections) {
      wrap.hidden = !paper;
      pane.show(paper);
    }
  }

  for (const { wrap } of sections) wrap.hidden = true;
  paint();
  return {
    node,
    /** `more` draws what the page itself has to say, below the title */
    show(item: Zotero.Item | undefined, more?: () => HTMLElement) {
      next = { item, more };
      if (timer !== undefined) win.clearTimeout(timer);
      timer = win.setTimeout(paint, SETTLE);
    },
    /** what a button in the header of 阅读 does */
    press(id: string) {
      // the paper that was just chosen, even if it isn't drawn yet
      if (timer !== undefined) paint();
      sections[0].pane.press(id);
    },
    dispose() {
      if (timer !== undefined) win.clearTimeout(timer);
      timer = undefined;
      for (const { pane } of sections) pane.dispose();
      node.remove();
    },
  };
}

import { paperTitle, yearOf } from "../panes/infoSection";
import { embedPane, type PaneID } from "../panes/paneState";
import { venueOf } from "../rank/normalize";
import { getString } from "../utils/locale";
import { pageElements } from "./dom";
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

  function heading(item: Zotero.Item) {
    const { title, original } = paperTitle(item);
    const authors = String(item.getField("firstCreator") || "");
    lead.append(el("h2", "zest-info-title", title));
    if (original) lead.append(el("p", "zest-info-original", original));
    const source = [authors, yearOf(item), venueOf(item)];
    lead.append(el("p", "zest-page-note", source.filter(Boolean).join(" · ")));
  }

  function paint(item: Zotero.Item | undefined, more?: HTMLElement) {
    timer = undefined;
    // A file without a paper has a reading record, but nothing to assess.
    const paper = item?.isRegularItem() ? item : undefined;
    if (shown !== item) node.scrollTop = 0;
    shown = item;
    empty.hidden = !!item || !!more;
    lead.textContent = "";
    if (item) heading(item);
    lead.hidden = !item;
    extra.textContent = "";
    if (more) extra.append(more);
    extra.hidden = !more;
    for (const { wrap, pane } of sections) {
      wrap.hidden = !paper;
      pane.show(paper);
    }
  }

  paint(undefined);
  return {
    node,
    /** `more` is the page's own block, shown between the title and the sections */
    show(item: Zotero.Item | undefined, more?: HTMLElement) {
      if (timer !== undefined) win.clearTimeout(timer);
      timer = win.setTimeout(() => paint(item, more), SETTLE);
    },
    /** what a button in the header of 阅读 does */
    press(id: string) {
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

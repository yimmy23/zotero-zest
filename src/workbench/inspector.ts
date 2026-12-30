import { embedCards } from "../panes/annotSection";
import { embedPane } from "../panes/paneState";
import { getString } from "../utils/locale";
import { pageElements } from "./dom";
import type { WorkbenchContext } from "./page";

/** Moving through a list with the arrow keys draws only where it stops. */
const SETTLE = 60;

/**
 * The right-hand column: the selected paper, with the very sections the item
 * pane shows. Nothing here has a second implementation.
 */
export function createInspector(win: Window, context: WorkbenchContext) {
  const doc = win.document;
  const { el } = pageElements(doc);
  const node = el("aside", "zest-inspector");
  node.setAttribute("aria-label", getString("workbench-inspector"));
  const lead = el("div", "zest-inspector-lead");
  const extra = el("div", "zest-inspector-extra");
  const empty = el("p", "zest-page-empty", getString("workbench-no-selection"));
  const section = (title: string) => {
    const wrap = el("section", "zest-inspector-section");
    const body = el("div");
    wrap.append(el("h2", "", title), body);
    return { wrap, body };
  };
  const reading = section(getString("info-reading"));
  const marks = section(getString("matrix-col-text"));
  const assessment = section(getString("workbench-assessment"));
  node.append(
    empty,
    lead,
    extra,
    reading.wrap,
    marks.wrap,
    assessment.wrap,
  );
  const panes = [
    embedPane("reading", reading.body, context.library),
    embedCards(marks.body),
    embedPane("info", assessment.body, context.library),
  ];
  const wraps = [reading.wrap, marks.wrap, assessment.wrap];
  let timer: number | undefined;
  let shown: Zotero.Item | undefined;

  function heading(item: Zotero.Item) {
    lead.textContent = "";
    lead.append(
      el("h2", "zest-inspector-title", String(item.getField("title") || "")),
      el(
        "p",
        "zest-page-note",
        ["firstCreator", "year", "publicationTitle"]
          .map((field) => String(item.getField(field as any) || ""))
          .filter(Boolean)
          .join(" · "),
      ),
    );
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
    extra.textContent = "";
    if (more) extra.append(more);
    for (const wrap of wraps) wrap.hidden = !paper;
    for (const pane of panes) pane.show(paper);
  }

  paint(undefined);
  return {
    node,
    /** `more` is the page's own block, shown between the title and the sections */
    show(item: Zotero.Item | undefined, more?: HTMLElement) {
      if (timer !== undefined) win.clearTimeout(timer);
      timer = win.setTimeout(() => paint(item, more), SETTLE);
    },
    dispose() {
      if (timer !== undefined) win.clearTimeout(timer);
      timer = undefined;
      for (const pane of panes) pane.dispose();
      node.remove();
    },
  };
}

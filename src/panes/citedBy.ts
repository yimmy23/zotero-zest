import { citationContexts, type CitationContext } from "../cite/contexts";
import { hasIdentifier } from "../cite/sources";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import {
  refreshInfoSections,
  sections,
  sectionVisible,
  type PaneContext,
} from "./paneState";

const PREVIEW = 5;

/** 后续研究如何引用它: the sentences later papers cite this one in, on click. */
export function buildCitedBy({
  doc,
  body,
  item,
  state,
}: PaneContext): HTMLElement | null {
  if (!state || !hasIdentifier(item)) return null;
  const wrap = doc.createElement("div");
  wrap.className = "zest-info-citedby";
  const head = doc.createElement("div");
  head.className = "zest-info-citedby-head";
  const title = doc.createElement("span");
  title.className = "zest-info-notes-title";
  title.textContent = getString("citedby-title");
  head.appendChild(title);
  wrap.appendChild(head);
  const { value, busy, message, all } = (state.citedBy ??= {});
  if (!value) {
    const ask = doc.createElement("button");
    ask.type = "button";
    ask.className = "zest-info-btn zest-info-citedby-ask";
    ask.disabled = !!busy;
    ask.textContent = getString(busy ? "citedby-loading" : "citedby-ask");
    ask.title = getString("citedby-ask-tip");
    ask.addEventListener(
      "click",
      guard("cited by", async () => {
        const request = (state.citedBy = { busy: true });
        const current = () =>
          sections.get(body) === state && state.citedBy === request;
        refreshInfoSections(item.id);
        const result = await citationContexts(item, current);
        if (!current()) return;
        state.citedBy =
          result.kind === "ok"
            ? { value: result.value }
            : {
                message: getString(
                  result.kind === "not-found"
                    ? "citedby-not-found"
                    : result.kind === "throttled"
                      ? "citedby-throttled"
                      : "citedby-failed",
                ),
              };
        if (sectionVisible(body, state, item)) refreshInfoSections(item.id);
      }),
    );
    head.appendChild(ask);
  } else {
    const count = doc.createElement("span");
    count.className = "zest-info-feedback";
    count.textContent = value.contexts.length
      ? getString(value.more ? "citedby-count-more" : "citedby-count", {
          args: { count: value.contexts.length, papers: value.papers },
        })
      : getString("citedby-none");
    wrap.appendChild(count);
    const list = doc.createElement("ol");
    list.className = "zest-info-citedby-list";
    for (const entry of all ? value.contexts : value.contexts.slice(0, PREVIEW))
      list.appendChild(quote(doc, entry));
    wrap.appendChild(list);
    if (value.contexts.length > PREVIEW) {
      const toggle = doc.createElement("button");
      toggle.type = "button";
      toggle.className = "zest-info-btn";
      toggle.textContent = getString(all ? "citedby-fewer" : "citedby-all");
      toggle.addEventListener(
        "click",
        guard("cited by all", () => {
          state.citedBy = { value, all: !all };
          refreshInfoSections(item.id);
        }),
      );
      wrap.appendChild(toggle);
    }
  }
  const status = doc.createElement("span");
  status.className = "zest-info-feedback";
  status.setAttribute("role", "status");
  status.textContent = message || "";
  wrap.appendChild(status);
  return wrap;
}

function quote(doc: Document, entry: CitationContext): HTMLElement {
  const node = doc.createElement("li");
  const text = doc.createElement("div");
  text.className = "zest-info-citedby-text zest-info-copyable";
  text.textContent = entry.text;
  const source = doc.createElement(entry.url ? "button" : "span");
  source.className = "zest-info-citedby-source";
  source.textContent = [entry.authors, entry.year, entry.title]
    .filter(Boolean)
    .join(" · ");
  if (entry.url) {
    (source as HTMLButtonElement).type = "button";
    source.title = getString("citedby-open-tip");
    source.addEventListener(
      "click",
      guard("cited by source", () => Zotero.launchURL(entry.url)),
    );
  }
  node.append(text, source);
  return node;
}

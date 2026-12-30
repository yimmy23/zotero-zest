import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import {
  abstractIdentity,
  cachedAbstract,
  fetchAbstract,
} from "./abstractSource";
import {
  abstractInlineParts,
  abstractParagraphs,
  normalizeAbstractText,
} from "./abstractText";
import { translateAbstract, translationProvider } from "./abstractTranslation";
import {
  refreshInfoSections,
  resetTranslation,
  sections,
  sectionVisible,
  type PaneContext,
  type SectionState,
} from "./paneState";

/**
 * One structured abstract: the stored one or, on request, the complete one from
 * its source, translated only when asked. Neither rewrites the item's fields.
 */

export function renderAbstract({ doc, body, item, state }: PaneContext) {
  if (!state) return;
  if (!getPref("info.abstract")) {
    state.abstractRequest = undefined;
    state.abstractBusy = false;
    state.abstractMessage = "";
    resetTranslation(state);
    return;
  }
  const identity = abstractIdentity(item);
  const key = identity?.key || "";
  if (state.abstractKey !== key) {
    state.abstractKey = key;
    state.abstractBusy = false;
    state.abstractRequest = undefined;
    state.abstractMessage = "";
  }
  const { online, text: primary } = currentAbstract(item);
  const translationKey = `${key}\u0000${primary}`;
  if (state.translationKey !== translationKey) {
    resetTranslation(state);
    state.translationKey = translationKey;
  }
  // An empty item needs no empty card or explanatory copy.
  if (!primary && !identity) return;
  // Without a text there is nothing to fold, only something to fetch.
  const details = doc.createElement(primary ? "details" : "div");
  details.className = "zest-info-card zest-info-abstract";
  const summary = doc.createElement(primary ? "summary" : "div");
  if (primary)
    rememberDisclosure(details as HTMLDetailsElement, state, "abstract", true);
  else summary.className = "zest-info-abstract-label";
  summary.textContent = getString("info-abstract");
  details.appendChild(summary);

  const actions = doc.createElement("div");
  actions.className = "zest-info-abstract-actions";
  const source = doc.createElement("span");
  source.className = "zest-info-abstract-source zest-info-copyable";
  source.textContent = state.translationVisible
    ? getString("info-abstract-translation-source", {
        args: { source: state.translationSource || "" },
      })
    : online?.source || "";
  if (source.textContent) actions.appendChild(source);
  if (online) {
    const link = doc.createElement("button");
    link.type = "button";
    link.className = "zest-btn";
    link.textContent = getString("info-abstract-source-link");
    link.addEventListener(
      "click",
      guard("abstract source", () => Zotero.launchURL(online.url)),
    );
    actions.appendChild(link);
  } else if (identity) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-btn zest-abstract-fetch";
    button.textContent = getString(
      state.abstractBusy
        ? "info-abstract-loading"
        : primary
          ? "info-abstract-complete"
          : "info-abstract-fetch",
    );
    button.title = getString("info-abstract-fetch-tip");
    button.disabled = !!state.abstractBusy;
    button.setAttribute("aria-busy", String(!!state.abstractBusy));
    button.addEventListener("click", async () => {
      if (state.abstractBusy) return;
      if (
        !sectionVisible(body, state, item) ||
        abstractIdentity(item)?.key !== key
      )
        return;
      const request = {};
      state.abstractRequest = request;
      const current = () =>
        addon.data.alive &&
        sections.get(body) === state &&
        state.itemID === item.id &&
        state.abstractRequest === request &&
        state.abstractKey === key &&
        abstractIdentity(item)?.key === key;
      const valid = () =>
        current() &&
        !!getPref("info.abstract") &&
        sectionVisible(body, state, item);
      state.abstractBusy = true;
      state.abstractMessage = "";
      refreshInfoSections(item.id);
      try {
        const result = await fetchAbstract(item, { shouldContinue: valid });
        if (!valid()) return;
        const messages = {
          ok: null,
          missing: "info-abstract-missing",
          "no-id": "info-abstract-error",
          throttled: "info-abstract-throttled",
          unreachable: "info-abstract-offline",
          error: "info-abstract-error",
          cancelled: "info-abstract-error",
        } as const;
        const message = messages[result.kind];
        state.abstractMessage = message ? getString(message) : "";
      } catch (e) {
        ztoolkit.log("[info] abstract lookup failed", e);
        if (valid()) state.abstractMessage = getString("info-abstract-error");
      } finally {
        if (current()) {
          state.abstractBusy = false;
          state.abstractRequest = undefined;
          if (getPref("info.abstract") && sectionVisible(body, state, item))
            refreshInfoSections(item.id);
        }
      }
    });
    actions.appendChild(button);
  }
  if (primary) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-btn zest-abstract-translate";
    button.textContent = getString(
      state.translationBusy
        ? "info-abstract-translating"
        : state.translationVisible
          ? "info-abstract-original"
          : "info-abstract-translate",
    );
    button.disabled = !!state.translationBusy;
    button.setAttribute("aria-busy", String(!!state.translationBusy));
    button.setAttribute("aria-pressed", String(!!state.translationVisible));
    button.title = getString("info-abstract-translate-tip", {
      args: { source: translationProvider().label },
    });
    button.addEventListener("click", async () => {
      if (state.translationBusy || !sectionVisible(body, state, item)) return;
      const validContent = () =>
        addon.data.alive &&
        sections.get(body) === state &&
        state.itemID === item.id &&
        !!getPref("info.abstract") &&
        state.translationKey === translationKey &&
        (abstractIdentity(item)?.key || "") === key &&
        currentAbstract(item).text === primary;
      if (!validContent()) return;
      if (state.translationVisible || state.translationText) {
        state.translationVisible = !state.translationVisible;
        state.translationMessage = "";
        refreshInfoSections(item.id);
        return;
      }
      const request = {};
      state.translationRequest = request;
      const current = () =>
        validContent() && state.translationRequest === request;
      const valid = () => current() && sectionVisible(body, state, item);
      state.translationBusy = true;
      state.translationMessage = "";
      refreshInfoSections(item.id);
      try {
        const result = await translateAbstract(primary, {
          language: String(item.getField("language") || ""),
          shouldContinue: valid,
        });
        if (!valid()) return;
        if (result.kind === "ok" && result.text) {
          state.translationText = result.text;
          state.translationSource = result.provider;
          state.translationVisible = true;
        } else {
          state.translationMessage = getString(
            result.kind === "throttled"
              ? "info-abstract-translation-throttled"
              : "info-abstract-translation-error",
          );
        }
      } catch {
        // Provider errors can carry credentials or raw text; never log them.
        if (valid())
          state.translationMessage = getString(
            "info-abstract-translation-error",
          );
      } finally {
        if (current()) {
          state.translationBusy = false;
          state.translationRequest = undefined;
          if (sectionVisible(body, state, item)) refreshInfoSections(item.id);
        }
      }
    });
    actions.appendChild(button);
  }
  details.appendChild(actions);
  const message = doc.createElement("div");
  message.className = "zest-info-feedback";
  message.setAttribute("role", "status");
  message.textContent = state.translationMessage || state.abstractMessage || "";
  details.appendChild(message);

  const displayed = state.translationVisible
    ? state.translationText || primary
    : primary;
  if (displayed) {
    const content = abstractText(doc, displayed, true);
    content.setAttribute(
      "data-language",
      state.translationVisible ? "translation" : "original",
    );
    details.appendChild(content);
    if (displayed.length > 900) {
      const expand = doc.createElement("button");
      expand.type = "button";
      expand.className = "zest-btn zest-info-abstract-expand";
      let full = state.openSections?.get("abstract-full") ?? false;
      const update = () => {
        content.classList.toggle("zest-info-abstract-preview", !full);
        expand.textContent = getString(
          full ? "info-collapse" : "info-abstract-read-all",
        );
        expand.setAttribute("aria-expanded", String(full));
      };
      update();
      expand.addEventListener("click", () => {
        full = !full;
        state.openSections?.set("abstract-full", full);
        update();
      });
      details.appendChild(expand);
    }
  }
  body.appendChild(details);
}

/** One source of display text; neither retrieval nor translation rewrites fields. */
function currentAbstract(item: Zotero.Item) {
  const online = cachedAbstract(item);
  let stored = "";
  try {
    stored = String(item.getField("abstractNote") || "").trim();
  } catch {
    // This item type may not have an abstract field.
  }
  return { online, text: online?.text || normalizeAbstractText(stored) };
}

function abstractText(
  doc: Document,
  raw: string,
  plainText = false,
): HTMLElement {
  const content = doc.createElement("div");
  content.className = "zest-info-abstract-text zest-info-copyable";
  const appendText = (parent: HTMLElement, value: string) => {
    for (const part of abstractInlineParts(value)) {
      const node =
        part.strong || part.code
          ? doc.createElement(part.strong ? "strong" : "code")
          : doc.createTextNode(part.text);
      if (part.strong || part.code) node.textContent = part.text;
      parent.appendChild(node);
    }
  };
  let list: HTMLElement | undefined;
  let listKind: "ul" | "ol" | undefined;
  for (const part of abstractParagraphs(raw, { plainText, markdown: true })) {
    if (part.list) {
      if (!list || listKind !== part.list) {
        list = doc.createElement(part.list);
        listKind = part.list;
        if (part.ordinal !== undefined)
          list.setAttribute("start", String(part.ordinal));
        content.appendChild(list);
      }
      const item = doc.createElement("li");
      if (part.ordinal !== undefined)
        item.setAttribute("value", String(part.ordinal));
      appendText(item, part.text);
      list.appendChild(item);
      continue;
    }
    list = undefined;
    const paragraph = doc.createElement("p");
    if (part.heading) {
      const heading = doc.createElement("strong");
      heading.className = "zest-info-abstract-heading";
      appendText(heading, part.heading);
      paragraph.appendChild(heading);
    }
    if (part.text) {
      const text = doc.createElement("span");
      appendText(text, part.text);
      paragraph.appendChild(text);
    }
    content.appendChild(paragraph);
  }
  return content;
}

export function rememberDisclosure(
  details: HTMLDetailsElement,
  state: SectionState,
  key: string,
  initial: boolean,
) {
  details.open = state.openSections?.get(key) ?? initial;
  details.addEventListener("toggle", () => {
    // A queued toggle on an outgoing render must not change its successor.
    if (details.isConnected) state.openSections?.set(key, details.open);
  });
}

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
import { isRunning, needsTranslation } from "../kit/translate";
import type { Job } from "../kit/translate";
import {
  endingText,
  languageName,
  progressText,
  serviceName,
  translator,
} from "./abstractTranslation";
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
  // The paint before this one followed its own text.
  resetTranslation(state);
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

  const job = primary
    ? translator.job(
        primary,
        "abstract",
        String(item.getField("language") || ""),
      )
    : undefined;
  const translated = job?.state === "done" && job.shown;
  const useful = job && needsTranslation(job) !== "no";
  const actions = doc.createElement("div");
  actions.className = "zest-info-abstract-actions";
  const source = doc.createElement("span");
  source.className = "zest-info-abstract-source zest-info-copyable";
  source.textContent = translated
    ? getString("info-abstract-translation-source", {
        args: { source: serviceName(job.service) },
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
  } else if (identity && !translated) {
    // Beside a translation there is no room for it, and "Original" is near.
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
  const first = translator.firstName("abstract");
  if (job && useful && first !== undefined) {
    if (translated)
      actions.appendChild(
        textButton(
          doc,
          "zest-abstract-again",
          getString("translate-again"),
          () => void translator.start(job, { again: true }),
        ),
      );
    const running = isRunning(job);
    const button = textButton(
      doc,
      "zest-abstract-translate",
      getString(
        running
          ? "translate-stop"
          : translated
            ? "info-abstract-original"
            : "info-abstract-translate",
      ),
      () => {
        if (isRunning(job)) translator.stop(job);
        else if (job.state === "done") translator.show(job, !job.shown);
        else void translator.start(job);
      },
    );
    button.setAttribute("aria-busy", String(running));
    button.setAttribute("aria-pressed", String(!!translated));
    if (!running)
      button.title = getString("info-abstract-translate-tip", {
        args: {
          language: languageName(job.direction.to),
          source: serviceName(first),
        },
      });
    actions.appendChild(button);
  }
  details.appendChild(actions);
  const message = doc.createElement("div");
  message.className = "zest-info-feedback";
  details.appendChild(message);

  const content = abstractText(doc);
  fillAbstract(content, translated ? job.text : primary, !!translated);
  if (primary) details.appendChild(content);
  // A count that changes every second is not read out each time.
  if (!job || !isRunning(job)) {
    message.setAttribute("role", "status");
    message.textContent =
      (job && endingText(job)) || state.abstractMessage || "";
  }
  const displayed = content.textContent ?? "";
  if (primary) {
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
  // It measures the text, which has no height before this.
  if (job)
    followTranslation({ job, state, body, item, primary }, message, content);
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

function textButton(
  doc: Document,
  name: string,
  label: string,
  run: () => void,
) {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = `zest-btn ${name}`;
  button.textContent = label;
  button.addEventListener("click", guard(name, run));
  return button;
}

interface Followed {
  job: Job;
  state: SectionState;
  body: HTMLElement;
  item: Zotero.Item;
  primary: string;
}

/**
 * Show how the translation gets on. While it runs only its own line and the
 * text are changed: drawing the section again for every few words would take
 * the reader's place and selection away.
 */
function followTranslation(
  { job, state, body, item, primary }: Followed,
  message: HTMLElement,
  content: HTMLElement,
) {
  const doc = content.ownerDocument!;
  const ran = isRunning(job);
  const line = doc.createElement("span");
  const other = textButton(
    doc,
    "zest-abstract-switch",
    getString("translate-switch"),
    () => void translator.start(job, { via: "microsoft" }),
  );
  const before = job.state;
  const shown = job.shown;
  let drawn = "";
  const paint = () => {
    line.textContent = progressText(job);
    other.hidden =
      !job.slow ||
      job.via === "microsoft" ||
      !translator.order("abstract").includes("microsoft");
    if (job.partial === drawn) return;
    drawn = job.partial;
    // What is below stays where it is until the end.
    if (!content.style.minHeight)
      content.style.minHeight = `${content.getBoundingClientRect().height}px`;
    fillAbstract(content, drawn || primary, !!drawn);
  };
  if (ran) {
    message.classList.add("zest-info-abstract-progress");
    message.append(line, other);
    paint();
  }
  state.translationWatch = translator.watch(job, () => {
    if (!sectionVisible(body, state, item)) return;
    if (ran && isRunning(job)) paint();
    else if (job.state !== before || job.shown !== shown)
      refreshInfoSections(item.id);
  });
}

const abstractText = (doc: Document) => {
  const content = doc.createElement("div");
  content.className = "zest-info-abstract-text zest-info-copyable";
  return content;
};

/**
 * Draw a text; `translated` says which of the two it is. Paragraphs that are
 * the same as before stay, and with them what is selected there.
 */
function fillAbstract(target: HTMLElement, raw: string, translated: boolean) {
  const doc = target.ownerDocument!;
  const content = doc.createElement("div");
  target.setAttribute("data-language", translated ? "translation" : "original");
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
  for (const part of abstractParagraphs(raw, {
    plainText: true,
    markdown: true,
  })) {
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
  const old = [...target.children];
  const fresh = [...content.children];
  let at = 0;
  while (old[at] && fresh[at]?.isEqualNode(old[at])) at++;
  for (const node of old.slice(at)) node.remove();
  target.append(...fresh.slice(at));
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

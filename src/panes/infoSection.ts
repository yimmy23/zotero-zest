import { activeHost } from "../host/library";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { guard } from "../utils/guard";
import { hexToRgb } from "../reading/heat";
import {
  getJournalRecord,
  requestJournalRecord,
  displayValuesForUI,
} from "../rank";
import { displayFields, colorForRank, defaultRankColor } from "../rank/rank";
import { rankFieldsForDisplay, rankValueDisplay } from "../rank/display";
import { citationOf, updateCitations } from "../cite";
import { venueOf } from "../rank/normalize";
import { formatAuthors } from "../authors/pipeline";
import { panelAuthorOptions } from "../columns/authors";
import { cachedAuthorships, findCachedAuthor } from "../authors/authorIdentity";
import { openAuthorMenu } from "../authors/authorMenu";
import { ensureAuthorships } from "../authors/authorFetch";
import { setTimeout } from "../utils/timers";
import { getExtraBlock } from "../utils/extra";
import { citationKeyOf } from "../utils/citationKey";
import { iconButton } from "../ui/icons";
import { setSemanticBadge } from "../ui/color";
import {
  abstractInlineParts,
  abstractParagraphs,
  normalizeAbstractText,
} from "./abstractText";
import {
  abstractIdentity,
  cachedAbstract,
  fetchAbstract,
} from "./abstractSource";
import { translateAbstract, translationProvider } from "./abstractTranslation";
import { selectCoreAuthors } from "./coreAuthors";
import { copyInfoText, selectedInfoText } from "./infoCopy";
import { renderJournalMetrics } from "./journalMetrics";
import {
  cancelTopUp,
  refreshInfoSections,
  registerPane,
  resetTranslation,
  row,
  sections,
  sectionVisible,
  type PaneContext,
  type SectionState,
} from "./paneState";

/**
 * 判断依据 / Assessment: is this paper worth the time, and what is it. Title
 * (with its translation when there is one), expandable author details, venue
 * with its rank badges, citation count, one structured abstract translated
 * only on request, and links out.
 *
 * Everything here is a view over data that already exists: ranks and citations
 * from the caches the columns use, title translations from Extra. Rendering
 * does not fetch; optional background metadata work is preference-gated.
 *
 * The maintainer's brief (2026-08-23): title and abstract belong here even
 * though Zotero shows the originals elsewhere, with the translation that makes
 * them readable when one exists.
 */

export function registerInfoSection() {
  registerPane({ paneID: "info", l10n: "info-section", icon: "info", render });
}

const CITATION_MESSAGES = {
  updated: "info-citations-updated",
  unchanged: "info-citations-unchanged",
  "no-id": "info-citations-no-id",
  "not-found": "info-citations-not-found",
  throttled: "info-citations-throttled",
  failed: "info-citations-failed",
  cancelled: null,
} as const;

/** Every outcome of the refresh button is said next to the button. */
async function refreshCitations(item: Zotero.Item, state: SectionState) {
  if (state.citationRequest) return;
  const request = {};
  state.citationRequest = request;
  state.citationMessage = "";
  refreshInfoSections(item.id);
  let message: string;
  try {
    const { status } = await updateCitations(item, true);
    const id = CITATION_MESSAGES[status];
    message = id ? getString(id) : "";
  } catch (e) {
    ztoolkit.log("[info] citation refresh failed", e);
    message = getString("info-citations-failed");
  }
  // the pane may have moved on to another item, whose state this no longer is
  if (state.citationRequest !== request) return;
  state.citationRequest = undefined;
  state.citationMessage = message;
  if (addon.data.alive) refreshInfoSections(item.id);
}

function queueAuthorshipTopUp(
  item: Zotero.Item,
  body: HTMLElement,
  state: SectionState,
) {
  cancelTopUp(state);
  state.timer = setTimeout(() => {
    state.timer = undefined;
    void fetchAffiliations(item, body, state, true);
  }, 400);
}

async function fetchAffiliations(
  item: Zotero.Item,
  body: HTMLElement,
  state: SectionState,
  automatic = false,
) {
  if (state.affiliationsBusy || !sectionVisible(body, state, item)) return;
  if (automatic && getPref("info.affiliations.autoFetch") !== true) return;
  cancelTopUp(state);
  const key = String(item.getField("DOI") || "");
  const request = {};
  state.affiliationsKey = key;
  state.affiliationsRequest = request;
  const current = () =>
    addon.data.alive &&
    sections.get(body) === state &&
    state.itemID === item.id &&
    state.affiliationsRequest === request &&
    String(item.getField("DOI") || "") === key;
  const shouldContinue = () =>
    current() &&
    sectionVisible(body, state, item) &&
    (!automatic || getPref("info.affiliations.autoFetch") === true);
  state.affiliationsBusy = true;
  state.affiliationsAttempted = true;
  state.affiliationsMessage = getString("info-affiliations-loading");
  refreshInfoSections(item.id);
  try {
    const changed = await ensureAuthorships([item], {
      ...(automatic ? { automatic: true } : {}),
      details: true,
      shouldContinue,
    });
    if (shouldContinue())
      state.affiliationsMessage = changed
        ? ""
        : getString("info-affiliations-unavailable");
  } catch (e) {
    ztoolkit.log("[info] affiliation lookup failed", e);
    if (shouldContinue())
      state.affiliationsMessage = getString("info-affiliations-unavailable");
  } finally {
    if (current()) {
      state.affiliationsBusy = false;
      state.affiliationsRequest = undefined;
      if (sectionVisible(body, state, item)) refreshInfoSections(item.id);
    }
  }
}

function render({ doc, body, item, state, editable }: PaneContext) {
  if (state && !getPref("info.abstract")) {
    state.abstractRequest = undefined;
    state.abstractBusy = false;
    state.abstractMessage = "";
    resetTranslation(state);
  }
  if (state && state.affiliationsKey !== String(item.getField("DOI") || "")) {
    state.affiliationsKey = String(item.getField("DOI") || "");
    state.affiliationsBusy = false;
    state.affiliationsRequest = undefined;
    state.affiliationsMessage = "";
    state.affiliationsAttempted = false;
  }
  const bibliography = doc.createElement("div");
  bibliography.className = "zest-info-card zest-info-bibliography";
  body.appendChild(bibliography);

  /* ---------- title (+ the translation plugin's translation) ---------- */
  {
    let title: string;
    try {
      title = String(item.getField("title") || "").trim();
    } catch {
      title = "";
    }
    const translation = getExtraBlock(item, TITLE_TRANSLATION_KEYS)?.value;
    if (title || translation) {
      const r = row(doc, getString("info-title"));
      r.classList.add("zest-info-heading");
      const value = doc.createElement("span");
      value.className = "zest-info-value zest-info-title zest-info-copyable";
      if (translation) {
        const zh = doc.createElement("div");
        zh.className = "zest-info-translation zest-info-copyable";
        zh.textContent = translation;
        value.appendChild(zh);
      }
      if (title) {
        const orig = doc.createElement("div");
        orig.className = `zest-info-copyable${translation ? " zest-info-original" : ""}`;
        orig.textContent = title;
        value.appendChild(orig);
      }
      r.appendChild(value);
      bibliography.appendChild(r);
    }
  }

  {
    const citationKey = citationKeyOf(item);
    const r = row(doc, getString("info-citation-key"));
    r.classList.add("zest-info-citation-key");
    const controls = doc.createElement("div");
    controls.className = "zest-info-value zest-info-citation-key-controls";
    const value = doc.createElement("span");
    value.className = `zest-info-value zest-info-citation-key-value ${citationKey ? "zest-info-copyable" : "zest-info-placeholder"}`;
    value.textContent = citationKey || getString("info-citation-key-empty");
    if (!citationKey) {
      value.title = getString("info-citation-key-empty-hint");
      value.setAttribute(
        "aria-label",
        `${getString("info-citation-key-empty")}. ${value.title}`,
      );
    }
    const copy = iconButton(
      doc,
      "copy",
      getString("info-citation-key-copy"),
      "zest-info-btn",
    );
    copy.type = "button";
    copy.disabled = !citationKey;
    const message = doc.createElement("span");
    message.className = "zest-visually-hidden";
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    copy.addEventListener(
      "click",
      guard("info citation key copy", () => {
        if (!state || !sectionVisible(body, state, item) || !copy.isConnected)
          return;
        // A native field edit may arrive before the panel's next repaint.
        const current = citationKeyOf(state.item || item);
        if (!current) {
          state.refresh();
          return;
        }
        value.textContent = current;
        const feedback = getString(
          copyInfoText(current)
            ? "info-citation-key-copied"
            : "info-citation-key-copy-failed",
        );
        message.className = "zest-info-citation-key-message";
        message.textContent = feedback;
        copy.title = feedback;
      }),
    );
    controls.append(value, copy, message);
    r.appendChild(controls);
    bibliography.appendChild(r);
  }

  // Keep the source next to the title, even when the author list is expanded.
  const sourceSlot = doc.createElement("div");
  sourceSlot.className = "zest-info-source";
  bibliography.appendChild(sourceSlot);

  /* ---------- authors: whole names, with the user's name rules ---------- */
  const authorOptions = panelAuthorOptions();
  // A last-author decoration is not evidence of corresponding authorship.
  const authors = formatAuthors(item, {
    ...authorOptions,
    marks: { ...authorOptions.marks, first: undefined, last: undefined },
  });
  const oaRows = cachedAuthorships(item);
  const core = selectCoreAuthors(
    authors.parts.flatMap((part) => (part.creator ? [part.creator] : [])),
    oaRows,
  );
  if (authors.parts.length) {
    const r = row(doc, getString("info-authors"));
    r.classList.add("zest-info-metadata", "zest-info-authors-block");
    const value = doc.createElement("span");
    value.className = "zest-info-value zest-info-authors zest-info-copyable";
    const entries: HTMLElement[] = [];
    let entry: HTMLElement | undefined;
    let separator = "";
    for (const part of authors.parts) {
      if (!part.kind && !part.creator) {
        separator += part.text;
        continue;
      }
      if (part.creator) {
        if (separator && entry) {
          const punctuation = doc.createElement("span");
          punctuation.className = "zest-info-author-separator";
          punctuation.textContent = separator;
          entry.appendChild(punctuation);
        }
        entry = doc.createElement("span");
        entry.className = "zest-info-author-entry";
        separator = "";
        value.appendChild(entry);
        entries.push(entry);
        const creator = part.creator;
        const button = doc.createElement("button");
        button.type = "button";
        button.className = `zest-info-author zest-info-copyable${part.kind ? ` zest-author-${part.kind}` : ""}`;
        button.textContent = part.text;
        button.title = getString("author-click-tip");
        button.addEventListener("click", (ev: MouseEvent) => {
          ev.stopPropagation();
          if (
            ev.button > 0 ||
            ev.altKey ||
            ev.ctrlKey ||
            ev.metaKey ||
            ev.shiftKey ||
            (ev.detail !== 0 && selectedInfoText(body))
          )
            return;
          const win = doc.defaultView as Window | null;
          if (!win) return;
          const oa = findCachedAuthor(item, creator.family, creator.given);
          const rect = button.getBoundingClientRect();
          const point =
            ev.detail === 0
              ? {
                  screenX: win.mozInnerScreenX + rect.left,
                  screenY: win.mozInnerScreenY + rect.bottom,
                }
              : { screenX: ev.screenX, screenY: ev.screenY };
          openAuthorMenu(
            win,
            {
              family: creator.family,
              given: creator.given,
              oaId: oa?.i,
              label: part.text,
            },
            point,
            state?.library ? state.library() : activeHost(win),
          );
        });
        entry.appendChild(button);
        const author = core.authors.find((a) => a.index === entries.length - 1);
        const roles = [
          author?.first ? getString("info-author-first") : "",
          author?.corresponding ? getString("info-author-corresponding") : "",
          author?.last ? getString("info-author-last") : "",
        ].filter(Boolean);
        if (roles.length) {
          const role = doc.createElement("span");
          role.className = "zest-info-author-role zest-info-copyable";
          role.textContent = roles.join(" · ");
          if (author?.last) role.title = getString("info-author-last-tip");
          else if (author?.corresponding) role.title = "OpenAlex";
          entry.appendChild(role);
        }
      } else if (entry) {
        const mark = doc.createElement("span");
        mark.className = `zest-author-${part.kind}`;
        mark.textContent = part.text;
        entry.appendChild(mark);
      }
    }
    value.title = getString("authors-cell-tip", {
      args: { count: authors.total },
    });
    r.appendChild(value);
    addListDisclosure(
      doc,
      r,
      entries,
      state,
      "authors",
      core.visibleAuthorIndices,
    );
    bibliography.appendChild(r);
  }

  /* ---------- affiliations (OpenAlex authorship cache) ----------
     Zotero stores no creator affiliation, so this is the cached OpenAlex
     data author identities key on. Nothing is fetched while rendering —
     a missing record only queues the bounded background top-up. */
  {
    const insts = core.institutions;
    const canFetch = !!state && !!item.getField("DOI");
    if (insts.length || canFetch) {
      const r = row(doc, getString("info-affiliations"));
      r.classList.add("zest-info-metadata", "zest-info-affiliations-block");
      const value = doc.createElement("span");
      value.className = "zest-info-value";
      if (insts.length) {
        const names = doc.createElement("ul");
        names.className = "zest-info-institutions";
        const entries = insts.map((institution) => {
          const li = doc.createElement("li");
          li.className = "zest-info-copyable";
          const name = doc.createElement("span");
          name.className = "zest-info-institution-name zest-info-copyable";
          name.textContent = institution.name;
          li.appendChild(name);
          const roles = doc.createElement("span");
          roles.className = "zest-info-institution-roles";
          for (const [show, key, kind] of [
            [institution.first, "info-affiliation-first", "first"],
            [
              institution.corresponding,
              "info-affiliation-corresponding",
              "corresponding",
            ],
            [institution.last, "info-affiliation-last", "last"],
          ] as const) {
            if (!show) continue;
            const role = doc.createElement("span");
            role.className = "zest-info-institution-role zest-info-copyable";
            role.setAttribute("data-role", kind);
            role.textContent = getString(key);
            if (kind === "last") role.title = getString("info-author-last-tip");
            roles.appendChild(role);
          }
          if (roles.children.length) li.appendChild(roles);
          li.title = institution.authors.join("; ");
          names.appendChild(li);
          return li;
        });
        value.appendChild(names);
        value.title = core.authors
          .filter((a) => (a.first || a.corresponding || a.last) && a.row)
          .map(
            (a) =>
              `${a.row!.n} — ${a.row!.af?.map((i) => i.n).join("; ") || a.row!.a || ""}`,
          )
          .join("\n");
        addListDisclosure(
          doc,
          r,
          entries,
          state,
          "affiliations",
          new Set(
            insts.flatMap((institution, i) => (institution.core ? [i] : [])),
          ),
        );
      }
      if (state && canFetch && (core.needsDetails || !insts.length)) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "zest-affiliations-fetch";
        button.textContent = getString(
          state.affiliationsBusy
            ? "info-affiliations-loading"
            : insts.length
              ? "info-authorships-fetch"
              : "info-affiliations-fetch",
        );
        button.title = getString("info-affiliations-fetch-tip");
        button.disabled = !!state.affiliationsBusy;
        button.setAttribute("aria-busy", String(!!state.affiliationsBusy));
        const message = doc.createElement("span");
        message.className = "zest-info-feedback";
        message.setAttribute("role", "status");
        message.textContent = state.affiliationsBusy
          ? ""
          : state.affiliationsMessage || "";
        button.addEventListener("click", () =>
          fetchAffiliations(item, body, state),
        );
        value.append(button, message);
        if (
          !state.affiliationsBusy &&
          !state.affiliationsAttempted &&
          getPref("info.affiliations.autoFetch") === true
        ) {
          queueAuthorshipTopUp(item, body, state);
        }
      }
      r.appendChild(value);
      bibliography.appendChild(r);
    }
  }

  /* ---------- venue + ranks ---------- */
  const venue = venueOf(item);
  if (venue) {
    const r = row(doc, getString("info-venue"));
    r.classList.add("zest-info-metadata", "zest-info-venue-block");
    const value = doc.createElement("div");
    value.className = "zest-info-value zest-info-venue";
    const name = doc.createElement("span");
    name.className = "zest-info-venue-name zest-info-copyable";
    name.textContent = venue;
    value.appendChild(name);
    r.appendChild(value);
    // rank badges, if we already know them (never fetched during a render)
    requestJournalRecord(item);
    const rec = getJournalRecord(item);
    const badges = doc.createElement("div");
    badges.className = "zest-info-ranks";
    for (const v of displayValuesForUI(
      rec,
      rankFieldsForDisplay(displayFields(), rec),
    ).slice(0, 3)) {
      const display = rankValueDisplay(v, v.sourceField, v.customized);
      const badge = doc.createElement("span");
      badge.className = "zest-badge zest-rank-badge zest-info-copyable";
      badge.textContent = display.text;
      badge.title = getString("rank-badge-tip", {
        args: {
          field: v.field,
          value: display.description,
          source: v.source,
        },
      });
      const rgb = hexToRgb(v.rank ? colorForRank(v.rank) : defaultRankColor());
      if (rgb) {
        setSemanticBadge(badge, rgb, 0.15);
      }
      badges.appendChild(badge);
    }
    if (badges.children.length) value.appendChild(badges);
    const metrics = renderJournalMetrics(
      doc,
      rec,
      String(getPref("if.field") || "sciif"),
    );
    if (metrics) {
      if (state && metrics.localName === "details")
        rememberDisclosure(metrics as HTMLDetailsElement, state, "jcr", false);
      value.appendChild(metrics);
    }
    sourceSlot.appendChild(r);
  } else sourceSlot.remove();

  /* ---------- citations ---------- */
  const cites = citationOf(item);
  const citeRow = row(doc, getString("info-citations"));
  citeRow.classList.add("zest-info-divider", "zest-info-citations");
  const citeControls = doc.createElement("div");
  citeControls.className = "zest-info-value zest-info-controls";
  const citeValue = doc.createElement("span");
  citeValue.className = "zest-info-value zest-info-copyable";
  if (cites) {
    const count = doc.createElement("strong");
    count.className = "zest-info-citation-count zest-info-copyable";
    count.textContent = String(cites.count);
    const provenance = doc.createElement("span");
    provenance.className = "zest-info-provenance zest-info-copyable";
    provenance.textContent = `${cites.source ?? "?"} · ${cites.date ?? "—"}`;
    citeValue.append(count, provenance);
  } else citeValue.textContent = getString("info-citations-none");
  citeControls.appendChild(citeValue);
  const refresh = iconButton(
    doc,
    "refresh",
    getString("info-refresh"),
    "zest-info-btn",
  );
  const citing = !!state?.citationRequest;
  refresh.disabled = !editable || citing;
  refresh.setAttribute("aria-busy", String(citing));
  refresh.addEventListener(
    "click",
    guard("info citations", () => {
      if (state) void refreshCitations(item, state);
    }),
  );
  citeControls.appendChild(refresh);
  const citeMessage = doc.createElement("span");
  citeMessage.className = "zest-info-feedback zest-info-citation-feedback";
  citeMessage.setAttribute("role", "status");
  citeMessage.textContent = citing
    ? getString("info-citations-loading")
    : state?.citationMessage || "";
  citeControls.appendChild(citeMessage);
  citeRow.appendChild(citeControls);
  bibliography.appendChild(citeRow);

  if (getPref("info.abstract") && state) renderAbstract(doc, body, item, state);

  /* ---------- open in ---------- */
  const links = openLinks(item);
  if (links.length) {
    const r = row(doc, getString("info-open"));
    r.classList.add("zest-info-open");
    const group = doc.createElement("div");
    group.className = "zest-info-links";
    for (const link of links) {
      const a = doc.createElement("button");
      a.type = "button";
      a.className = "zest-info-link";
      a.textContent = link.label;
      a.addEventListener(
        "click",
        guard("info link", () => {
          try {
            Zotero.launchURL(link.url);
          } catch (e) {
            ztoolkit.log("[info] launch failed", e);
          }
        }),
      );
      group.appendChild(a);
    }
    r.appendChild(group);
    body.appendChild(r);
  }
}

/** Fold whole entries, never half a person's or institution's name. */
function addListDisclosure(
  doc: Document,
  host: HTMLElement,
  entries: HTMLElement[],
  state: SectionState | undefined,
  key: string,
  visibleIndices: Set<number>,
) {
  if (entries.every((_, i) => visibleIndices.has(i))) return;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "zest-info-text-toggle zest-info-metadata-toggle";
  let expanded = state?.openSections?.get(key) ?? false;
  const update = () => {
    const shown = entries.filter((_, i) => expanded || visibleIndices.has(i));
    const last = shown[shown.length - 1];
    entries.forEach((entry, i) => {
      entry.hidden = !expanded && !visibleIndices.has(i);
      const tail = entry.children[entry.children.length - 1] as
        HTMLElement | undefined;
      if (tail?.classList.contains("zest-info-author-separator"))
        tail.hidden = entry === last;
    });
    button.textContent = expanded
      ? getString("info-collapse")
      : getString(
          key === "authors" ? "info-authors-all" : "info-affiliations-all",
          { args: { count: entries.length } },
        );
    button.setAttribute("aria-expanded", String(expanded));
  };
  update();
  button.addEventListener("click", () => {
    expanded = !expanded;
    state?.openSections?.set(key, expanded);
    update();
  });
  host.appendChild(button);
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

function rememberDisclosure(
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

function renderAbstract(
  doc: Document,
  body: HTMLElement,
  item: Zotero.Item,
  state: SectionState,
) {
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
  const details = doc.createElement("details");
  details.className = "zest-info-card zest-info-abstract";
  rememberDisclosure(details, state, "abstract", true);
  const summary = doc.createElement("summary");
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
    link.className = "zest-info-text-toggle";
    link.textContent = getString("info-abstract-source-link");
    link.addEventListener(
      "click",
      guard("abstract source", () => Zotero.launchURL(online.url)),
    );
    actions.appendChild(link);
  } else if (identity) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-abstract-fetch";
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
    button.className = "zest-info-text-toggle zest-abstract-translate";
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
      expand.className = "zest-info-text-toggle zest-info-abstract-expand";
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

/** Extra keys zotero-pdf-translate writes (read here, never written) */
const TITLE_TRANSLATION_KEYS = ["titleTranslation"];

/**
 * One row of places to open the paper. Identifier-based where there is one
 * (DOI, PMID, arXiv), title search otherwise — the same ladder the sibling
 * Refs plugin uses. Zotero's own "View Online" and Locate menu cover DOI and
 * Google Scholar too; the row exists so that every destination is one click
 * from the same place.
 */
function openLinks(item: Zotero.Item): Array<{ label: string; url: string }> {
  const out: Array<{ label: string; url: string }> = [];
  let doi = "";
  let title = "";
  let pmid = "";
  let arxiv = "";
  try {
    doi = String(item.getField("DOI") || "")
      .trim()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    title = String(item.getField("title") || "").trim();
    pmid = String(item.getField("PMID") || "").trim();
    const extra = String(item.getField("extra") || "");
    if (!/^\d+$/.test(pmid)) pmid = extra.match(/^PMID:\s*(\d+)/im)?.[1] || "";
    arxiv =
      String(item.getField("archiveID") || "").match(/^arXiv:\s*(\S+)/i)?.[1] ||
      extra.match(/^arXiv:\s*(\S+)/im)?.[1] ||
      "";
  } catch {
    // unloaded
  }
  const q = encodeURIComponent(title);
  const hasCJK = /[\u3400-\u9fff]/.test(title);
  if (doi) out.push({ label: "DOI", url: `https://doi.org/${doi}` });
  if (pmid) {
    out.push({
      label: "PubMed",
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    });
  } else if (title && !hasCJK) {
    out.push({
      label: "PubMed",
      url: `https://pubmed.ncbi.nlm.nih.gov/?term=${q}`,
    });
  }
  if (arxiv)
    out.push({ label: "arXiv", url: `https://arxiv.org/abs/${arxiv}` });
  if (title) {
    out.push({
      label: "Google Scholar",
      url: `https://scholar.google.com/scholar?q=${q}`,
    });
  }
  if (doi) {
    out.push({
      label: "Semantic Scholar",
      url: `https://www.semanticscholar.org/search?q=${encodeURIComponent(doi)}`,
    });
    out.push({
      label: "OpenAlex",
      url: `https://openalex.org/works/doi:${encodeURIComponent(doi)}`,
    });
  } else if (title) {
    out.push({
      label: "Semantic Scholar",
      url: `https://www.semanticscholar.org/search?q=${q}`,
    });
    out.push({
      label: "OpenAlex",
      url: `https://openalex.org/works?search=${q}`,
    });
  }
  if (title) {
    out.push({
      label: "Connected Papers",
      url: `https://www.connectedpapers.com/search?q=${q}`,
    });
  }
  return out;
}

import { cachedAuthorships, findCachedAuthor } from "../authors/authorIdentity";
import { ensureAuthorships } from "../authors/authorFetch";
import { openAuthorMenu } from "../authors/authorMenu";
import { formatAuthors } from "../authors/pipeline";
import { panelAuthorOptions } from "../columns/authors";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { setTimeout } from "../utils/timers";
import { selectCoreAuthors } from "./coreAuthors";
import { selectedInfoText } from "./infoCopy";
import {
  cancelTopUp,
  libraryOf,
  refreshInfoSections,
  row,
  sections,
  sectionVisible,
  type PaneContext,
  type SectionState,
} from "./paneState";

/**
 * Who wrote it and where. Zotero stores no affiliation, so roles beyond the
 * author order, and institutions, come from the cached OpenAlex authorships.
 * Rendering fetches nothing; with the preference on, a missing record queues
 * one bounded top-up in the background.
 */

export function renderAuthors(context: PaneContext) {
  const { doc, body, item, state } = context;
  if (state && state.affiliationsKey !== String(item.getField("DOI") || "")) {
    state.affiliationsKey = String(item.getField("DOI") || "");
    state.affiliationsBusy = false;
    state.affiliationsRequest = undefined;
    state.affiliationsMessage = "";
    state.affiliationsAttempted = false;
  }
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
            libraryOf(context),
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
    // after the last name, on the same line where there is room
    addListDisclosure(
      doc,
      value,
      entries,
      state,
      "authors",
      core.visibleAuthorIndices,
    );
    body.appendChild(r);
  }

  {
    const insts = core.institutions;
    const canFetch = !!state && !!item.getField("DOI");
    if (insts.length || canFetch) {
      const r = row(doc, getString("info-affiliations"));
      r.classList.add("zest-info-metadata", "zest-info-affiliations-block");
      const value = doc.createElement("span");
      value.className = "zest-info-value";
      // before the button that unfolds the rest, which stands under the list
      r.appendChild(value);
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
            // a space, so that a label that wraps starts at the edge
            if (roles.children.length) roles.append(" · ");
            roles.appendChild(role);
          }
          if (roles.children.length) li.append(" ", roles);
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
        button.className = "zest-link zest-affiliations-fetch";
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
      body.appendChild(r);
    }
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
  button.className = "zest-link zest-info-metadata-toggle";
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
  // a space goes when the button starts a line of its own, a margin stays
  if (key === "authors") host.append(" ");
  button.addEventListener("click", () => {
    expanded = !expanded;
    state?.openSections?.set(key, expanded);
    update();
  });
  host.appendChild(button);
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

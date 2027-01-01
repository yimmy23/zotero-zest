import { citationOf, updateCitations } from "../cite";
import { hasIdentifier } from "../cite/sources";
import { describeRank } from "../columns/pubTags";
import {
  displayValuesForUI,
  getJournalRecord,
  journalKeyOf,
  refreshJournal,
  requestJournalRecord,
} from "../rank";
import {
  figureText,
  isWarning,
  metricName,
  rankFieldsForDisplay,
  sourceName,
} from "../rank/display";
import { resolveImpactFactor } from "../rank/impactFactor";
import { venueOf } from "../rank/normalize";
import { displayFields } from "../rank/rank";
import { anyTable } from "../rank/sources/journalTables";
import { downloadTables } from "../modules/journalTables";
import type { JournalRecord } from "../rank/types";
import { iconButton } from "../ui/icons";
import { badge } from "../ui/marks";
import { citationKeyOf } from "../utils/citationKey";
import { getExtraBlock } from "../utils/extra";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { buildCitedBy } from "./citedBy";
import { rememberDisclosure, renderAbstract } from "./infoAbstract";
import { renderAuthors } from "./infoAuthors";
import { copyInfoText } from "./infoCopy";
import { openLinks } from "./infoLinks";
import { renderJournalMetrics } from "./journalMetrics";
import {
  refreshInfoSections,
  registerPane,
  row,
  sectionVisible,
  type PaneContext,
} from "./paneState";

/**
 * 判断依据 / Assessment: is this paper worth the time, and what is it. Title
 * (with its translation when there is one), the journal's standing, three
 * figures, authors, one structured abstract, the ways out to other sites and,
 * on request, how later papers cite it.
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
  registerPane({
    paneID: "info",
    l10n: "info-section",
    icon: "scales",
    actions: [
      {
        id: "refresh",
        icon: "refresh",
        label: "info-action-refresh",
        shown: ({ item, editable }) =>
          (editable && hasIdentifier(item)) || !!journalKeyOf(item).key,
        busy: ({ state }) => !!state?.citationRequest,
        run: refreshData,
      },
    ],
    render,
  });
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

/** Citations and journal data together; every outcome is said in the pane. */
async function refreshData({ item, state, editable }: PaneContext) {
  if (!state || state.citationRequest) return;
  const request = {};
  state.citationRequest = request;
  state.citationMessage = "";
  refreshInfoSections(item.id);
  let message: string;
  try {
    const [status, record] = await Promise.all([
      // the count is kept in Extra, which a read-only library doesn't take
      editable && hasIdentifier(item)
        ? updateCitations(item, true).then((outcome) => outcome.status)
        : undefined,
      journalKeyOf(item).key ? refreshJournal(item) : null,
    ]);
    const id = status
      ? CITATION_MESSAGES[status]
      : record?.values.length
        ? "info-citations-updated"
        : "info-journal-not-found";
    message = id ? getString(id) : "";
  } catch (e) {
    ztoolkit.log("[info] refresh failed", e);
    message = getString("info-citations-failed");
  }
  // the pane may have moved on to another item, whose state this no longer is
  if (state.citationRequest !== request) return;
  state.citationRequest = undefined;
  state.citationMessage = message;
  if (addon.data.alive) refreshInfoSections(item.id);
}

function render(context: PaneContext) {
  const { doc, body, item, state } = context;
  // The workbench has the title above its three sections.
  if (!state?.embedded) renderTitle(context);
  requestJournalRecord(item);
  const record = getJournalRecord(item);
  const venue = venueLine(context, record);
  if (venue) body.appendChild(venue);
  const figures = figureLine(context, record);
  if (figures) body.appendChild(figures);
  else if (!hasIdentifier(item)) body.appendChild(missingDOI(context));
  const status = doc.createElement("div");
  status.className = "zest-info-feedback zest-info-citation-feedback";
  status.setAttribute("role", "status");
  status.textContent = state?.citationRequest
    ? getString("info-citations-loading")
    : state?.citationMessage || "";
  body.appendChild(status);
  const metrics = renderJournalMetrics(
    doc,
    record,
    String(getPref("if.field") || "sciif"),
  );
  if (metrics) {
    if (state) rememberDisclosure(metrics, state, "jcr", false);
    body.appendChild(metrics);
  }
  renderAuthors(context);
  renderCitationKey(context);
  renderAbstract(context);
  renderLinks(context);
  const citedBy = buildCitedBy(context);
  if (citedBy) body.appendChild(citedBy);
}

/** Extra keys zotero-pdf-translate writes (read here, never written) */
const TITLE_TRANSLATION_KEYS = ["titleTranslation"];

/** The title in the reader's language first, when a translation is kept. */
export function paperTitle(item: Zotero.Item): {
  title: string;
  original: string;
} {
  let title = "";
  try {
    title = String(item.getField("title") || "").trim();
  } catch {
    // unloaded
  }
  const translation = getExtraBlock(item, TITLE_TRANSLATION_KEYS)?.value;
  return translation
    ? { title: translation, original: title }
    : { title, original: "" };
}

function renderTitle({ doc, body, item }: PaneContext) {
  const { title, original } = paperTitle(item);
  if (!title) return;
  const heading = doc.createElement("h3");
  heading.className = "zest-info-title zest-info-copyable";
  heading.textContent = title;
  body.appendChild(heading);
  if (!original) return;
  const under = doc.createElement("div");
  under.className = "zest-info-original zest-info-copyable";
  under.textContent = original;
  body.appendChild(under);
}

/** Its ranks, then "NEJM · 2018". */
function venueLine(
  { doc, item }: PaneContext,
  record: JournalRecord | undefined,
): HTMLElement | null {
  const venue = venueOf(item);
  // the impact factor is the first number below, not a label as well
  const figure = resolveImpactFactor(
    record,
    String(getPref("if.field") || "sciif"),
  )?.field.toLowerCase();
  const labels = displayValuesForUI(
    record,
    rankFieldsForDisplay(displayFields(), record),
  )
    .filter(
      (value) => value.customized || value.sourceField.toLowerCase() !== figure,
    )
    .filter((value, at) => at < 3 || isWarning(value.sourceField));
  if (!venue && !labels.length) return null;
  const line = doc.createElement("div");
  line.className = "zest-info-venue";
  if (labels.length) {
    const ranks = doc.createElement("span");
    ranks.className = "zest-info-ranks";
    for (const value of labels) {
      const { text, hue, title } = describeRank(value, record);
      const label = badge(doc, text, hue, title);
      label.classList.add("zest-info-copyable");
      ranks.appendChild(label);
    }
    line.appendChild(ranks);
  }
  const name = doc.createElement("span");
  name.className = "zest-info-venue-name zest-info-copyable";
  name.textContent = [venue, yearOf(item)].filter(Boolean).join(" · ");
  line.appendChild(name);
  return line;
}

export function yearOf(item: Zotero.Item): string {
  try {
    return String(item.getField("year") || "");
  } catch {
    return "";
  }
}

/**
 * Impact factor, citations and the journal's place in its best field. What
 * nobody has asked for yet can be asked for right there.
 */
function figureLine(
  context: PaneContext,
  record: JournalRecord | undefined,
): HTMLElement | null {
  const { doc, item, state, editable } = context;
  const metric = resolveImpactFactor(
    record,
    String(getPref("if.field") || "sciif"),
  );
  const cites = citationOf(item);
  const line = doc.createElement("div");
  line.className = "zest-info-figures";
  const add = (name: string, value: string, label: string, title = "") => {
    const figure = doc.createElement("span");
    figure.className = `zest-info-figure zest-info-${name}`;
    const number = doc.createElement("b");
    number.className = `zest-info-copyable${value ? "" : " zest-info-none"}`;
    number.textContent = value || "–";
    const text = doc.createElement("span");
    text.textContent = label;
    figure.append(number, text);
    if (title) figure.title = title;
    line.appendChild(figure);
  };
  if (metric) {
    const name = metricName(metric.field);
    add(
      "if",
      figureText(metric),
      name?.short || getString("info-figure-if"),
      [
        getString("if-cell-tip", {
          args: {
            field: name?.name || metric.field,
            value: metric.raw,
            source: sourceName(metric),
          },
        }),
        metric.jcr
          ? ""
          : getString(
              name ? "if-percentile-not-applicable" : "if-percentile-missing",
            ),
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  const journal = !metric && !!journalKeyOf(item).key;
  const unasked = journal && !getPref("rank.autoFetch");
  if (journal && !unasked)
    add("if", "", getString("info-figure-if"), getString("rank-empty-tip"));
  // the count is kept in Extra, which a read-only library doesn't take
  const uncounted = !cites && hasIdentifier(item) && editable;
  if (cites || (hasIdentifier(item) && !uncounted))
    add(
      "cited",
      cites ? cites.count.toLocaleString() : "",
      getString("info-figure-cited"),
      cites
        ? getString("citations-cell-tip", {
            args: {
              count: cites.count,
              source: cites.source ?? "?",
              date: cites.date ?? "—",
            },
          })
        : getString("info-citations-none"),
    );
  const best = metric?.jcr?.categories.reduce((a, b) =>
    b.percentile > a.percentile ? b : a,
  );
  if (best)
    add(
      "top",
      getString("info-figure-top-value", {
        args: { percent: Math.max(1, Math.ceil(100 - best.percentile)) },
      }),
      getString("info-figure-top"),
      getString("info-figure-top-tip", {
        args: {
          category: best.name,
          rank: best.rank || "—",
          year: String(metric!.jcr!.year),
        },
      }),
    );
  // without the tables that is the better offer: one press for every journal
  if (journal && !record?.values.length && !anyTable()) {
    const get = doc.createElement("button");
    get.type = "button";
    get.className = "zest-link";
    get.textContent = getString("info-get-tables");
    get.title = getString("rank-offline-tip");
    get.addEventListener(
      "click",
      guard("info download tables", () => downloadTables(doc.defaultView!)),
    );
    line.appendChild(get);
  }
  if (unasked || uncounted) {
    const ask = doc.createElement("button");
    ask.type = "button";
    ask.className = "zest-link";
    ask.textContent = getString(
      !uncounted
        ? "info-look-up-journal"
        : unasked
          ? "info-look-up-both"
          : "info-look-up-citations",
    );
    if (unasked) ask.title = getString("rank-offline-tip");
    ask.disabled = !!state?.citationRequest;
    ask.addEventListener(
      "click",
      guard("info look up", () => void refreshData(context)),
    );
    line.appendChild(ask);
  }
  return line.childNodes.length ? line : null;
}

/** Nothing to look up by: say so, and where it can be mended. */
function missingDOI({ doc, body, item, editable }: PaneContext): HTMLElement {
  const line = doc.createElement("div");
  line.className = "zest-info-missing";
  const text = doc.createElement("span");
  text.textContent = getString("info-no-doi");
  line.appendChild(text);
  const details = body.closest?.("item-details") as any;
  const { ItemFields } = Zotero;
  // some types of item have no such field
  const field = ItemFields.isValidForType(
    ItemFields.getID("DOI") as number,
    item.itemTypeID,
  );
  if (editable && details && field) {
    const add = doc.createElement("button");
    add.type = "button";
    add.className = "zest-link";
    add.textContent = getString("info-add-doi");
    add.addEventListener(
      "click",
      guard("info add DOI", () => {
        // Zotero's own field, in the section above; its label has the same name
        details.scrollToPane?.("info", "instant");
        details.querySelector('editable-text[fieldname="DOI"]')?.focus();
      }),
    );
    line.appendChild(add);
  }
  return line;
}

function renderCitationKey({ doc, body, item, state }: PaneContext) {
  const citationKey = citationKeyOf(item);
  if (!citationKey) return;
  const line = row(doc, getString("info-citation-key"));
  line.classList.add("zest-info-citation-key");
  const controls = doc.createElement("div");
  controls.className = "zest-info-value zest-info-citation-key-controls";
  const value = doc.createElement("span");
  value.className = "zest-info-citation-key-value zest-info-copyable";
  value.textContent = citationKey;
  const copy = iconButton(
    doc,
    "copy",
    getString("info-citation-key-copy"),
    "zest-btn",
  );
  const message = doc.createElement("span");
  message.className = "zest-visually-hidden";
  message.setAttribute("role", "status");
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
      message.className = "zest-info-citation-key-message";
      message.textContent = copy.title = getString(
        copyInfoText(current)
          ? "info-citation-key-copied"
          : "info-citation-key-copy-failed",
      );
    }),
  );
  controls.append(value, copy, message);
  line.appendChild(controls);
  body.appendChild(line);
}

function renderLinks({ doc, body, item }: PaneContext) {
  const links = openLinks(item);
  if (!links.length) return;
  const group = doc.createElement("div");
  group.className = "zest-info-links";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", getString("info-open"));
  for (const { label, url } of links) {
    const link = doc.createElement("button");
    link.type = "button";
    link.className = "zest-link";
    link.textContent = label;
    link.addEventListener(
      "click",
      guard("info link", () => Zotero.launchURL(url)),
    );
    group.appendChild(link);
  }
  body.appendChild(group);
}

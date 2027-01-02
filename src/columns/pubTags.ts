import { drawingItemsView } from "../host/library";
import { getPref } from "../utils/prefs";
import { getString } from "../utils/locale";
import { badge, badgeRow } from "../ui/marks";
import { hueRGB } from "../ui/hues";
import {
  requestJournalRecord,
  getJournalRecord,
  displayValuesForUI,
  journalKeyOf,
} from "../rank";
import {
  displayFields,
  NO_VALUE,
  orderKeyFor,
  rankHue,
  sortFields,
  sortKeyFor,
} from "../rank/rank";
import { valueOf } from "../rank/types";
import { resolveImpactFactor } from "../rank/impactFactor";
import {
  figureText,
  isWarning,
  metricName,
  rankFieldsForDisplay,
  rankTip,
  rankValueDisplay,
  sourceName,
} from "../rank/display";
import { venueOf } from "../rank/normalize";
import {
  columnShown,
  makeCell,
  numKey,
  rowItem,
  type ColumnSpec,
} from "./registry";

/**
 * Three journal columns, two of them backed by the same cached record:
 *   pubtags  rank labels ("1区", "Q1", "A") coloured by grade
 *   if       impact factor; its JCR percentile is in the tooltip and the pane
 *   venue    ONE venue column across item types — publication title for
 *            articles, proceedings / conference for papers, book title for
 *            chapters, publisher / university for books and theses. Zotero's
 *            own Publication column shows publicationTitle only, so a mixed
 *            library needs three native columns for what this shows in one.
 *
 * dataProvider is O(1) against the in-memory cache; a miss queues a background
 * lookup (see rank/index.ts) and repaints the row when the answer arrives, so
 * sorting a 5000-item library never blocks on the network.
 */

/**
 * Fallback chain for the badges:
 *   1. the fields the user configured (default XinRui -> JCR -> IF;
 *      English keeps JCR first)
 *   2. the common Chinese indexes — a domestic journal has none of the JCR
 *      fields, so the column would otherwise be empty for exactly the
 *      libraries that care most about it
 *   3. OpenAlex's citation average, for users with no easyScholar key
 */
const FALLBACK_FIELDS = [
  "cscd",
  "pku",
  "cssci",
  "zhongguokejihexin",
  "ncsti",
  "oa2yr",
];

function shownValues(rec: ReturnType<typeof getJournalRecord>) {
  const shown = displayValuesForUI(
    rec,
    rankFieldsForDisplay(displayFields(), rec),
  );
  if (shown.length) return shown;
  const fallback = displayValuesForUI(rec, FALLBACK_FIELDS);
  return fallback.slice(0, 2);
}

/** For other plugins: they draw the label, so they get its colour as numbers. */
export function journalBadges(rec: ReturnType<typeof getJournalRecord>) {
  return rec
    ? shownValues(rec).map((value) => {
        const { hue, ...label } = describeRank(value, rec);
        return { ...label, rgb: hueRGB(hue), alpha: 0.2, textPref: "auto" };
      })
    : [];
}

export function describeRank(
  value: ReturnType<typeof shownValues>[number],
  rec: ReturnType<typeof getJournalRecord>,
) {
  const { text } = rankValueDisplay(value, value.sourceField, value.customized);
  return {
    text,
    title: rankTip(value, rec),
    hue: isWarning(value.sourceField) ? "orange" : rankHue(value.rank),
    field: value.sourceField,
    customized: value.customized,
  };
}

/**
 * An empty journal cell is ambiguous: no data yet, no data at all, or Zest is
 * simply not allowed online (`rank.autoFetch` ships off, so on a fresh install
 * the whole column is blank and looks broken). Say which, in the tooltip.
 *
 * Only for rows that HAVE a journal, though. Attachments, notes, and regular
 * items with no venue/ISSN/DOI (books, theses, films) are empty because there
 * is nothing to look up — telling their owner to switch lookups on would send
 * them after a setting that cannot help.
 */
function emptyJournalCell(
  cell: HTMLElement,
  item: Zotero.Item | null,
): HTMLElement {
  if (!item?.isRegularItem()) return cell;
  // the same identity test `requestJournalRecord` queues on — a DOI alone is
  // NOT enough there, so promising a lookup for a DOI-only item would send the
  // reader after a switch that cannot fill this cell
  const id = journalKeyOf(item);
  if (!id.key && !id.issn) return cell;
  const description =
    cell.classList.contains("zest-if") && getPref("if.standardOnly")
      ? getString("if-standard-missing")
      : getPref("rank.autoFetch")
        ? getString("rank-empty-tip")
        : getString("rank-offline-tip");
  cell.setAttribute("aria-label", description);
  cell.title = description;
  return cell;
}

/** A journal's ranks as labels; undefined when nothing is known about it. */
export function rankBadges(
  doc: Document,
  rec: ReturnType<typeof getJournalRecord>,
  /** the impact factor has a column of its own beside this one */
  apart: boolean,
): HTMLElement | undefined {
  const shown = shownValues(rec);
  if (!shown.length) return undefined;
  return badgeRow(
    doc,
    shown
      .filter(
        (value) =>
          !apart ||
          value.customized ||
          value.sourceField.toLowerCase() !== "sciif",
      )
      .map((value) => {
        const { text, hue, title } = describeRank(value, rec);
        return badge(doc, text, hue, title);
      }),
  );
}

/**
 * Best first, by the fields in the order they are shown. Each has its place in
 * the key also where a journal lacks it: otherwise the impact factor of one
 * would be compared with the zone of another.
 */
function shownKey(
  rec: NonNullable<ReturnType<typeof getJournalRecord>>,
  shown: ReturnType<typeof shownValues>,
): string {
  const keyOf = ({ sourceField, rank }: (typeof shown)[number]) =>
    // what it says, not how the reader has rewritten it
    sortKeyFor(sourceField, valueOf(rec, sourceField)?.value ?? "", rank);
  const byField = new Map(
    shown.map((value) => [value.sourceField.toLowerCase(), value]),
  );
  const keys = rankFieldsForDisplay(displayFields())
    .filter((field) => !isWarning(field))
    .map((field) => {
      const value = byField.get(field.toLowerCase());
      byField.delete(field.toLowerCase());
      return value ? keyOf(value) : NO_VALUE;
    });
  // what stands in where there is none of them (FALLBACK_FIELDS)
  for (const value of byField.values())
    if (!isWarning(value.sourceField)) keys.push(keyOf(value));
  return keys.join(".");
}

export function publicationTagsColumn(): ColumnSpec {
  return {
    key: "pubtags",
    label: getString("column-pubtags"),
    width: 120,
    enabledPref: "extensions.zotero.zest.column.pubtags.enable",
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      const rec = requestJournalRecord(item);
      if (!rec) return "";
      const shown = shownValues(rec);
      if (!shown.length) return "";
      const spec = sortFields();
      return spec.length
        ? spec
            .map(({ field, desc }) => orderKeyFor(valueOf(rec, field), desc))
            .join(".")
        : shownKey(rec, shown);
    },
    lacking: (key) => key.startsWith(NO_VALUE),
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "pubtags");
      const item = rowItem(doc, index);
      if (!data) return emptyJournalCell(cell, item);
      const labels = rankBadges(
        doc,
        item ? getJournalRecord(item) : undefined,
        columnShown(drawingItemsView(doc.defaultView), "if"),
      );
      if (!labels) return emptyJournalCell(cell, item);
      cell.insertBefore(labels, textSpan);
      return cell;
    },
  };
}

function columnMetric(record: ReturnType<typeof getJournalRecord>) {
  return resolveImpactFactor(
    record,
    String(getPref("if.field") || "sciif"),
    !!getPref("if.standardOnly"),
  );
}

export function impactFactorColumn(): ColumnSpec {
  return {
    key: "if",
    label: getString("column-if"),
    width: 80,
    enabledPref: "extensions.zotero.zest.column.if.enable",
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      const rec = requestJournalRecord(item);
      const metric = columnMetric(rec);
      // keepZero: OpenAlex legitimately reports 0.00 for tiny venues
      return metric ? numKey(Math.round(metric.value * 1000), 8, true) : "";
    },
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "if");
      const item = rowItem(doc, index);
      const rec = data && item ? getJournalRecord(item) : undefined;
      return paintMetric(cell, textSpan, rec)
        ? cell
        : emptyJournalCell(cell, item);
    },
  };
}

/** The number, and what kind it is if it isn't the standard one. */
export function paintMetric(
  cell: HTMLElement,
  textSpan: HTMLElement,
  rec: ReturnType<typeof getJournalRecord>,
): boolean {
  const metric = columnMetric(rec);
  if (!metric) return false;
  textSpan.textContent = figureText(metric);
  const summary = getString("if-cell-tip", {
    args: {
      field: metric.field,
      value: metric.raw,
      source: sourceName(metric),
    },
  });
  const details = [summary];
  const label = metricName(metric.field);
  if (label) {
    const kind = cell.ownerDocument!.createElement("span");
    kind.className = "zest-if-kind";
    kind.textContent = label.short;
    kind.setAttribute("aria-hidden", "true");
    cell.insertBefore(kind, textSpan);
    // The accessible description also includes the complete source field.
    if (label.name) details.unshift(label.name);
  }
  const jcr = metric.jcr;
  let best = "";
  if (jcr) {
    if (jcr.provider === "showjcr" && jcr.percentileMethod === "rank")
      details.push(getString("if-jcr-showjcr-derived"));
    for (const category of jcr.categories) {
      const line = getString("if-jcr-detail", {
        args: {
          year: String(jcr.year),
          category: category.quartile
            ? `${category.name} · ${category.quartile}`
            : category.name,
          percentile: Number(category.percentile.toFixed(1)),
          rank: category.rank || "—",
        },
      });
      best ||= line;
      details.push(line);
    }
  } else {
    details.push(
      getString(
        metric.field.toLowerCase() === "sciif"
          ? "if-percentile-missing"
          : "if-percentile-not-applicable",
      ),
    );
  }
  cell.title = [summary, best].filter(Boolean).join("\n");
  cell.setAttribute("aria-label", details.join("\n"));
  return true;
}

export function venueColumn(): ColumnSpec {
  return {
    key: "venue",
    label: getString("column-venue"),
    width: 140,
    enabledPref: "extensions.zotero.zest.column.venue.enable",
    dataProvider: (item) => {
      if (!item.isRegularItem()) return "";
      return venueOf(item);
    },
    renderCell: (_index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "venue");
      textSpan.textContent = data || "";
      if (data) cell.title = data;
      return cell;
    },
  };
}

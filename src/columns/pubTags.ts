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
import { displayFields, rankHue, sortFields, sortKeyFor } from "../rank/rank";
import { valueOf } from "../rank/types";
import { resolveImpactFactor } from "../rank/impactFactor";
import { rankFieldsForDisplay, rankValueDisplay } from "../rank/display";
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
 *   1. the fields the user configured (default XinRui/CAS -> JCR -> IF;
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
        const { hue, ...label } = describeRank(value);
        return { ...label, rgb: hueRGB(hue), alpha: 0.2, textPref: "auto" };
      })
    : [];
}

export function describeRank(value: ReturnType<typeof shownValues>[number]) {
  const { text, description } = rankValueDisplay(
    value,
    value.sourceField,
    value.customized,
  );
  return {
    text,
    title: getString("rank-badge-tip", {
      args: { field: value.field, value: description, source: value.source },
    }),
    hue: rankHue(value.rank),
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
      // sort key: the user's Sort By spec, else the displayed order; missing
      // values always sort LAST (the original sorted them first)
      const spec = sortFields();
      if (spec.length) {
        return spec
          .map(({ field, desc }) => {
            const v = valueOf(rec, field);
            // "~" (0x7E) sorts after every digit, so a missing field lands
            // behind even present-but-unparsable values ("99999999")
            if (!v) return "~9999999";
            const key = sortKeyFor(v.field, v.value);
            return desc ? invert(key) : key;
          })
          .join(".");
      }
      return shown.map((v) => sortKeyFor(v.sourceField, v.value)).join(".");
    },
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "pubtags");
      const item = rowItem(doc, index);
      if (!data) return emptyJournalCell(cell, item);
      const rec = item ? getJournalRecord(item) : undefined;
      let shown = shownValues(rec);
      if (!shown.length) return emptyJournalCell(cell, item);
      // The column beside it already says the impact factor.
      if (columnShown(drawingItemsView(doc.defaultView), "if"))
        shown = shown.filter(
          (value) =>
            value.customized || value.sourceField.toLowerCase() !== "sciif",
        );
      const labels = shown.map((value) => {
        const { text, hue, title } = describeRank(value);
        return badge(doc, text, hue, title);
      });
      cell.insertBefore(badgeRow(doc, labels), textSpan);
      return cell;
    },
  };
}

/** flip a numeric sort key so "descending" works inside one string key */
function invert(key: string): string {
  let out = "";
  for (const c of key) {
    const n = Number(c);
    out += Number.isFinite(n) ? String(9 - n) : c;
  }
  return out;
}

function columnMetric(record: ReturnType<typeof getJournalRecord>) {
  return resolveImpactFactor(
    record,
    String(getPref("if.field") || "sciif"),
    !!getPref("if.standardOnly"),
  );
}

function metricLabel(field: string) {
  switch (field.toLowerCase()) {
    case "sciif":
      return;
    case "sciif5":
      return {
        short: getString("if-marker-five-year"),
        name: getString("if-name-five-year"),
      };
    case "oa2yr":
      return {
        short: getString("if-marker-oa"),
        name: getString("if-name-oa"),
      };
    default: {
      // Keep a custom field recognisable even when its full name is long.
      const letters = Array.from(field);
      return {
        short: letters.length > 4 ? letters.slice(0, 3).join("") + "…" : field,
      };
    }
  }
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
      if (!data) return emptyJournalCell(cell, item);
      const rec = item ? getJournalRecord(item) : undefined;
      const metric = columnMetric(rec);
      if (!metric) return emptyJournalCell(cell, item);
      const n = metric.value;
      textSpan.textContent = n >= 100 ? n.toFixed(0) : n.toFixed(1);
      const summary = getString("if-cell-tip", {
        args: {
          field: metric.field,
          value: metric.raw,
          source: metric.source,
        },
      });
      const details = [summary];
      const label = metricLabel(metric.field);
      if (label) {
        const kind = doc.createElement("span");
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
      return cell;
    },
  };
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

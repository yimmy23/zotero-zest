import { getPref } from "../utils/prefs";
import { applyRewrite, parseRewriteRules } from "./map";
import type { JournalRecord, RankValue } from "./types";

/** What of a journal record is shown, in the user's own words. */

/**
 * Values to display for an item, after the Map rewrite and in the order the
 * user listed the fields.
 */
export function displayValues(
  rec: JournalRecord | undefined,
  fields: string[],
): RankValue[] {
  if (!rec) return [];
  const rules = parseRewriteRules(getPref("rank.map") as string);
  const out: RankValue[] = [];
  for (const field of fields) {
    const hit = rec.values.find(
      (v) => v.field.toLowerCase() === field.toLowerCase(),
    );
    if (!hit) continue;
    const label = rules.length ? applyRewrite(rules, hit.field) : hit.field;
    const value = rules.length ? applyRewrite(rules, hit.value) : hit.value;
    if (label === null || value === null) continue; // rewritten to empty = hide
    out.push({ ...hit, field: label, value });
  }
  return out;
}

/** A mapped UI value plus the canonical field that selected it. */
export interface UIJournalRankValue extends RankValue {
  sourceField: string;
  /** A Map rule changed the name or value: retain the user's exact wording. */
  customized?: boolean;
}

/**
 * UI variant of `displayValues` that retains the canonical field key after a
 * user's `rank.map` rewrites the visible field label. The public API keeps its
 * established `{ field, value, source }` shape and never exposes this marker.
 */
export function displayValuesForUI(
  rec: JournalRecord | undefined,
  fields: string[],
): UIJournalRankValue[] {
  const out: UIJournalRankValue[] = [];
  for (const sourceField of fields) {
    const value = displayValues(rec, [sourceField])[0];
    if (value) {
      const raw = rec?.values.find(
        (v) => v.field.toLowerCase() === sourceField.toLowerCase(),
      );
      out.push({
        ...value,
        sourceField,
        customized: value.field !== raw?.field || value.value !== raw?.value,
      });
    }
  }
  return out;
}

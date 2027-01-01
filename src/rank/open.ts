import { getPref } from "../utils/prefs";
import { isEasyScholarField, rankFieldsForDisplay } from "./display";
import { displayFields, sortFields } from "./rank";
import { ownFields, type LocalAnswer } from "./sources/localDataset";
import { parseFigure, valueOf, type JournalRecord } from "./types";

/** The two sources on the network. */
export type OnlineSource = "easyscholar" | "openalex";

const OPENALEX_FIELDS = new Set(["oa2yr", "oahindex"]);

/** What the columns and the pane want to know about a journal. */
function wantedFields(record: JournalRecord | undefined): string[] {
  const listed = displayFields();
  const shown = rankFieldsForDisplay(listed, record);
  const figure = String(getPref("if.field") || "sciif");
  const standIns = getPref("if.standardOnly")
    ? []
    : [figure, "sciif", "sciif5"].some(
          (field) => !!parseFigure(valueOf(record, field)?.value),
        )
      ? []
      : ["oa2yr"];
  return [
    // with the shipped list the first label is XinRui's, or else CAS's
    ...listed,
    ...shown,
    ...sortFields().map(({ field }) => field),
    figure,
    ...standIns,
  ];
}

/**
 * Which sources could still add something to what is shown of a journal: a
 * field without a value, that no table here has spoken for. `asked` are those
 * that have answered already, with a value or without.
 */
export function openSources(
  record: JournalRecord | undefined,
  local: LocalAnswer,
  asked: readonly OnlineSource[] = [],
): Set<OnlineSource> {
  const sources = new Set<OnlineSource>();
  for (const field of wantedFields(record)) {
    const key = field.toLowerCase();
    if (local.answered?.has(key) || valueOf(record, field)) continue;
    if (OPENALEX_FIELDS.has(key)) sources.add("openalex");
    // a column of the reader's own table is nowhere else
    else if (isEasyScholarField(field) || !ownFields().has(key))
      sources.add("easyscholar");
  }
  if (!getPref("rank.useEasyScholar")) sources.delete("easyscholar");
  if (!getPref("rank.useOpenAlex")) sources.delete("openalex");
  for (const source of asked) sources.delete(source);
  return sources;
}

/** The sources that have answered for a kept record. */
export const askedFor = (record: JournalRecord | undefined): OnlineSource[] =>
  (["easyscholar", "openalex"] as const).filter(
    (source) =>
      record?.misses?.includes(source) ||
      record?.values.some((value) => value.source === source),
  );

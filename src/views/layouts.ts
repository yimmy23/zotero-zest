import { registeredDataKey } from "../columns/registry";
import { READ_STATUSES, statusLabel } from "../reading/status";
import { getString } from "../utils/locale";

/** The layouts Zest comes with, and how wide their columns are in a list. */

export type LayoutID = "triage" | "reading" | "review";

/**
 * One layout per moment of reading: choosing what to read, reading, and going
 * back to what was read. Only column content and order are prescribed: widths
 * are fitted to the list when a layout is applied (see `recommendedWidths`) and
 * are the user's to change afterwards. Semantic keys only; Zotero's escaped
 * plugin dataKeys are resolved on apply.
 */
export const LAYOUTS: Readonly<
  Record<
    LayoutID,
    { columns: readonly string[]; sortField: string; sortDirection: 1 | -1 }
  >
> = {
  triage: {
    columns: [
      "title",
      "year",
      "authors",
      "publicationTitle",
      "pubtags",
      "if",
      "citations",
      // only while Refs is there to count
      "within",
      "status",
      "dateAdded",
      "hasAttachment",
    ],
    sortField: "dateAdded",
    sortDirection: -1,
  },
  reading: {
    columns: [
      "title",
      "reading",
      "status",
      "rating",
      "authors",
      "year",
      "hasAttachment",
    ],
    sortField: "reading",
    sortDirection: -1,
  },
  review: {
    columns: [
      "title",
      "remark",
      "rating",
      "status",
      "authors",
      "year",
      "publicationTitle",
      "citations",
      "hasAttachment",
    ],
    sortField: "rating",
    sortDirection: -1,
  },
};
const LAYOUT_NAMES = {
  triage: "views-layout-triage",
  reading: "views-layout-reading",
  review: "views-layout-review",
} as const;

export function layoutName(id: LayoutID): string {
  return getString(LAYOUT_NAMES[id]);
}

/** what one of our own layouts is remembered as once it is applied */
export const layoutViewID = (id: LayoutID) => `zest-${id}`;
/** and back again; nothing for a layout of the reader's */
export const builtIn = (id: string): LayoutID | undefined =>
  (Object.keys(LAYOUTS) as LayoutID[]).find((one) => layoutViewID(one) === id);

/** Zotero's own columns; the others are ours and are found in the registry. */
export const NATIVE_COLUMNS = new Set([
  "title",
  "year",
  "publicationTitle",
  "dateAdded",
  "hasAttachment",
]);
/** Never hardcode our dataKeys: Zotero escapes them. */
export const dataKeyOf = (key: string): string | undefined =>
  NATIVE_COLUMNS.has(key) ? key : registeredDataKey(key);

/**
 * [narrowest that still says something, comfortable] px per recommended column
 * except the title, cell padding included, for 13px text.
 */
const RECOMMENDED_WIDTHS: Record<string, readonly [number, number]> = {
  remark: [110, 180],
  year: [48, 56],
  authors: [80, 140],
  reading: [58, 90],
  rating: [78, 94],
  publicationTitle: [96, 150],
  pubtags: [84, 130],
  if: [48, 66],
  citations: [50, 64],
  within: [48, 64],
  dateAdded: [84, 110],
};
const CELL_PADDING = 16;
const SORT_ARROW = 18;

/** Room a few words take, in px: a guess that rather gives too much. */
const textWidth = (text: string, latin = 6.6) =>
  Math.ceil(
    [...text].reduce((sum, char) => sum + (char > "\u2e80" ? 13 : latin), 0),
  );

/** The status is a dot and a word, and the word is as long as the language. */
function statusWidth(): readonly [number, number] {
  const low =
    Math.max(
      ...READ_STATUSES.map((status) => textWidth(statusLabel(status), 6.3)),
    ) + 34;
  return [low, low + 20];
}

interface ListFacts {
  /** the column the list is sorted by, whose header has an arrow as well */
  sorted?: string;
  /** how much larger than 13px the text is */
  scale?: number;
  /** what is written above a column */
  header?: (key: string) => string;
}

/** The ranges above, none of them too narrow for its own header. */
export function recommendedRanges({
  sorted,
  scale = 1,
  header = () => "",
}: ListFacts = {}): typeof RECOMMENDED_WIDTHS {
  return Object.fromEntries(
    Object.entries({ ...RECOMMENDED_WIDTHS, status: statusWidth() }).map(
      ([key, [narrow, wide]]) => {
        const above =
          textWidth(header(key)) +
          CELL_PADDING +
          (key === sorted ? SORT_ARROW : 0);
        const low = Math.max(narrow, above) * scale;
        return [key, [low, Math.max(low, wide * scale)] as const];
      },
    ),
  );
}

/** left out of a list too narrow for everything, first one first */
const NARROW_LIST_DROPS = [
  "publicationTitle",
  "if",
  "within",
  "citations",
  "pubtags",
  "remark",
  "rating",
  "reading",
  "dateAdded",
];
/** [in a narrow list, in one of a 1280px window] */
const TITLE_MIN_WIDTH = [180, 246] as const;
const TITLE_SHARE = 0.365;
/** attachment icon column, cell padding and the scrollbar */
const LIST_CHROME_WIDTH = 48;

/**
 * Widths for the recommended columns inside a list of `available` px. A column
 * that is missing from the result does not fit and stays hidden.
 *
 * Zotero's own columns have no stored width until the user drags one, so they
 * only share what the fixed-width plugin columns leave over. Thirteen columns
 * leave nothing in an ordinary window and the title collapsed to 30px. The
 * title is therefore served first; then a column is either wide enough to be
 * read, header included, or not there. Only the authors give way after that.
 */
export function recommendedWidths(
  keys: readonly string[],
  available: number,
  facts?: ListFacts,
): Record<string, number> {
  const room = Math.max(0, available - LIST_CHROME_WIDTH);
  const range = recommendedRanges(facts);
  let others = keys.filter((key) => key in range);
  const sum = (at: 0 | 1) =>
    others.reduce((total, key) => total + range[key][at], 0);
  const [narrow, wide] = TITLE_MIN_WIDTH;
  const share = Math.round(room * TITLE_SHARE);
  const titleMin = Math.min(wide, Math.max(narrow, share));
  for (const key of NARROW_LIST_DROPS) {
    if (titleMin + sum(0) <= room) break;
    others = others.filter((other) => other !== key);
  }
  const [least, most] = [sum(0), sum(1)];
  const title = Math.max(titleMin, Math.min(share, room - least));
  const left = Math.max(0, room - title);
  const grow =
    most > least
      ? Math.min(1, Math.max(0, (left - least) / (most - least)))
      : 0;
  const widths: Record<string, number> = {};
  let used = 0;
  for (const key of others) {
    const [low, high] = range[key];
    const short = key === "authors" ? Math.max(0, least - left) : 0;
    widths[key] = Math.max(20, Math.floor(low + (high - low) * grow - short));
    used += widths[key];
  }
  if (keys.includes("title")) widths.title = Math.max(title, room - used);
  return widths;
}

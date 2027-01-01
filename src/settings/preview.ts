import type { FluentMessageId } from "../../typings/i10n";
import type { AnnotSummary } from "../annots/density";
import { normalizeCreator, type NormalizedCreator } from "../authors/pipeline";
import { annotMark } from "../columns/annotations";
import { paintAuthors, sampleAuthors } from "../columns/authors";
import { paintMetric, rankBadges } from "../columns/pubTags";
import { drawStars, ratingDisplayMode } from "../columns/rating";
import { makeCell } from "../columns/registry";
import { titleStars } from "../columns/titleDecor";
import { refsCounts } from "../links/refs";
import { inferRank } from "../rank/rank";
import type { JournalRecord, RankValue } from "../rank/types";
import { heatStrip } from "../reading/heat";
import { statusLabel } from "../reading/status";
import type { ItemReading } from "../reading/store";
import { parseTagRule } from "../tags/match";
import { linkSymbol } from "../tags/rules";
import { chosenHue } from "../ui/accent";
import { setHue, type Hue } from "../ui/hues";
import { badge, badgeRow, pageBars, statusDot } from "../ui/marks";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getNumPref, getPref } from "../utils/prefs";
import type { Form, PrefName } from "./form";

/**
 * Three invented papers above the settings, drawn by the same code as the item
 * list. Whatever is changed below shows here at once.
 */

interface Sample {
  id: 1 | 2 | 3;
  /** set by the reader, or read from the record */
  status: string;
  manual?: boolean;
  record?: ItemReading;
  rating: number;
  tags: Array<[tag: string, hue: Hue]>;
  colored?: Hue;
  marks?: AnnotSummary;
  journal: JournalRecord;
  cited?: { count: number; days: number };
  within: number;
  remark?: boolean;
}

function reading(pages: number, seconds: number[]): ItemReading {
  return {
    libraryID: 0,
    itemKey: "",
    atts: new Map(),
    days: new Map(),
    unallocatedSeconds: 0,
    total: seconds.reduce((sum, value) => sum + value, 0),
    firstRead: 0,
    lastRead: 0,
    pages,
    page: new Map(seconds.map((value, index) => [index, value])),
    primaryAtt: "",
  };
}

const marks = (
  histogram: number[],
  colors: Array<[color: string, count: number]>,
): AnnotSummary => ({
  count: colors.reduce((sum, [, count]) => sum + count, 0),
  chars: 0,
  histogram,
  colors: colors.map(([color, count]) => ({ color, count })),
  maxPage: histogram.length - 1,
});

const journal = (values: Record<string, string>): JournalRecord => ({
  key: "sample",
  name: "",
  updated: 0,
  values: Object.entries(values).map(([field, value]): RankValue => ({
    field,
    value,
    rank: inferRank(field, value),
    source: "dataset",
  })),
});

const samples = (): Sample[] => {
  const tag = (id: "topic" | "method" | "kind") =>
    getString(`set-sample-tag-${id}`);
  const link = linkSymbol();
  return [
    {
      id: 1,
      status: "In Progress",
      manual: true,
      record: reading(12, [190, 60, 140, 175, 70, 165, 120, 85, 185, 95, 0, 0]),
      rating: 4,
      tags: [
        [`#${tag("topic")}`, "green"],
        [`#${tag("method")}`.replace("/", link), "indigo"],
      ],
      colored: "red",
      marks: marks(
        [3, 0, 5, 2, 0, 1, 4, 0, 2, 0, 0, 0],
        [
          ["#ffd400", 9],
          ["#ff6666", 5],
          ["#5fb236", 3],
        ],
      ),
      journal: journal({ xr: "1区", sciUp: "1区", sci: "Q1", sciif: "31.4" }),
      cited: { count: 128, days: 12 },
      within: 7,
      remark: true,
    },
    {
      id: 2,
      within: 3,
      status: "Read",
      record: reading(10, [80, 150, 60, 170, 110, 90, 180, 130, 75, 160]),
      rating: 3,
      tags: [
        [`#${tag("method")}`.replace("/", link), "indigo"],
        [tag("kind"), "orange"],
      ],
      marks: marks([1, 0, 2, 0, 3, 0, 0, 0, 0, 0], [["#2ea8e5", 6]]),
      journal: journal({
        xr: "3区",
        sciUp: "2区",
        sci: "Q2",
        sciif: "4.9",
        sciif5: "5.3",
      }),
      cited: { count: 46, days: 120 },
    },
    {
      id: 3,
      within: 0,
      status: "New",
      rating: 0,
      tags: [[tag("kind"), "orange"]],
      journal: journal({ oa2yr: "2.1" }),
    },
  ];
};

const wordsOf = (sample: Sample, what: "title" | "authors" | "venue") =>
  getString(`set-sample-${sample.id}-${what}` as FluentMessageId);

/** "Keller, Anna; Rossi, Marco"; a third part names a role */
const creatorsOf = (sample: Sample): NormalizedCreator[] =>
  wordsOf(sample, "authors")
    .split(";")
    .map((entry) => {
      const [lastName, firstName, role = "author"] = entry
        .split(",")
        .map((part) => part.trim());
      return normalizeCreator({ lastName, firstName }, role);
    });

/** `false` leaves the cell empty. */
type Draw = (cell: HTMLElement, text: HTMLElement, sample: Sample) => unknown;

interface Column {
  key: string;
  label: FluentMessageId;
  /** a grid track */
  width: string;
  /** what switches it on, if anything */
  pref?: PrefName;
  /** what else changes how it looks */
  prefs?: readonly PrefName[];
  draw: Draw;
}

const AUTHOR_PREFS = [
  "authors.order",
  "authors.given",
  "authors.markLast",
  "authors.selfNames",
  "authors.separator",
  "authors.etAl",
  "authors.omitted",
] as const;

const authorColumn = (
  key: string,
  label: FluentMessageId,
  pref: PrefName,
  preset?: "first" | "last",
): Column => ({
  key,
  label,
  width: "124px",
  pref,
  prefs: preset
    ? AUTHOR_PREFS
    : [...AUTHOR_PREFS, "authors.preset", "authors.count"],
  draw: (_cell, text, sample) =>
    paintAuthors(
      text,
      sampleAuthors(
        creatorsOf(sample).filter(
          ({ role }) =>
            role === "author" ||
            (!preset && getPref("authors.preset") === "advisor"),
        ),
        preset,
      ),
    ),
});

const statusOf = (sample: Sample) =>
  sample.manual || getPref("status.derive") ? sample.status : "";

const COLUMNS: readonly Column[] = [
  {
    key: "title",
    label: "set-column-title",
    width: "minmax(150px, 1fr)",
    prefs: [
      "titleDecor.unreadBold",
      "titleDecor.unreadIncludesEmpty",
      "titleDecor.heat",
      "rating.display",
      "tags.hideInTitle",
    ],
    draw(cell, text, sample) {
      cell.classList.add("primary");
      text.textContent = wordsOf(sample, "title");
      const { record, colored, rating } = sample;
      const status = statusOf(sample);
      if (
        getPref("titleDecor.unreadBold") &&
        (status ? status === "New" : getPref("titleDecor.unreadIncludesEmpty"))
      )
        cell.classList.add("zest-unread");
      if (
        record &&
        getPref("titleDecor.heat") &&
        !getPref("column.reading.enable")
      ) {
        cell.classList.add("zest-heat-cell");
        cell.style.backgroundImage = heatStrip(record);
        setHue(cell, chosenHue("heat.color"));
      }
      const doc = cell.ownerDocument!;
      if (colored && !getPref("tags.hideInTitle"))
        cell.prepend(dot(doc, colored));
      if (
        rating &&
        getPref("column.rating.enable") &&
        ratingDisplayMode() !== "column"
      )
        cell.prepend(titleStars(doc, rating));
    },
  },
  authorColumn("authors", "column-authors", "column.authors.enable"),
  authorColumn(
    "firstauthor",
    "column-first-author",
    "column.firstAuthor.enable",
    "first",
  ),
  authorColumn(
    "lastauthor",
    "column-last-author",
    "column.lastAuthor.enable",
    "last",
  ),
  {
    key: "venue",
    label: "column-venue",
    width: "110px",
    pref: "column.venue.enable",
    draw(_cell, text, sample) {
      text.textContent = wordsOf(sample, "venue");
    },
  },
  {
    key: "reading",
    label: "column-reading",
    width: "82px",
    pref: "column.reading.enable",
    prefs: ["heat.color"],
    draw(cell, text, { record }) {
      const bars = record && pageBars(cell.ownerDocument!, record);
      if (bars) text.replaceWith(bars);
    },
  },
  {
    key: "status",
    label: "column-status",
    width: "minmax(74px, max-content)",
    pref: "column.status.enable",
    prefs: ["status.derive"],
    draw(cell, text, sample) {
      const status = statusOf(sample);
      cell.prepend(statusDot(cell.ownerDocument!, status, sample.record));
      text.textContent = statusLabel(status);
      if (!sample.manual) text.classList.add("zest-status-auto-text");
    },
  },
  {
    key: "rating",
    label: "column-rating",
    width: "82px",
    pref: "column.rating.enable",
    prefs: ["rating.display", "rating.mark", "rating.option", "rating.color"],
    draw(cell, text, { rating }) {
      text.replaceWith(drawStars(cell.ownerDocument!, rating).box);
    },
  },
  {
    key: "texttags",
    label: "column-texttags",
    width: "124px",
    pref: "column.textTags.enable",
    prefs: ["textTags.match", "textTags.color", "nestedTags.linkSymbol"],
    draw(cell, text, { tags }) {
      const doc = cell.ownerDocument!;
      const rule = parseTagRule(getPref("textTags.match"));
      const labels = [];
      for (const [tag, hue] of tags) {
        const shown = rule.test(tag);
        if (shown === null) continue;
        const leaf = shown.split(linkSymbol()).filter(Boolean).at(-1) ?? shown;
        // the hue a tag has in the library is given once and kept, so an
        // invented one must not ask for it
        labels.push(badge(doc, leaf, chosenHue("textTags.color") ?? hue));
      }
      text.replaceWith(badgeRow(doc, labels));
    },
  },
  {
    key: "tags",
    label: "column-tags",
    width: "72px",
    pref: "column.tags.enable",
    draw(cell, _text, { colored }) {
      if (colored) cell.prepend(dot(cell.ownerDocument!, colored));
    },
  },
  {
    key: "annots",
    label: "column-annots",
    width: "84px",
    pref: "column.annots.enable",
    prefs: ["annots.style", "annots.color"],
    draw(cell, text, sample) {
      const mark = sample.marks && annotMark(cell.ownerDocument!, sample.marks);
      if (!mark) return;
      cell.prepend(mark);
      text.textContent = String(sample.marks!.count);
    },
  },
  {
    key: "pubtags",
    label: "column-pubtags",
    width: "112px",
    pref: "column.pubtags.enable",
    prefs: ["rank.fields", "rank.map", "rank.colors", "rank.defaultColor"],
    draw(cell, text, sample) {
      const labels = rankBadges(
        cell.ownerDocument!,
        sample.journal,
        getPref("column.if.enable") === true,
      );
      if (labels) text.replaceWith(labels);
    },
  },
  {
    key: "if",
    label: "column-if",
    width: "78px",
    pref: "column.if.enable",
    prefs: ["if.field", "if.standardOnly"],
    draw: (cell, text, sample) => paintMetric(cell, text, sample.journal),
  },
  {
    key: "citations",
    label: "column-citations",
    width: "66px",
    pref: "column.citations.enable",
    prefs: ["cite.staleDays"],
    draw(_cell, text, { cited }) {
      if (!cited) return;
      text.textContent = String(cited.count);
      if (cited.days > getNumPref("cite.staleDays", 90))
        text.classList.add("zest-stale");
    },
  },
  {
    key: "within",
    label: "column-within",
    width: "72px",
    pref: "column.within.enable",
    draw(_cell, text, { within }) {
      text.textContent = String(within);
      if (!within) text.classList.add("zest-none");
    },
  },
  {
    key: "remark",
    label: "column-remark",
    width: "150px",
    pref: "column.remark.enable",
    draw(_cell, text, { remark }) {
      if (remark) text.textContent = getString("set-sample-remark");
    },
  },
];

function dot(doc: Document, hue: Hue) {
  const node = doc.createElement("span");
  node.className = "zest-dot";
  setHue(node, hue);
  return node;
}

/** switched on, and not only shown in front of the title */
const shown = ({ key, pref }: Column) =>
  !pref ||
  (getPref(pref) === true &&
    (key !== "rating" || ratingDisplayMode() !== "title") &&
    (key !== "within" || refsCounts()));

export function createPreview({ doc, el, watch }: Form) {
  const node = el("div", "zest-set-preview");
  // a picture of the settings below it, for the eyes only
  node.setAttribute("aria-hidden", "true");
  node.tabIndex = -1;
  const table = el("div", "zest-set-table");
  node.append(table);

  const draw = guard("settings preview", (changed?: string) => {
    const columns = COLUMNS.filter(shown);
    table.style.gridTemplateColumns = columns
      .map(({ width }) => width)
      .join(" ");
    table.textContent = "";
    const rows = [el("div", "row zest-set-heads")];
    for (const { key, label } of columns)
      rows[0].append(el("span", `cell zest-${key}`, getString(label)));
    for (const sample of samples()) {
      const row = el("div", "row");
      for (const column of columns) {
        const { cell, textSpan } = makeCell(doc, undefined, column.key);
        column.draw(cell, textSpan, sample);
        // tooltips belong to papers that exist
        cell.removeAttribute("title");
        row.append(cell);
      }
      rows.push(row);
    }
    table.append(...rows);
    if (changed) point(changed);
  });

  /** Bring the column that has just changed into sight and tint it briefly. */
  const point = (key: string) => {
    const cells = [...table.querySelectorAll<HTMLElement>(`.cell.zest-${key}`)];
    if (!cells.length) return;
    for (const cell of cells) cell.classList.add("zest-set-changed");
    if (key === "title") return;
    const { offsetLeft: left, offsetWidth: width } = cells[0];
    const fixed = table.querySelector<HTMLElement>(".zest-title")!.offsetWidth;
    if (left - fixed < node.scrollLeft) node.scrollLeft = left - fixed;
    else if (left + width > node.scrollLeft + node.clientWidth)
      node.scrollLeft = left + width - node.clientWidth;
  };

  let ready = false;
  for (const { key, pref, prefs = [] } of COLUMNS)
    watch(pref ? [pref, ...prefs] : prefs, () => ready && draw(key));
  ready = true;
  draw();
  return node;
}

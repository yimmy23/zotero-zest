import type { ItemReading } from "./store";

/**
 * Per-page reading heat: squares, the darker the longer, or a curve.
 *
 * Heat compares each stretch of pages with the longest-read one. Time counts
 * by its square root, so a page read for a quarter as long still shows half
 * the heat and short visits stay visible. Until some stretch has had a minute
 * and a half per page, that is the measure instead: a paper only leafed
 * through must not look read.
 *
 * Pages are bucketed, so a 600-page book draws no more than a 14-page paper.
 */

/** the squares of one line in a list */
export const ROW = 10;
/** those in two lines, and the points of a curve */
const FINE = 14;
/** seconds on one page from which it can count as fully read */
const THOROUGH = 90;

export interface HeatBucket {
  /** first and last page of the stretch, 0-based */
  from: number;
  to: number;
  seconds: number;
  /** 0 to 1 */
  heat: number;
}

/** The document in at most `buckets` stretches of whole pages. */
export function heatBuckets(rec: ItemReading, buckets: number): HeatBucket[] {
  if (!rec.page.size) return [];
  const pages = Math.max(
    rec.pages || 0,
    ...[...rec.page.keys()].map((i) => i + 1),
  );
  const count = Math.min(pages, buckets);
  if (count <= 0) return [];

  // stretch b starts at the first page that falls into it
  const start = (b: number) => Math.ceil((b * pages) / count);
  const stretches = Array.from({ length: count }, (_, b) => ({
    from: start(b),
    to: start(b + 1) - 1,
    seconds: 0,
  }));
  // Only pages that were read take time here: this runs while a row is drawn,
  // and an imported record can claim any number of pages.
  for (const [page, seconds] of rec.page)
    if (page >= 0)
      stretches[Math.floor((page * count) / pages)].seconds += seconds;
  const full = Math.max(
    (THOROUGH * pages) / count,
    ...stretches.map(({ seconds }) => seconds),
  );
  return stretches.map((stretch) => ({
    ...stretch,
    heat: Math.sqrt(Math.max(0, stretch.seconds) / full),
  }));
}

export const heatAlphas = (rec: ItemReading, buckets: number): number[] =>
  heatBuckets(rec, buckets).map(({ heat }) => heat);

/** How often each of at most `buckets` stretches of `pages` pages is named. */
export function pageCounts(
  named: number[],
  pages: number,
  buckets: number,
): number[] {
  const count = Math.min(pages, buckets);
  const stretches = new Array<number>(Math.max(0, count)).fill(0);
  for (const page of named) stretches[Math.floor((page * count) / pages)]++;
  return stretches;
}

/** below this a stretch of pages counts as not read */
export const UNREAD = 0.05;

/** How dark a stretch of pages is drawn: 0 for not read, then 1 to 4. */
export const heatLevel = (share: number): number =>
  share > UNREAD ? Math.min(4, Math.ceil(share * 4)) : 0;

/** What a list draws for a paper. */
export type HeatShape = "row" | "grid" | "curve";

export interface HeatPaths {
  width: number;
  height: number;
  /** by class name */
  paths: Array<readonly [name: string, d: string]>;
}

/** Cached on the record; the store clears it on every update. */
export function heatPaths(
  rec: ItemReading,
  shape: HeatShape,
): HeatPaths | null {
  const drawn = (rec._heat ??= {});
  const known = drawn[shape];
  if (known !== undefined) return known;
  const shares = heatAlphas(rec, shape === "row" ? ROW : FINE);
  return (drawn[shape] =
    shape === "curve"
      ? drawCurve(shares)
      : drawCells(shares, shape === "grid" ? 2 : 1));
}

const round = (n: number) => Math.round(n * 10) / 10;

/** A square for each stretch, line by line from the first page on. */
export function drawCells(shares: number[], lines: 1 | 2 = 1) {
  if (!shares.length) return null;
  const [size, step] = lines === 1 ? [6, 7.5] : [5, 6];
  // Full lines, however few the pages: the same place is the same part of a
  // paper, and in a narrow column all squares shrink alike.
  const across = lines === 1 ? ROW : FINE / 2;
  const levels = ["", "", "", "", ""];
  shares.forEach((share, i) => {
    const x = (i % across) * step + 1;
    const y = Math.floor(i / across) * step;
    const side = size - 2;
    levels[heatLevel(share)] +=
      `M${x} ${y}h${side}q1 0 1 1v${side}q0 1-1 1h-${side}q-1 0-1-1v-${side}q0-1 1-1z`;
  });
  return {
    width: (across - 1) * step + size,
    height: (Math.ceil(shares.length / across) - 1) * step + size,
    paths: levels.flatMap((d, level) =>
      d ? [[`zest-level-${level}`, d] as const] : [],
    ),
  };
}

/** One line over all pages, as high as the heat below it. */
export function drawCurve(shares: number[]): HeatPaths | null {
  if (!shares.length) return null;
  const points = shares.length > 1 ? shares : [shares[0], shares[0]];
  const width = 74;
  const x = (i: number) => (i * width) / (points.length - 1);
  const y = (i: number) => round(13 - 12 * points[i]);
  let line = `M0 ${y(0)}`;
  for (let i = 1; i < points.length; i++) {
    const middle = round((x(i - 1) + x(i)) / 2);
    line += `C${middle} ${y(i - 1)} ${middle} ${y(i)} ${round(x(i))} ${y(i)}`;
  }
  return {
    width,
    height: 14,
    paths: [
      ["zest-curve-area", `${line}V14H0z`],
      ["zest-curve-line", line],
    ],
  };
}

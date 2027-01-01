import type { ItemReading } from "./store";

/**
 * Per-page reading heat, drawn as bars (item list, workbench) or as a thin
 * strip (under the title, when the Reading column is hidden).
 *
 * Heat compares each stretch of pages with the longest-read one. Time counts
 * by its square root, so a page read for a quarter as long still stands half
 * as high and short visits stay visible. Until some stretch has had a minute
 * and a half per page, that is the measure instead: a paper only leafed
 * through must not look read.
 *
 * Pages are bucketed, so a 600-page book draws no more than a 14-page paper.
 */

/** more bars than this are too thin to tell apart in a list */
export const BARS = 14;
const STRIP = 60;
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

export interface BarPaths {
  /** width of the drawing; it is 14 high */
  width: number;
  read: string;
  rest: string;
}

/** Cached on the record; the store clears it on every update. */
export const barPaths = (rec: ItemReading): BarPaths | null =>
  rec._bars === undefined
    ? (rec._bars = drawBars(heatAlphas(rec, BARS)))
    : rec._bars;

/** A bar for each stretch, as high as its share of 1; a dash for none. */
export function drawBars(shares: number[]): BarPaths | null {
  if (!shares.length) return null;
  let read = "";
  let rest = "";
  shares.forEach((t, i) => {
    const x = i * 5;
    if (t <= UNREAD) rest += `M${x} 13h4v1h-4z`;
    else {
      const height = Math.round((3 + t * 11) * 10) / 10;
      read += `M${x} ${Math.round((14 - height) * 10) / 10}h4V14h-4z`;
    }
  });
  return { width: shares.length * 5 - 1, read, rest };
}

/** Four steps for the strip: 2px are too thin to read a height from. */
const STEPS = [0.3, 0.5, 0.75, 1];

/** The strip as a CSS gradient in the colour the cell gives it. */
export function heatStrip(rec: ItemReading): string {
  if (rec._strip !== undefined) return rec._strip;
  const alphas = heatAlphas(rec, STRIP);
  const levels = alphas.map((t) =>
    t <= UNREAD ? 0 : Math.max(1, Math.ceil(t * STEPS.length)),
  );
  const stops: string[] = [];
  let from = 0;
  for (let i = 1; i <= levels.length; i++) {
    if (i < levels.length && levels[i] === levels[from]) continue;
    const color = levels[from]
      ? `color-mix(in srgb, var(--zest-mark, var(--zest-accent)) ${STEPS[levels[from] - 1] * 100}%, transparent)`
      : "transparent";
    const at = (n: number) => `${((n / levels.length) * 100).toFixed(1)}%`;
    stops.push(`${color} ${at(from)} ${at(i)}`);
    from = i;
  }
  return (rec._strip = stops.length
    ? `linear-gradient(to right, ${stops.join(", ")})`
    : "");
}

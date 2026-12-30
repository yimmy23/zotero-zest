import type { ItemReading } from "./store";

/**
 * Per-page reading heat, drawn as bars (item list, workbench) or as a thin
 * strip (under the title, when the Reading column is hidden).
 *
 * Intensity (kept from zotero-style so numbers mean the same thing):
 * t_i = time_i / max(60 s, mean + (max - mean) / 2), clamped to [0, 1].
 *
 * Pages are bucketed, so a 600-page book draws no more than a 14-page paper.
 */

const BARS = 14;
const STRIP = 60;

export function heatAlphas(rec: ItemReading, buckets: number): number[] {
  let maxIdx = -1;
  for (const i of rec.page.keys()) if (i > maxIdx) maxIdx = i;
  const pages = Math.max(rec.pages || 0, maxIdx + 1);
  if (pages <= 0 || !rec.page.size) return [];
  const n = Math.min(pages, buckets);
  const per = pages / n;
  const sums = new Array<number>(n).fill(0);
  let max = 0;
  let total = 0;
  let count = 0;
  for (const [i, s] of rec.page) {
    if (i < 0 || i >= pages) continue;
    const b = Math.min(n - 1, Math.floor(i / per));
    sums[b] += s;
    total += s;
    count++;
    if (s > max) max = s;
  }
  if (!count) return [];
  const mean = total / count;
  const norm = Math.max(60, mean + (max - mean) / 2) * (pages > n ? per : 1);
  return sums.map((s) => Math.min(1, s / norm));
}

/** below this a stretch of pages counts as not read */
const UNREAD = 0.005;

export interface BarPaths {
  /** width of the drawing; it is 14 high */
  width: number;
  read: string;
  rest: string;
}

/** Cached on the record; the store clears it on every update. */
export function barPaths(rec: ItemReading): BarPaths | null {
  if (rec._bars !== undefined) return rec._bars;
  const alphas = heatAlphas(rec, BARS);
  if (!alphas.length) return (rec._bars = null);
  let read = "";
  let rest = "";
  alphas.forEach((t, i) => {
    const x = i * 5;
    if (t <= UNREAD) rest += `M${x} 13h4v1h-4z`;
    else {
      const height = Math.round((3 + t * 11) * 10) / 10;
      read += `M${x} ${Math.round((14 - height) * 10) / 10}h4V14h-4z`;
    }
  });
  return (rec._bars = { width: alphas.length * 5 - 1, read, rest });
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

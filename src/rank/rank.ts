import { getPref } from "../utils/prefs";
import { hueOf, type Hue } from "../ui/hues";
import { parseFigure, parseRankNumber, type RankValue } from "./types";

/**
 * Turning a rank VALUE ("1区", "Q2", "58.7") into a 1–5 grade and a hue.
 *
 * Thresholds keep the original plugin's defaults, with three deliberate fixes:
 *   - unknown shapes fall through to "no rank" instead of throwing
 *     (`rankColors[NaN]` used to blank the whole cell);
 *   - a value that IS "A" is no longer treated as "not found" (the original
 *     used `["A","B","C","D"].indexOf(v)` as a truthiness test, so grade A
 *     silently lost its colour);
 *   - grades are recognised case-insensitively and with full-width digits.
 */

/** Grade 1 first; anything lower, or without a grade, is gray. */
export const RANK_HUES: readonly Hue[] = ["plum", "violet", "blue", "teal"];

/** numeric thresholds, highest first → rank 1..n */
const THRESHOLDS: Record<string, number[]> = {
  sciif: [10, 4, 2, 1, 0],
  sciif5: [10, 4, 2, 1, 0],
  oa2yr: [10, 4, 2, 1, 0],
  jci: [3, 1, 0.5, 0],
};

const IMPACT_FIELD = /(^|[^a-z])(if|impact|factor|因子)/i;

/** The hues for grades 1, 2, …; the reader's own list, or the shipped one. */
export function rankHues(): readonly Hue[] {
  const own = String(getPref("rank.colors") || "")
    .split(/[,，;；]/)
    .map((color) => hueOf(color.trim()))
    .filter((hue) => hue !== undefined);
  return own.length ? own : RANK_HUES;
}

export function rankHue(rank: number | undefined): Hue {
  const other = hueOf(String(getPref("rank.defaultColor") || "")) ?? "gray";
  if (!rank || rank < 1) return other;
  const hues = rankHues();
  // An own list ends with the colour for every lower grade.
  return hues[rank - 1] ?? (hues === RANK_HUES ? other : hues.at(-1)!);
}

/**
 * Grade of a value. `field` picks a numeric threshold table when one exists;
 * otherwise the value's own shape decides (Q1, 1区, T1, A+, 一类…).
 */
export function inferRank(field: string, value: string): number | undefined {
  const v = String(value ?? "")
    .trim()
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!v) return undefined;

  const thresholds = THRESHOLDS[field.toLowerCase()];
  if (thresholds) {
    const n = parseFigure(v)?.value;
    if (n === undefined) return undefined;
    for (let i = 0; i < thresholds.length; i++) {
      if (n >= thresholds[i]) return i + 1;
    }
    return undefined;
  }

  let m: RegExpMatchArray | null;
  // a journal in several categories counts as in its best one
  if (/^Q\s*[1-4](?:\s*\/\s*Q\s*[1-4])*$/i.test(v))
    return Math.min(...[...v.matchAll(/[1-4]/g)].map(Number));
  if ((m = v.match(/([1-5])\s*区/))) return Number(m[1]);
  if ((m = v.match(/^T\s*([1-5])$/i))) return Number(m[1]);
  if ((m = v.match(/^([1-5])\s*类$/))) return Number(m[1]);
  if (/^[一二三四五]\s*[区类]$/.test(v)) {
    const idx = "一二三四五".indexOf(v[0]);
    return idx >= 0 ? idx + 1 : undefined;
  }
  if ((m = v.match(/^(A\+\+|A\+|A-|A|B\+|B-|B|C\+|C|D|E)$/i))) {
    const order = [
      "a++",
      "a+",
      "a",
      "a-",
      "b+",
      "b",
      "b-",
      "c+",
      "c",
      "d",
      "e",
    ];
    const i = order.indexOf(m[1].toLowerCase());
    if (i < 0) return undefined;
    return Math.min(5, Math.floor(i / 2) + 1);
  }
  // A bare number only gets a grade when the FIELD is impact-factor-like.
  // Ranking every number by IF thresholds would paint an h-index of 1851 as
  // "top tier", which is meaningless.
  if (IMPACT_FIELD.test(field)) {
    const n = parseRankNumber(v);
    if (n !== undefined) {
      const t = THRESHOLDS.sciif;
      for (let i = 0; i < t.length; i++) if (n >= t[i]) return i + 1;
    }
  }
  return undefined;
}

/** Numeric grades must be recomputed even for caches written by older copies. */
export function validatedRank(
  field: string,
  value: string,
  explicit?: number,
): number | undefined {
  if (THRESHOLDS[field.toLowerCase()] || IMPACT_FIELD.test(field))
    return inferRank(field, value);
  return explicit !== undefined &&
    Number.isInteger(explicit) &&
    explicit >= 1 &&
    explicit <= 5
    ? explicit
    : inferRank(field, value);
}

/**
 * Sort key for a value: rank first (missing ALWAYS last, the original sorted
 * them first), then the numeric value descending inside the same rank.
 */
export function sortKeyFor(
  field: string,
  value: string,
  rank = inferRank(field, value),
): string {
  const n = parseFigure(value)?.value;
  const rankPart = String(rank ?? 9);
  const numPart =
    n !== undefined
      ? String(Math.max(0, 999999 - Math.round(n * 100))).padStart(7, "0")
      : "9999999";
  return `${rankPart}${numPart}`;
}

/**
 * In place of a key where the journal has no value. It is one digit longer
 * than all keys: Zotero compares digits as numbers, and puts signs like "~"
 * before them.
 */
export const NO_VALUE = "999999999";

/**
 * Sort key for a field of the reader's own order: a number by its size, a
 * grade from 1 down, and with a minus the other way round. What is neither
 * comes behind, a journal without a value last, both in either direction.
 */
export function orderKeyFor(value: RankValue | undefined, desc: boolean) {
  if (!value) return NO_VALUE;
  const number = parseFigure(value.value)?.value;
  const grade = value.rank ?? inferRank(value.field, value.value);
  const place = number !== undefined ? Math.round(number * 1000) : grade;
  if (place === undefined) return "39999999";
  const size = Math.min(place, 9_999_999);
  return `${number !== undefined ? 1 : 2}${String(
    desc ? 9_999_999 - size : size,
  ).padStart(7, "0")}`;
}

/** the fields the user wants to see, in their order */
export function displayFields(): string[] {
  const raw = String(getPref("rank.fields") || "").trim();
  const list = (raw || "xr, sci, sciif")
    .split(/[,，;；]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return list;
}

/** sort spec: ["sci", "-sciif"] → Q1 first, then the highest sciif */
export function sortFields(): Array<{ field: string; desc: boolean }> {
  const raw = String(getPref("rank.sortBy") || "").trim();
  if (!raw) return [];
  return raw
    .split(/[,，;；]\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) =>
      s.startsWith("-")
        ? { field: s.slice(1), desc: true }
        : { field: s, desc: false },
    );
}

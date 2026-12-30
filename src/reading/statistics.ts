import type { ItemReading } from "./store";

export type StatsRange = 7 | 30 | 90;

export interface DayReading {
  day: string;
  seconds: number;
}

export interface TopReading {
  key: string;
  seconds: number;
}

export type AchievementID =
  | "first-reading"
  | "time-1h"
  | "time-10h"
  | "time-50h"
  | "items-10"
  | "items-50"
  | "streak-3"
  | "streak-7"
  | "streak-30";

export interface Achievement {
  id: AchievementID;
  metric: "seconds" | "items" | "days";
  target: number;
  value: number;
  unlocked: boolean;
  progress: number;
}

export interface ReadingStats {
  byDay: Map<string, number>;
  totalSeconds: number;
  streak: number;
  longestStreak: number;
  itemCount: number;
  /** Primary-attachment pages with at least five recorded seconds. */
  pages: number;
  today: string;
  datedSeconds: number;
  /** Sum of each record's positive total-minus-dated difference. */
  undatedSeconds: number;
  inconsistentDays: boolean;
  achievements: Achievement[];
}

export interface PeriodStats {
  days: DayReading[];
  totalSeconds: number;
  previousSeconds: number;
  activeDays: number;
  averageSeconds: number;
  /** Monday through Sunday totals within this period. */
  weekdays: number[];
}

export interface ReadingGoals {
  dailyMinutes: number;
  weeklyDays: number;
  todaySeconds: number;
  /** since Monday */
  weekSeconds: number;
  /** days of this week on which the daily goal was reached */
  goalDays: number;
}

/** The part of the statistics that calendars and goals are drawn from. */
export type DatedStats = Pick<ReadingStats, "today" | "byDay">;

export interface ReadingYear {
  /** Every day from a Monday 52 weeks ago up to today. */
  days: DayReading[];
  activeDays: number;
  best: DayReading | null;
}

export const DAILY_GOALS = [15, 30, 45, 60];
export const WEEKLY_GOALS = [3, 5, 7];

/** Local calendar date: never derive a reading day through UTC conversion. */
export function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A copied local calendar date, including across 23- and 25-hour DST days. */
export function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + days);
  return result;
}

export function dateOf(day: string): Date {
  // Noon avoids transitions at local midnight while keeping the same date.
  return new Date(`${day}T12:00:00`);
}

/** Days since Monday: weeks begin there on every calendar of ours. */
const mondayOffset = (date: Date) => (date.getDay() + 6) % 7;

function validDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  if (month < 1 || month > 12 || date < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return date <= lengths[month - 1];
}

function positiveSeconds(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function primaryPages(record: ItemReading): number {
  let count = 0;
  for (const [index, seconds] of record.page ?? []) {
    if (
      Number.isInteger(index) &&
      index >= 0 &&
      Number.isFinite(seconds) &&
      seconds >= 5
    ) {
      count++;
    }
  }
  return count;
}

/**
 * Snapshot only: never mutate the live reading index or load item metadata.
 * Attachment totals and calendar totals are independent after legacy/max imports;
 * neither is repaired or added to the other here.
 */
export function aggregateReadingStats(
  entries: Iterable<[string, ItemReading]>,
  now = new Date(),
): ReadingStats {
  const today = isoDay(now);
  const byDay = new Map<string, number>();
  let totalSeconds = 0;
  let datedSeconds = 0;
  let undatedSeconds = 0;
  let inconsistentDays = false;
  let itemCount = 0;
  let pages = 0;
  let focusedItems = 0;

  for (const [, record] of entries) {
    const seconds = positiveSeconds(record.total);
    let itemDated = 0;
    for (const [day, raw] of record.days ?? []) {
      const value = positiveSeconds(raw);
      // An accepted key is already a valid calendar date in this snapshot.
      // Reuse that validation across items, but never skip value/future checks.
      if (!value || day > today || (!byDay.has(day) && !validDay(day)))
        continue;
      byDay.set(day, (byDay.get(day) ?? 0) + value);
      itemDated += value;
    }
    totalSeconds += seconds;
    datedSeconds += itemDated;
    undatedSeconds += Math.max(0, seconds - itemDated);
    inconsistentDays ||= itemDated > seconds;
    pages += primaryPages(record);
    if (seconds >= 300) focusedItems++;
    if (seconds > 0) itemCount++;
  }

  let longestStreak = 0;
  let longestFocusedStreak = 0;
  let run = 0;
  let focusedRun = 0;
  let nextDay = "";
  for (const day of [...byDay.keys()].sort()) {
    const seconds = byDay.get(day)!;
    run = day === nextDay ? run + 1 : 1;
    focusedRun = seconds >= 300 ? (day === nextDay ? focusedRun + 1 : 1) : 0;
    longestStreak = Math.max(longestStreak, run);
    longestFocusedStreak = Math.max(longestFocusedStreak, focusedRun);
    nextDay = isoDay(addDays(dateOf(day), 1));
  }
  let streak = 0;
  let current = byDay.has(today) ? dateOf(today) : addDays(dateOf(today), -1);
  while (byDay.has(isoDay(current))) {
    streak++;
    current = addDays(current, -1);
  }

  const achievement = (
    id: AchievementID,
    metric: Achievement["metric"],
    target: number,
    value: number,
  ): Achievement => ({
    id,
    metric,
    target,
    value,
    unlocked: value >= target,
    progress: Math.min(1, value / target),
  });
  const achievements = [
    achievement("first-reading", "seconds", 300, totalSeconds),
    achievement("time-1h", "seconds", 3600, totalSeconds),
    achievement("time-10h", "seconds", 36000, totalSeconds),
    achievement("time-50h", "seconds", 180000, totalSeconds),
    achievement("items-10", "items", 10, focusedItems),
    achievement("items-50", "items", 50, focusedItems),
    achievement("streak-3", "days", 3, longestFocusedStreak),
    achievement("streak-7", "days", 7, longestFocusedStreak),
    achievement("streak-30", "days", 30, longestFocusedStreak),
  ];

  return {
    byDay,
    totalSeconds,
    streak,
    longestStreak,
    itemCount,
    pages,
    today,
    datedSeconds,
    undatedSeconds,
    inconsistentDays,
    achievements,
  };
}

/** Inclusive trailing calendar days, compared with an adjacent equal window. */
export function readingPeriod(
  stats: DatedStats,
  range: StatsRange,
): PeriodStats {
  const end = dateOf(stats.today);
  const days: DayReading[] = [];
  const weekdays = Array<number>(7).fill(0);
  let totalSeconds = 0;
  let previousSeconds = 0;
  let activeDays = 0;
  for (let offset = 1 - range; offset <= 0; offset++) {
    const date = addDays(end, offset);
    const day = isoDay(date);
    const seconds = stats.byDay.get(day) ?? 0;
    days.push({ day, seconds });
    totalSeconds += seconds;
    if (seconds > 0) activeDays++;
    weekdays[mondayOffset(date)] += seconds;
    previousSeconds += stats.byDay.get(isoDay(addDays(date, -range))) ?? 0;
  }
  return {
    days,
    totalSeconds,
    previousSeconds,
    activeDays,
    averageSeconds: totalSeconds / range,
    weekdays,
  };
}

/**
 * What was read from the first of these days to the last, the longest first.
 * Time imported without a date belongs to no day, so it isn't here.
 */
export function readBetween(
  entries: Iterable<[string, ItemReading]>,
  from: string,
  to: string,
): TopReading[] {
  const read: TopReading[] = [];
  for (const [key, { days }] of entries) {
    let seconds = 0;
    for (const [day, value] of days ?? [])
      if (day >= from && day <= to && validDay(day))
        seconds += positiveSeconds(value);
    if (seconds > 0) read.push({ key, seconds });
  }
  return read.sort((a, b) => b.seconds - a.seconds || (a.key < b.key ? -1 : 1));
}

/** The year up to today, in whole weeks from Monday to Sunday. */
export function readingYear({ today, byDay }: DatedStats): ReadingYear {
  const end = dateOf(today);
  const days: DayReading[] = [];
  let activeDays = 0;
  let best: DayReading | null = null;
  for (let offset = -mondayOffset(end) - 52 * 7; offset <= 0; offset++) {
    const day = isoDay(addDays(end, offset));
    const seconds = byDay.get(day) ?? 0;
    days.push({ day, seconds });
    if (!seconds) continue;
    activeDays++;
    // Equal-duration days favour the most recent date.
    if (!best || seconds >= best.seconds) best = { day, seconds };
  }
  return { days, activeDays, best };
}

/**
 * Weeks of the year view that carry a month name. The first column usually
 * belongs to the tail of a month whose successor starts a week or two later;
 * two names cannot share that space, so the tail goes unnamed.
 */
export function calendarMonthWeeks(start: Date): Set<number> {
  const weeks = new Set<number>();
  let last = -1;
  for (let week = 0; week < 53; week++) {
    const month = addDays(start, week * 7).getMonth();
    if (month === last) continue;
    last = month;
    if (week || addDays(start, 14).getMonth() === month) weeks.add(week);
  }
  return weeks;
}

/**
 * Current goals use dated activity only. Changing them never changes historical
 * achievements, whose five-minute thresholds are fixed in the aggregate model.
 */
export function readingGoals(
  stats: DatedStats,
  dailyMinutes = 30,
  weeklyDays = 5,
): ReadingGoals {
  if (!DAILY_GOALS.includes(dailyMinutes)) dailyMinutes = 30;
  if (!WEEKLY_GOALS.includes(weeklyDays)) weeklyDays = 5;
  const today = dateOf(stats.today);
  let weekSeconds = 0;
  let goalDays = 0;
  for (let offset = -mondayOffset(today); offset <= 0; offset++) {
    const day = isoDay(addDays(today, offset));
    const seconds = positiveSeconds(stats.byDay.get(day) ?? 0);
    weekSeconds += seconds;
    if (seconds >= dailyMinutes * 60) goalDays++;
  }
  return {
    dailyMinutes,
    weeklyDays,
    todaySeconds: positiveSeconds(stats.byDay.get(stats.today) ?? 0),
    weekSeconds,
    goalDays,
  };
}

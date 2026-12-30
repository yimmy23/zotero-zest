import type { FluentMessageId } from "../../typings/i10n";
import { commandLines, paperCommands } from "../modules/paperMenu";
import { openNotesFor } from "../panes/notesForm";
import { durationText, exactDuration } from "../reading/duration";
import { exportReadingDataUI } from "../reading/exportImport";
import {
  aggregateReadingStats,
  calendarMonthWeeks,
  DAILY_GOALS,
  dateOf,
  isoDay,
  readBetween,
  readingGoals,
  readingPeriod,
  readingYear,
  WEEKLY_GOALS,
  type Achievement,
  type PeriodStats,
  type ReadingStats,
  type StatsRange,
} from "../reading/statistics";
import {
  keyOfItem,
  readingStore,
  splitKey,
  type ItemReading,
} from "../reading/store";
import { icon } from "../ui/icons";
import { openPopup, type MenuLines } from "../ui/popup";
import { tabStop } from "../ui/roving";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import { continuePaper, revealPaper } from "./actions";
import { listArrival } from "./arrival";
import { authorYear, barCell, statusCell } from "./cells";
import { keepFocus, pageElements, pageFrame } from "./dom";
import { pageKeys } from "./keys";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import { afterPress } from "../ui/press";
import { libraryReady, scopeName } from "./scope";
import { createTable } from "./table";
import { watchPapers } from "./watch";

/** Samples arrive every few seconds while reading; the page follows at leisure. */
const CATCH_UP = 60_000;
/** how many papers "read most" lists; a single day is listed whole */
const MOST = 12;
/** a date is written below every such day, counted back from today */
const DATE_EVERY: Record<StatsRange, number> = { 7: 1, 30: 7, 90: 14 };
/** Minutes a chart can end at: whole or half hours, and so is the middle. */
const TOPS = [10, 20, 30, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
const CHOSEN = "aria-pressed";

type Records = Array<[string, ItemReading]>;

interface Row {
  key: string;
  /** nothing once it has left the library */
  item?: Zotero.Item;
  seconds: number;
}

/**
 * 阅读统计 / Reading statistics: how much, when, and on what. The daily and
 * weekly goals look at everything that was read; all else at the scope.
 */
export function mountStats(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { el, action, choice } = pageElements(doc);
  const page = pageFrame(win, "stats", getString("stats-title"));
  const { notices } = page;
  let active = true;
  let disposed = false;
  let dirty = false;
  let later: number | undefined;
  let request: object | undefined;
  let records: Records | undefined;
  let all: ReadingStats;
  let stats: ReadingStats;
  let range: StatsRange = 30;
  /** the day whose papers are listed, instead of the whole period's */
  let day: string | undefined;

  /* ---- the bar ---- */

  const leave = () => context.show("reading");
  page.bar.prepend(
    action(getString("stats-back"), {
      name: "back",
      icon: "back",
      quiet: true,
      key: "Esc",
      run: leave,
    }),
  );
  const ranges = choice(
    getString("stats-range"),
    (["7", "30", "90"] as const).map((value) => ({
      value,
      text: getString("stats-days", { args: { count: Number(value) } }),
    })),
    () => String(range) as "7" | "30" | "90",
    (value) => {
      range = Number(value) as StatsRange;
      day = undefined;
      paint();
    },
  );
  const save = action(getString("stats-export"), {
    name: "export",
    icon: "download",
    run: () =>
      void openPopup(
        win,
        (["json", "csv"] as const).map((format) => ({
          label: getString(`stats-export-${format}`),
          run: () => exportReadingDataUI(format, win.top ?? win),
        })),
        { anchor: save },
      ),
  });
  save.setAttribute("aria-haspopup", "menu");
  page.end.append(ranges.node, save);

  /* ---- what the page consists of ---- */

  const strip = el("div", "zest-strip zest-stats-strip");
  const body = el("div", "zest-stats");
  const part = (name: string, title: FluentMessageId) => {
    const node = el("section", `zest-stats-part zest-stats-${name}`);
    const head = el("div", "zest-stats-head");
    const heading = el("h2", "", getString(title));
    const line = el("p", "zest-page-note");
    head.append(heading, line);
    node.append(head);
    body.append(node);
    return { node, head, heading, line };
  };
  const trend = part("trend", "stats-title");
  const week = part("week", "stats-week");
  const year = part("year", "stats-year");
  const most = part("most", "stats-most");
  const goals = part("milestones", "stats-milestones");
  const notes = el("p", "zest-page-note zest-stats-notes");
  body.append(notes);
  strip.hidden = body.hidden = true;
  page.main.append(strip, body);

  /** "今天 38 / 30 分": the number stands out, what it is measured by doesn't. */
  function figure(node: HTMLElement, text: string) {
    const [, before, number, after] = /^(\D*)([\d.,]+)(.*)$/.exec(text) ?? [
      "",
      text,
      "",
      "",
    ];
    node.append(before, el("b", "", number));
    node.append(/^\s*\//.test(after) ? el("small", "", after) : after);
    return node;
  }

  const track = (share: number) => {
    const line = el("i", "zest-track");
    line.style.setProperty("--zest-bar", `${Math.min(1, share) * 100}%`);
    return line;
  };

  /* ---- goals and totals ---- */

  function paintStrip() {
    const { dailyMinutes, weeklyDays, todaySeconds, weekSeconds, goalDays } =
      readingGoals(
        all,
        getPref("stats.dailyGoalMinutes"),
        getPref("stats.weeklyGoalDays"),
      );
    const daily = dailyMinutes * 60;
    const weekly = daily * weeklyDays;
    const goal = (
      id: "today" | "week" | "days",
      amount: string,
      share: number,
      tip: string,
    ) => {
      const node = el("button", "zest-goal");
      node.type = "button";
      node.dataset.focus = `goal-${id}`;
      node.title = tip;
      node.setAttribute("aria-haspopup", "menu");
      node.append(
        figure(el("span"), getString(`stats-goal-${id}`, { args: { amount } })),
        track(share),
      );
      node.addEventListener(
        "click",
        guard("stats goal", () => {
          openPopup(win, goalLines(dailyMinutes, weeklyDays), { anchor: node });
        }),
      );
      return node;
    };
    const total = (
      id: "total" | "papers" | "streak" | "pages",
      args: Record<string, string | number>,
      tip = "",
    ) => {
      const node = figure(el("span"), getString(`stats-${id}`, { args }));
      node.title = tip;
      return node;
    };
    const totals = el("div", "zest-stats-totals");
    totals.append(
      total(
        "total",
        { time: durationText(stats.totalSeconds) || none() },
        exactDuration(stats.totalSeconds),
      ),
      total("papers", { count: stats.itemCount }),
      total(
        "streak",
        { count: stats.streak },
        getString("stats-streak-tip", { args: { count: stats.longestStreak } }),
      ),
      total("pages", { count: stats.pages }, getString("stats-pages-tip")),
    );
    keepFocus(doc, () => {
      strip.textContent = "";
      strip.append(
        goal(
          "today",
          measured(todaySeconds, daily),
          todaySeconds / daily,
          getString("stats-goal-today-tip", {
            args: { time: exactDuration(todaySeconds), minutes: dailyMinutes },
          }),
        ),
        goal(
          "week",
          measured(weekSeconds, weekly),
          weekSeconds / weekly,
          getString("stats-goal-week-tip", {
            args: {
              time: exactDuration(weekSeconds),
              minutes: dailyMinutes,
              days: weeklyDays,
            },
          }),
        ),
        goal(
          "days",
          getString("stats-of-days", {
            args: { value: goalDays, target: weeklyDays },
          }),
          goalDays / weeklyDays,
          getString("stats-goal-days-tip", {
            args: { minutes: dailyMinutes },
          }),
        ),
        totals,
      );
    });
  }

  const goalLines = (minutes: number, days: number): MenuLines => [
    ...DAILY_GOALS.map((value) => ({
      label: getString("stats-goal-daily", { args: { value } }),
      type: "radio" as const,
      checked: value === minutes,
      run: () => {
        setPref("stats.dailyGoalMinutes", value);
        paintStrip();
      },
    })),
    "separator",
    ...WEEKLY_GOALS.map((value) => ({
      label: getString("stats-goal-weekly", { args: { value } }),
      type: "radio" as const,
      checked: value === days,
      run: () => {
        setPref("stats.weeklyGoalDays", value);
        paintStrip();
      },
    })),
  ];

  /* ---- marks of the charts ---- */

  /**
   * The sentence beside a heading gives way to the bar or day that is pointed
   * at, or walked to with the arrow keys.
   */
  function readout(plot: HTMLElement, line: HTMLElement) {
    let sentence = "";
    const tell = (event?: Event) => {
      const mark = (event?.target as Element | undefined)?.closest(
        "[data-mark]",
      );
      line.textContent = mark?.getAttribute("aria-label") ?? sentence;
    };
    plot.addEventListener("mouseover", tell);
    plot.addEventListener("focusin", tell);
    plot.addEventListener("mouseleave", () => tell());
    plot.addEventListener("focusout", () => tell());
    return (text: string) => {
      sentence = text;
      tell();
    };
  }

  /** What was read on a day is a click, or Enter, away. */
  function dayMark(className: string, date: string, seconds: number) {
    const mark = el("button", className);
    mark.type = "button";
    mark.dataset.mark = "";
    mark.dataset.day = date;
    mark.dataset.focus = `${className}-${date}`;
    mark.setAttribute("aria-label", said(dayName(date), seconds));
    if (date === stats.today) mark.setAttribute("aria-current", "date");
    if (seconds) mark.setAttribute(CHOSEN, String(date === day));
    return mark;
  }

  /** Arrow keys and clicks among days; `column` of them stand in one column. */
  function days(plot: HTMLElement, column = 1) {
    let marks: HTMLElement[] = [];
    plot.setAttribute("role", "group");
    plot.addEventListener(
      "click",
      guard("stats day", (event: Event) => {
        const mark = (event.target as Element).closest(
          `[${CHOSEN}]`,
        ) as HTMLElement | null;
        if (mark) showDay(mark.dataset.day);
      }),
    );
    plot.addEventListener("keydown", (e) => {
      const event = e as KeyboardEvent;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
        return;
      const at = marks.indexOf(event.target as HTMLElement);
      const step = {
        ArrowLeft: -column,
        ArrowRight: column,
        ArrowUp: column > 1 ? -1 : 0,
        ArrowDown: column > 1 ? 1 : 0,
      }[event.key];
      const to =
        event.key === "Home"
          ? marks[0]
          : event.key === "End"
            ? marks[marks.length - 1]
            : step && marks[at + step];
      if (at < 0 || !to) return;
      event.preventDefault();
      tabStop(marks, to);
      to.focus();
    });
    return (next: HTMLElement[]) => {
      marks = next;
      tabStop(
        marks,
        marks.find(({ dataset }) => dataset.day === day) ??
          marks[marks.length - 1],
      );
    };
  }

  function plotOf(line: HTMLElement, name: string) {
    const node = el("div", "zest-plot");
    const area = el("div", "zest-plot-area");
    const axis = el("div", "zest-plot-axis");
    axis.setAttribute("aria-hidden", "true");
    area.setAttribute("aria-label", name);
    node.append(area, axis);
    return {
      node,
      area,
      say: readout(area, line),
      set(marks: HTMLElement[], labels: Array<[at: number, text: string]>) {
        node.style.setProperty("--zest-count", String(marks.length));
        node.dataset.count = String(marks.length);
        area.textContent = axis.textContent = "";
        area.append(...marks);
        for (const [at, text] of labels) {
          const label = el("span", "", text);
          label.style.gridColumn = String(at + 1);
          axis.append(label);
        }
      },
    };
  }
  const setHeight = (mark: HTMLElement, seconds: number, top: number) => {
    mark.style.setProperty("--zest-bar", `${(seconds / top) * 100}%`);
    if (!seconds) mark.classList.add("zest-none");
  };

  /* ---- the period ---- */

  const trendPlot = plotOf(trend.line, getString("stats-trend"));
  const setTrend = days(trendPlot.area);
  trend.node.append(trendPlot.node);

  function paintTrend(period: PeriodStats) {
    trend.heading.textContent = getString("stats-period", { args: { range } });
    trendPlot.say(periodSentence(period));
    const most = Math.max(...period.days.map(({ seconds }) => seconds));
    const top = 60 * (TOPS.find((minutes) => minutes * 60 >= most) ?? 1440);
    const marks = period.days.map(({ day: date, seconds }) => {
      const mark = dayMark("zest-plot-bar", date, seconds);
      setHeight(mark, seconds, top);
      return mark;
    });
    const last = marks.length - 1;
    trendPlot.set(
      marks,
      marks.flatMap((_mark, at): Array<[number, string]> => {
        if ((last - at) % DATE_EVERY[range]) return [];
        const date = period.days[at].day.slice(5);
        return [[at, at === last ? getString("day-today") : date]];
      }),
    );
    for (const share of [1, 0.5]) {
      const rule = el("i", "zest-plot-rule");
      rule.style.setProperty("--zest-bar", `${share * 100}%`);
      rule.append(el("span", "", durationText(top * share)));
      trendPlot.area.prepend(rule);
    }
    setTrend(marks);
  }

  function periodSentence({
    totalSeconds,
    previousSeconds,
    averageSeconds,
  }: PeriodStats) {
    if (!totalSeconds) return getString("stats-period-none");
    const args = {
      range,
      total: durationText(totalSeconds),
      average: durationText(averageSeconds),
    };
    const ratio = previousSeconds ? totalSeconds / previousSeconds : 1;
    if (ratio >= 2)
      return getString("stats-period-times", {
        args: { ...args, times: Math.round(ratio * 10) / 10 },
      });
    const change = Math.round((ratio - 1) * 100);
    if (!change) return getString("stats-period-sum", { args });
    return getString(change > 0 ? "stats-period-more" : "stats-period-less", {
      args: { ...args, percent: Math.abs(change) },
    });
  }

  const weekPlot = plotOf(week.line, getString("stats-week"));
  weekPlot.area.setAttribute("role", "list");
  week.node.append(weekPlot.node);

  function paintWeek({ weekdays }: PeriodStats) {
    const most = Math.max(...weekdays);
    // 2024 began on a Monday
    const names = weekdays.map((_seconds, i) => weekday(`2024-01-0${i + 1}`));
    weekPlot.say(
      most
        ? getString("stats-week-most", {
            args: { day: names[weekdays.indexOf(most)] },
          })
        : "",
    );
    weekPlot.set(
      weekdays.map((seconds, i) => {
        const mark = el("div", "zest-plot-bar");
        mark.dataset.mark = "";
        mark.setAttribute("role", "listitem");
        mark.setAttribute("aria-label", said(names[i], seconds));
        setHeight(mark, seconds, most || 1);
        return mark;
      }),
      names.map((name, i) => [i, name]),
    );
  }

  /* ---- the year ---- */

  const calendar = el("div", "zest-cal");
  calendar.setAttribute("aria-label", getString("stats-year"));
  const legend = el("span", "zest-cal-legend");
  legend.setAttribute("aria-hidden", "true");
  legend.append(
    getString("stats-less"),
    ...[0, 1, 2, 3, 4].map((level) => {
      const swatch = el("i", "zest-cal-day");
      swatch.dataset.level = String(level);
      return swatch;
    }),
    getString("stats-more"),
  );
  year.head.append(legend);
  year.node.append(calendar);
  const setYear = days(calendar, 7);
  const sayYear = readout(calendar, year.line);

  function paintYear() {
    const { days: dates, activeDays, best } = readingYear(stats);
    sayYear(
      best
        ? getString("stats-year-days", {
            args: {
              count: activeDays,
              day: dayName(best.day),
              time: exactMinutes(best.seconds),
            },
          })
        : getString("stats-year-none"),
    );
    // One very long day would leave all others pale.
    const amounts = dates
      .flatMap(({ seconds }) => seconds || [])
      .sort((a, b) => a - b);
    const full = Math.max(600, amounts[Math.floor(amounts.length * 0.9)] ?? 0);
    const marks = dates.map(({ day: date, seconds }, i) => {
      const mark = dayMark("zest-cal-day", date, seconds);
      mark.dataset.level = String(Math.min(4, Math.ceil((seconds / full) * 4)));
      mark.style.gridArea = `${(i % 7) + 2} / ${Math.floor(i / 7) + 1}`;
      return mark;
    });
    const start = dateOf(dates[0].day);
    const months = [...calendarMonthWeeks(start)].map((at) => {
      const name = el("span", "zest-cal-month", month(dates[at * 7].day));
      name.style.gridColumn = String(at + 1);
      return name;
    });
    calendar.textContent = "";
    calendar.append(...months, ...marks);
    setYear(marks);
  }

  /* ---- which papers ---- */

  const failed = (name: string, text: FluentMessageId) =>
    notices.show(name, { kind: "error", text: getString(text), timeout: 8000 });
  const resume = async ({ item }: Row) => {
    if (item && !(await continuePaper(context, item)))
      failed("resume", "reading-no-file");
  };
  const reveal = async (item?: Zotero.Item) => {
    if (item && !(await revealPaper(context, item)))
      failed("reveal", "reading-not-shown");
  };
  const commands = paperCommands({
    notes: async (item) => {
      // the form is in the item pane, below the paper itself
      if (await revealPaper(context, item)) openNotesFor(context.host, item);
      else failed("reveal", "reading-not-shown");
    },
    reveal,
  });
  let longest = 1;
  const table = createTable<Row>(doc, {
    label: getString("stats-most"),
    key: ({ key }) => key,
    sort: { id: "time", descending: true },
    columns: [
      {
        id: "status",
        title: "",
        width: "1.9rem",
        cell: ({ item }, node) => {
          if (item)
            statusCell(node, item, readingStore.getForItem(item) ?? undefined);
        },
      },
      {
        id: "title",
        title: getString("workbench-col-title"),
        width: "minmax(9rem, 1fr)",
        cell: ({ item }, node) => {
          node.textContent = item
            ? String(item.getField("title") || getString("matrix-untitled"))
            : getString("stats-gone");
          node.title = node.textContent;
          if (!item) node.classList.add("zest-cell-quiet");
        },
      },
      {
        id: "author",
        title: getString("workbench-col-author"),
        width: "9rem",
        yields: 1,
        cell: ({ item }, node) => {
          node.classList.add("zest-cell-quiet");
          if (item) node.textContent = authorYear(item);
        },
      },
      {
        id: "share",
        title: "",
        width: "minmax(4rem, 9rem)",
        cell: ({ seconds }, node) => barCell(node, seconds / longest, ""),
      },
      {
        id: "time",
        title: getString("workbench-col-time"),
        width: "5.1rem",
        end: true,
        sort: ({ seconds }) => seconds,
        cell: ({ seconds }, node) => {
          node.classList.add("zest-cell-quiet");
          node.textContent = durationText(seconds);
          node.title = exactDuration(seconds);
        },
      },
    ],
    selected: (row, chosen) => {
      if (chosen && row?.item) context.paper.choose(row.item);
    },
    open: (row) => void resume(row),
    menu: ({ item }, { screenX, screenY }) => {
      if (item?.isRegularItem())
        openPopup(win, commandLines(commands, [item], win.top ?? win), {
          screenX,
          screenY,
        });
    },
  });
  const period = el("button", "zest-link");
  period.type = "button";
  period.addEventListener(
    "click",
    guard("stats period", () => showDay(undefined)),
  );
  most.head.append(period);
  most.node.append(table.node);

  function paintPapers({ days: dates }: PeriodStats) {
    const from = day ?? dates[0].day;
    const read = readBetween(records!, from, day ?? stats.today);
    most.heading.textContent = day ? dayName(day) : getString("stats-most");
    most.line.textContent = day
      ? getString("stats-day", {
          args: {
            count: read.length,
            time: exactMinutes(
              read.reduce((sum, { seconds }) => sum + seconds, 0),
            ),
          },
        })
      : read.length
        ? getString("stats-period", { args: { range } })
        : getString("stats-most-none");
    period.hidden = !day;
    period.textContent = getString("stats-see", { args: { range } });
    longest = read[0]?.seconds ?? 1;
    table.node.hidden = !read.length;
    table.set([
      {
        id: "most",
        rows: read
          .slice(0, day ? undefined : MOST)
          .map((entry) => ({ ...entry, item: itemOf(entry.key) })),
      },
    ]);
    follow();
  }

  function follow() {
    const known = context.paper.current();
    if (known) table.select(keyOfItem(known));
  }

  /** The papers of one day; the same day again, or none, is the period. */
  function showDay(next: string | undefined) {
    day = next === day ? undefined : next;
    for (const mark of body.querySelectorAll<HTMLElement>(`[${CHOSEN}]`))
      mark.setAttribute(CHOSEN, String(mark.dataset.day === day));
    paintPapers(readingPeriod(stats, range));
    if (day) most.node.scrollIntoView?.({ block: "nearest" });
  }

  /* ---- milestones ---- */

  const milestones = el("div");
  goals.node.append(milestones);

  function paintMilestones() {
    const name = ({ id }: Achievement) =>
      getString(`stats-achievement-${id}` as FluentMessageId);
    const rule = ({ metric, target }: Achievement) =>
      metric === "seconds"
        ? getString("stats-rule-time", { args: { time: durationText(target) } })
        : getString(
            metric === "items" ? "stats-rule-items" : "stats-rule-days",
            {
              args: { target },
            },
          );
    const reached = stats.achievements.filter(({ unlocked }) => unlocked);
    goals.line.textContent = getString("stats-milestones-count", {
      args: { count: reached.length, total: stats.achievements.length },
    });
    // one of each kind: the next that is still ahead
    const next = new Map<string, Achievement>();
    for (const each of stats.achievements)
      if (!each.unlocked && !next.has(each.metric)) next.set(each.metric, each);
    milestones.textContent = "";
    for (const each of next.values()) {
      const { metric, value, target, progress } = each;
      const row = el("div", "zest-milestone");
      row.title = rule(each);
      row.append(
        el("span", "", name(each)),
        el(
          "span",
          "zest-page-note",
          metric === "seconds"
            ? measured(value, target)
            : getString(
                metric === "items" ? "stats-of-papers" : "stats-of-days",
                {
                  args: { value, target },
                },
              ),
        ),
        track(progress),
      );
      milestones.append(row);
    }
    if (!reached.length) return;
    const done = el("ul", "zest-milestones-done");
    done.setAttribute("aria-label", goals.line.textContent!);
    for (const each of reached) {
      const node = el("li");
      node.append(icon(doc, "check", 12), name(each));
      node.title = rule(each);
      done.append(node);
    }
    milestones.append(done);
  }

  /* ---- all of it ---- */

  const paint = afterPress(body, () => {
    if (disposed || !records) return;
    page.note.textContent = scopeName(context.scope.current());
    const empty = !stats.totalSeconds && !stats.byDay.size;
    strip.hidden = body.hidden = empty;
    if (empty) return explain();
    page.say();
    const current = readingPeriod(stats, range);
    paintStrip();
    keepFocus(doc, () => {
      paintTrend(current);
      paintYear();
    });
    paintWeek(current);
    paintPapers(current);
    paintMilestones();
    const undated = stats.undatedSeconds;
    notes.hidden = undated < 60;
    notes.textContent = getString("stats-undated", {
      args: { time: durationText(undated) },
    });
    if (getPref("tracker.enable")) notices.hide("tracker");
    else
      notices.show("tracker", {
        kind: "info",
        text: getString("stats-tracker-off"),
        action: { label: getString("stats-tracker-start"), run: startTracker },
      });
  });

  const way = (text: FluentMessageId, run: () => void) =>
    action(getString(text), { name: text, focus: text, run });
  const startTracker = () => {
    setPref("tracker.enable", true);
    paint();
  };

  /** Why there is nothing to see, and what can be done about it. */
  function explain() {
    notices.hide("tracker");
    if (!getPref("tracker.enable"))
      return page.say(
        getString("stats-tracker-off"),
        getString("stats-tracker-off-how"),
        way("stats-tracker-start", startTracker),
      );
    const { kind, use } = context.scope.current();
    if (kind === "library" && !use)
      page.say(getString("stats-empty"), getString("stats-empty-how"));
    else
      page.say(
        getString("stats-empty-scope"),
        "",
        way("workbench-whole-library", context.wholeLibrary),
      );
  }

  /* ---- keeping up ---- */

  /** A library's records outlive its papers, so no paper is asked for there. */
  async function recordsInScope(): Promise<Records> {
    const { kind, libraryID, use } = context.scope.current();
    if (kind === "library" && !use) {
      await libraryReady(libraryID);
      return [...readingStore.entries()].filter(
        ([, record]) => record.libraryID === libraryID,
      );
    }
    const keys = new Set((await context.scope.items()).map(keyOfItem));
    return [...readingStore.entries()].filter(([key]) => keys.has(key));
  }

  const arrival = listArrival(win, page, context.scope, [strip, body]);

  async function load() {
    if (disposed) return;
    win.clearTimeout(later);
    later = undefined;
    if (!active) {
      dirty = true;
      return;
    }
    dirty = false;
    const mine = (request = {});
    const wanted = () => !disposed && request === mine;
    if (!readingStore.loaded) {
      strip.hidden = body.hidden = true;
      page.say("", getString("stats-not-ready"));
      return;
    }
    arrival.ask();
    try {
      const found = await recordsInScope();
      if (!wanted()) return;
      arrival.end();
      const now = new Date();
      records = found;
      all = aggregateReadingStats(readingStore.entries(), now);
      stats = aggregateReadingStats(found, now);
      paint();
    } catch (e) {
      ztoolkit.log("[workbench] reading statistics failed", e);
      if (!wanted()) return;
      arrival.end(false);
      strip.hidden = body.hidden = true;
      page.say(
        getString("workbench-load-failed"),
        "",
        way("workbench-retry", () => void load()),
      );
    }
  }

  const stopStore = readingStore.onChange(() => {
    if (!records) return void load();
    dirty = true;
    if (active) later ??= win.setTimeout(() => void load(), CATCH_UP);
  });
  const stopPapers = watchPapers("stats", () => void load());
  const key = pageKeys(doc, {
    Escape: () => (day ? showDay(undefined) : leave()),
  });
  page.root.tabIndex = -1;
  void load();
  return {
    notices,
    key,
    refresh: () => void load(),
    returned: () => {
      if (dirty || context.scope.live() || stats?.today !== isoDay(new Date()))
        void load();
      // the settings may have been open: goals, and whether reading is recorded
      else paint();
    },
    focus: () => page.root.focus(),
    chosen: follow,
    setActive(value) {
      if (active === value) return;
      active = value;
      if (!active) return;
      if (dirty || stats?.today !== isoDay(new Date())) void load();
      else paint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      arrival.end();
      win.clearTimeout(later);
      stopStore();
      stopPapers();
      page.dispose();
    },
  };

  /** "12-18 周四"; the year only when it isn't this one. */
  function dayName(date: string) {
    const near = date.startsWith(stats.today.slice(0, 5));
    return `${near ? date.slice(5) : date} ${weekday(date)}`;
  }
}

const none = () => getString("stats-zero-time");
const said = (name: string, seconds: number) =>
  `${name} · ${seconds ? exactMinutes(seconds) : getString("stats-nothing")}`;

/** "2 小时 6 分": seconds only where there is nothing larger. */
const exactMinutes = (seconds: number) =>
  exactDuration(seconds < 60 ? seconds : Math.round(seconds / 60) * 60);

/**
 * "38 / 30 分", "2.4 / 2.5 小时". Never rounded up: a goal that reads as
 * reached has been reached.
 */
function measured(seconds: number, target: number): string {
  if (target < 3600)
    return getString("stats-of-minutes", {
      args: { value: Math.floor(seconds / 60), target: target / 60 },
    });
  const digits = seconds < 36_000 ? 10 : 1;
  const value = Math.floor((seconds * digits) / 3600) / digits;
  const hours = target / 3600;
  return getString("stats-of-hours", {
    // 3.7 of 3.75 hours isn't there yet, 3.75 is
    args: {
      value: seconds < target ? value : Math.max(value, hours),
      target: hours,
    },
  });
}

function itemOf(key: string): Zotero.Item | undefined {
  try {
    return (
      (Zotero.Items.getByLibraryAndKey(...splitKey(key)) as
        Zotero.Item | false) || undefined
    );
  } catch {
    // its library is gone as well
    return undefined;
  }
}

const formats = new Map<string, Intl.DateTimeFormat>();
function format(date: string, options: Intl.DateTimeFormatOptions) {
  const name = JSON.stringify(options);
  let formatter = formats.get(name);
  if (!formatter)
    formats.set(
      name,
      (formatter = new Intl.DateTimeFormat(
        Services.locale?.appLocaleAsBCP47 || Zotero.locale,
        options,
      )),
    );
  return formatter.format(dateOf(date));
}
const weekday = (date: string) => format(date, { weekday: "short" });
const month = (date: string) => format(date, { month: "short" });

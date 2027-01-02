import { aiEnabled } from "../ai/service";
import { getSummary, requestSummary, watchSummaries } from "../annots/density";
import { getRating } from "../columns/rating";
import { setStatusForAll } from "../modules/bulk";
import { commandLines, paperCommands } from "../modules/paperMenu";
import { paperTitle } from "../panes/infoSection";
import { durationText } from "../reading/duration";
import { notesOf } from "../reading/notes";
import {
  finishedThisMonth,
  newestFirst,
  readingShelf,
  shelfEntry,
  type ShelfEntry,
} from "../reading/shelf";
import {
  aggregateReadingStats,
  isoDay,
  readingGoals,
  readingPeriod,
} from "../reading/statistics";
import { pagesSeen, readingStore } from "../reading/store";
import { pageHeat } from "../ui/marks";
import { openPopup } from "../ui/popup";
import { guard } from "../utils/guard";
import { hasReadableAttachment, itemIsEditable } from "../utils/items";
import { getString } from "../utils/locale";
import { onPref } from "../utils/prefs";
import { continuePaper, revealPaper } from "./actions";
import { listArrival } from "./arrival";
import { authorYear, dayText, starsCell, statusCell } from "./cells";
import { pageElements, pageFrame, stressed } from "./dom";
import { createInspector } from "./inspector";
import { pageKeys } from "./keys";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import { scopeName } from "./scope";
import { createTable } from "./table";
import { watchPapers } from "./watch";

const FILTERS = {
  marked: ({ item }: ShelfEntry) => !!getSummary(item.id)?.count,
  unkept: ({ item }: ShelfEntry) => {
    const { finding, value, use } = notesOf(item);
    return !finding && !value && !use;
  },
  rated: ({ item }: ShelfEntry) => getRating(item) >= 4,
} as const satisfies Record<string, (entry: ShelfEntry) => boolean>;
type Filter = keyof typeof FILTERS;

/** 在读 / Reading: what is on the desk, and the way back into each of it. */
export function mountReadingPage(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { el, action, separator, search, filter } = pageElements(doc);
  const page = pageFrame(win, "reading", getString("workbench-reading"));
  const { notices } = page;
  let active = true;
  let disposed = false;
  /** something changed while nobody was looking */
  let dirty = false;
  /** the day this was read on: goals and dates are told from it */
  let today = "";
  let entries: ShelfEntry[] | undefined;
  let request: object | undefined;
  let query = "";
  const filters = new Set<Filter>();

  /* ---- actions ---- */

  const selected = () => table.selected?.item;
  const failed = (name: string, text: string) => () =>
    notices.show(name, { kind: "error", text, timeout: 8000 });
  const resume = async (item = selected()) => {
    if (!item || (await continuePaper(context, item))) return;
    failed("resume", getString("reading-no-file"))();
  };
  const reveal = async (item = selected()) => {
    if (!item || (await revealPaper(context, item))) return;
    failed("reveal", getString("reading-not-shown"))();
  };
  const note = () => inspector.press("notes");
  const finish = async () => {
    const entry = table.selected;
    if (entry && canFinish(entry)) await setStatusForAll([entry.item], "Read");
  };
  const canFinish = ({ item, status }: ShelfEntry) =>
    status !== "Read" && item.isRegularItem() && itemIsEditable(item);

  const tools = {
    resume: action(getString("workbench-reading-continue"), {
      name: "resume",
      icon: "book",
      run: () => resume(),
      failed: failed("resume", getString("matrix-open-failed")),
    }),
    locate: action(getString("workbench-locate"), {
      name: "locate",
      icon: "ai",
      run: () => inspector.press("locate"),
    }),
    note: action(getString("workbench-note"), {
      name: "note",
      icon: "note",
      key: "N",
      run: note,
    }),
    finish: action(getString("workbench-finish"), {
      name: "finish",
      icon: "check",
      key: "D",
      run: finish,
      failed: failed(
        "status",
        getString("bulk-failed", { args: { count: 1 } }),
      ),
    }),
    reveal: action(getString("workbench-reveal"), {
      name: "reveal",
      icon: "reveal",
      quiet: true,
      key: "L",
      run: () => reveal(),
      failed: failed("reveal", getString("reading-not-shown")),
    }),
  };
  page.start.append(separator(), ...Object.values(tools));

  const find = search((next) => {
    query = next;
    paint();
  });
  const narrow = filter(
    () => [
      ...(Object.keys(FILTERS) as Filter[]).map((id) => ({
        label: getString(`reading-filter-${id}`),
        type: "checkbox" as const,
        checked: filters.has(id),
        run: () => {
          if (!filters.delete(id)) filters.add(id);
          paint();
        },
      })),
      "separator" as const,
      {
        label: getString("workbench-filter-clear"),
        disabled: !filters.size,
        run: clearFilters,
      },
    ],
    () => filters.size > 0,
  );
  page.end.append(
    action(getString("workbench-stats"), {
      name: "stats",
      icon: "chart",
      run: () => context.show("stats"),
    }),
    narrow.node,
    find.node,
  );

  function clearFilters() {
    filters.clear();
    find.clear();
    paint();
  }

  /* ---- contents ---- */

  const strip = el("div", "zest-strip");
  const commands = paperCommands({ notes: note, reveal });
  const table = createTable<ShelfEntry>(doc, {
    label: getString("workbench-reading"),
    key: ({ item }) => String(item.id),
    sort: { id: "at", descending: true },
    columns: [
      {
        id: "status",
        title: "",
        width: "1.9rem",
        cell: ({ item, record }, node) => statusCell(node, item, record),
      },
      {
        id: "title",
        title: getString("workbench-col-title"),
        width: "minmax(9rem, 1fr)",
        sort: ({ item }) => titleOf(item),
        cell: ({ item }, node) => {
          node.textContent = node.title = titleOf(item);
          const { title, original } = paperTitle(item);
          if (original) node.title = `${original}\n${title}`;
        },
      },
      {
        id: "author",
        title: getString("workbench-col-author"),
        width: "9rem",
        sort: ({ item }) => authorYear(item),
        cell: ({ item }, node) => {
          node.classList.add("zest-cell-quiet");
          node.textContent = authorYear(item);
        },
      },
      {
        id: "heat",
        title: getString("workbench-col-heat"),
        width: "6.6rem",
        yields: 1,
        cell: ({ record }, node) => {
          const heat = record && pageHeat(doc, record, "row");
          if (heat) node.append(heat);
        },
      },
      {
        id: "pages",
        title: getString("workbench-col-pages"),
        width: "4.4rem",
        end: true,
        yields: 2,
        sort: ({ record }) =>
          record?.pages ? pagesSeen(record, 1) / record.pages : -1,
        cell: ({ record }, node) => {
          if (!record) return;
          const seen = pagesSeen(record, 1);
          node.textContent = record.pages
            ? `${seen}/${record.pages}`
            : seen
              ? String(seen)
              : "";
        },
      },
      {
        id: "time",
        title: getString("workbench-col-time"),
        width: "5.1rem",
        end: true,
        yields: 2,
        sort: ({ record }) => record?.total ?? 0,
        cell: ({ record }, node) => {
          node.textContent = durationText(record?.total ?? 0);
        },
      },
      {
        id: "marks",
        title: getString("workbench-col-marks"),
        width: "3.4rem",
        end: true,
        yields: 1,
        sort: ({ item }) => getSummary(item.id)?.count ?? 0,
        cell: ({ item }, node) => {
          node.classList.add("zest-cell-quiet");
          node.textContent = String(getSummary(item.id)?.count || "");
        },
      },
      {
        id: "rating",
        title: getString("workbench-col-rating"),
        width: "5.9rem",
        yields: 1,
        sort: ({ item }) => getRating(item),
        cell: ({ item }, node) => starsCell(node, item),
      },
      {
        id: "at",
        title: getString("workbench-col-last"),
        width: "6.2rem",
        end: true,
        sort: ({ at }) => at,
        cell: ({ at }, node) => {
          node.classList.add("zest-cell-quiet");
          node.textContent = dayText(at);
          if (at > 0) node.title = isoDay(new Date(at * 1000));
        },
      },
    ],
    selected: (entry, chosen) => {
      if (chosen) context.paper.choose(entry?.item);
      inspector.show(entry?.item);
      update();
    },
    open: ({ item }) => void resume(item),
    menu: ({ item }, { screenX, screenY }) => {
      if (item.isRegularItem())
        openPopup(win, commandLines(commands, [item], win.top ?? win), {
          screenX,
          screenY,
        });
    },
  });
  const inspector = createInspector(win, context, { bare: true });
  strip.hidden = table.node.hidden = true;
  page.above(strip);
  page.main.append(table.node);
  page.root.append(inspector.node);

  const titleOf = (item: Zotero.Item) => String(item.getField("title") || "");

  /** What the buttons can do depends on the paper that is chosen. */
  function update() {
    const entry = table.selected;
    const item = entry?.item;
    const paper = item?.isRegularItem() ? item : undefined;
    const file = !!item && (item.isAttachment() || hasReadableAttachment(item));
    tools.resume.disabled = !file;
    tools.locate.hidden = !aiEnabled();
    tools.locate.disabled = !paper || !file;
    tools.note.disabled = !paper || !itemIsEditable(paper);
    tools.finish.disabled = !entry || !canFinish(entry);
    tools.reveal.disabled = !item;
    narrow.update();
  }

  const matches = (entry: ShelfEntry) => {
    for (const id of filters) if (!FILTERS[id](entry)) return false;
    if (!query) return true;
    const { item } = entry;
    const text = [
      ...Object.values(paperTitle(item)),
      item.getField("firstCreator"),
      item.getField("year"),
      notesOf(item).finding,
    ]
      .join(" ")
      .toLowerCase();
    return query.split(/\s+/).every((word) => text.includes(word));
  };

  function paint() {
    if (disposed || !entries) return;
    const shown = entries.filter(matches);
    const reading = shown.filter(({ status }) => status === "In Progress");
    const read = shown.filter(({ status }) => status === "Read");
    page.note.textContent = getString("workbench-about", {
      args: {
        scope: scopeName(context.scope.current()),
        count: reading.length,
      },
    });
    table.node.hidden = !shown.length;
    if (!entries.length) nothingYet();
    else if (!shown.length)
      page.say(
        getString("workbench-no-match"),
        "",
        way("workbench-filter-clear", clearFilters),
      );
    else page.say();
    table.set([
      { id: "reading", rows: reading },
      { id: "read", title: getString("reading-finished"), rows: read },
    ]);
    follow();
    context.arrived();
    for (const { item } of shown)
      if (item.isRegularItem()) requestSummary(item);
  }

  /** Go to the paper that was chosen elsewhere, should it be in the list. */
  function follow() {
    const known = context.paper.current();
    if (known) table.select(String(known.id));
    update();
  }

  /** the one thing to do about an empty list */
  const way = (
    text: "workbench-filter-clear" | "workbench-whole-library",
    run: () => void,
  ) => action(getString(text), { name: text, focus: text, run });

  function nothingYet() {
    const { kind, use } = context.scope.current();
    if (kind === "library" && !use)
      page.say(
        getString("workbench-reading-empty"),
        getString("workbench-reading-empty-how"),
      );
    else
      page.say(
        getString("reading-none-here"),
        "",
        way("workbench-whole-library", context.wholeLibrary),
      );
  }

  /* ---- numbers above the list ---- */

  const month = el("span");

  function paintStrip() {
    const stats = aggregateReadingStats(readingStore.entries());
    const { todaySeconds, weekSeconds } = readingGoals(stats);
    const goal = (
      text: "reading-strip-today" | "reading-strip-week",
      seconds: number,
    ) => {
      const time = durationText(seconds) || getString("stats-zero-time");
      return stressed(el("span"), getString(text, { args: { time } }), time);
    };
    strip.textContent = "";
    strip.append(
      goal("reading-strip-today", todaySeconds),
      goal("reading-strip-week", weekSeconds),
      month,
    );
    const { days } = readingPeriod(stats, 30);
    const most = Math.max(...days.map(({ seconds }) => seconds));
    if (most > 0) strip.append(dayBars(days, most));
    void countFinished();
  }

  async function countFinished() {
    try {
      const count = await finishedThisMonth();
      if (disposed) return;
      month.textContent = "";
      stressed(
        month,
        getString("reading-strip-month", { args: { count } }),
        String(count),
      );
    } catch (e) {
      ztoolkit.log("[workbench] finished papers unavailable", e);
    }
  }

  /** The last thirty days; a click opens the statistics. */
  function dayBars(
    days: Array<{ day: string; seconds: number }>,
    most: number,
  ) {
    const bars = el("button", "zest-strip-days");
    bars.type = "button";
    bars.setAttribute("aria-label", getString("reading-strip-days"));
    for (const { day, seconds } of days) {
      const bar = el("i");
      if (seconds)
        bar.style.setProperty(
          "--zest-bar",
          `${Math.max(8, Math.round((seconds / most) * 100))}%`,
        );
      else bar.className = "zest-none";
      bar.title = `${day} · ${durationText(seconds) || getString("stats-nothing")}`;
      bars.append(bar);
    }
    bars.addEventListener(
      "click",
      guard("workbench stats", () => context.show("stats")),
    );
    return bars;
  }

  /* ---- keeping up ---- */

  const arrival = listArrival(win, page, context.scope, [table.node]);
  const stale = () => dirty || today !== isoDay(new Date());

  async function load() {
    if (disposed) return;
    if (!active) {
      dirty = true;
      return;
    }
    dirty = false;
    today = isoDay(new Date());
    const asked = (request = {});
    const wanted = () => !disposed && request === asked;
    if (!readingStore.loaded) {
      strip.hidden = table.node.hidden = true;
      page.say("", getString("stats-not-ready"));
      return;
    }
    strip.hidden = false;
    paintStrip();
    arrival.ask();
    try {
      const shelf = await readingShelf(await context.scope.items(), wanted);
      if (!wanted() || !shelf) return;
      arrival.end();
      entries = shelf;
      paint();
    } catch (e) {
      ztoolkit.log("[workbench] reading list failed", e);
      if (!wanted()) return;
      arrival.end(false);
      table.node.hidden = true;
      page.say(
        getString("workbench-load-failed"),
        "",
        action(getString("workbench-retry"), { name: "retry", run: load }),
      );
    }
  }

  /** Look again at the papers that changed, not at the whole library. */
  const stopPapers = watchPapers("reading", (ids) => {
    if (!active) dirty = true;
    if (!active || !entries) return;
    const inScope = context.scope.includes();
    let touched = false;
    entries = entries.filter(({ item }) => {
      if (!ids.has(item.id)) return true;
      touched = true;
      return false;
    });
    for (const id of ids) {
      const item = Zotero.Items.get(id) as Zotero.Item | false;
      const entry = item && inScope(item) && shelfEntry(item);
      if (!entry) continue;
      touched = true;
      entries.push(entry);
    }
    // a paper that isn't in this list may still count above it
    if (!touched) return void (dirty = true);
    entries.sort(newestFirst);
    paint();
    void countFinished();
  });
  const stopStore = readingStore.onChange(() => {
    // Samples arrive every few seconds while reading: repaint on return only.
    if (!entries && readingStore.loaded) void load();
    else dirty = true;
  });
  const stopSummaries = watchSummaries((ids) => {
    if (!entries?.some(({ item }) => ids.includes(item.id))) return;
    if (active) paint();
    else dirty = true;
  });
  const key = pageKeys(doc, {
    n: () => !tools.note.disabled && note(),
    d: () => !tools.finish.disabled && void finish(),
    l: () => !tools.reveal.disabled && void reveal(),
    "/": find.focus,
    Escape: () => {
      if (find.clear()) return;
      if (filters.size) clearFilters();
      else context.close();
    },
  });
  const stopPref = onPref("ai.enable", guard("reading ai", update));
  update();
  void load();
  return {
    notices,
    key,
    refresh: () => void load(),
    returned: () => {
      if (stale() || context.scope.live()) void load();
    },
    focus: () => table.focus(),
    chosen: follow,
    setActive(value) {
      if (active === value) return;
      active = value;
      if (!active) return;
      if (stale() || !entries) void load();
      else follow();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      arrival.end();
      stopPapers();
      stopStore();
      stopSummaries();
      stopPref();
      inspector.dispose();
      page.dispose();
    },
  };
}

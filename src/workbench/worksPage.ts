import type { FluentMessageId } from "../../typings/i10n";
import { describeRank } from "../columns/pubTags";
import { commandLines, paperCommands } from "../modules/paperMenu";
import { linksFor } from "../panes/infoLinks";
import { paperTitle } from "../panes/infoSection";
import { displayValuesForUI, journalForCitation } from "../rank";
import { rankFieldsForDisplay } from "../rank/display";
import { displayFields } from "../rank/rank";
import { effectiveStatus } from "../reading/status";
import { readingStore } from "../reading/store";
import { icon } from "../ui/icons";
import { badge, statusDot } from "../ui/marks";
import type { Notice } from "../ui/notices";
import { openPopup } from "../ui/popup";
import { undoAction } from "../ui/undo";
import { guard } from "../utils/guard";
import { hasReadableAttachment } from "../utils/items";
import { getString } from "../utils/locale";
import {
  addByDOI,
  doiIndex,
  findFoundationalWorks,
  keepFoundationalWorks,
  savedFoundationalWorks,
  MAX_PAPERS,
  type FoundationalOutcome,
  type FoundationalResult,
  type FoundationalWork,
} from "../works/foundational";
import { continuePaper, revealPaper } from "./actions";
import { listArrival } from "./arrival";
import { authorYear, barCell, dayText, familyName, statusCell } from "./cells";
import { pageElements, pageFrame } from "./dom";
import { createInspector } from "./inspector";
import { pageKeys } from "./keys";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import { scopeName } from "./scope";
import { armed, createTable } from "./table";
import { watchPapers } from "./watch";

const FAILURES = {
  "no-identifier": "works-no-identifier",
  throttled: "works-throttled",
  unreachable: "works-unreachable",
  error: "works-failed",
  cancelled: "works-failed",
} as const satisfies Record<
  Exclude<FoundationalOutcome["kind"], "ok">,
  FluentMessageId
>;

const RECENT_YEARS = 10;
const FILTERS = {
  review: ({ work: { type } }: Row) =>
    type === "review" || type === "guideline",
  recent: ({ work: { year } }: Row) =>
    !!year && year > new Date().getFullYear() - RECENT_YEARS,
} as const satisfies Record<string, (row: Row) => boolean>;
type Filter = keyof typeof FILTERS;

interface Row {
  work: FoundationalWork;
  /** the library's own copy */
  item?: Zotero.Item;
}

/** What a list of papers was found to rest on. */
interface Answer {
  value: FoundationalResult;
  /** how many papers were asked about before it was stopped */
  reached?: number;
}

/**
 * 奠基文献 / Foundational Works: what the papers in the scope rest on. Nothing
 * is asked of OpenAlex until the reader says so; the last whole answer for a
 * collection or a library is kept.
 */
export function mountWorksPage(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { el, action, separator, search, filter } = pageElements(doc);
  const page = pageFrame(win, "works", getString("works-title"));
  const { notices } = page;
  let active = true;
  let disposed = false;
  let dirty = false;
  /** the reading of the list, and the look for its works in the library */
  let request: object | undefined;
  let matching: object | undefined;
  /** the papers in the scope, and the name their answer goes by */
  let papers: Zotero.Item[] | undefined;
  let place = { key: "", lasting: false };
  let answer: Answer | undefined;
  const answers = new Map<string, Answer>();
  /** the lookup under way; cleared to stop it */
  let run: object | undefined;
  /** lower-case DOI → item, in the scope's library */
  let owned = new Map<string, number>();
  const adding = new Set<string>();
  let shown: Row[] = [];
  /** the paper chosen on another page that this one has already gone to */
  let followed: number | undefined;
  let query = "";
  const filters = new Set<Filter>();

  /* ---- actions ---- */

  const failed = (name: string, text: FluentMessageId) => () =>
    notices.show(name, { kind: "error", text: getString(text), timeout: 8000 });
  const webOf = ({ doi, id }: FoundationalWork) =>
    doi ? `https://doi.org/${encodeURI(doi)}` : `https://openalex.org/${id}`;
  const web = (work = table.selected?.work) => {
    if (work) Zotero.launchURL(webOf(work));
  };
  const resume = async (item = table.selected?.item) => {
    if (item && !(await continuePaper(context, item)))
      failed("resume", "reading-no-file")();
  };
  const reveal = async (item = table.selected?.item) => {
    if (item && !(await revealPaper(context, item)))
      failed("reveal", "reading-not-shown")();
  };
  const copy = (work = table.selected?.work) => {
    if (!work) return;
    const { author, others, title, venue, year } = work;
    Zotero.Utilities.Internal.copyTextToClipboard(
      [
        others ? `${author} et al.` : author,
        title,
        [venue, year].filter(Boolean).join(", "),
        webOf(work),
      ]
        .filter(Boolean)
        .map((part) => part.replace(/\.$/, ""))
        .join(". "),
    );
    notices.show("copy", {
      kind: "done",
      text: getString("works-copied"),
      timeout: 3000,
    });
  };
  const add = async (work = table.selected?.work) => {
    if (!work?.doi || adding.has(work.id) || itemFor(work)) return;
    const { libraryID } = context.scope.current();
    const collection = context.scope.collection();
    adding.add(work.id);
    paint();
    notices.show("add", { kind: "busy", text: getString("works-adding") });
    let added: Zotero.Item | undefined;
    try {
      added = await addByDOI(work.doi, libraryID, collection?.id);
    } catch (e) {
      ztoolkit.log("[workbench] adding a work failed", e);
    }
    adding.delete(work.id);
    if (disposed) return;
    const id = added?.id;
    if (id === undefined)
      notices.show("add", {
        kind: "error",
        text: getString("works-add-failed"),
        action: { label: getString("works-open"), run: () => web(work) },
      });
    else {
      owned.set(work.doi.toLowerCase(), id);
      notices.show("add", {
        kind: "done",
        text: getString("works-added", { args: { title: work.title } }),
        strong: work.title,
        timeout: 12_000,
        action: undoAction("add", {
          async undo() {
            await Zotero.Items.trashTx([id]);
            paint();
          },
        }),
      });
    }
    paint();
  };

  const tools = {
    add: action(getString("works-add"), {
      name: "add",
      icon: "plus",
      run: () => add(),
    }),
    resume: action(getString("workbench-reading-continue"), {
      name: "resume",
      icon: "book",
      run: () => resume(),
      failed: failed("resume", "matrix-open-failed"),
    }),
    web: action(getString("works-open"), {
      name: "web",
      icon: "open",
      run: () => web(),
    }),
    reveal: action(getString("workbench-reveal"), {
      name: "reveal",
      icon: "reveal",
      quiet: true,
      key: "L",
      run: () => reveal(),
      failed: failed("reveal", "reading-not-shown"),
    }),
    copy: action(getString("works-copy"), {
      name: "copy",
      icon: "copy",
      quiet: true,
      run: () => copy(),
    }),
  };
  page.start.append(separator(), ...Object.values(tools));

  const coverage = el("span", "zest-page-note");
  const refresh = action(getString("works-update"), {
    name: "update",
    icon: "refresh",
    quiet: true,
    run: () => void lookup(),
  });
  refresh.title = `${getString("works-update")}\n${getString("works-source-tip")}`;
  const find = search((next) => {
    query = next;
    paint();
  });
  const narrow = filter(
    () => [
      ...(Object.keys(FILTERS) as Filter[]).map((id) => ({
        label: getString(`works-filter-${id}`),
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
  page.end.append(coverage, refresh, narrow.node, find.node);

  function clearFilters() {
    filters.clear();
    find.clear();
    paint();
  }

  /* ---- contents ---- */

  /** the most citations a work had lately, for the bars */
  let most = 1;
  const commands = paperCommands({
    notes: () => inspector.press("notes"),
    reveal,
  });
  const table = createTable<Row>(doc, {
    label: getString("works-title"),
    key: ({ work }) => work.id,
    sort: { id: "count", descending: true },
    columns: [
      {
        id: "count",
        title: getString("works-col-count"),
        tip: getString("works-col-count-tip"),
        width: "5.3rem",
        largest: true,
        sort: ({ work }) => work.count,
        cell: ({ work }, node) => {
          const all = el("span", "", ` / ${answer!.value.covered}`);
          node.classList.add("zest-cell-count");
          node.append(el("b", "", String(work.count)), all);
        },
      },
      {
        id: "title",
        title: getString("workbench-col-title"),
        width: "minmax(9rem, 1fr)",
        sort: ({ work }) => work.title,
        cell: ({ work }, node) => {
          node.textContent = node.title = work.title;
        },
      },
      {
        id: "author",
        title: getString("workbench-col-author"),
        width: "9rem",
        sort: ({ work }) => shortName(work),
        cell: ({ work }, node) => {
          node.classList.add("zest-cell-quiet");
          node.textContent = shortName(work);
        },
      },
      {
        id: "recent",
        title: getString("works-col-recent"),
        tip: getString("works-col-recent-tip"),
        width: "10.6rem",
        largest: true,
        yields: 1,
        sort: ({ work }) => work.recent,
        cell: ({ work }, node) =>
          barCell(node, work.recent / most, work.recent.toLocaleString()),
      },
      {
        id: "all",
        title: getString("works-col-all"),
        width: "5.2rem",
        end: true,
        yields: 2,
        sort: ({ work }) => work.citedBy,
        cell: ({ work }, node) => {
          node.classList.add("zest-cell-quiet");
          node.textContent = work.citedBy.toLocaleString();
        },
      },
      {
        id: "state",
        title: "",
        width: "6.2rem",
        end: true,
        cell: ({ work, item }, node) => {
          if (item) statusCell(node, item, readingStore.getForItem(item), true);
          else if (work.doi) node.append(plus(work));
        },
      },
    ],
    selected: (row, chosen) => {
      if (chosen && row?.item) {
        context.paper.choose(row.item);
        followed = row.item.id;
      }
      inspector.show(row?.item, row && (() => about(row)));
      update();
    },
    open: ({ work, item }) => (item ? void resume(item) : web(work)),
    menu: ({ work, item }, { screenX, screenY }) =>
      void openPopup(
        win,
        item
          ? commandLines(commands, [item], win.top ?? win)
          : [
              {
                label: getString("works-add"),
                disabled: !work.doi || adding.has(work.id),
                run: () => add(work),
              },
              { label: getString("works-open"), run: () => web(work) },
              { label: getString("works-copy"), run: () => copy(work) },
            ],
        { screenX, screenY },
      ),
  });
  const inspector = createInspector(win, context);
  page.main.append(table.node);
  page.root.append(inspector.node);

  const shortName = ({ author, year }: FoundationalWork) =>
    [familyName(author), year].filter(Boolean).join(" ");

  /** adds the paper of a row that is already selected */
  function plus(work: FoundationalWork) {
    const button = el("button", "zest-cell-add");
    button.type = "button";
    button.tabIndex = -1;
    button.disabled = adding.has(work.id);
    button.title = getString("works-add");
    button.setAttribute("aria-label", button.title);
    button.append(icon(doc, "plus", 14));
    button.addEventListener(
      "click",
      guard("workbench add", (event: Event) => {
        if (armed(event)) return add(work);
      }),
    );
    return button;
  }

  const itemFor = ({ doi }: { doi: string }): Zotero.Item | undefined => {
    const id = doi && owned.get(doi.toLowerCase());
    const item = id && (Zotero.Items.get(id) as Zotero.Item | false);
    return item && !item.deleted ? item : undefined;
  };

  /**
   * How much it is cited, by which of the reader's papers. A work that isn't in
   * the library also needs a title, and has nowhere else to show its ranks.
   */
  function about({ work, item }: Row): HTMLElement {
    const block = el("div");
    if (!item) block.append(heading(work));
    const figures = el("div", "zest-info-figures");
    figures.append(
      figure(work.citedBy.toLocaleString(), getString("info-figure-cited")),
    );
    if (work.top)
      figures.append(
        figure(
          getString("info-figure-top-value", { args: { percent: work.top } }),
          getString("works-figure-top"),
        ),
      );
    block.append(figures, citing(work));
    if (!item) {
      const links = el("div", "zest-block zest-info-links");
      for (const { label, url } of linksFor(work)) {
        const link = el("button", "zest-link", label);
        link.type = "button";
        link.title = url;
        link.addEventListener("click", () => Zotero.launchURL(url));
        links.append(link);
      }
      block.append(links);
    }
    return block;
  }

  function heading(work: FoundationalWork) {
    const { title, author, others, year, venue, issn, type } = work;
    const lead = el("div", "zest-inspector-lead");
    const source = [
      others ? getString("works-authors", { args: { author } }) : author,
      year,
      venue,
      type === "review" || type === "guideline"
        ? getString(`works-type-${type}`)
        : "",
    ];
    lead.append(
      el("h2", "zest-info-title", title),
      el("p", "zest-page-note", source.filter(Boolean).join(" · ")),
    );
    const record = journalForCitation(venue, issn);
    const fields = rankFieldsForDisplay(displayFields(), record);
    const ranks = displayValuesForUI(record, fields).slice(0, 3);
    if (!ranks.length) return lead;
    const line = el("div", "zest-info-ranks");
    for (const value of ranks) {
      const { text, hue, title: tip } = describeRank(value);
      line.append(badge(doc, text, hue, tip));
    }
    lead.append(line);
    return lead;
  }

  function figure(value: string, label: string) {
    const node = el("span", "zest-info-figure");
    node.append(el("b", "", value), el("span", "", label));
    return node;
  }

  function citing({ by, count }: FoundationalWork) {
    const block = el("section", "zest-block");
    block.append(
      el("h2", "", getString("works-cited-by", { args: { count } })),
    );
    const known = by
      .map((at) => itemFor({ doi: answer?.value.citing[at] ?? "" }))
      .filter((item) => !!item)
      .sort((a, b) => yearNumber(b) - yearNumber(a));
    for (const item of known) {
      const line = el("button", "zest-paper-line");
      line.type = "button";
      line.dataset.focus = `citing-${item.id}`;
      const text = `${authorYear(item)} · ${paperTitle(item).title}`;
      line.title = `${text}\n${getString("workbench-reveal")}`;
      const { status } = effectiveStatus(item);
      line.append(
        statusDot(doc, status, readingStore.getForItem(item)),
        el("span", "", text),
        icon(doc, "chevron", 12),
      );
      line.addEventListener(
        "click",
        guard("workbench citing paper", () => reveal(item)),
      );
      block.append(line);
    }
    return block;
  }
  const yearNumber = (item: Zotero.Item) => Number(item.getField("year")) || 0;

  /** What the buttons can do depends on the work that is chosen. */
  function update() {
    const row = table.selected;
    const item = row?.item;
    tools.add.hidden = !!item;
    tools.add.disabled = !row?.work.doi || adding.has(row.work.id);
    tools.resume.hidden = tools.reveal.hidden = !item;
    tools.resume.disabled = !item || !hasReadableAttachment(item);
    tools.web.disabled = tools.copy.disabled = !row;
    refresh.hidden = !answer;
    refresh.disabled = !!run || !papers?.length;
    narrow.update();
  }

  const matches = (row: Row) => {
    for (const id of filters) if (!FILTERS[id](row)) return false;
    const { title, author, venue, year } = row.work;
    const text = `${title} ${author} ${venue} ${year ?? ""}`.toLowerCase();
    return query.split(/\s+/).every((word) => text.includes(word));
  };

  function paint() {
    if (disposed || !papers) return;
    const works = answer?.value.works ?? [];
    const rows = (shown = works
      .map((work): Row => ({ work, item: itemFor(work) }))
      .filter(matches));
    most = Math.max(1, ...works.map(({ recent }) => recent));
    page.note.textContent = getString(
      answer ? "works-about" : "workbench-about",
      {
        args: {
          scope: scopeName(context.scope.current()),
          count: papers.length,
        },
      },
    );
    coverage.textContent = !answer
      ? ""
      : answer.reached === undefined
        ? getString("works-coverage", {
            args: {
              covered: answer.value.covered,
              date: dayText(answer.value.at / 1000),
            },
          })
        : getString("works-coverage-part", {
            args: { done: answer.reached, total: papers.length },
          });
    table.node.hidden = !rows.length;
    explain(works.length > 0, rows.length > 0);
    table.set([
      {
        id: "missing",
        title: getString("works-missing"),
        rows: rows.filter(({ item }) => !item),
      },
      {
        id: "held",
        title: getString("works-held"),
        rows: rows.filter(({ item }) => item),
      },
    ]);
    follow();
    update();
    context.arrived();
  }

  /** Go to the paper that was chosen elsewhere, should it be one of these. */
  function follow() {
    const known = context.paper.current()?.id;
    if (known === followed) return;
    followed = known;
    const row = shown.find(({ item }) => item?.id === known);
    if (row) table.select(row.work.id);
  }

  /** Why the list is empty, and what can be done about it. */
  function explain(found: boolean, shown: boolean) {
    const { kind, use } = context.scope.current();
    const wider =
      kind === "library" && !use
        ? undefined
        : way("workbench-whole-library", context.wholeLibrary);
    if (shown || (!answer && run)) page.say();
    else if (!papers!.length) page.say(getString("works-no-papers"), "", wider);
    else if (!answer)
      page.say(
        getString("works-intro", {
          args: { count: Math.min(papers!.length, MAX_PAPERS) },
        }),
        getString("works-intro-how"),
        way("works-find", () => void lookup(), true),
      );
    else if (!found)
      page.say(
        getString("works-none"),
        wider && getString("works-none-how"),
        wider,
      );
    else
      page.say(
        getString("workbench-no-match"),
        "",
        way("workbench-filter-clear", clearFilters),
      );
  }
  const way = (text: FluentMessageId, go: () => void, primary = false) =>
    action(getString(text), { name: text, focus: text, primary, run: go });

  /* ---- looking up ---- */

  async function lookup() {
    if (disposed || run || !papers?.length) return;
    const asked = papers;
    const { key, lasting } = place;
    // An earlier answer stays until there is a whole new one.
    const before = answer;
    const mine = (run = {});
    const wanted = () => !disposed && run === mine;
    let reached = 0;
    const total = Math.min(asked.length, MAX_PAPERS);
    const say = (notice: Notice) => notices.show("lookup", notice);
    const count = () =>
      say({
        kind: "busy",
        text: getString("works-progress", { args: { done: reached, total } }),
        progress: reached / total,
        action: { label: getString("batch-stop"), run: stop },
      });
    count();
    paint();
    let outcome: FoundationalOutcome;
    try {
      outcome = await findFoundationalWorks(asked, {
        // one that was stopped goes on with what is known already
        fresh: before !== undefined && before.reached === undefined,
        shouldContinue: wanted,
        onProgress: (done, known) => {
          if (!wanted()) return;
          // those without a DOI take no time
          reached = total - known + done;
          count();
        },
        onPartial: before
          ? undefined
          : (value) => {
              if (wanted()) void take(key, { value, reached });
            },
      });
    } catch (e) {
      ztoolkit.log("[workbench] works lookup failed", e);
      outcome = { kind: "error" };
    }
    if (!wanted()) return;
    run = undefined;
    notices.hide("lookup");
    if (outcome.kind !== "ok") {
      say({
        kind: "error",
        text: getString(FAILURES[outcome.kind]),
        action:
          outcome.kind === "no-identifier"
            ? undefined
            : {
                label: getString("workbench-retry"),
                run: () => {
                  notices.hide("lookup");
                  void lookup();
                },
              },
      });
      paint();
      return;
    }
    if (lasting) keepFoundationalWorks(key, outcome.value);
    if (asked.length > MAX_PAPERS)
      say({
        kind: "info",
        text: getString("works-truncated", { args: { max: MAX_PAPERS } }),
        timeout: 10_000,
      });
    await take(key, { value: outcome.value });
  }

  /** What has been found so far stays on the screen, and only there. */
  function stop() {
    run = undefined;
    notices.hide("lookup");
    paint();
  }

  async function take(key: string, next: Answer) {
    answers.set(key, next);
    if (place.key !== key) return;
    answer = next;
    await recognise();
  }

  /** Which of these works, and of the papers citing them, are in the library. */
  async function recognise() {
    const mine = (matching = {});
    if (answer?.value.works.length) {
      try {
        const index = await doiIndex(context.scope.current().libraryID);
        if (disposed || matching !== mine) return;
        owned = index;
      } catch (e) {
        ztoolkit.log("[workbench] library DOIs unavailable", e);
      }
    }
    paint();
  }

  /* ---- keeping up ---- */

  /**
   * A collection and a library are known by their name, whatever is in them
   * by now; any other list by what is in it.
   */
  function placeOf(items: Zotero.Item[]) {
    const { kind, libraryID, use } = context.scope.current();
    const collection = context.scope.collection();
    if (!use && kind === "library")
      return { key: String(libraryID), lasting: true };
    // a search or a tag can hide part of the collection that is open
    const whole = () =>
      items.length >=
      collection!
        .getChildItems()
        .filter((item) => item.isRegularItem() && !item.deleted).length;
    if (!use && collection && (kind === "collection" || whole()))
      return { key: `${libraryID}/${collection.key}`, lasting: true };
    return { key: items.map(({ id }) => id).join(), lasting: false };
  }

  const arrival = listArrival(win, page, context.scope, [table.node]);

  /** `quiet`: only if the list has become another one */
  async function load(quiet = false) {
    if (disposed) return;
    if (!active) {
      dirty = true;
      return;
    }
    dirty = false;
    const mine = (request = {});
    arrival.ask();
    try {
      const items = (await context.scope.items()).filter((item) =>
        item.isRegularItem(),
      );
      if (disposed || request !== mine) return;
      const next = placeOf(items);
      if (quiet && papers?.length === items.length && next.key === place.key)
        return arrival.end();
      papers = items;
      if (next.key !== place.key) {
        // a lookup is for the papers it was started with
        if (run) stop();
        place = next;
        const saved = next.lasting && savedFoundationalWorks(next.key);
        answer =
          answers.get(next.key) ?? (saved ? { value: saved } : undefined);
      }
      await recognise();
      if (!disposed && request === mine) arrival.end();
    } catch (e) {
      ztoolkit.log("[workbench] works list failed", e);
      if (disposed || request !== mine) return;
      arrival.end(false);
      table.node.hidden = true;
      page.say(
        getString("workbench-load-failed"),
        "",
        way("workbench-retry", () => void load()),
      );
    }
  }

  const stopWatching = watchPapers("works", (ids, list) => {
    if (list || !active) void load();
    else if ([...owned.values()].some((id) => ids.has(id))) paint();
  });
  const key = pageKeys(doc, {
    l: () => void reveal(),
    "/": find.focus,
    Escape: () => {
      if (find.clear()) return;
      if (filters.size) clearFilters();
      else context.close();
    },
  });
  update();
  void load();
  return {
    notices,
    key,
    refresh: () => void load(),
    returned: () => {
      if (dirty || context.scope.live()) void load(!dirty);
    },
    focus: () => table.focus(),
    chosen: follow,
    setActive(value) {
      if (active === value) return;
      active = value;
      if (!active) return;
      if (dirty || !papers) void load();
      else paint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      run = undefined;
      arrival.end();
      stopWatching();
      inspector.dispose();
      page.dispose();
    },
  };
}

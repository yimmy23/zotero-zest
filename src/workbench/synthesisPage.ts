import type { FluentMessageId } from "../../typings/i10n";
import { annotationCopyText, annotationTypeName } from "../annots/actions";
import { groupColors, nameColors, type ColorGroup } from "../annots/colorNames";
import {
  emptyFilters,
  filterRows,
  type Filters,
  type MatrixRow,
} from "../annots/matrixModel";
import { collectMatrixAsync } from "../annots/matrixSource";
import { onPicksChange, pickIDOf, picksOf } from "../annots/picks";
import { commandLines, paperCommands } from "../modules/paperMenu";
import { openAnnotation } from "../panes/annotSection";
import { openNotesFor } from "../panes/notesForm";
import { syntheses } from "../synthesis/store";
import { labelsOf } from "../tags/labels";
import { hueSwatch, type Hue } from "../ui/hues";
import { menuIcon } from "../ui/icons";
import { badgeButton } from "../ui/marks";
import type { NoticeStack } from "../ui/notices";
import { openPopup, type MenuLine, type MenuLines } from "../ui/popup";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import { continuePaper, revealPaper } from "./actions";
import { listArrival } from "./arrival";
import { keepFocus, pageElements, pageFrame } from "./dom";
import { createExporter, type ExportKind } from "./exporter";
import { pageKeys } from "./keys";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import {
  createPassages,
  type PassageLayout,
  type PassageTarget,
} from "./passages";
import { createPicked } from "./picked";
import { scopeName } from "./scope";
import { watchPapers } from "./watch";

/** in a menu; the search field finds the others */
const MAX_TAGS = 40;

const SORTS = {
  source: "matrix-sort-source",
  title: "matrix-sort-title",
  year: "synthesis-sort-year",
} as const satisfies Record<Filters["sort"], FluentMessageId>;

/** One condition the list is narrowed by, as a label that takes it away. */
interface Condition {
  id: string;
  text: string;
  hue: Hue;
  remove(): void;
}

/**
 * 证据综合 / Evidence Synthesis: what several papers say, side by side under
 * what each colour stands for. A click puts a passage in 已选, and 已选 becomes
 * a Zotero note.
 */
export function mountSynthesis(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { el, action, separator, search, filter, choice } = pageElements(doc);
  const page = pageFrame(win, "synthesis", getString("matrix-title"));
  const { notices } = page;
  const picks = picksOf(context.host);
  const exporter = createExporter(win, notices);
  let active = true;
  let disposed = false;
  let dirty = false;
  /** 已选 changed while nobody was looking */
  let stale = false;
  /** the reading of the list that is under way */
  let request: object | undefined;
  /** every annotation of the papers in the scope */
  let rows: MatrixRow[] | undefined;
  let shown: MatrixRow[] = [];
  /** some could not be read */
  let partial = false;
  /** the items whose changes concern the list */
  let sources = new Set<number>();
  let names = "";
  const filters = emptyFilters();
  let layout: PassageLayout =
    getPref("matrix.layout") === "list" ? "list" : "papers";

  /* ---- actions ---- */

  const failed = (name: string, text: FluentMessageId) =>
    notices.show(name, { kind: "error", text: getString(text), timeout: 8000 });
  const reveal = async (item = chosen()) => {
    if (item && !(await revealPaper(context, item)))
      failed("reveal", "reading-not-shown");
  };
  const open = async ({ row, item }: PassageTarget) => {
    if (row) await openAnnotation(row);
    else if (!(await continuePaper(context, item)))
      failed("resume", "reading-no-file");
  };
  const copy = (row: MatrixRow) => {
    Zotero.Utilities.Internal.copyTextToClipboard(annotationCopyText(row));
    notices.show("copy", {
      kind: "done",
      text: getString("matrix-copied"),
      timeout: 3000,
    });
  };
  const pick = (row: MatrixRow) => picks.toggle(pickIDOf(row));
  /** the chosen paper, if anything of it is in the list */
  const chosen = () => {
    const item = context.paper.current();
    return shown.some(({ itemID }) => itemID === item?.id) ? item : undefined;
  };

  /* ---- the bar ---- */

  const layouts = choice<PassageLayout>(
    getString("synthesis-layout"),
    (["papers", "list"] as const).map((value) => ({
      value,
      text: getString(`synthesis-layout-${value}`),
    })),
    () => layout,
    (value) => {
      layout = value;
      setPref("matrix.layout", value);
      paint(true);
    },
  );
  page.start.append(separator(), layouts.node);
  const applied = el("div", "zest-page-applied");
  page.end.before(applied);
  const save = action(getString("matrix-export"), {
    name: "export",
    icon: "download",
    run: () => void openPopup(win, exportLines(), { anchor: save }),
  });
  save.setAttribute("aria-haspopup", "menu");
  const find = search(
    (next) => {
      filters.query = next;
      paint(true);
    },
    {
      hint: getString("synthesis-search"),
      tip: getString("matrix-search-help"),
    },
  );
  const narrow = filter(filterLines, () => conditions().length > 0);
  page.end.append(save, narrow.node, find.node);

  function exportLines(): MenuLines {
    const all = picked.rows;
    // Fixed now: the menu may stay open while the list goes on changing.
    const listed = shown;
    const lines = (from: MatrixRow[]): MenuLines =>
      (
        [
          ["copy", "matrix-copy-md"],
          ["md", "matrix-export-md"],
          ["csv", "matrix-export-csv"],
        ] as const satisfies Array<[ExportKind, FluentMessageId]>
      ).map(([kind, label]) => ({
        label: getString(label),
        run: () => exporter.run(kind, from),
      }));
    if (!all.length) return lines(listed);
    return [
      {
        label: getString("synthesis-export-picked", {
          args: { count: all.length },
        }),
        menu: lines(all),
      },
      {
        label: getString("synthesis-export-listed", {
          args: { count: listed.length },
        }),
        disabled: !listed.length || partial,
        menu: lines(listed),
      },
    ];
  }

  /* ---- narrowing ---- */

  const sort = (): Filters["sort"] =>
    // only the library's own list has an order of its own
    filters.sort === "source" && !context.scope.live() ? "title" : filters.sort;
  const flip = <T>(set: Set<T>, values: T[], on: boolean) => {
    for (const value of values)
      if (on) set.add(value);
      else set.delete(value);
    paint(true);
  };
  const isOn = ({ colors }: ColorGroup) =>
    colors.some((color) => filters.colors.has(color));
  const toggle = (group: ColorGroup) =>
    flip(filters.colors, group.colors, !isOn(group));

  function filterLines(): MenuLines {
    const all = rows ?? [];
    const tick = (
      label: string,
      checked: boolean,
      run: () => void,
      image?: string,
    ): MenuLine => ({ label, image, type: "checkbox", checked, run });
    const types = countBy(all.map(({ type }) => type));
    const tags = countBy(all.flatMap((row) => row.tags)).slice(0, MAX_TAGS);
    const side = (label: FluentMessageId, menu: MenuLines): MenuLine => ({
      label: getString(label),
      disabled: !menu.length,
      menu,
    });
    return [
      tick(getString("matrix-comments-only"), filters.commentsOnly, () => {
        filters.commentsOnly = !filters.commentsOnly;
        paint(true);
      }),
      "separator",
      ...groupColors(all).map((group) =>
        tick(
          group.name,
          isOn(group),
          () => toggle(group),
          hueSwatch(group.hue),
        ),
      ),
      "separator",
      side(
        "matrix-type",
        types.map((type) =>
          tick(annotationTypeName(type), filters.types.has(type), () =>
            flip(filters.types, [type], !filters.types.has(type)),
          ),
        ),
      ),
      side(
        "matrix-col-tags",
        tags.map((tag) =>
          tick(
            tag,
            filters.tags.has(tag),
            () => flip(filters.tags, [tag], !filters.tags.has(tag)),
            hueSwatch(tagLabel(tag).hue),
          ),
        ),
      ),
      "separator",
      ...(Object.keys(SORTS) as Array<Filters["sort"]>)
        .filter((id) => id !== "source" || context.scope.live())
        .map((id): MenuLine => ({
          label: getString(SORTS[id]),
          type: "radio",
          checked: sort() === id,
          run: () => {
            filters.sort = id;
            paint(true);
          },
        })),
      "separator",
      {
        label: getString("workbench-filter-clear"),
        disabled: !conditions().length,
        run: clearFilters,
      },
    ];
  }

  const tagLabel = (tag: string) => {
    const { libraryID } = context.scope.current();
    const [label] = labelsOf(libraryID, [tag], true);
    return { text: label?.leaf ?? tag, hue: label?.hue ?? ("gray" as Hue) };
  };

  function conditions(): Condition[] {
    const { colors, tags, types, commentsOnly } = filters;
    // A colour without marks here still has its name.
    const groups = groupColors([...colors].map((color) => ({ color })));
    return [
      ...groups.map((group) => ({
        id: `color-${group.colors[0]}`,
        text: group.name,
        hue: group.hue,
        remove: () => flip(colors, group.colors, false),
      })),
      ...[...tags].map((tag) => ({
        id: `tag-${tag}`,
        ...tagLabel(tag),
        remove: () => flip(tags, [tag], false),
      })),
      ...[...types].map((type) => ({
        id: `type-${type}`,
        text: annotationTypeName(type),
        hue: "gray" as Hue,
        remove: () => flip(types, [type], false),
      })),
      ...(commentsOnly
        ? [
            {
              id: "comments",
              text: getString("matrix-comments-only"),
              hue: "gray" as Hue,
              remove: () => {
                filters.commentsOnly = false;
                paint(true);
              },
            },
          ]
        : []),
    ];
  }

  function clearFilters() {
    const { sort: kept } = filters;
    find.clear();
    Object.assign(filters, emptyFilters(), { sort: kept });
    paint(true);
  }

  /** Another list has other colours and tags: say which conditions went. */
  function forget(from: MatrixRow[]) {
    const known = {
      colors: new Set(from.map(({ color }) => color)),
      tags: new Set(from.flatMap(({ tags }) => tags)),
      types: new Set(from.map(({ type }) => type)),
    };
    const lost: string[] = [];
    const drop = (
      kind: keyof typeof known,
      name: (value: string) => string,
    ) => {
      for (const value of [...filters[kind]]) {
        if (known[kind].has(value)) continue;
        filters[kind].delete(value);
        lost.push(name(value));
      }
    };
    drop("colors", (color) => groupColors([{ color }])[0].name);
    drop("tags", (tag) => tagLabel(tag).text);
    drop("types", annotationTypeName);
    if (lost.length)
      notices.show("filters", {
        kind: "info",
        text: getString("matrix-removed-filters", {
          args: { filters: [...new Set(lost)].join(", ") },
        }),
        timeout: 8000,
      });
  }

  /* ---- contents ---- */

  const commands = paperCommands({
    notes: async (item) => {
      // the form is in the item pane, below the paper itself
      if (await revealPaper(context, item)) openNotesFor(context.host, item);
      else failed("reveal", "reading-not-shown");
    },
    reveal,
  });
  const list = createPassages(doc, {
    label: getString("matrix-title"),
    isPicked: (id) => picked.has(id),
    pick,
    open: (target) => void open(target),
    chose: context.paper.choose,
    isOn,
    toggle,
    rename: ({ colors }, name) => {
      nameColors(colors, name);
      paint();
    },
    menu: ({ row, item }, { screenX, screenY }) => {
      const lines = row
        ? passageLines(row, item)
        : item.isRegularItem() &&
          commandLines(commands, [item], win.top ?? win);
      if (lines) openPopup(win, lines, { screenX, screenY });
    },
  });
  const picked = createPicked(win, context, {
    notices,
    exporter,
    leave: () => list.focus(),
    reread: () => catchUp(),
  });
  page.main.append(list.node);
  page.root.append(picked.node);

  const passageLines = (row: MatrixRow, item: Zotero.Item): MenuLines => [
    {
      label: getString("matrix-open"),
      image: menuIcon("open"),
      run: () => openAnnotation(row),
    },
    {
      label: getString(
        picks.has(pickIDOf(row)) ? "synthesis-unpick" : "synthesis-pick",
      ),
      image: menuIcon(picks.has(pickIDOf(row)) ? "minus" : "plus"),
      run: () => pick(row),
    },
    {
      label: getString("anno-copy"),
      image: menuIcon("copy"),
      disabled: !annotationCopyText(row),
      run: () => copy(row),
    },
    "separator",
    {
      label: getString("menu-reveal", "label"),
      image: menuIcon("reveal"),
      run: () => reveal(item),
    },
  ];

  /** `anew`: another list than before, which starts at its top */
  function paint(anew = false) {
    if (disposed || !rows) return;
    names = String(getPref("matrix.colorNames"));
    shown = filterRows(rows, { ...filters, sort: sort() });
    list.node.hidden = !shown.length;
    list.set(shown, { groups: groupColors(shown), layout, anew });
    page.note.textContent = getString("synthesis-about", {
      args: {
        scope: scopeName(context.scope.current()),
        papers: list.papers,
        count: shown.length,
      },
    });
    explain(rows.length);
    list.choose(context.paper.current()?.id);
    paintConditions();
    syncSave();
    narrow.update();
    context.arrived();
  }

  /** What the list is narrowed by; a click takes it away. */
  function paintConditions() {
    keepFocus(doc, () => {
      applied.textContent = "";
      for (const { id, text, hue, remove } of conditions()) {
        const label = badgeButton(
          doc,
          `${text} ×`,
          hue,
          getString("matrix-remove-filter", { args: { filter: text } }),
        );
        label.setAttribute("aria-label", label.title);
        label.dataset.focus = `applied-${id}`;
        label.addEventListener("click", guard("synthesis condition", remove));
        applied.append(label);
      }
    });
  }

  /** Why the list is empty, and what can be done about it. */
  function explain(total: number) {
    if (shown.length) return page.say();
    if (total) {
      const { query } = filters;
      return page.say(
        getString("synthesis-no-match"),
        query &&
          getString("synthesis-no-query", { args: { count: total, query } }),
        way("workbench-filter-clear", clearFilters),
      );
    }
    if (partial) return page.say(getString("matrix-load-failed"), "", again());
    const { kind, use } = context.scope.current();
    page.say(
      getString("synthesis-empty"),
      getString("synthesis-empty-how"),
      kind === "library" && !use
        ? undefined
        : way("workbench-whole-library", context.wholeLibrary),
    );
  }
  const way = (text: FluentMessageId, run: () => void) =>
    action(getString(text), { name: text, focus: text, run });
  const again = () => way("workbench-retry", () => void load());

  /* ---- keeping up ---- */

  const arrival = listArrival(
    win,
    page,
    context.scope,
    [list.node],
    "matrix-loading",
  );

  async function load() {
    if (disposed) return;
    if (!active) {
      dirty = true;
      return;
    }
    dirty = false;
    const mine = (request = {});
    const wanted = () => !disposed && request === mine;
    const anew = arrival.ask();
    try {
      const items = await context.scope.items();
      if (!wanted()) return;
      let missed = false;
      const found = await collectMatrixAsync(
        items,
        () => !wanted(),
        () => (missed = true),
      );
      if (!wanted()) return;
      arrival.end();
      request = undefined;
      rows = found;
      sources = new Set(items.map(({ id }) => id));
      for (const { annotation, attachment } of found)
        sources.add(annotation.id).add(attachment.id);
      partial = missed;
      if (partial && found.length)
        notices.show("partial", {
          kind: "error",
          text: getString("matrix-partial", { args: { shown: found.length } }),
          action: {
            label: getString("workbench-retry"),
            run: () => void load(),
          },
        });
      else notices.hide("partial");
      if (anew && !partial) forget(rows);
      picked.refresh();
      paint(anew);
    } catch (e) {
      ztoolkit.log("[synthesis] annotations unavailable", e);
      if (!wanted()) return;
      arrival.end(false);
      request = rows = undefined;
      shown = [];
      list.node.hidden = true;
      syncSave();
      page.say(getString("matrix-load-failed"), "", again());
    }
  }

  const syncSave = () => {
    save.disabled = !picked.rows.length && (!shown.length || partial);
  };
  const recount = () => {
    picked.refresh();
    list.mark();
    syncSave();
  };
  const catchUp = () => {
    if (active) recount();
    else stale = true;
  };
  const stopPicks = onPicksChange(catchUp);
  const stopFile = followFile(notices);
  const stopWatching = watchPapers("synthesis", (ids) => {
    if (dirty) return;
    const joined = context.scope.includes();
    const concerns = [...ids].some((id) => {
      if (sources.has(id)) return true;
      const item = Zotero.Items.get(id) as Zotero.Item | false;
      return !!item && item.isTopLevelItem() && !item.isNote() && joined(item);
    });
    if (concerns) void load();
    // a passage in 已选 may be from a paper that isn't in this list
    else if (picked.concerns(ids)) catchUp();
  });
  const key = pageKeys(doc, {
    l: () => void reveal(),
    "/": find.focus,
    Escape: () => {
      if (find.clear()) return;
      if (conditions().length) clearFilters();
      else context.close();
    },
  });
  picked.refresh();
  void load();
  return {
    notices,
    key,
    refresh: () => void load(),
    returned: () => {
      if (dirty || context.scope.live()) void load();
      else {
        // the settings may have been open: names of colours, the AI
        if (names !== String(getPref("matrix.colorNames"))) paint();
        recount();
      }
    },
    focus: () => list.focus(),
    chosen: () => list.choose(context.paper.current()?.id),
    setActive(value) {
      if (active === value) return;
      active = value;
      if (!active) {
        // what is being read is read again on return
        dirty ||= !!request;
        request = undefined;
        return;
      }
      if (stale) recount();
      stale = false;
      if (dirty || !rows) void load();
      else paint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      request = undefined;
      arrival.end();
      exporter.stop();
      stopPicks();
      stopFile();
      stopWatching();
      picked.dispose();
      list.dispose();
      page.dispose();
    },
  };
}

/** Says what is wrong with the file of the syntheses, as long as it is. */
function followFile(notices: NoticeStack): () => void {
  const { news } = syntheses;
  if (news) {
    const { id, name } = news;
    notices.show("news", {
      kind: "error",
      text: getString(id, { args: { name } }),
    });
    syntheses.news = undefined;
  }
  const tell = () => {
    const { trouble } = syntheses;
    if (!trouble) return notices.hide("file");
    notices.show("file", {
      kind: "error",
      text: getString(trouble),
      action:
        trouble === "synthesis-unsaved"
          ? {
              label: getString("workbench-retry"),
              run: () => void syntheses.flush(),
            }
          : undefined,
    });
  };
  tell();
  return syntheses.onChange((change) => {
    if (change === "file") tell();
  });
}

/** The values, those that occur most often first. */
function countBy(values: string[]): string[] {
  const counts = new Map<string, number>();
  for (const value of values)
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([value]) => value);
}

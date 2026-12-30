import { wordless } from "../annots/actions";
import type { ColorGroup } from "../annots/colorNames";
import type { MatrixRow } from "../annots/matrixModel";
import { pickIDOf } from "../annots/picks";
import { USE_LABELS } from "../panes/useLabels";
import { labelsOf } from "../tags/labels";
import { USE_HUES } from "../tags/uses";
import { hueClass } from "../ui/hues";
import { badge, badgeButton } from "../ui/marks";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { authorYear } from "./cells";
import { pageElements } from "./dom";
import { afterPress } from "../ui/press";

/** side by side under their colours, or one below the other */
export type PassageLayout = "papers" | "list";

interface Paper {
  id: string;
  item: Zotero.Item;
  rows: MatrixRow[];
}

/** What the arrow keys stop at: a passage, or the paper it is from. */
interface Stop {
  node: HTMLElement;
  paper: Paper;
  row?: MatrixRow;
  /** where it is: paper, column, place in the column */
  at: [number, number, number];
}

export interface PassageTarget {
  item: Zotero.Item;
  /** missing on the paper itself */
  row?: MatrixRow;
}

/** drawn at once; scrolling and the arrow keys bring more */
const PAPERS = 25;
const PASSAGES = 300;

/** Latin characters, two for a CJK one, that fill eight lines of a column */
const LONG = 160;
const WIDE =
  /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g;
const isLong = (text: string) =>
  text.length > LONG / 2 &&
  text.length + (text.match(WIDE)?.length ?? 0) > LONG;

/** "4 页": enough beside a passage */
export const shortPage = (page: string) =>
  page
    ? getString("synthesis-page", { args: { page } })
    : getString("matrix-open");

/**
 * The passages of 证据综合, paper by paper: in columns by what their colour
 * stands for, or in the order they are read. A click picks one, a double click
 * goes to the page. The arrow keys move in both directions; one Tab stop.
 */
export function createPassages(
  doc: Document,
  options: {
    label: string;
    /** its number in 已选; 0 when it isn't there */
    numberOf(id: string): number;
    pick(row: MatrixRow): void;
    /** Enter or a double click */
    open(target: PassageTarget): void;
    /** the reader went to something of this paper */
    chose(item: Zotero.Item): void;
    menu(target: PassageTarget, event: MouseEvent): void;
    /** whether only some colours are shown, and this one is among them */
    isOn(group: ColorGroup): boolean;
    toggle(group: ColorGroup): void;
    rename(group: ColorGroup, name: string): void;
  },
) {
  const { el } = pageElements(doc);
  const node = el("div", "zest-evidence");
  node.setAttribute("role", "grid");
  node.setAttribute("aria-label", options.label);
  const paint = afterPress(node, draw);
  let layout: PassageLayout = "papers";
  let groups: ColorGroup[] = [];
  let papers: Paper[] = [];
  /** the column of a colour, from 1; there is only one in a list */
  let columns = new Map<string, number>();
  let hues = new Map<string, ColorGroup>();
  /** by paper, column and place */
  let lines: Stop[][][] = [];
  let stops = new WeakMap<Node, Stop>();
  let tab: Stop | undefined;
  let chosen: number | undefined;
  /** the field a colour's name is being typed in, and what waits for it */
  let naming: HTMLInputElement | undefined;
  let late = false;
  /** another list: back to the top */
  let fresh = true;

  /* ---- drawing ---- */

  function draw() {
    late = !!naming?.isConnected;
    if (late) return;
    const active = node.contains(doc.activeElement)
      ? (doc.activeElement as HTMLElement)
      : undefined;
    const name = (active ?? tab?.node)?.dataset.focus;
    const place = (active ? stops.get(active) : tab)?.at;
    const { scrollTop, scrollLeft } = node;
    const before = fresh ? 0 : lines.length;
    node.textContent = "";
    node.className = `zest-evidence zest-evidence-${layout}`;
    node.style.setProperty("--zest-columns", String(groups.length));
    lines = [];
    stops = new WeakMap();
    tab = undefined;
    node.append(head());
    more();
    while (lines.length < before && more());
    node.scrollTop = fresh ? 0 : scrollTop;
    node.scrollLeft = fresh ? 0 : scrollLeft;
    fill();
    // gone from the list: whatever is in its place now
    const again =
      name && !fresh
        ? (node.querySelector<HTMLElement>(`[data-focus="${name}"]`) ??
          (place && near(place)?.node))
        : undefined;
    fresh = false;
    if (again && stops.has(again)) setTab(stops.get(again));
    mark();
    const way = again ?? (tab as Stop | undefined)?.node;
    if (active) way?.focus({ preventScroll: true });
  }

  /** false when everything is there */
  function more(): boolean {
    let passages = 0;
    const from = lines.length;
    while (
      lines.length < papers.length &&
      lines.length < from + PAPERS &&
      passages < PASSAGES
    ) {
      const paper = papers[lines.length];
      passages += paper.rows.length;
      node.append(section(paper));
    }
    if (lines.length > from) mark(from);
    return lines.length > from;
  }

  /** Enough below the edge that scrolling doesn't run into it. */
  function fill() {
    while (
      node.scrollHeight - node.scrollTop < node.clientHeight * 2 &&
      more()
    );
  }

  function head() {
    const line = el("div", "zest-evidence-head");
    line.setAttribute("role", "row");
    if (layout === "papers") {
      const corner = el(
        "div",
        "zest-evidence-corner",
        getString("synthesis-col-paper"),
      );
      corner.setAttribute("role", "columnheader");
      line.append(corner);
    }
    for (const group of groups) line.append(colorHead(group));
    return line;
  }

  /** What a colour stands for. Shows only that colour, and takes a new name. */
  function colorHead(group: ColorGroup) {
    const { name, hue, count, colors } = group;
    const cell = el("div", "zest-evidence-color");
    cell.setAttribute("role", "columnheader");
    const label = badgeButton(doc, name, hue, getString("synthesis-color-tip"));
    label.dataset.focus = `color-${colors[0]}`;
    label.setAttribute("aria-pressed", String(options.isOn(group)));
    label.addEventListener(
      "click",
      guard("synthesis colour", () => options.toggle(group)),
    );
    label.addEventListener(
      "contextmenu",
      guard("synthesis colour name", (event: Event) => {
        event.preventDefault();
        rename(group, label);
      }),
    );
    cell.append(label, el("span", "", String(count)));
    return cell;
  }

  function rename(group: ColorGroup, label: HTMLElement) {
    const input = el("input", "zest-field zest-evidence-name");
    input.type = "text";
    input.maxLength = 40;
    input.value = group.name;
    input.placeholder = getString("synthesis-color-hint");
    input.setAttribute("aria-label", getString("synthesis-rename"));
    let over = false;
    const done = (keep: boolean) => {
      if (over) return;
      over = true;
      const focused = doc.activeElement === input;
      naming = undefined;
      input.replaceWith(label);
      if (focused) label.focus();
      const name = input.value.trim();
      if (keep && name !== group.name) options.rename(group, name);
      else if (late) paint();
    };
    input.addEventListener("blur", () => done(true));
    input.addEventListener("keydown", (event) => {
      const { key, isComposing } = event as KeyboardEvent;
      if (isComposing || (key !== "Enter" && key !== "Escape")) return;
      event.preventDefault();
      event.stopPropagation();
      done(key === "Enter");
    });
    label.replaceWith(input);
    naming = input;
    input.focus();
    input.select?.();
  }

  function section(paper: Paper) {
    const line = el("section", "zest-evidence-paper");
    line.setAttribute("role", "row");
    const index = lines.length;
    const cells: Stop[][] = [[]];
    const add = (column: number, stop: HTMLElement, row?: MatrixRow) => {
      const entry: Stop = {
        node: stop,
        paper,
        row,
        at: [index, column, cells[column].length],
      };
      stop.tabIndex = -1;
      stops.set(stop, entry);
      cells[column].push(entry);
    };
    const first = lead(paper);
    add(0, first);
    line.append(first);
    const boxes: HTMLElement[] = [];
    for (let i = 0; i < (layout === "papers" ? groups.length : 1); i++) {
      const box = el("div", "zest-evidence-cell");
      box.setAttribute("role", "gridcell");
      boxes.push(box);
      cells.push([]);
      line.append(box);
    }
    for (const row of paper.rows) {
      const column = layout === "papers" ? (columns.get(row.color) ?? 1) : 1;
      const card = passage(row);
      add(column, card, row);
      boxes[column - 1].append(card);
    }
    lines.push(cells);
    return line;
  }

  function lead({ id, item, rows }: Paper) {
    const [{ itemTitle, remark, use }] = rows;
    const box = el("div", "zest-evidence-lead");
    box.dataset.focus = `paper-${id}`;
    box.setAttribute("role", "rowheader");
    // as tall as what it says, however long the passages beside it are
    const about = el("div", "zest-evidence-about");
    const title = itemTitle || getString("matrix-untitled");
    const name = el("div", "zest-evidence-title", title);
    name.title = title;
    about.append(name);
    const who = authorYear(item);
    if (who) about.append(el("div", "zest-page-note", who));
    if (remark && layout === "papers") {
      const finding = el("div", "zest-evidence-finding", remark);
      finding.title = remark;
      about.append(finding);
    }
    if (use)
      about.append(badge(doc, getString(USE_LABELS[use]), USE_HUES[use]));
    if (layout === "list")
      about.append(el("span", "zest-evidence-count", String(rows.length)));
    box.append(about);
    return box;
  }

  function passage(row: MatrixRow) {
    const { text, comment, type, page, tags, annotation } = row;
    const card = el(
      "div",
      `zest-passage ${hueClass(hues.get(row.color)?.hue ?? "gray")}`,
    );
    card.dataset.focus = `mark-${pickIDOf(row)}`;
    card.setAttribute("role", "checkbox");
    const number = el("span", "zest-passage-number");
    number.hidden = true;
    // A note has no passage: what the reader wrote is what it says.
    const main = text || comment;
    const words = el("span", "zest-passage-text", main || wordless(type));
    if (!main) words.classList.add("zest-annot-silent");
    const link = el("button", "zest-annot-page", shortPage(page));
    link.type = "button";
    link.tabIndex = -1;
    link.title = getString("matrix-open");
    card.append(number, words, " ", link);
    if (text && comment)
      card.append(el("span", "zest-passage-comment", comment));
    const labels = tags.length
      ? labelsOf(annotation.libraryID, tags, true)
      : [];
    if (layout === "papers") {
      const long = isLong(main);
      if (long) card.classList.add("zest-passage-long");
      card.title = [
        long && main,
        isLong(comment) && text && comment,
        labels.map(({ text: tag }) => tag).join(", "),
      ]
        .filter(Boolean)
        .join("\n\n");
    } else if (labels.length) {
      const line = el("span", "zest-annot-tags");
      for (const { leaf, hue, tag } of labels)
        line.append(badge(doc, leaf, hue, tag));
      card.append(line);
    }
    return card;
  }

  /* ---- what is picked and chosen ---- */

  const each = (from = 0) => lines.slice(from).flat(2);

  /** The numbers of 已选, the chosen paper and the way in with Tab. */
  function mark(from = 0) {
    for (const { node: box, row, paper } of each(from)) {
      if (!row) {
        if (paper.item.id === chosen) box.setAttribute("aria-current", "true");
        else box.removeAttribute("aria-current");
        continue;
      }
      const number = options.numberOf(pickIDOf(row));
      box.setAttribute("aria-checked", String(!!number));
      const circle = box.firstChild as HTMLElement;
      circle.hidden = !number;
      circle.textContent = number ? String(number) : "";
    }
    if (tab) return;
    const line = lines.find(([[first]]) => first.paper.item.id === chosen);
    setTab((line ?? lines[0])?.flat().find(({ row }) => row));
  }

  function setTab(stop: Stop | undefined) {
    if (tab) tab.node.tabIndex = -1;
    tab = stop;
    if (stop) stop.node.tabIndex = 0;
  }

  /** The reader went there: its paper is the chosen one everywhere. */
  function go(stop: Stop) {
    setTab(stop);
    const { item } = stop.paper;
    if (chosen === item.id) return;
    chosen = item.id;
    mark();
    options.chose(item);
  }

  /* ---- the keyboard ---- */

  /** The stop at a place, or the nearest one when there is none. */
  function near([paper, column, place]: Stop["at"]): Stop | undefined {
    const line = lines[Math.min(paper, lines.length - 1)];
    const cell = line?.[column]?.length ? line[column] : line?.flat();
    return cell?.[Math.min(place, cell.length - 1)];
  }

  function next([paper, column, place]: Stop["at"], key: string) {
    const cells = lines[paper];
    switch (key) {
      case "ArrowDown":
        if (cells[column][place + 1]) return cells[column][place + 1];
        for (let i = paper + 1; i < lines.length || more(); i++)
          if (lines[i][column].length) return lines[i][column][0];
        return undefined;
      case "ArrowUp":
        if (place) return cells[column][place - 1];
        for (let i = paper - 1; i >= 0; i--)
          if (lines[i][column].length) return lines[i][column].at(-1);
        return undefined;
      case "ArrowRight":
      case "ArrowLeft": {
        const step = key === "ArrowRight" ? 1 : -1;
        for (let i = column + step; cells[i]; i += step)
          if (cells[i].length)
            return cells[i][Math.min(place, cells[i].length - 1)];
        return undefined;
      }
      case "Home":
        return lines.find((line) => line[column].length)?.[column][0];
      case "End":
        while (more());
        return lines.findLast((line) => line[column].length)?.[column].at(-1);
    }
    return undefined;
  }

  const pressed = guard("synthesis key", (event: KeyboardEvent) => {
    const stop = stops.get(event.target as Node);
    if (!stop || event.metaKey || event.ctrlKey || event.altKey) return;
    const { row, paper } = stop;
    if (event.key === "Enter") options.open({ row, item: paper.item });
    else if (event.key === " ") {
      if (row) options.pick(row);
    } else {
      const to = next(stop.at, event.key);
      if (!to) return;
      go(to);
      to.node.focus();
    }
    event.preventDefault();
  });

  /* ---- the mouse ---- */

  const stopOf = (event: Event) => {
    const target = event.target as Element;
    const box = target.closest?.(".zest-passage, .zest-evidence-lead");
    return {
      stop: box ? stops.get(box) : undefined,
      page: !!target.closest?.("button"),
    };
  };
  node.addEventListener("keydown", pressed as EventListener);
  node.addEventListener("mousedown", (event) => {
    const { stop } = stopOf(event);
    if (stop) go(stop);
  });
  node.addEventListener(
    "click",
    guard("synthesis click", (event: Event) => {
      const { stop, page } = stopOf(event);
      if (!stop?.row) return;
      if (page) options.open({ row: stop.row, item: stop.paper.item });
      else options.pick(stop.row);
    }),
  );
  node.addEventListener(
    "dblclick",
    guard("synthesis open", (event: Event) => {
      const { stop, page } = stopOf(event);
      if (stop && !page) options.open({ row: stop.row, item: stop.paper.item });
    }),
  );
  node.addEventListener(
    "contextmenu",
    guard("synthesis menu", (event: Event) => {
      const { stop } = stopOf(event);
      if (!stop) return;
      event.preventDefault();
      go(stop);
      options.menu(
        { row: stop.row, item: stop.paper.item },
        event as MouseEvent,
      );
    }),
  );
  const scrolled = guard("synthesis scroll", fill);
  node.addEventListener("scroll", scrolled);
  doc.defaultView?.addEventListener("resize", scrolled);

  return {
    node,
    /** `anew` for another list than before, not the same one read again */
    set(
      rows: MatrixRow[],
      next: { groups: ColorGroup[]; layout: PassageLayout; anew?: boolean },
    ) {
      ({ groups, layout } = next);
      fresh ||= !!next.anew;
      columns = new Map();
      hues = new Map();
      groups.forEach((group, i) => {
        for (const color of group.colors) {
          columns.set(color, i + 1);
          hues.set(color, group);
        }
      });
      const known = new Map<string, Paper>();
      for (const row of rows) {
        const paper = known.get(row.itemIdentity);
        if (paper) paper.rows.push(row);
        else
          known.set(row.itemIdentity, {
            id: row.itemIdentity,
            item: Zotero.Items.get(row.itemID) as Zotero.Item,
            rows: [row],
          });
      }
      papers = [...known.values()];
      paint();
    },
    get papers() {
      return papers.length;
    },
    /** 已选 has changed */
    mark: () => mark(),
    /** Mark the paper that was chosen elsewhere and bring it into view. */
    choose(id: number | undefined) {
      if (id === chosen) return;
      chosen = id;
      const at = papers.findIndex(({ item }) => item.id === id);
      while (at >= lines.length && more());
      const line = lines[at];
      if (line) setTab(line.flat().find(({ row }) => row));
      mark();
      const box = line?.[0][0].node.getBoundingClientRect?.();
      const view = node.getBoundingClientRect?.();
      if (box && view && (box.top < view.top || box.top > view.bottom - 60))
        line[0][0].node.scrollIntoView({ block: "start" });
    },
    focus: () => tab?.node.focus(),
    dispose() {
      doc.defaultView?.removeEventListener("resize", scrolled);
      naming = undefined;
      node.remove();
    },
  };
}

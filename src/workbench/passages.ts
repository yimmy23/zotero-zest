import { wordless } from "../annots/actions";
import type { ColorGroup } from "../annots/colorNames";
import type { MatrixRow } from "../annots/matrixModel";
import { pickIDOf } from "../annots/picks";
import { openAnnotation } from "../panes/annotSection";
import { USE_LABELS } from "../panes/useLabels";
import { labelsOf } from "../tags/labels";
import { USE_HUES } from "../tags/uses";
import { hueClass } from "../ui/hues";
import { badge, badgeButton } from "../ui/marks";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { authorYear } from "./cells";
import { pageElements } from "./dom";
import { GridKeys, type Stop } from "./gridKeys";
import { afterPress } from "../ui/press";

/** side by side under their colours, or one below the other */
export type PassageLayout = "papers" | "list";

const sourceName = ({ itemTitle, page }: MatrixRow) =>
  [
    itemTitle || getString("matrix-untitled"),
    page && getString("matrix-page", { args: { page } }),
  ]
    .filter(Boolean)
    .join(", ");

interface Paper {
  id: string;
  item: Zotero.Item;
  rows: MatrixRow[];
}

/** A passage, or the paper it is from. */
interface Mark extends Stop {
  paper: Paper;
  row?: MatrixRow;
}

export interface PassageTarget {
  item: Zotero.Item;
  /** missing on the paper itself */
  row?: MatrixRow;
}

/** drawn at once; scrolling and the arrow keys bring more */
const PAPERS = 25;
const PASSAGES = 300;
/** ms: a second click within them makes a double click */
const DOUBLE = 300;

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

/** "Forde 2022", or the title when nobody is named. */
export function paperName({ itemID, itemTitle }: MatrixRow): string {
  const item = Zotero.Items.get(itemID) as Zotero.Item | false;
  return (
    (item && authorYear(item)) || itemTitle || getString("matrix-untitled")
  );
}

/** "Forde 2022 · 1973 页", a button to that page. */
export function sourceButton(doc: Document, row: MatrixRow) {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "zest-annot-page";
  button.textContent = `${paperName(row)} · ${shortPage(row.page)}`;
  button.title = `${sourceName(row)}\n${getString("matrix-open")}`;
  button.addEventListener(
    "click",
    guard("synthesis source", () => openAnnotation(row)),
  );
  return button;
}

/**
 * The passages of 证据综合, paper by paper: in columns by what their colour
 * stands for, or in the order they are read. A click picks one, a double click
 * goes to the page. The arrow keys move in both directions; one Tab stop.
 */
export function createPassages(
  doc: Document,
  options: {
    label: string;
    /** whether it is in 未归类 */
    isPicked(id: string): boolean;
    /** what a question has it for; "" when none has it */
    filed(id: string): string;
    /** put it in 未归类 or take it out */
    pick(row: MatrixRow): void;
    /** say which question has it */
    tell(row: MatrixRow): void;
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
  const win = doc.defaultView!;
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
  const keys = new GridKeys<Mark>(node, more);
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
    const { scrollTop, scrollLeft } = node;
    const before = fresh ? 0 : keys.lines.length;
    const { again, focus } = keys.reset();
    node.textContent = "";
    node.className = `zest-evidence zest-evidence-${layout}`;
    node.style.setProperty("--zest-columns", String(groups.length));
    node.append(head());
    more();
    while (keys.lines.length < before && more());
    node.scrollTop = fresh ? 0 : scrollTop;
    node.scrollLeft = fresh ? 0 : scrollLeft;
    fill();
    if (!fresh) again();
    fresh = false;
    mark();
    focus();
  }

  /** false when everything is there */
  function more(): boolean {
    const { lines } = keys;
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
    const cells: Mark[][] = [[]];
    const add = (column: number, stop: HTMLElement, row?: MatrixRow) =>
      keys.add(cells, column, { node: stop, paper, row }, keys.lines.length);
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
    keys.lines.push(cells);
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
    // A note has no passage: what the reader wrote is what it says.
    const main = text || comment;
    const words = el("span", "zest-passage-text", main || wordless(type));
    if (!main) words.classList.add("zest-annot-silent");
    const link = el("button", "zest-annot-page", shortPage(page));
    link.type = "button";
    link.tabIndex = -1;
    link.title = getString("matrix-open");
    // Under its colour a passage needs no more; in a list its page shows it.
    if (layout === "list") {
      link.classList.add("zest-annot-source");
      card.append(link, " ", words);
    } else card.append(words, " ", link);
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

  const each = (from = 0) => keys.lines.slice(from).flat(2);

  /** What is in 未归类 or filed, the chosen paper and the way in with Tab. */
  function mark(from = 0) {
    for (const { node: box, row, paper } of each(from)) {
      if (!row) {
        if (paper.item.id === chosen) box.setAttribute("aria-current", "true");
        else box.removeAttribute("aria-current");
        continue;
      }
      const id = pickIDOf(row);
      box.setAttribute("aria-checked", String(options.isPicked(id)));
      const filed = options.filed(id);
      let label = box.querySelector(".zest-passage-filed");
      if (!filed && label) {
        (label.previousSibling as Text).remove();
        label.remove();
      } else if (filed && !label) {
        label = el("span", "zest-passage-filed");
        box.querySelector(".zest-annot-page")!.after(" ", label);
      }
      if (filed) label!.textContent = filed;
    }
    if (keys.tab) return;
    const line = keys.lines.find(([[first]]) => first.paper.item.id === chosen);
    keys.enter((line ?? keys.lines[0])?.flat().find(({ row }) => row));
  }

  /** The reader went there: its paper is the chosen one everywhere. */
  function go(stop: Mark) {
    keys.enter(stop);
    const { item } = stop.paper;
    if (chosen === item.id) return;
    chosen = item.id;
    mark();
    options.chose(item);
  }

  /* ---- the keyboard ---- */

  const press = (row: MatrixRow) =>
    options.filed(pickIDOf(row)) ? options.tell(row) : options.pick(row);

  const pressed = guard("synthesis key", (event: KeyboardEvent) => {
    const stop = keys.of(event.target as Node);
    if (!stop || event.metaKey || event.ctrlKey || event.altKey) return;
    const { row, paper } = stop;
    if (event.key === "Enter") options.open({ row, item: paper.item });
    else if (event.key === " ") {
      if (row) press(row);
    } else {
      const to = keys.next(stop.at, event.key);
      if (!to) return;
      go(to);
      to.node.focus();
    }
    event.preventDefault();
  });

  /* ---- the mouse ---- */

  let telling: number | undefined;
  const stopOf = (event: Event) => {
    const target = event.target as Element;
    const box = target.closest?.(".zest-passage, .zest-evidence-lead");
    return {
      stop: keys.of(box),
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
      const { row } = stop;
      win.clearTimeout(telling);
      if (page) options.open({ row, item: stop.paper.item });
      // what is said moves the list: not before a double click is over
      else if (options.filed(pickIDOf(row)))
        telling = win.setTimeout(() => options.tell(row), DOUBLE);
      else options.pick(row);
    }),
  );
  node.addEventListener(
    "dblclick",
    guard("synthesis open", (event: Event) => {
      win.clearTimeout(telling);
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
  win.addEventListener("resize", scrolled);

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
    /** what is picked or filed has changed */
    mark: () => mark(),
    /** the passage that has the keyboard */
    get at() {
      return keys.of(doc.activeElement?.closest(".zest-passage"))?.row;
    },
    /** Mark the paper that was chosen elsewhere and bring it into view. */
    choose(id: number | undefined) {
      if (id === chosen) return;
      chosen = id;
      const at = papers.findIndex(({ item }) => item.id === id);
      while (at >= keys.lines.length && more());
      const line = keys.lines[at];
      if (line) keys.enter(line.flat().find(({ row }) => row));
      mark();
      const box = line?.[0][0].node.getBoundingClientRect?.();
      const view = node.getBoundingClientRect?.();
      if (box && view && (box.top < view.top || box.top > view.bottom - 60))
        line[0][0].node.scrollIntoView({ block: "start" });
    },
    focus: () => keys.tab?.node.focus(),
    dispose() {
      win.removeEventListener("resize", scrolled);
      win.clearTimeout(telling);
      naming = undefined;
      node.remove();
    },
  };
}

import { icon } from "../ui/icons";
import { rove, tabStop } from "../ui/roving";
import { guard } from "../utils/guard";

export interface Column<T> {
  id: string;
  title: string;
  /** a CSS grid track */
  width: string;
  /** what the heading stands for, where a word is not enough */
  tip?: string;
  /** numbers: aligned to the end */
  end?: boolean;
  /** looked at from the largest, though it isn't aligned to the end */
  largest?: boolean;
  /** dropped first when the window is narrow */
  optional?: boolean;
  sort?(row: T): number | string;
  cell(row: T, node: HTMLElement): void;
}

export interface Group<T> {
  id: string;
  title?: string;
  rows: T[];
}

/** `button` elements in a row wait until the row they are in is the chosen one. */
const ARMED = "data-armed";

/** Whether the row was already selected when this click began. */
export const armed = (event: Event) =>
  !!(event.target as Element | null)?.closest(`[${ARMED}]`);

/**
 * The one list of the workbench: one row selected, sorted from its header.
 * Up, Down, Home and End move the selection; Enter or a double click opens.
 * The page's toolbar and its right-hand column act on the selected row.
 */
export function createTable<T>(
  doc: Document,
  options: {
    label: string;
    columns: Column<T>[];
    key(row: T): string;
    sort: { id: string; descending: boolean };
    /** `chosen` when the reader did it, not a repaint */
    selected(row: T | undefined, chosen: boolean): void;
    open(row: T): void;
    /** a right click, or the menu key, on a row it has just selected */
    menu?(row: T, event: MouseEvent): void;
  },
) {
  const { columns, key, sort } = options;
  const node = doc.createElement("div");
  node.className = "zest-table";
  node.setAttribute("role", "grid");
  node.setAttribute("aria-label", options.label);
  const tracks = (of: Column<T>[]) => of.map(({ width }) => width).join(" ");
  node.style.setProperty("--zest-columns", tracks(columns));
  node.style.setProperty(
    "--zest-columns-narrow",
    tracks(columns.filter(({ optional }) => !optional)),
  );
  /** Between press and release nothing may move, or the click is lost. */
  let pressed = 0;
  let waiting = false;
  node.addEventListener("mousedown", () => (pressed = Date.now()), true);
  doc.addEventListener(
    "mouseup",
    () => {
      pressed = 0;
      if (waiting) doc.defaultView?.setTimeout(paint);
    },
    true,
  );
  let groups: Group<T>[] = [];
  const folded = new Set<string>();
  let current: string | undefined;
  let lines: Array<{ row: T; id: string; line: HTMLElement }> = [];

  const cellClass = ({ end, optional }: Column<T>) =>
    `zest-table-cell${end ? " zest-table-end" : ""}${optional ? " zest-table-optional" : ""}`;

  /** a button in the header or a group line, which a repaint replaces */
  function control(name: string, className: string, run: () => void) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.focus = name;
    button.addEventListener(
      "click",
      guard("workbench table", () => {
        run();
        paint();
        node.querySelector<HTMLElement>(`[data-focus="${name}"]`)?.focus();
      }),
    );
    return button;
  }

  function header() {
    const line = doc.createElement("div");
    line.className = "zest-table-head";
    line.setAttribute("role", "row");
    for (const column of columns) {
      const cell = doc.createElement("div");
      cell.className = cellClass(column);
      cell.setAttribute("role", "columnheader");
      if (column.tip) cell.title = column.tip;
      if (column.sort) {
        const active = sort.id === column.id;
        cell.setAttribute(
          "aria-sort",
          active ? (sort.descending ? "descending" : "ascending") : "none",
        );
        const button = control(`sort-${column.id}`, "zest-table-sort", () => {
          // Numbers are looked at from the largest, names from the first.
          sort.descending = active
            ? !sort.descending
            : !!(column.end || column.largest);
          sort.id = column.id;
        });
        button.textContent = column.title;
        if (active) {
          const mark = icon(doc, "chevron", 10);
          mark.classList.add(
            sort.descending ? "zest-table-down" : "zest-table-up",
          );
          button.append(mark);
        }
        cell.append(button);
      } else cell.textContent = column.title;
      line.append(cell);
    }
    return line;
  }

  function sorted(rows: T[]) {
    const by = columns.find(({ id }) => id === sort.id)?.sort;
    if (!by) return rows;
    const sign = sort.descending ? -1 : 1;
    return rows
      .map((row, at) => ({ row, at, value: by(row) }))
      .sort((a, b) => {
        const order =
          typeof a.value === "number" && typeof b.value === "number"
            ? a.value - b.value
            : String(a.value).localeCompare(String(b.value));
        return order * sign || a.at - b.at;
      })
      .map(({ row }) => row);
  }

  function paint() {
    waiting = Date.now() - pressed < 1000;
    if (waiting) return;
    const focused = lines.some(({ line }) => line === doc.activeElement);
    const top = node.scrollTop;
    node.textContent = "";
    node.append(header());
    lines = [];
    for (const group of groups) {
      if (!group.rows.length) continue;
      const body = doc.createElement("div");
      body.className = "zest-table-body";
      body.setAttribute("role", "rowgroup");
      if (group.title) node.append(groupLine(group, group.title));
      if (folded.has(group.id)) continue;
      for (const row of sorted(group.rows)) body.append(rowLine(row));
      node.append(body);
    }
    mark();
    node.scrollTop = top;
    if (focused)
      (lines.find(({ id }) => id === current) ?? lines[0])?.line.focus();
  }

  function groupLine({ id, rows }: Group<T>, title: string) {
    const button = control(`group-${id}`, "zest-table-group", () => {
      if (!folded.delete(id)) folded.add(id);
    });
    button.setAttribute("aria-expanded", String(!folded.has(id)));
    const count = doc.createElement("span");
    count.className = "zest-table-count";
    count.textContent = String(rows.length);
    button.append(icon(doc, "chevron", 12), title, count);
    return button;
  }

  function rowLine(row: T) {
    const id = key(row);
    const line = doc.createElement("div");
    line.className = "zest-table-row";
    line.setAttribute("role", "row");
    for (const column of columns) {
      const cell = doc.createElement("div");
      cell.className = cellClass(column);
      cell.setAttribute("role", "gridcell");
      column.cell(row, cell);
      line.append(cell);
    }
    line.addEventListener(
      "mousedown",
      guard("workbench row", (event: MouseEvent) => {
        line.toggleAttribute(ARMED, id === current);
        if (!event.button) choose(id);
      }) as EventListener,
    );
    line.addEventListener(
      "dblclick",
      guard("workbench row open", (event: Event) => {
        // two clicks on a mark are two clicks on it
        if (!(event.target as Element).closest("button")) options.open(row);
      }),
    );
    line.addEventListener(
      "contextmenu",
      guard("workbench row menu", (event: Event) => {
        if (!options.menu) return;
        event.preventDefault();
        choose(id);
        options.menu(row, event as MouseEvent);
      }),
    );
    line.addEventListener("keydown", (event) => move(event as KeyboardEvent));
    lines.push({ row, id, line });
    return line;
  }

  function move(event: KeyboardEvent) {
    const at = lines.findIndex(({ line }) => line === event.currentTarget);
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      if (at >= 0) options.open(lines[at].row);
      return;
    }
    const target = rove(
      event,
      lines.map(({ line }) => line),
      "y",
    );
    const to = target && lines.find(({ line }) => line === target);
    if (to) choose(to.id);
  }

  /** One way in with Tab: the selected row, or the first if it is folded away. */
  function mark() {
    const selected = lines.find(({ id }) => id === current);
    for (const { id, line } of lines)
      line.setAttribute("aria-selected", String(id === current));
    tabStop(
      lines.map(({ line }) => line),
      (selected ?? lines[0])?.line,
    );
  }

  const find = () => {
    for (const { rows } of groups)
      for (const row of rows) if (key(row) === current) return row;
    return undefined;
  };

  function choose(id: string) {
    if (current === id) return;
    current = id;
    mark();
    options.selected(find(), true);
  }

  return {
    node,
    get selected() {
      return find();
    },
    /** Replace the rows. The selection stays on its row, else goes to the first. */
    set(next: Group<T>[]) {
      groups = next;
      if (!find()) {
        const first = groups.find(
          ({ id, rows }) => rows.length && !folded.has(id),
        );
        current = first && key(sorted(first.rows)[0]);
      }
      paint();
      options.selected(find(), false);
    },
    /** Draw the same rows again: what is known about them has changed. */
    paint,
    /** Select a row for the reader and bring it into view, if it is here. */
    select(id: string) {
      const at = lines.find((line) => line.id === id);
      if (!at || id === current) return;
      current = id;
      mark();
      at.line.scrollIntoView?.({ block: "nearest" });
      options.selected(at.row, false);
    },
    focus() {
      (lines.find(({ id }) => id === current) ?? lines[0])?.line.focus();
    },
  };
}

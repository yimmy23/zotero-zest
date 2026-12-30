import { icon } from "../ui/icons";
import { guard } from "../utils/guard";

export interface Column<T> {
  id: string;
  title: string;
  /** a CSS grid track */
  width: string;
  /** numbers: aligned to the end */
  end?: boolean;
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

/**
 * The one list of the workbench: 28px rows, one selected, sorted from its
 * header. Up, Down, Home and End move the selection; Enter or a double click
 * opens. The page's toolbar and inspector act on the selected row.
 */
export function createTable<T>(
  doc: Document,
  options: {
    label: string;
    columns: Column<T>[];
    key(row: T): string;
    sort: { id: string; descending: boolean };
    selected(row: T | undefined): void;
    open(row: T): void;
  },
) {
  const { columns, key, sort } = options;
  const node = doc.createElement("div");
  node.className = "zest-table";
  node.setAttribute("role", "grid");
  node.setAttribute("aria-label", options.label);
  node.style.setProperty(
    "--zest-columns",
    columns.map((column) => column.width).join(" "),
  );
  node.style.setProperty(
    "--zest-columns-narrow",
    columns
      .filter((column) => !column.optional)
      .map((column) => column.width)
      .join(" "),
  );
  let groups: Group<T>[] = [];
  const folded = new Set<string>();
  let current: string | undefined;
  let lines: Array<{ row: T; id: string; line: HTMLElement }> = [];

  const cellClass = (column: Column<T>) =>
    [
      "zest-table-cell",
      column.end && "zest-table-end",
      column.optional && "zest-table-optional",
    ]
      .filter(Boolean)
      .join(" ");

  function header() {
    const line = doc.createElement("div");
    line.className = "zest-table-head";
    line.setAttribute("role", "row");
    for (const column of columns) {
      const cell = doc.createElement("div");
      cell.className = cellClass(column);
      cell.setAttribute("role", "columnheader");
      if (column.sort) {
        const active = sort.id === column.id;
        cell.setAttribute(
          "aria-sort",
          active ? (sort.descending ? "descending" : "ascending") : "none",
        );
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "zest-table-sort";
        button.textContent = column.title;
        button.dataset.focus = `sort-${column.id}`;
        if (active) {
          const mark = icon(doc, "chevron", 10);
          mark.setAttribute(
            "class",
            `zest-icon zest-table-${sort.descending ? "down" : "up"}`,
          );
          button.append(mark);
        }
        button.addEventListener(
          "click",
          guard("workbench sort", () => {
            // Numbers are looked at from the largest, names from the first.
            sort.descending = active ? !sort.descending : !!column.end;
            sort.id = column.id;
            paint();
            (
              node.querySelector(
                `[data-focus="sort-${column.id}"]`,
              ) as HTMLElement | null
            )?.focus();
          }),
        );
        cell.append(button);
      } else cell.textContent = column.title;
      line.append(cell);
    }
    return line;
  }

  function sorted(rows: T[]) {
    const by = columns.find((column) => column.id === sort.id)?.sort;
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
    node.textContent = "";
    node.append(header());
    lines = [];
    for (const group of groups) {
      if (!group.rows.length) continue;
      if (group.title) node.append(groupLine(group, group.title));
      if (folded.has(group.id)) continue;
      const body = doc.createElement("div");
      body.className = "zest-table-body";
      body.setAttribute("role", "rowgroup");
      for (const row of sorted(group.rows)) body.append(rowLine(row));
      node.append(body);
    }
    mark();
  }

  function groupLine(group: Group<T>, title: string) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-table-group";
    button.dataset.focus = `group-${group.id}`;
    button.setAttribute("aria-expanded", String(!folded.has(group.id)));
    const count = doc.createElement("span");
    count.className = "zest-table-count";
    count.textContent = String(group.rows.length);
    button.append(icon(doc, "chevron", 12), doc.createTextNode(title), count);
    button.addEventListener(
      "click",
      guard("workbench group", () => {
        if (!folded.delete(group.id)) folded.add(group.id);
        paint();
        (
          node.querySelector(
            `[data-focus="group-${group.id}"]`,
          ) as HTMLElement | null
        )?.focus();
      }),
    );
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
        if (!event.button) select(id);
      }),
    );
    line.addEventListener(
      "dblclick",
      guard("workbench row open", () => options.open(row)),
    );
    line.addEventListener("keydown", (event) => move(event as KeyboardEvent));
    lines.push({ row, id, line });
    return line;
  }

  function move(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const at = lines.findIndex(({ id }) => id === current);
    if (event.key === "Enter" && at >= 0) {
      event.preventDefault();
      options.open(lines[at].row);
      return;
    }
    const next =
      event.key === "ArrowDown"
        ? at + 1
        : event.key === "ArrowUp"
          ? at - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? lines.length - 1
              : -1;
    if (next < 0 || next >= lines.length) return;
    event.preventDefault();
    select(lines[next].id);
    lines[next].line.focus();
  }

  /** One tab stop: the selected row, or the first when it is folded away. */
  function mark() {
    const stop = lines.some(({ id }) => id === current)
      ? current
      : lines[0]?.id;
    for (const { id, line } of lines) {
      line.setAttribute("aria-selected", String(id === current));
      line.tabIndex = id === stop ? 0 : -1;
    }
  }

  const find = () => {
    for (const group of groups)
      for (const row of group.rows) if (key(row) === current) return row;
    return undefined;
  };

  function select(id: string) {
    if (current === id) return;
    current = id;
    mark();
    options.selected(find());
  }

  return {
    node,
    get selected() {
      return find();
    },
    /** Replace the rows. The selection stays on its row, else moves to the first. */
    set(next: Group<T>[]) {
      const focused = lines.some(({ line }) => line === doc.activeElement);
      const top = node.scrollTop;
      groups = next;
      if (!find()) {
        const first = groups.find(
          ({ id, rows }) => rows.length && !folded.has(id),
        );
        current = first && key(sorted(first.rows)[0]);
      }
      paint();
      node.scrollTop = top;
      if (focused) lines.find(({ id }) => id === current)?.line.focus();
      options.selected(find());
    },
    select,
  };
}

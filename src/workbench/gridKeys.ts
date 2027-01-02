/** What the arrow keys stop at, and where it is: line, column, place in it. */
export interface Stop {
  node: HTMLElement;
  at: [line: number, column: number, place: number];
}

/**
 * One Tab stop for a whole grid, and the arrow keys in both directions. A
 * column may be empty in a line, or hold several stops.
 */
export class GridKeys<T extends Stop> {
  lines: T[][][] = [];
  /** the way in with Tab */
  tab?: T;
  private stops = new WeakMap<Node, T>();

  constructor(
    private readonly root: HTMLElement,
    /** false when everything is drawn */
    private readonly more: () => boolean = () => false,
  ) {}

  /** in a line that is being put together */
  add(line: T[][], column: number, stop: Omit<T, "at">, at: number) {
    const entry = { ...stop, at: [at, column, line[column].length] } as T;
    entry.node.tabIndex = -1;
    this.stops.set(entry.node, entry);
    line[column].push(entry);
  }

  of = (node: Node | null | undefined): T | undefined =>
    node ? this.stops.get(node) : undefined;

  enter(stop: T | undefined) {
    if (this.tab) this.tab.node.tabIndex = -1;
    this.tab = stop;
    if (stop) stop.node.tabIndex = 0;
  }

  /**
   * Everything is drawn anew after this. `again` finds the stop where the
   * reader was, or what is in its place now; `focus` goes back there if that is
   * where the keyboard was.
   */
  reset() {
    const { root, tab } = this;
    const active = root.contains(root.ownerDocument!.activeElement)
      ? (root.ownerDocument!.activeElement as HTMLElement)
      : undefined;
    const name = (active ?? tab?.node)?.dataset.focus;
    const place = (active ? this.of(active) : tab)?.at;
    this.lines = [];
    this.stops = new WeakMap();
    this.tab = undefined;
    let found: HTMLElement | undefined;
    return {
      again: () => {
        if (!name) return;
        found =
          root.querySelector<HTMLElement>(`[data-focus="${name}"]`) ??
          (place && this.near(place)?.node);
        const stop = this.of(found);
        if (stop) this.enter(stop);
      },
      focus: () => {
        if (active) (found ?? this.tab?.node)?.focus({ preventScroll: true });
      },
    };
  }

  /** The stop at a place, or the nearest one when there is none. */
  private near([at, column, place]: Stop["at"]): T | undefined {
    const line = this.lines[Math.min(at, this.lines.length - 1)];
    const cell = line?.[column]?.length ? line[column] : line?.flat();
    return cell?.[Math.min(place, cell.length - 1)];
  }

  next([at, column, place]: Stop["at"], key: string): T | undefined {
    const { lines, more } = this;
    const cells = lines[at];
    switch (key) {
      case "ArrowDown":
        if (cells[column][place + 1]) return cells[column][place + 1];
        for (let i = at + 1; i < lines.length || more(); i++)
          if (lines[i][column]?.length) return lines[i][column][0];
        return undefined;
      case "ArrowUp":
        if (place) return cells[column][place - 1];
        for (let i = at - 1; i >= 0; i--)
          if (lines[i][column]?.length) return lines[i][column].at(-1);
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
        return lines.find((line) => line[column]?.length)?.[column][0];
      case "End":
        while (more());
        return lines.findLast((line) => line[column]?.length)?.[column].at(-1);
    }
    return undefined;
  }
}

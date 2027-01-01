import { itemsViewOf, type LibraryHost } from "../host/library";
import { hideNotice, showNotice } from "../ui/notices";
import { listen } from "../utils/listen";
import { getString } from "../utils/locale";
import { refreshItemView } from "../views/itemFilter";
import { linkSymbol } from "./rules";

/** Papers in the list as it stands; rows opened under one don't count. */
function papersListed(host: LibraryHost): number {
  const papers = new Set<number>();
  for (const item of itemsViewOf(host)?.getSortedItems?.() ?? []) {
    try {
      papers.add((item.topLevelItem ?? item).id);
    } catch {
      papers.add(item.id);
    }
  }
  return papers.size;
}

/**
 * The line above the list while only papers with certain labels are in it,
 * whether they were picked in the tag tree or on a label. It counts what is
 * really there, so it stays right while the reader goes on searching.
 */
export class LabelNotice {
  private label = "";
  private drawn = "";
  private ended = false;
  private readonly off: (() => void) | undefined;

  constructor(
    private readonly host: LibraryHost,
    private readonly name: string,
    private readonly clear: () => void,
  ) {
    this.off = listen(itemsViewOf(host)?.onRefresh, "label notice", () =>
      this.draw(),
    );
  }

  /** Filter the list again, then say so. Several labels: papers with all. */
  async apply(paths: readonly string[]) {
    const link = linkSymbol();
    this.label = paths
      .map((path) => path.split(link).filter(Boolean).join(" / "))
      .join(" + ");
    await refreshItemView(this.host);
    this.draw();
  }

  private draw() {
    if (this.ended || !this.label) return;
    const { label } = this;
    const text = getString("label-filter-active", {
      args: { label, count: papersListed(this.host) },
    });
    if (text === this.drawn) return;
    this.drawn = text;
    showNotice(this.host, this.name, {
      kind: "filter",
      text,
      strong: label,
      action: {
        label: getString("notice-clear"),
        icon: "close",
        run: this.clear,
      },
    });
  }

  end() {
    this.ended = true;
    this.off?.();
    hideNotice(this.host, this.name);
  }
}

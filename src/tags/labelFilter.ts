import {
  collectionsViewOf,
  hostClosed,
  selectedRowsOf,
  type LibraryHost,
} from "../host/library";
import { listen } from "../utils/listen";
import { getPref } from "../utils/prefs";
import {
  activeItemFilters,
  refreshItemView,
  setItemFilter,
} from "../views/itemFilter";
import { compileTagBranches } from "./branchFilter";
import { LabelNotice } from "./filterNotice";
import { toggleBranch } from "./nestedTree";
import { linkSymbol } from "./rules";
import { cachedTags } from "./scope";
import { sameUse } from "./uses";

/**
 * "Only the papers with this label": what a click on a label in the list does.
 * While the tag tree is on screen the branch is picked there, so the two never
 * filter side by side. The line above the list says it either way.
 */

const NAME = "label";

interface Active {
  path: string;
  /** the collections selected when it was set; leaving them ends it */
  scope: string;
  notice: LabelNotice;
  off?: () => void;
}
const active = new Map<LibraryHost, Active>();

const scopeOf = (host: LibraryHost) =>
  selectedRowsOf(host)
    .map((row) => row?.id)
    .sort()
    .join("|");

export function toggleLabelFilter(
  host: LibraryHost,
  label: { tag: string; text: string },
) {
  if (toggleBranch(host, label.text)) return;
  const same = active.get(host)?.path === label.text;
  clearLabelFilter(host);
  if (same) return;
  const matches = compileTagBranches({
    branches: [{ path: label.text, names: sameUse(label.tag) }],
    linkSymbol: linkSymbol(),
    matchRule: String(getPref("textTags.match") || "#"),
  });
  const installed = setItemFilter(host, NAME, (items) =>
    items.filter((item) => matches(cachedTags(item, false))),
  );
  if (!installed) return;
  const filter: Active = {
    path: label.text,
    scope: scopeOf(host),
    notice: new LabelNotice(host, NAME, () => clearLabelFilter(host)),
  };
  active.set(host, filter);
  filter.off = listen(collectionsViewOf(host)?.onSelect, "label filter", () => {
    if (active.get(host) === filter && scopeOf(host) !== filter.scope)
      clearLabelFilter(host);
  });
  void filter.notice.apply([label.text]);
}

export function clearLabelFilter(host: LibraryHost) {
  const filter = active.get(host);
  filter?.notice.end();
  filter?.off?.();
  active.delete(host);
  if (!activeItemFilters(host).includes(NAME)) return;
  setItemFilter(host, NAME, null);
  if (addon.data.alive && !hostClosed(host)) void refreshItemView(host);
}

/** plugin shutdown: the filters themselves go with the pipeline */
export function clearAllLabelFilters() {
  for (const host of [...active.keys()]) clearLabelFilter(host);
}

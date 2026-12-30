import {
  collectionsViewOf,
  hostClosed,
  selectedRowsOf,
  type LibraryHost,
} from "../host/library";
import { hideNotice, showNotice } from "../ui/notices";
import { listen } from "../utils/listen";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import {
  activeItemFilters,
  refreshItemView,
  setItemFilter,
} from "../views/itemFilter";
import { compileTagBranches } from "./branchFilter";
import { toggleBranch } from "./nestedTree";
import { linkSymbol } from "./rules";
import { cachedTags } from "./scope";
import { sameUse } from "./uses";

/**
 * "Only the papers with this label": what a click on a label in the list does.
 * While the tag tree is on screen the branch is picked there, so there is one
 * place that shows and clears it. Otherwise the line above the list does both.
 */

const NAME = "label";

interface Active {
  path: string;
  /** the collections selected when it was set; leaving them ends it */
  scope: string;
  count: number;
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
  const filter: Active = { path: label.text, scope: scopeOf(host), count: 0 };
  const installed = setItemFilter(host, NAME, (items) => {
    const kept = items.filter((item) => matches(cachedTags(item, false)));
    if (kept.length !== filter.count) {
      filter.count = kept.length;
      if (active.get(host) === filter) announce(host, filter);
    }
    return kept;
  });
  if (!installed) return;
  active.set(host, filter);
  filter.off = listen(collectionsViewOf(host)?.onSelect, "label filter", () => {
    if (active.get(host) === filter && scopeOf(host) !== filter.scope)
      clearLabelFilter(host);
  });
  void refreshItemView(host);
}

function announce(host: LibraryHost, { path, count }: Active) {
  const label = path.split(linkSymbol()).filter(Boolean).join(" / ");
  showNotice(host, NAME, {
    kind: "filter",
    text: getString("label-filter-active", { args: { label, count } }),
    strong: label,
    action: {
      label: getString("notice-clear"),
      icon: "close",
      run: () => clearLabelFilter(host),
    },
  });
}

export function clearLabelFilter(host: LibraryHost) {
  hideNotice(host, NAME);
  active.get(host)?.off?.();
  active.delete(host);
  if (!activeItemFilters(host).includes(NAME)) return;
  setItemFilter(host, NAME, null);
  if (addon.data.alive && !hostClosed(host)) void refreshItemView(host);
}

/** plugin shutdown: the filters themselves go with the pipeline */
export function clearAllLabelFilters() {
  for (const host of [...active.keys()]) clearLabelFilter(host);
}

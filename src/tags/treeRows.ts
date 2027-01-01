import { windowOf } from "../host/library";
import { hueClass, type Hue } from "../ui/hues";
import { icon } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { tagHue } from "./hue";
import { showTagContextMenu } from "./menu";
import { linkSymbol, ruleFor } from "./rules";
import type { TagNode } from "./tree";
import { SORTS, type TreeState } from "./treeState";

/** The rows of the nested tag tree, drawn from what the state holds. */

export function setTabStop(state: TreeState, row: HTMLElement) {
  if (state.tabStop === row) return;
  if (state.tabStop) state.tabStop.tabIndex = -1;
  row.tabIndex = 0;
  state.tabStop = row;
  state.focusPath = row.getAttribute("data-tag") || undefined;
}

export function render(state: TreeState) {
  const doc = windowOf(state.host).document;
  const body = state.body;
  const hadFocus = !!doc.activeElement && body.contains(doc.activeElement);
  // In a background chrome window focus() can update activeElement without
  // dispatching focus yet. Read the actual row before replacing its DOM.
  if (hadFocus) {
    const path = doc.activeElement?.getAttribute("data-tag");
    if (path) state.focusPath = path;
  }
  const scroller = body.parentElement!;
  const scrollTop = scroller.scrollTop;
  body.textContent = "";
  // Zotero's own "Display All Tags in This Library" switch (tag selector ≡
  // menu) decides this for the tree too — one setting, not two
  const showAll = !!Zotero.Prefs.get(
    "extensions.zotero.tagSelector.displayAllTags",
    true,
  );

  const query = state.query;
  const matching = new Map<TagNode, boolean>();
  const matches = (node: TagNode): boolean => {
    if (!query) return true;
    if (!matching.has(node))
      matching.set(
        node,
        node.name.toLowerCase().includes(query) || node.children.some(matches),
      );
    return matching.get(node)!;
  };

  const pickedBelow = (node: TagNode): boolean =>
    !!state.selection.size &&
    node.children.some(
      (child) => state.selection.has(child.name) || pickedBelow(child),
    );

  const { rows, rowByPath } = state;
  rows.length = 0;
  rowByPath.clear();
  state.tabStop = undefined;
  const link = linkSymbol();
  const markOf = (node: TagNode) => ({
    hue: tagHue(node.name, link, node.color),
    emoji: ruleFor(node.name, link)?.emoji,
  });
  // A branch says its colour once. Below it a dot means "another colour", and
  // where one of the tags has one, those beside it do too, so they line up.
  const addNodes = (
    nodes: TagNode[],
    depth: number,
    parent?: { row: HTMLElement; hue: Hue },
  ) => {
    const shown = nodes.filter(matches);
    const marks = shown.map(markOf);
    const marked = marks.some(({ hue, emoji }) => emoji || hue !== parent?.hue);
    shown.forEach((node, i) => addNode(node, depth, marks[i], marked, parent));
  };
  const addNode = (
    node: TagNode,
    depth: number,
    { hue, emoji }: ReturnType<typeof markOf>,
    marked: boolean,
    parent?: { row: HTMLElement; hue: Hue },
  ) => {
    const { names: realNames, inView } = state.branches.get(node.name)!;
    const selected = state.selection.has(node.name);
    // a search always opens the branches that contain a hit
    const collapsed = query ? false : (state.collapsed.get(node.name) ?? true);

    const row = doc.createElement("div");
    row.className = "zest-tagtree-row";
    row.style.setProperty("--zest-tag-depth", String(Math.min(depth, 7)));
    row.classList.toggle("zest-tagtree-branch", !!node.children.length);
    if (selected) row.classList.add("selected");
    // folded away with something picked in it
    else if (collapsed && pickedBelow(node))
      row.classList.add("zest-tagtree-holds");
    if (!inView && !selected) row.classList.add("dim");
    row.setAttribute("data-tag", node.name);
    // Zotero's own tag selector is keyboard operable, and this tree REPLACES
    // it — so it carries the same contract: one tab stop for the whole tree,
    // arrow keys to move, Enter/Space to select.
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-level", String(depth + 1));
    row.setAttribute("aria-selected", selected ? "true" : "false");
    if (node.children.length) {
      row.setAttribute("aria-expanded", collapsed ? "false" : "true");
    }
    row.tabIndex = -1;
    row.addEventListener("focus", () => {
      if (rowByPath.get(node.name)?.row === row) setTabStop(state, row);
    });

    const twisty = doc.createElement("span");
    twisty.className = "zest-tagtree-twisty";
    if (node.children.length) {
      twisty.appendChild(icon(doc, "chevron", 14));
      twisty.addEventListener(
        "click",
        guard("tag twisty", (ev: Event) => {
          ev.stopPropagation();
          state.focusPath = node.name;
          state.collapsed.set(node.name, !collapsed);
          render(state);
          focusTreePath(state, node.name);
        }),
      );
    }
    row.appendChild(twisty);

    if (marked) {
      const mark = doc.createElement("span");
      mark.className = emoji
        ? "zest-tagtree-emoji"
        : `zest-dot ${hueClass(hue)}`;
      if (emoji) mark.textContent = emoji;
      row.appendChild(mark);
    }

    const label = doc.createElement("span");
    label.className = "zest-tagtree-label";
    label.textContent = node.segment;
    row.appendChild(label);

    const num = doc.createElement("span");
    num.className = "zest-tagtree-num";
    num.textContent = String(node.total);
    row.appendChild(num);

    row.title = getString("tags-row-tip", {
      args: { path: node.name, items: node.total, tags: realNames.size },
    });

    // The rows work on while the tags are read again, which every change of
    // the list sets off: a second tag picked right after the first one counts.
    const usable = showAll || inView || selected;
    if (!usable) row.classList.add("disabled");
    row.setAttribute("aria-disabled", String(!usable));
    row.addEventListener(
      "click",
      guard("tag click", () => {
        if (usable) state.on.pick(node, realNames);
      }),
    );
    row.addEventListener(
      "contextmenu",
      guard("tag context", (ev: MouseEvent) => {
        ev.preventDefault();
        showTagContextMenu(windowOf(state.host), {
          node,
          realNames: [...realNames],
          libraryID: state.libraryID,
          linkSymbol: linkSymbol(),
          screenX: ev.screenX,
          screenY: ev.screenY,
          onChanged: () => state.on.changed(),
        });
      }),
    );
    rowByPath.set(node.name, { row, index: rows.length, parent: parent?.row });
    rows.push(row);
    if (!collapsed) addNodes(node.children, depth + 1, { row, hue });
  };

  if (!state.failed) addNodes(state.nodes, 0);
  for (const r of rows) body.appendChild(r);

  body.setAttribute("role", "tree");
  body.setAttribute("aria-label", getString("tags-tree-label"));
  body.setAttribute("aria-multiselectable", "true");
  body.setAttribute("aria-busy", String(state.loading));
  // the remembered row keeps the tab stop across re-renders; if it is gone
  // (collapsed away, filtered out) the first row takes it
  let focusPath = state.focusPath;
  let tabStop = rowByPath.get(focusPath ?? "")?.row;
  while (!tabStop && focusPath?.includes(linkSymbol())) {
    focusPath = focusPath.slice(0, focusPath.lastIndexOf(linkSymbol()));
    tabStop = rowByPath.get(focusPath)?.row;
  }
  tabStop ??= rows[0];
  if (tabStop) {
    setTabStop(state, tabStop);
    if (hadFocus) tabStop.focus({ preventScroll: true });
  }

  if (!rows.length) {
    const empty = doc.createElement("div");
    empty.className = "zest-tagtree-empty";
    empty.textContent = getString(
      state.loading
        ? "tags-loading"
        : state.failed
          ? "tags-load-failed"
          : query
            ? "tags-no-results"
            : "tags-empty",
    );
    if (state.failed) {
      const retry = doc.createElement("button");
      retry.type = "button";
      retry.className = "zest-btn zest-btn-fill zest-tagtree-retry";
      retry.textContent = getString("tags-retry");
      retry.addEventListener(
        "click",
        guard("tag retry", () => state.on.retry()),
      );
      empty.appendChild(retry);
    }
    body.appendChild(empty);
  }
  scroller.scrollTop = scrollTop;
  syncControls(state);
}

export function syncControls(state: TreeState) {
  const sort = state.root.querySelector<HTMLButtonElement>(".zest-sort");
  if (sort) {
    const mode =
      SORTS.find((mode) => mode === getPref("nestedTags.sort")) ?? "az";
    sort.title = getString(`tags-sort-${mode}`);
    sort.setAttribute("aria-label", sort.title);
    sort.disabled = !state.rows.length;
  }
  const collapse =
    state.root.querySelector<HTMLButtonElement>(".zest-collapse");
  if (collapse) {
    const branches = [...state.branches.values()].filter(
      (b) => b.node.children.length,
    );
    const open = branches.some(
      (b) => state.collapsed.get(b.node.name) === false,
    );
    collapse.title = getString(open ? "tags-collapse-all" : "tags-expand-all");
    collapse.setAttribute("aria-label", collapse.title);
    collapse.disabled = !branches.length || !!state.query || state.failed;
  }
}

export function focusTreePath(state: TreeState, path: string) {
  state.rowByPath.get(path)?.row.focus();
}

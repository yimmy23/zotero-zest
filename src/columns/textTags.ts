import { drawingItemsView, hostOfNode } from "../host/library";
import { toggleLabelFilter } from "../tags/labelFilter";
import { tagHue } from "../tags/hue";
import { parseTagRule } from "../tags/match";
import { linkSymbol } from "../tags/rules";
import { useOfTag } from "../tags/uses";
import { badge, badgeRow } from "../ui/marks";
import type { Hue } from "../ui/hues";
import { getPref } from "../utils/prefs";
import { getString } from "../utils/locale";
import { clearTimeout, setTimeout } from "../utils/timers";
import { isPlainClick, makeCell, rowItem, type ColumnSpec } from "./registry";

/**
 * "Labels" column: the tags the match rule picks, and what the paper is used
 * for, as coloured labels. A label carries the last part of a nested tag; the
 * whole path is in its tooltip. The colour rules are in tags/hue.ts.
 */

export interface TextTag {
  tag: string;
  /** the tag as the match rule shows it, nesting included */
  text: string;
  /** its colour in Zotero, if it has one */
  color: string;
}
export interface TagLabel extends TextTag {
  /** last part of the path, which is what the label says */
  leaf: string;
  hue: Hue;
}

export function tagLabelsOf(item: Zotero.Item): TagLabel[] {
  const matcher = parseTagRule(getPref("textTags.match") as string);
  const link = linkSymbol();
  const colors = Zotero.Tags.getColors(item.libraryID) as Map<
    string,
    { color: string; position: number }
  >;
  let tags: Array<{ tag: string }>;
  try {
    tags = item.getTags();
  } catch {
    return [];
  }
  const out: TagLabel[] = [];
  for (const { tag } of tags) {
    const text = matcher.test(tag);
    if (text === null) continue;
    const color = colors.get(tag)?.color ?? "";
    out.push({
      tag,
      text,
      color,
      // Zest's own use labels nest with "/" whatever the reader nests with
      leaf:
        text
          .split(useOfTag(tag) ? "/" : link)
          .filter(Boolean)
          .at(-1) ?? text,
      hue: tagHue(text, link, color),
    });
  }
  const order = ({ tag }: TagLabel) =>
    useOfTag(tag) ? -1 : (colors.get(tag)?.position ?? 99);
  return out.sort((a, b) => order(a) - order(b) || a.text.localeCompare(b.text));
}

/** The same tags for templates and scripts (see api.ts). */
export function textTagsOf(item: Zotero.Item): TextTag[] {
  return tagLabelsOf(item).map(({ tag, text, color }) => ({
    tag,
    text,
    color,
  }));
}

export function textTagsColumn(): ColumnSpec {
  return {
    key: "texttags",
    label: getString("column-texttags"),
    width: 120,
    enabledPref: "extensions.zotero.zest.column.textTags.enable",
    dataProvider: (item) =>
      tagLabelsOf(item)
        .map((t) => t.text)
        .join(", "),
    renderCell: (index, data, column, _first, doc) => {
      const { cell, textSpan } = makeCell(doc, column, "texttags");
      if (!data) return cell;
      const item = rowItem(doc, index);
      const labels = item ? tagLabelsOf(item) : [];
      if (!labels.length) {
        textSpan.textContent = data;
        return cell;
      }
      const view = drawingItemsView(doc.defaultView);
      const row = badgeRow(
        doc,
        labels.map((label) => {
          const node = badge(doc, label.leaf, label.hue, label.text);
          filterOnClick(node, label, view);
          return node;
        }),
      );
      cell.insertBefore(row, textSpan);
      textSpan.textContent = data;
      textSpan.classList.add("zest-visually-hidden");
      return cell;
    },
  };
}

/** longer than the pause inside a double-click, which opens the paper */
const DOUBLE_CLICK = 280;

/**
 * On the row that is selected already, a click on a label shows only the
 * papers that carry it. The first click on a row still selects it, a double
 * click still opens it, and modified clicks stay Zotero's.
 */
function filterOnClick(node: HTMLElement, label: TagLabel, view: any) {
  let armed = false;
  let timer: number | undefined;
  node.addEventListener("mousedown", (ev: MouseEvent) => {
    armed =
      ev.detail < 2 &&
      isPlainClick(ev) &&
      view?.selection?.count === 1 &&
      !!node.closest(".row")?.classList.contains("selected");
    // Zotero would draw the row again before the button comes up.
    if (armed) ev.stopPropagation();
  });
  node.addEventListener("mouseup", (ev: MouseEvent) => {
    if (!armed || !isPlainClick(ev)) return;
    armed = false;
    ev.stopPropagation();
    const win = node.ownerDocument?.defaultView;
    const host = win && hostOfNode(win, node);
    if (!host) return;
    timer = setTimeout(() => toggleLabelFilter(host, label), DOUBLE_CLICK);
  });
  node.addEventListener("dblclick", () => clearTimeout(timer));
}

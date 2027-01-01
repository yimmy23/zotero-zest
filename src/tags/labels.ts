import type { Hue } from "../ui/hues";
import { getPref } from "../utils/prefs";
import { tagHue } from "./hue";
import { parseTagRule } from "./match";
import { linkSymbol } from "./rules";
import { useOfTag } from "./uses";

/** A tag as Zest shows it, the same on every surface. */
export interface TagLabel {
  tag: string;
  /** the tag as the match rule shows it, nesting included */
  text: string;
  /** last part of the path, which is what the label says */
  leaf: string;
  /** its colour in Zotero, if it has one */
  color: string;
  hue: Hue;
}

/**
 * The tags the match rule picks, or `all` of them. Coloured ones come first, in
 * Zotero's order; what the paper is used for comes before everything.
 */
export function labelsOf(
  libraryID: number,
  tags: Iterable<string>,
  all = false,
): TagLabel[] {
  const matcher = parseTagRule(getPref("textTags.match") as string);
  const link = linkSymbol();
  const colors = Zotero.Tags.getColors(libraryID) as Map<
    string,
    { color: string; position: number }
  >;
  const out: TagLabel[] = [];
  for (const tag of tags) {
    const text = matcher.test(tag) ?? (all ? tag : null);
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
  return out.sort(
    (a, b) => order(a) - order(b) || a.text.localeCompare(b.text),
  );
}

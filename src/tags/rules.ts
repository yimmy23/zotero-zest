import { MAX_EMOJI_LENGTH, zestConfig, type TagRule } from "../core/config";
import { getPref } from "../utils/prefs";
import { BADGE_COLOR_DEFAULT } from "../ui/palette";

/**
 * Local tag rules: colour + emoji for a tag PREFIX.
 *
 * Zotero itself only has nine colour slots (`Zotero.Tags.setColor`, position
 * 0–8) and colours are per exact tag. Nested workflows need more than nine
 * and want a whole branch ("Method/…") to share a colour, so Zest keeps its
 * own prefix rules in zest-config.json and *layers* them under Zotero's:
 *
 *   Zotero tag colour  >  longest matching Zest prefix rule  >  default colour
 *
 * Nothing here writes to Zotero. Promoting a rule to a real Zotero colour (so
 * it also shows in the item tree's own swatches) is an explicit user action in
 * the tag tree's context menu.
 */

export interface ResolvedTagStyle {
  color: string;
  textColor?: string;
  emoji?: string;
  /** true when the colour came from Zotero's own tag colours */
  native: boolean;
}

let rulesCache: TagRule[] | null = null;
let rulesVersion = 0;

zestConfig.onChange(() => {
  rulesCache = null;
  rulesVersion++;
});

/** rules sorted longest-prefix-first so the most specific rule wins */
export function tagRules(): TagRule[] {
  if (!rulesCache) {
    rulesCache = [...zestConfig.get().tagRules].sort(
      (a, b) => b.prefix.length - a.prefix.length,
    );
  }
  return rulesCache;
}

/** bump on every rule change — callers use it to invalidate their caches */
export function tagRulesVersion(): number {
  return rulesVersion;
}

/** the rule set on exactly this branch, not one it inherits */
export function ownRule(prefix: string): TagRule | undefined {
  return tagRules().find((r) => r.prefix === prefix);
}

/**
 * What the branch's own rule and its ancestors' add up to. Colour and emoji are
 * inherited separately, so an emoji on a child keeps the parent's colour. A
 * rule covers whole segments: "ML" styles "ML/Vision" but not "MLOps".
 */
export function ruleFor(
  tag: string,
  link: string,
): Omit<TagRule, "prefix"> | undefined {
  const rules = tagRules().filter(
    ({ prefix }) =>
      tag === prefix ||
      tag.startsWith(prefix.endsWith(link) ? prefix : prefix + link),
  );
  if (!rules.length) return undefined;
  const colored = rules.find((r) => r.color);
  return {
    color: colored?.color,
    textColor: (colored ?? rules.find((r) => r.textColor))?.textColor,
    emoji: rules.find((r) => r.emoji)?.emoji,
  };
}

export function resolveTagStyle(
  tag: string,
  nativeColors: Map<string, { color: string; position: number }>,
  link: string,
): ResolvedTagStyle {
  const native = nativeColors.get(tag)?.color;
  const rule = ruleFor(tag, link);
  return {
    color:
      native ||
      rule?.color ||
      (getPref("textTags.color") as string) ||
      BADGE_COLOR_DEFAULT,
    textColor: rule?.textColor,
    emoji: rule?.emoji,
    native: !!native,
  };
}

export function setTagRule(prefix: string, patch: Partial<TagRule>) {
  zestConfig.update((draft) => {
    const existing = draft.tagRules.find((r) => r.prefix === prefix);
    if (existing) Object.assign(existing, patch, { prefix });
    else draft.tagRules.push({ prefix, ...patch });
    // clearing the last property must not leave an empty rule behind
    draft.tagRules = draft.tagRules.filter(
      (r) => r.prefix !== prefix || r.color || r.textColor || r.emoji,
    );
  });
}

/**
 * Give a renamed branch the style it had. Rules are shared by every library
 * while a rename touches one, so the old rules stay for the others, and a
 * style the target already has wins.
 */
export function copyTagRules(from: string, to: string, link: string) {
  const known = new Set(tagRules().map((r) => r.prefix));
  const copies = tagRules()
    .filter((r) => r.prefix === from || r.prefix.startsWith(from + link))
    .map((r) => ({ ...r, prefix: to + r.prefix.slice(from.length) }))
    .filter((r) => !known.has(r.prefix));
  if (!copies.length) return;
  zestConfig.update((draft) => {
    draft.tagRules.push(...copies);
  });
}

export function removeTagRule(prefix: string) {
  zestConfig.update((draft) => {
    draft.tagRules = draft.tagRules.filter((r) => r.prefix !== prefix);
  });
}

/** Up to four characters as a reader counts them: 👩‍🔬 is one, not five. */
export function shortEmoji(text: string): string {
  const segments = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(text.trim());
  let out = "";
  let count = 0;
  for (const { segment } of segments) {
    if (++count > 4 || out.length + segment.length > MAX_EMOJI_LENGTH) break;
    out += segment;
  }
  return out;
}

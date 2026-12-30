import { chosenHue } from "../ui/accent";
import { hueOf, HUES, type Hue } from "../ui/hues";
import { getPref, setPref } from "../utils/prefs";
import { ruleFor } from "./rules";
import { isUseBranch, USE_HUES, useOfTag } from "./uses";

/**
 * The hue a tag is drawn in, the same in the item list, the tag tree, the item
 * pane and the workbench:
 *
 *   its colour in Zotero  >  its branch's colour in Zest  >  what the paper is
 *   used for  >  one hue per top-level branch, given once and kept
 */
export function tagHue(path: string, link: string, native?: string): Hue {
  const use = useOfTag(path);
  return (
    hueOf(native) ??
    hueOf(ruleFor(path, link)?.color) ??
    (use && USE_HUES[use]) ??
    (isUseBranch(path) ? "gray" : undefined) ??
    chosenHue("textTags.color") ??
    branchHue(path.split(link).find(Boolean) ?? path)
  );
}

/** Never one that already means something among the labels beside it. */
const FREE: readonly Hue[] = [
  "indigo",
  "green",
  "orange",
  "magenta",
  "yellow",
  "plum",
];
/** a preference this long is written with a warning */
const ROOM = 3500;

let stored: string | undefined;
let given = new Map<string, Hue>();

/**
 * Branches seen first get different hues for as long as there are any left.
 * What a branch got is remembered, so it doesn't change when others come and go.
 */
function branchHue(name: string): Hue {
  const raw = String(getPref("tags.hues") || "{}");
  if (raw !== stored) {
    stored = raw;
    given = read(raw);
  }
  const known = given.get(name);
  if (known) return known;
  let sum = 0;
  for (const char of name) sum = (sum * 31 + char.codePointAt(0)!) % 9973;
  const first = sum % FREE.length;
  if (raw.length + name.length > ROOM) return FREE[first];
  const taken = new Map<Hue, number>();
  for (const hue of given.values()) taken.set(hue, (taken.get(hue) ?? 0) + 1);
  let hue = FREE[first];
  for (let i = 1; i < FREE.length; i++) {
    const other = FREE[(first + i) % FREE.length];
    if ((taken.get(other) ?? 0) < (taken.get(hue) ?? 0)) hue = other;
  }
  given.set(name, hue);
  stored = JSON.stringify(Object.fromEntries(given));
  setPref("tags.hues", stored);
  return hue;
}

function read(raw: string): Map<string, Hue> {
  try {
    return new Map(
      Object.entries(JSON.parse(raw)).filter((entry): entry is [string, Hue] =>
        (HUES as readonly unknown[]).includes(entry[1]),
      ),
    );
  } catch {
    return new Map();
  }
}

/**
 * The numbers of a passage that its cell shows in 证据分布. They are copied,
 * never calculated, and when in doubt there are none. Nothing here repeats
 * without a limit: 5,000 digits in a row once took a minute.
 */

const { raw } = String;
const either = (...all: string[]) => `(?:${all.join("|")})`;

/* ---- the parts, as sources of patterns ---- */

const NUMBER = raw`(?:(?<![\d.])[-−+])?(?:(?:\d{1,3}(?:,\d{3}){1,3}(?!\d)|(?<!\d)\d{1,9}(?!\d))(?:[.·]\d{1,9}(?!\d))?|(?<!\d)\.\d{1,9}(?!\d))`;
const DECIMAL = raw`(?<!\d)\d{1,9}[.·]\d{1,9}`;
const PERCENT = "(?: ?[%％])?";
const NAME = either(
  raw`\b[acs]?(?:HR|OR|RR|IRR|SHR|SMD|WMD|MD|AUC|ICC)s?\b`,
  raw`\b(?:[Hh]azard|[Oo]dds|[Rr]isk|[Rr]ate) ratios?\b`,
  raw`\b[Rr]elative risks?\b`,
  raw`\b(?:[Rr]isk|[Mm]ean|[Rr]ate) differences?\b`,
  "风险比|危险比|比值比|优势比|相对危险度|相对风险|均数差",
);
/** "F(2, 45) = 3.21", but not "d = 5 nm" */
const LETTER = raw`(?<![A-Za-z])(?:[rdgtzFbBβκ]|[ηχR][2²])(?:\s?\(\d+(?:, ?\d+)?\))? ?[=＝] ?${NUMBER}(?![.·]?\d| ?(?:[nµμmc]?m|[mk]?g|m?[lL]|s|h|°)(?![A-Za-z]))`;
const P = raw`(?<![A-Za-z])[Pp](?:[ -]?values?| ?值)? ?[:：]? ?[=＝<＜>＞≤≥] ?${NUMBER}(?: ?[×x] ?10 ?\^?[-−]?\d+)?`;
const INTERVAL = raw`\d\d(?:\.\d)? ?[%％] ?(?:CI|confidence intervals?|置信区间|可信区间)(?: ?[[(（]CI[\])）])?[^\d;；。]{0,4}?${NUMBER}${PERCENT}(?: ?[-–—−~～,，至到] ?| to | and )${NUMBER}${PERCENT}`;
/** the 95% of an interval is no result */
const LEVEL = raw`\d\d(?:\.\d)? ?[%％] ?(?:CI|confidence|置信|可信)`;
/** What follows a number that shares its unit; "Grade 3 and 30.5%" doesn't. */
const PAIR = either(
  raw`${PERCENT}(?: to | vs\.? | versus | ?[-–—−~～至到] ?)${NUMBER}`,
  raw`(?<=${DECIMAL})(?: and | ?[和与、] ?)${DECIMAL}`,
);

/* ---- what is looked for ---- */

const EFFECT = new RegExp(
  raw`(${NAME})((?:${LEVEL}|[^\d;；。]){0,70}?)(?!${LEVEL})(${NUMBER}${PERCENT}(?: (?:and|vs\.?|versus) ${NUMBER}(?! ?[%％\d])|[和与、]${NUMBER})?(?: ?[A-Za-zμ/]{1,8}(?= ?[(（[]))?)|${LETTER}`,
  "g",
);
/** right behind an effect, and of the same result */
const NEXT = new RegExp(
  raw`^[\s,，;；:：()（）[\]［］]{0,4}(${INTERVAL}|${P})`,
);
const SHARE = new RegExp(
  raw`${NUMBER}${PAIR}? ?(?:[%％‰]|percentage points?|个百分点|倍|-?fold\b)|${NUMBER} ?± ?${NUMBER}`,
  "g",
);
const NO_SHARE = new RegExp(
  either(
    INTERVAL,
    LEVEL,
    P,
    raw`I[2²] ?[=＝] ?\d{1,3}(?:\.\d+)? ?[%％]`,
    raw`(?<![\d.])(?:19|20)\d\d(?= to | ?[-–—至到] ?)`,
  ),
  "g",
);
/** in front of a share: who was let in, not what came out */
const BOUND =
  /(?:[≥≤<>＞＜]|\b(?:at least|at most|(?:more|less|greater|lower) than)|至少|不少于|大于|小于|超过) ?$/;
const SPAN = new RegExp(
  raw`(${NUMBER}${PAIR}?) ?(month|year|week|day|hour|个月|年|周|天|小时)s?(?![A-Za-z-])`,
  "g",
);
const NO_SPAN = new RegExp(raw`${LEVEL}[^)）\]］;；。]{0,40}`, "g");
const COMPARED = /\b(?:vs|versus|compared)\b|对比|对照/;
const ONE_P = new RegExp(P);

/* ---- finding them ---- */

/** The rest keeps its place. */
const blank = (text: string, what: RegExp) =>
  text.replace(what, (found) => " ".repeat(found.length));

function effects(text: string): string[] {
  const found: string[] = [];
  EFFECT.lastIndex = 0;
  for (let hit; (hit = EFFECT.exec(text));) {
    const [all, name, between, value] = hit;
    let result = name && between.length > 14 ? `${name} … ${value}` : all;
    for (let next; (next = NEXT.exec(text.slice(EFFECT.lastIndex)));) {
      EFFECT.lastIndex += next[0].length;
      result += `; ${next[1]}`;
    }
    found.push(result);
  }
  return found;
}

function shares(text: string): string[] {
  const left = blank(text, NO_SHARE);
  return [...left.matchAll(SHARE)]
    .filter(
      ({ index }) => !BOUND.test(left.slice(Math.max(0, index - 16), index)),
    )
    .map(([share]) => share);
}

/** Times of one unit, when they look like a result and not like a schedule. */
function times(text: string): string[] {
  const all = [...blank(text, NO_SPAN).matchAll(SPAN)].filter(
    ([, value, unit]) => unit !== "年" || !/^\d{4}$/.test(value),
  );
  const same = all.filter(([, , unit]) => unit === all[0][2]);
  const [first] = same;
  const last = same.at(-1);
  if (!last) return [];
  const passage = text.slice(first.index, last.index + last[0].length);
  const compared =
    COMPARED.test(passage) &&
    (same.length > 1 || /\b(?:vs|versus)\b/.test(first[1]));
  if (!compared && !same.some(([, value]) => /[.·]/.test(value))) return [];
  // the unit once, behind the last one that is shown
  const shown = Math.min(same.length, SHOWN);
  return same.map(([whole, value], i) => (i < shown - 1 ? value : whole));
}

const SHOWN = 3;
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** From the passage, or else the reader's comment; "" when there is nothing. */
export function keyFigure(passage: string, comment = ""): string {
  const text = tidy(passage);
  const note = tidy(comment);
  const ways = [
    () => effects(text),
    () => shares(text),
    () => times(text),
    () => ONE_P.exec(text)?.slice(0, 1) ?? [],
    () => effects(note),
    () => shares(note),
  ];
  for (const find of ways) {
    const found = find();
    if (found.length)
      return (
        found.slice(0, SHOWN).join(" · ") + (found.length > SHOWN ? " …" : "")
      );
  }
  return "";
}

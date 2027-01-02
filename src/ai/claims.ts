/**
 * Is everything in a sentence that can be compared also in the passages it
 * rests on? Numbers, names with a number in them, and quoted words. What the
 * sentence makes of them, no check can tell.
 */

/** Text extraction breaks words, lines and quotes differently every time. */
export const flatten = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u00ad\u200b-\u200f\u2060\ufeff"'`‘’“”„«»\-‐-―−]+/g, "");

const ONES =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SMALL = `(?:(?:${TENS.join("|")})(?:[- ](?:${ONES.slice(0, 9).join("|")}))?|${ONES.join("|")})`;
/** what the trials of a sentence are, before they are trials */
const KINDS =
  "(?:(?!(?:of|in|from|the|with|for|and|to|at|per|by|than|vs|patients?|groups?|arms?|cycles?|doses?|times|days?|weeks?|months?|years?)\\b)(?:[a-z][\\w-]*|(?<=phase )\\d[ab]?),? ){0,5}";
const STUDIES =
  "(?:trials?|stud(?:y|ies)|papers?|RCTs?|meta-analys[ei]s|articles?)\\b";
/** "one did, one did not" and "the two groups" count nothing of the passage's */
const NUMBER = new RegExp(
  `\\b(?:(?:(${SMALL}|an?|\\d+) (hundred|thousand)(?: (?:and )?(${SMALL}))?)|(one)(?= (?:${KINDS}${STUDIES}|(?:cycle|dose|year|month|week|day|patient|percent|%)))|two(?! (?:groups|arms))|(?!(?:one|two)\\b)${SMALL})\\b`,
  "gi",
);
function english(word: string): number {
  const [first, second] = word.toLowerCase().split(/[- ]/);
  const tens = TENS.indexOf(first);
  return tens < 0
    ? ONES.indexOf(first) + 1
    : 20 + tens * 10 + (second ? ONES.indexOf(second) + 1 : 0);
}
const counted = (all: string, count = "", unit = "", rest = "") =>
  String(
    unit
      ? (/^\d/.test(count) ? Number(count) : english(count) || 1) *
          (/^h/i.test(unit) ? 100 : 1000) +
          (rest ? english(rest) : 0)
      : english(all),
  );

const DIGITS = "〇一二三四五六七八九";
const HAN = "[〇零一二两三四五六七八九十百千万]";
/** 二十四, 两百 and 二〇二二 */
function chinese(text: string): string {
  const digit = (one: string) =>
    one === "两" ? 2 : one === "零" ? 0 : DIGITS.indexOf(one);
  if (!/[十百千万]/.test(text)) return [...text].map(digit).join("");
  let all = 0;
  let part = 0;
  let last = 0;
  for (const one of text) {
    const unit = { 十: 10, 百: 100, 千: 1000 }[one];
    if (one === "万") {
      all += (part + last || 1) * 10_000;
      part = last = 0;
    } else if (unit) {
      part += (last || 1) * unit;
      last = 0;
    } else last = digit(one);
  }
  return String(all + part + last);
}

/**
 * One way to write it: 0·52 and .52 are 0.52, 1,234 is 1234, "four" and 四个
 * are 4, "2.3-fold" is 2.3 倍, "ninety percent" and 百分之九十 are 90%.
 */
const even = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/(?<=\d)[·∙⋅](?=\d)/g, ".")
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/(?<![\d.])\.(?=\d)/g, "0.")
    .replace(
      new RegExp(`\\b(${SMALL})[- ]?fold\\b`, "gi"),
      (_, count) => `${english(count)}倍`,
    )
    .replace(
      /(?<=\d)[- ]?(?:fold|times(?! (?:an?|per|each|every|daily|weekly|in)\b))\b/gi,
      "倍",
    )
    .replace(/percentage points?/gi, "个百分点")
    .replace(/\bhalf\b/gi, "一半")
    .replace(NUMBER, counted)
    .replace(/ ?\bper ?cent\b/gi, "%")
    .replace(
      new RegExp(
        `百分之 ?(?:(\\d+(?:\\.\\d+)?)|(${HAN}+)(?:点(${HAN}+))?)`,
        "g",
      ),
      (_, digits, whole, part) =>
        `${digits ?? chinese(whole) + (part ? `.${chinese(part)}` : "")}%`,
    )
    // only before something counted, and never 一 alone (一个条件), the two
    // groups of a trial or the second of something
    .replace(
      new RegExp(
        `(?<![第数几]|${HAN})(?!一(?!${HAN})|二次分析)${HAN}+(?=(?:[个项篇月周天次倍例名位种人岁剂家]|小时|年(?!级))(?!组))`,
        "g",
      ),
      chinese,
    );

interface Figure {
  sign: string;
  value: number;
  share: boolean;
  /** of time, or people; "" when it doesn't say */
  unit: string;
}

const UNITS: ReadonlyArray<[string, RegExp]> = [
  ["month", /^[- ]?(?:个?月|months?\b)/i],
  ["week", /^[- ]?(?:个?周|个?星期|weeks?\b)/i],
  ["day", /^[- ]?(?:天|日|days?\b)/i],
  ["year", /^[- ]?(?:年|岁|years?\b)/i],
  ["hour", /^[- ]?(?:个?小时|hours?\b)/i],
  [
    "person",
    /^ ?(?:[例名位]|个?患者|patients?\b|participants?\b|people\b|adults?\b)/i,
  ],
];
const unitAt = (text: string) =>
  UNITS.find(([, name]) => name.test(text))?.[0] ?? "";

function figures(value: string): Figure[] {
  const found = [...value.matchAll(/([<>≤≥=]?) ?(\d+(?:\.\d+)?)( ?%)?/g)];
  const all: Figure[] = [];
  for (let i = found.length - 1; i >= 0; i--) {
    const { 0: text, 1: sign, 2: number, 3: share, index } = found[i];
    const end = index + text.length;
    const next = found[i + 1];
    const between = next ? value.slice(end, next.index) : value.slice(end);
    // "62.4 vs 40.6%": the first one is a share as well; so is a time
    const same =
      !!next && /^ ?(?:[-–—~至到和与]|to|vs\.?|versus|and|or) ?$/.test(between);
    all.unshift({
      sign,
      value: Number(number),
      share: !!share || (same && all[0].share),
      unit: share
        ? ""
        : unitAt(value.slice(end, end + 16)) || (same ? all[0].unit : ""),
    });
  }
  return all;
}

/** Calculated, estimated, or votes counted: never in a passage by accident. */
const MADE =
  /(?:多数|大部分|少数|半数以上)的?(?:随机|对照|临床)*(?:研究|试验|文献|论文)|\b(?:most|majority of|few)(?: of)?(?: the)? (?:stud|trial|paper)|一半|过半|近半(?!年|个|月|天|小时)|半数|减半|对半|翻倍|翻番|[加成]倍|倍增|一倍|[二三四五六七八九十]分之[一二三四五六七八九]|[一二两三四五六七八九]成(?![熟立为果本功分员年人])|\d+(?:\.\d+)? ?倍|百分点|[数几](?:十|百|千|万)(?=[个项篇例名位人])|\b(?:halved|doubled|doubling|tripled|quadrupled|twice|(?:\d|one)[- ](?:thirds?|quarters?|fifths?)|an? (?:third|fifth|tenth) of|quarter|hundreds|thousands|dozens?)\b/gi;
/** "两项试验": as many as the sentence rests on, or what a passage says */
const KIND =
  "(?:随机|对照|临床|大型|多中心|独立|不同|[Ⅰ-ⅣIV\\d一二三四]+ ?期)*";
const STUDY = "(?:试验|研究|文献|论文|RCTs?)";
const MIXED = "(?:(?!指标|终点|结局|结果|患者|在)[^，。；：！？,.;]){0,20}?";
const COUNTED = new RegExp(
  `(?<![\\d.])(\\d+)(?= ?(?:[项篇]${MIXED}|个?${KIND})的?${STUDY}| ${KINDS}${STUDIES})`,
  "gi",
);
/** "其中两项", "two found it": some of those that were counted */
const SOME =
  /(?<![\d.])(\d+)(?= ?[项篇](?!指标|终点|结局|结果)| (?:of (?:the )?[\d ]|found|did|show|report|had|were|was|saw|observ|demonstrat|suggest|improv|prolong|favou?r))/gi;
/** what the sentence itself lists: "时机和人群两个因素" */
const LISTED =
  /(?<![\d.])[23](?= ?(?:[个项种]|大)?(?:关键|主要|重要|不同)?的?(?:因素|方面|条件|原因|问题|前提)| (?:(?:key|main|important|different) )?(?:factors|aspects|conditions|reasons|questions)\b)/gi;
/** more than one, without saying how many */
const SEVERAL = new RegExp(
  `(?:所有|全部|各项?|每一?项|多项|数项|若干项?|多个|两者)的?${MIXED}${STUDY}|\\b(?:all|every|each|both|several|multiple|many|numerous)(?: of)?(?: the| these)? ${KINDS}${STUDIES}`,
  "gi",
);

/** In quotation marks of any kind; an apostrophe is none. */
const QUOTED =
  /“([^”]{2,})”|「([^」]{2,})」|『([^』]{2,})』|"([^"]{2,})"|‘((?:[^’]|’(?=[a-z])){2,})’|(?<![a-z\d])'(?=\S)((?:[^']|'(?=[a-z])){2,}?)(?<=\S)'(?![a-z\d])/gi;

/**
 * What can't be found, or "" when everything can. `papers`: how many of them
 * the sentence rests on.
 */
export function untraced(
  sentence: string,
  sources: string[],
  papers: number,
): string {
  const all = sources.join("\n");
  for (const [, ...quote] of sentence.matchAll(QUOTED)) {
    const words = quote.find(Boolean)!;
    if (!flatten(all).includes(flatten(words))) return words;
  }
  const from = even(all);
  const flat = flatten(from);
  let said = even(sentence);
  const made = [
    ...[...said.matchAll(MADE)].map(([one]) => one),
    ...[...said.matchAll(SEVERAL)]
      .map(([one]) => one)
      .filter((one) => papers < 2 || (/^both/i.test(one) && papers !== 2)),
  ].find((one) => !flat.includes(flatten(one)));
  if (made) return made;
  let whole = false;
  said = said
    .replace(COUNTED, (count) => {
      const value = Number(count);
      whole ||= value === papers;
      return value === papers || value === 1 ? " " : count;
    })
    .replace(SOME, (count) =>
      Number(count) === papers || (whole && Number(count) < papers)
        ? " "
        : count,
    )
    .replace(LISTED, " ")
    // PD-L1, PACIFIC-2; but not HR0.52
    .replace(/[A-Za-z][A-Za-z-]*\d[\w-]*(?!\.?\d)/g, (name) =>
      flat.includes(flatten(name))
        ? " "
        : // no number that could be found by accident
          name.replace(/\d+/, "$&$&$&$&"),
    );
  const known = figures(from);
  const lost = figures(said).find(
    ({ sign, value, share, unit }) =>
      !known.some(
        (one) =>
          one.value === value &&
          one.share === share &&
          (!unit || !one.unit || one.unit === unit) &&
          (!sign || !one.sign || one.sign === sign),
      ),
  );
  return lost ? `${lost.sign}${lost.value}${lost.share ? "%" : ""}` : "";
}

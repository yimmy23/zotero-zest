const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

/* What a model wrote is held against the passages that it names. */

const { untraced } = createHarness({}).load("src/ai/claims.ts");
const M = {
  a1: "Antonia 2017\nMedian progression-free survival was 16.8 months with durvalumab and 5.6 months with placebo (hazard ratio, 0.52).\n主要终点",
  z1: "Zhou 2022\nProgression-free survival was longer with sugemalimab: median 9.0 months versus 5.8 months (HR 0.64).",
  d1: "Bradley 2025\nDurvalumab from the start of chemoradiotherapy did not significantly improve progression-free survival (HR 0.85; P=0.247).\n和 PACIFIC 相反，差别在开始时间",
  a2: "Antonia 2017\nPatients were randomly assigned 1 to 42 days after chemoradiotherapy.",
  z2: "Zhou 2022\nEligible patients had not progressed after either concurrent or sequential chemoradiotherapy.\n纳入了序贯放化疗",
  d2: "Bradley 2025\nOverall survival did not differ between the groups (HR 1.03).",
  z3: "Zhou 2022\nOverall survival data were immature at this analysis.",
  f2: "Forde 2022\nA pathological complete response occurred in 24.0% and 2.2% of patients.",
  v2: "Heymach 2023\nA pathological complete response occurred in 17.2% with durvalumab, significantly more than with placebo.",
  w1: "Wakelee 2023\nEvent-free survival at 24 months was 62.4% with pembrolizumab and 40.6% with placebo.",
  w3: "Wakelee 2023\nFour cycles before surgery and up to 13 cycles after it.",
  p: "Test 1\nIn tumours with PD-L1 ≥1% the response rate rose from 30–45% (P<0.001); expression rose 2.3-fold.",
  l: "Test 2\nHR 0·64 (95% CI 0·48–0·85), p=0·0026, n = 1,234.",
  c: "Test 3\n随访十二个月时，缓解率为 35％，对照组为 20％，提高 15 个百分点。共纳入 12 项研究。",
  r: "Old 2004\nThe response rate was 24.0 percent with the drug. We randomised one hundred and twenty patients, aged 18 years or more, and asked for the patients' views; their doctors' plans weren't asked.",
  o: "Van 2020\nPatients exercised three times a week for 12 weeks.",
  q: "Test 4\n患者认为“时间不够”是主要障碍。",
};
/** a sentence, its passages, and what can't be found in them */
const CASES = [
  // fine
  [
    "放化疗后用度伐利尤单抗，中位无进展生存期是 16.8 个月，安慰剂组是 5.6 个月（HR 0.52）。",
    ["a1"],
    "",
  ],
  ["两项试验都延长了无进展生存期（HR 0.52 和 0.64）。", ["a1", "z1"], ""],
  ["中位 9 个月，对照组 5.8 个月。", ["z1"], ""],
  ["从放化疗第一天就同时用，没有显著延长（P=0.247）。", ["d1"], ""],
  ["没有显著延长（P＝0.247）。", ["d1"], ""],
  ["随机分组在放化疗结束后 1～42 天内。", ["a2"], ""],
  ["一项试验没有延长（HR 1.03）；", ["d2"], ""],
  ["另一项的数据还不成熟，还不能下结论。", ["z3"], ""],
  ["两组没有差别。", ["d2"], ""],
  ["24.0% 对 2.2%。", ["f2"], ""],
  ["完全缓解率为 24%，对照组 2.2%。", ["f2"], ""],
  ["24 个月无事件生存率为 62.4% 和 40.6%。", ["w1"], ""],
  ["术前 4 个周期，术后最多 13 个周期。", ["w3"], ""],
  ["术前四个周期，术后最多 13 个周期。", ["w3"], ""],
  ["PD-L1≥1% 的患者缓解率从 30% 升到 45%（P<0.001）。", ["p"], ""],
  ["PD-L1 至少 1% 的患者有效。", ["p"], ""],
  ["表达量升高 2.3 倍。", ["p"], ""],
  ["HR0.64（95%CI 0.48-0.85），P=0.0026，共 1234 例。", ["l"], ""],
  ["HR 为 .64。", ["l"], ""],
  ["随访 12 个月时缓解率 35%，提高 15 个百分点。", ["c"], ""],
  ["纳入 12 项研究。", ["c"], ""],
  ["障碍主要是“时间不够”。", ["q"], ""],
  ["这是一个重要的条件。", ["a2"], ""],
  ["三期试验的结果一致。", ["a1"], ""],
  [
    "Two trials found longer progression-free survival (HR 0.52 and 0.64).",
    ["a1", "z1"],
    "",
  ],
  ["One trial did not (HR 0.85).", ["d1"], ""],
  ["Patients received four cycles before surgery.", ["w3"], ""],
  ["Antonia 2017 的随机分组在放化疗后 1 到 42 天。", ["a2"], ""],
  ["One was longer, one was not; the two groups did not differ.", ["d1"], ""],
  // trials of a kind, and some of them
  ["两项 III 期试验都延长（HR 0.52 和 0.64）。", ["a1", "z1"], ""],
  ["两项大型试验都延长。", ["a1", "z1"], ""],
  ["两项 RCT 都延长。", ["a1", "z1"], ""],
  ["两项随机、双盲、安慰剂对照试验都延长。", ["a1", "z1"], ""],
  ["两项均延长。", ["a1", "z1"], ""],
  ["三项试验中有两项延长，一项没有。", ["a1", "z1", "d1"], ""],
  ["Two phase II trials found longer survival.", ["a1", "z1"], ""],
  ["Two RCTs found longer survival.", ["a1", "z1"], ""],
  ["Two placebo-controlled trials were positive.", ["a1", "z1"], ""],
  ["Two of three trials found a benefit.", ["a1", "z1", "d1"], ""],
  ["Three trials: two found a benefit, one did not.", ["a1", "z1", "d1"], ""],
  ["All trials found a benefit.", ["a1", "z1"], ""],
  ["Both trials found a benefit.", ["a1", "z1"], ""],
  ["获益取决于用药时机和人群两个因素。", ["a1", "d1"], ""],
  ["It depends on two factors, timing and stage.", ["a1", "d1"], ""],
  ["一项二次分析显示获益。", ["a1"], ""],
  // the same in other words, and apostrophes that quote nothing
  ["缓解率为 24.0%。", ["r"], ""],
  ["百分之二十四的患者有效，共一百二十例。", ["r"], ""],
  ["Twenty-four per cent of 120 patients responded.", ["r"], ""],
  ["The patients' response was 24%, whatever the doctors' plans.", ["r"], ""],
  ["It didn’t depend on the patients’ or the doctors’ views.", ["r"], ""],
  ["They said ‘weren’t asked’.", ["r"], ""],
  ["每周锻炼三次，持续十二周。", ["o"], ""],
  // wrong, and it can be seen
  ["百分之九十的患者获益。", ["a1"], "90%"],
  ["Ninety percent of patients benefited.", ["a1"], "90%"],
  ["Twenty patients benefited.", ["a1"], "20"],
  ["Thirty-five patients benefited.", ["a1"], "35"],
  ["两百例患者获益。", ["a1"], "200"],
  ["三千名患者获益。", ["a1"], "3000"],
  ["一百零五例患者获益。", ["r"], "105"],
  ["Hundreds of patients benefited.", ["a1"], "Hundreds"],
  ["数百名患者获益。", ["a1"], "数百"],
  ["A threefold increase.", ["a1"], "3倍"],
  ["缓解率提高了 3 倍。", ["o"], "3"],
  ["风险降低近半。", ["a1"], "近半"],
  ["风险加倍。", ["a1"], "加倍"],
  ["Two thirds of patients benefited.", ["a1"], "2 thirds"],
  ["A third of patients benefited.", ["a1"], "A third of"],
  ["All trials found a benefit.", ["a1"], "All trials"],
  ["Both trials found a benefit.", ["a1", "z1", "d1"], "Both trials"],
  ["所有试验都延长。", ["a1"], "所有试验"],
  ["多项研究一致。", ["a1"], "多项研究"],
  ["两项试验都延长。", ["a1", "z1", "d1"], "2"],
  ["两项试验在两个周期后有效。", ["a1", "z1"], "2"],
  ["两项研究共 42 例患者。", ["a1", "z1"], "42"],
  ["患者说‘没有兴趣’。", ["q"], "没有兴趣"],
  ["患者说'没有兴趣'。", ["q"], "没有兴趣"],
  ["患者说『没有兴趣』。", ["q"], "没有兴趣"],
  ["They said 'not interested'.", ["r"], "not interested"],
  // the right number of something else
  ["中位生存期为 16.8 周。", ["a1"], "16.8"],
  ["It was 16.8 versus 5.6 years.", ["a1"], "16.8"],
  ["随访 12 个月。", ["o"], "12"],
  ["18 例患者获益。", ["r"], "18"],
  ["One cycle was given.", ["w3"], "1"],
  ["两项试验都延长了总生存期（HR 0.68）。", ["a1", "z1"], "0.68"],
  ["中位无进展生存期约 17 个月。", ["a1"], "17"],
  ["HR 约 0.5。", ["a1"], "0.5"],
  ["延长了 11.2 个月。", ["a1"], "11.2"],
  ["延长了三倍。", ["a1"], "3倍"],
  ["三项试验都延长。", ["a1", "z1"], "3"],
  ["缓解率提高 21.8 个百分点。", ["f2"], "百分点"],
  ["完全缓解率超过两成。", ["f2"], "两成"],
  ["超过一半的患者在 24 个月时无事件。", ["w1"], "一半"],
  ["有 16.8% 的患者没有进展。", ["a1"], "16.8%"],
  ["HR 0.85，P<0.247。", ["d1"], "<0.247"],
  ["P=0.001。", ["p"], "=0.001"],
  ["KEYNOTE-671 也得到同样结果。", ["w1"], "671"],
  ["PD-L2≥1% 的患者有效。", ["p"], "2"],
  ["随访 18 个月。", ["c"], "18"],
  ["患者说“没有兴趣”。", ["q"], "没有兴趣"],
  ["5 年总生存率为 42.9%。", ["d2"], "5"],
  ["Three trials found a benefit.", ["a1", "z1"], "3"],
  ["Survival doubled.", ["a1"], "doubled"],
  // votes counted
  ["多数研究支持免疫治疗延长无事件生存期。", ["a1", "z1", "d1"], "多数研究"],
  ["大多数随机对照试验都延长。", ["a1", "z1", "d1"], "多数随机对照试验"],
  ["Most trials found a benefit.", ["a1", "z1", "d1"], "Most trial"],
  ["大多数患者没有进展。", ["z2"], ""],
  // wrong, and the check cannot see it: kept here so that nobody believes otherwise
  ["安慰剂组中位 16.8 个月，度伐利尤单抗组 5.6 个月。", ["a1"], ""],
  ["总生存期延长（HR 0.52）。", ["a1"], ""],
  ["显著延长了无进展生存期（HR 0.85）。", ["d1"], ""],
  ["62.4% 的患者死亡。", ["w1"], ""],
];

test("numbers, names and quotes have to be in the passages; what they mean isn't seen", () => {
  for (const [said, from, want] of CASES) {
    const papers = new Set(from.map((id) => M[id].split("\n")[0])).size;
    const got = untraced(
      said,
      from.map((id) => M[id]),
      papers,
    );
    if (want) assert.ok(got.includes(want), `${said}: ${got} for ${want}`);
    else assert.equal(got, "", said);
  }
});

test("a very long row of digits doesn't hold up Zotero", () => {
  const long = "0".repeat(5000);
  const since = Date.now();
  untraced(`${long} 一项试验 ${long}`, [long, "1 ".repeat(5000)], 1);
  assert.ok(Date.now() - since < 2000);
});

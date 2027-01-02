const test = require("node:test");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { createHarness } = require("./helpers.cjs");

const { keyFigure } = createHarness({}).load("src/synthesis/figure.ts");

/** as journals write it, and what is to be shown of it */
const SHOWN = [
  [
    "Median progression-free survival was 16.8 months with durvalumab and 5.6 months with placebo (hazard ratio, 0.52).",
    "hazard ratio, 0.52",
  ],
  [
    "Progression-free survival was longer with sugemalimab: median 9.0 months versus 5.8 months (HR 0.64).",
    "HR 0.64",
  ],
  [
    "Durvalumab from the start of chemoradiotherapy did not significantly improve progression-free survival (HR 0.85; P=0.247).",
    "HR 0.85; P=0.247",
  ],
  ["Overall survival did not differ between the groups (HR 1.03).", "HR 1.03"],
  [
    "Adverse events led to discontinuation in 25.6% with durvalumab and 12.0% with placebo.",
    "25.6% · 12.0%",
  ],
  [
    "A pathological complete response occurred in 17.2% with durvalumab, significantly more than with placebo.",
    "17.2%",
  ],
  [
    "Median event-free survival was 31.6 months with nivolumab plus chemotherapy and 20.8 months with chemotherapy alone.",
    "31.6 · 20.8 months",
  ],
  [
    "A pathological complete response occurred in 24.0% and 2.2% of patients.",
    "24.0% · 2.2%",
  ],
  [
    "Event-free survival at 24 months was 62.4% with pembrolizumab and 40.6% with placebo.",
    "62.4% · 40.6%",
  ],
  [
    "Event-free survival was significantly longer with durvalumab than with placebo (HR 0.68).",
    "HR 0.68",
  ],
  [
    "The hazard ratio for disease progression or death was 0.52 (95% CI, 0.42 to 0.65; P<0.001).",
    "hazard ratio … 0.52; 95% CI, 0.42 to 0.65; P<0.001",
  ],
  [
    "stratified hazard ratio for disease progression or death, 0.52; 95% confidence interval [CI], 0.42 to 0.65; P<0.001",
    "hazard ratio … 0.52; 95% confidence interval [CI], 0.42 to 0.65; P<0.001",
  ],
  [
    "(HR 0·64 [95% CI 0·48–0·85], p=0·0026)",
    "HR 0·64; 95% CI 0·48–0·85; p=0·0026",
  ],
  [
    "adjusted odds ratio (aOR) = 1.8, 95% CI 1.2-2.7",
    "odds ratio (aOR) = 1.8; 95% CI 1.2-2.7",
  ],
  [
    "Sleep quality was negatively correlated with anxiety (r = −.45, p < .001).",
    "r = −.45; p < .001",
  ],
  [
    "The effect was moderate (d = 0.45) and F(2, 45) = 3.21, p = .049.",
    "d = 0.45 · F(2, 45) = 3.21; p = .049",
  ],
  ["Systolic pressure fell by 12.3 ± 4.5 mmHg.", "12.3 ± 4.5"],
  ["Expression rose 2.3-fold after treatment.", "2.3-fold"],
  ["The response rate rose from 30% to 45%.", "30% to 45%"],
  ["the response rate was 30–45%", "30–45%"],
  ["HR 0.52 for progression and HR 0.68 for death", "HR 0.52 · HR 0.68"],
  ["Mortality was lower in the treated group (P = 0.03).", "P = 0.03"],
  [
    "rs123 was associated with risk (OR 1.25, P = 3.2 × 10−8)",
    "OR 1.25; P = 3.2 × 10−8",
  ],
  [
    "度伐利尤单抗组中位无进展生存期为 16.8 个月，安慰剂组为 5.6 个月（风险比 0.52）。",
    "风险比 0.52",
  ],
  ["中位无进展生存期 16.8 个月，对照组 5.6 个月。", "16.8 · 5.6 个月"],
  ["两组缓解率分别为 24.0% 和 2.2%。", "24.0% · 2.2%"],
  [
    "风险比（HR）为 0.64，95%CI：0.48~0.85，P＜0.001",
    "风险比（HR）为 0.64; 95%CI：0.48~0.85; P＜0.001",
  ],
  ["成本下降了 35％，效率提高 2.1 倍。", "35％ · 2.1 倍"],
  ["The confidence level was set at 95%.", "95%"],
  ["Rates were 10%, 20%, 30% and 40% in the four arms.", "10% · 20% · 30% …"],
  ["1,234 of 5,678 (21.7%) responded", "21.7%"],
  [
    "Mean difference −2.1 mmHg (95% CI −3.5 to −0.7)",
    "Mean difference −2.1 mmHg; 95% CI −3.5 to −0.7",
  ],
  ["HRs of 0.52 and 0.68 were seen", "HRs of 0.52 and 0.68"],
  ["survival was better (HR 0.52,12 whereas", "HR 0.52"],
  ["AUC of 0.91 (95% CI 0.88–0.94)", "AUC of 0.91; 95% CI 0.88–0.94"],
  ["sensitivity was 87.5% and specificity 92.1%", "87.5% · 92.1%"],
  ["25 (12.5%) of 200 vs 40 (20.0%) of 200 patients", "12.5% · 20.0%"],
  ["Grade 3 or 4 adverse events occurred in 30.5% of patients.", "30.5%"],
  ["差异有统计学意义（P<0.05）。", "P<0.05"],
  ["两组差异有统计学意义，P 值＜0.05", "P 值＜0.05"],
  ["使用率提高了 3.5 个百分点。", "3.5 个百分点"],
  ["The relation was weak (β = 0.12, SE = 0.03, p = .02).", "β = 0.12"],
  ["R² = .35 for the full model", "R² = .35"],
  [
    "median overall survival, 22.1 vs 16.8 months; hazard ratio for death, 0.73; 95% CI, 0.59 to 0.91",
    "hazard ratio for death, 0.73; 95% CI, 0.59 to 0.91",
  ],
  ["median overall survival, 22.1 vs 16.8 months", "22.1 vs 16.8 months"],
  [
    "The pooled risk ratio was 0.84 (95% CI 0.75 to 0.94; I² = 32%; 12 trials; 4,210 participants)",
    "risk ratio was 0.84; 95% CI 0.75 to 0.94",
  ],
  ["随访 24 个月时生存率为 62.4%。", "62.4%"],
  ["用药组平均住院 7.2 天，对照组 9.8 天。", "7.2 · 9.8 天"],
  [
    "Scores improved by 0.35 SD (SMD −0.35, 95% CI −0.50 to −0.20).",
    "SMD −0.35; 95% CI −0.50 to −0.20",
  ],
  ["in 1999 and 2004 the rate was 4‰", "4‰"],
  [
    "the risk difference was 5.2% (95% CI, 1.1% to 9.3%)",
    "risk difference was 5.2%; 95% CI, 1.1% to 9.3%",
  ],
  ["Event-free survival at 24 months was 62.4 vs 40.6%.", "62.4 vs 40.6%"],
  ["Event-free survival was 62.4 and 40.6% respectively.", "62.4 and 40.6%"],
  ["Grade 3 and 30.5% of patients", "30.5%"],
  ["Response was 25.0% in one group and 25.0% in the other.", "25.0% · 25.0%"],
  ["两组缓解率为 24.0 和 2.2%。", "24.0 和 2.2%"],
  ["median 12 vs 9 months", "12 vs 9 months"],
  ["median 9.0 and 5.8 months", "9.0 and 5.8 months"],
  ["中位生存期 9.0 和 5.8 个月", "9.0 和 5.8 个月"],
  ["Grades 3–4 events in 30.5%", "30.5%"],
  ["in 2012–2014, 45% of them", "45%"],
  ["From 2012 to 45% of them", "45%"],
  ["The effect was small (d = 0.2).", "d = 0.2"],
  ["t = 2.31, p = .02 (two-sided)", "t = 2.31; p = .02"],
  ["R² = 0.35 and β = 0.12 held", "R² = 0.35 · β = 0.12"],
  ["HR (95% CI) was 0.68 (0.53–0.88)", "HR (95% CI) was 0.68"],
  ["OR（95%CI）为 2.31", "OR（95%CI）为 2.31"],
  ["18.3 months (95% CI, 14.2 to not reached)", "18.3 months"],
  [
    "18.3 months (95% CI, 14.2 to not reached) vs 9.1 months (95% CI, 8 to 10)",
    "18.3 · 9.1 months",
  ],
  ["Longer with it (P<0.001) and 23.1% responded.", "23.1%"],
  ["better, P<0.001 and 23.1% responded", "23.1%"],
];
const NOTHING = [
  "Patients were randomly assigned 1 to 42 days after chemoradiotherapy.",
  "Overall survival data were immature at this analysis.",
  "Four cycles before surgery and up to 13 cycles after it.",
  "This agrees with earlier work (Smith et al., 2017; Chen, 2019).",
  "713 patients underwent randomization (n = 476 and n = 237).",
  "Details are given in Fig. 2 and Table 3 (see Section 4.1).",
  "As shown before (12, 13), CD8 cells and PD-L1 matter in COVID-19.",
  "该研究于 2017 年开始，随访至 2021 年。",
  "Follow-up visits took place after 12 weeks and at 24 weeks.",
  "The trial was registered as NCT02125461.",
  "Patients with PD-L1 expression of at least 50% were eligible.",
  "Among patients with PD-L1 ≥1%, survival was longer.",
  "Patients older than 65 years were excluded.",
  "The difference was not significant (95% CI, −2.1 to 3.4).",
  "or 3 of them",
  "Of the 20 patients, or 30 in the second cohort, most did well.",
  "Medication 10 mg/kg was given every 2 weeks.",
  "pH = 7.4 and temperature 37 °C",
  "Patients lived longer.",
  "服药 12 周与服药 24 周相比",
  "treated for 4 to 6 weeks",
  "between 4 and 6 weeks",
  "aged 18 to 75 years",
  "Cells were 5 nm wide (d = 5 nm).",
  "left for t = 5 h at g = 9.8 m/s",
  "Heterogeneity was high (I² = 75.3%).",
  "表达大于 50% 的患者",
];

test("the result of a passage is found as journals write it", () => {
  for (const [passage, wanted] of SHOWN)
    assert.equal(keyFigure(passage), wanted, passage);
});

test("years, doses, schedules, limits and references are no results", () => {
  for (const passage of ["", ...NOTHING])
    assert.equal(keyFigure(passage), "", passage);
});

test("every part is copied word for word", () => {
  for (const [passage] of SHOWN)
    for (const part of keyFigure(passage)
      .replace(/ …$/, "")
      .split(/ · |; | … /))
      assert.ok(passage.includes(part), `${part} | ${passage}`);
  assert.equal(keyFigure(" HR\n 0.52 "), "HR 0.52", "but for the line breaks");
});

test("the comment is read when the passage has nothing, and only for results", () => {
  for (const [passage, comment, wanted] of [
    ["Survival was longer.", "HR 0.52 见表 2", "HR 0.52"],
    ["Survival was longer.", "24% 的人停药", "24%"],
    ["Survival was longer.", "随访 25.2 个月", ""],
    ["", "P=0.03", ""],
    ["HR 0.64", "原文表里是 0.60（HR 0.60）", "HR 0.64"],
  ])
    assert.equal(keyFigure(passage, comment), wanted, comment);
});

// Without limits on the digits, the first of these took more than a minute.
test("long rows of digits, names and signs take no time", () => {
  const long = (part, times = 5000) => part.repeat(times);
  for (const passage of [
    long("1"),
    `${long("1")} and ${long("2,222", 900)}`,
    long("1,234") + long(",234"),
    `HR ${long("1")}`,
    long("HR "),
    long("95% CI "),
    `HR ${long("95% CI ")}`,
    long("1 to "),
    long("1.5 and "),
    long("12.3 months "),
    long("P = "),
    long(" "),
    long("words and hazard ratio but no number "),
  ]) {
    const start = performance.now();
    keyFigure(passage);
    const took = performance.now() - start;
    assert.ok(took < 1000, `${passage.slice(0, 20)}: ${took} ms`);
  }
});

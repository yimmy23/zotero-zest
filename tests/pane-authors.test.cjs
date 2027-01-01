const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes, later } = require("./pane-fixture.cjs");

const names = (count) =>
  Array.from({ length: count }, (_, i) => `Researcher${i + 1}, A`);
/** One author as OpenAlex has them; `af` names or {i, n}. */
const row = (n, { p = "middle", c = false, af = [] } = {}) => ({
  i: `A${n}`,
  n: `A Researcher${n}`,
  v: 2,
  p,
  c,
  af: af.map((one) => (typeof one === "string" ? { n: one } : one)),
});

/** 判断依据 for papers of which only the authors matter. */
function setup({ count = 0, rows, papers, prefs, answer } = {}) {
  const asked = [];
  const host = itemPanes({
    prefs,
    papers: (papers ?? [{}, {}]).map((data, i) => ({
      title: "",
      author: names(count),
      doi: `10.1000/${i + 1}`,
      ...data,
    })),
    mocks: {
      "src/authors/authorFetch.ts": {
        async ensureAuthorships(items, options) {
          asked.push({ id: items[0].id, options });
          return answer ? answer(items[0]) : false;
        },
      },
    },
  });
  /** what a lookup leaves behind */
  const keep = (item, value) =>
    host.cache.set("oaAuthors", `${item.libraryID}/${item.key}`, value);
  if (rows) for (const item of host.library) keep(item, rows);
  const pane = host.show("info");
  const within = (block, selector) => () =>
    pane.find(`.zest-info-${block}-block ${selector}`);
  return {
    ...host,
    asked,
    keep,
    pane,
    button: () => pane.find(".zest-affiliations-fetch"),
    said: () => pane.text(".zest-info-affiliations-block .zest-info-feedback"),
    allAuthors: within("authors", ".zest-info-metadata-toggle"),
    allPlaces: within("affiliations", ".zest-info-metadata-toggle"),
    async ask() {
      pane.find(".zest-affiliations-fetch").click();
      await host.pass();
    },
    /** [name, role] of each author, and whether they show */
    authors: () =>
      pane.all(".zest-info-author-entry").map((entry) => ({
        name: entry.querySelector(".zest-info-author").textContent,
        role: entry.querySelector(".zest-info-author-role")?.textContent,
        shown: !entry.hidden,
      })),
    places: () =>
      pane.all(".zest-info-institutions > li").map((entry) => ({
        name: entry.querySelector(".zest-info-institution-name").textContent,
        roles: entry
          .querySelectorAll(".zest-info-institution-role")
          .map((node) => node.textContent),
        shown: !entry.hidden,
        title: entry.title,
      })),
  };
}
const place = (s, name) => s.places().find((one) => one.name === name);
const shownNames = (list) =>
  list.filter(({ shown }) => shown).map(({ name }) => name);
const FIRST = "info-author-first";
const CORRESPONDING = "info-author-corresponding";
const LAST = "info-author-last";

/* ------------------------------------------------------------------ */
/* looking them up                                                     */

test("looking at a paper asks nobody; a button does, for all details", async () => {
  const s = setup();
  await s.pass(60_000);
  assert.deepEqual(s.asked, []);
  assert.equal(s.button().textContent, "info-affiliations-fetch");
  await s.ask();
  assert.equal(s.asked.length, 1);
  assert.equal(s.asked[0].options.automatic, undefined);
  assert.equal(s.asked[0].options.details, true);
  assert.equal(s.said(), "info-affiliations-unavailable");
  assert.equal(s.button().disabled, false);
});

test("without a DOI there is nothing to ask with", () => {
  const s = setup({ papers: [{ doi: "" }] });
  assert.equal(s.button(), null);
});

const AUTO = { "info.affiliations.autoFetch": true };

test("asked to do it alone, each pane does so for its paper, unless it is hidden", async () => {
  const s = setup({ prefs: AUTO });
  const other = s.show("info", s.library[1]);
  other.hide();
  await s.pass(400);
  assert.deepEqual(
    s.asked.map(({ id, options }) => [id, options.automatic]),
    [[s.library[0].id, true]],
  );
});

test("a miss is not asked about again by every repaint", async () => {
  const s = setup({ prefs: AUTO });
  await s.pass(400);
  s.refreshInfoSections(s.library[0].id);
  await s.pass(60_000);
  assert.equal(s.asked.length, 1);
});

for (const [name, act] of [
  ["another paper without a DOI", (s) => s.pane.to(s.library[1])],
  ["the plugin going away", (s) => s.unregisterPanes()],
  ["the pane being closed", (s) => s.pane.close()],
  [
    "the setting being turned off",
    (s) => s.setPref("info.affiliations.autoFetch", false),
  ],
])
  test(`${name} calls off what was about to be asked`, async () => {
    const s = setup({ prefs: AUTO, papers: [{}, { doi: "" }] });
    await s.pass(300);
    act(s);
    await s.pass(60_000);
    assert.deepEqual(s.asked, []);
  });

const FOUND = [row(1, { p: "first", af: ["A Newly Found Institute"] })];

test("a lookup under way survives a repaint and isn't started twice", async () => {
  const answer = later();
  const s = setup({ answer: answer.ask });
  await s.ask();
  const old = s.button();
  s.refreshInfoSections(s.library[0].id);
  assert.equal(old.isConnected, false);
  assert.equal(s.button().textContent, "info-affiliations-loading");
  assert.equal(s.button().disabled, true);
  assert.equal(s.asked[0].options.shouldContinue(), true);
  await s.ask();
  assert.equal(s.asked.length, 1);
  s.keep(s.library[0], FOUND);
  answer.asked[0].resolve(true);
  await s.pass();
  assert.deepEqual(shownNames(s.places()), ["A Newly Found Institute"]);
  assert.deepEqual(s.did.logged, []);
});

for (const [reason, act] of [
  ["another paper", (s) => s.pane.to(s.library[1])],
  // the old answer must be refused even before Zotero has drawn the pane again
  ["another DOI", (s) => (s.library[0].fields.DOI = "10.1000/replaced")],
  ["the pane being closed", (s) => s.pane.close()],
])
  test(`what comes after ${reason} is dropped`, async () => {
    const answer = later();
    const s = setup({ answer: answer.ask });
    await s.ask();
    act(s);
    assert.equal(s.asked[0].options.shouldContinue(), false);
    const { repaints } = s.pane;
    answer.asked[0].resolve(true);
    await s.pass();
    assert.equal(s.pane.repaints, repaints);
    assert.deepEqual(s.did.logged, []);
  });

test("a lookup given up while the pane was hidden can be asked for again", async () => {
  const answer = later();
  const s = setup({ answer: answer.ask });
  await s.ask();
  s.pane.hide();
  assert.equal(s.asked[0].options.shouldContinue(), false);
  const { repaints } = s.pane;
  answer.asked[0].resolve(false);
  await s.pass();
  assert.equal(s.pane.repaints, repaints);
  s.pane.reveal();
  s.refreshInfoSections(s.library[0].id);
  assert.equal(s.button().disabled, false);
});

test("leaving and coming back starts afresh: the first lookup can't end the second", async () => {
  const answer = later();
  const s = setup({ answer: answer.ask });
  await s.ask();
  s.pane.to(s.library[1]);
  s.pane.to(s.library[0]);
  await s.ask();
  assert.deepEqual(
    s.asked.map(({ options }) => options.shouldContinue()),
    [false, true],
  );
  const { repaints } = s.pane;
  answer.asked[0].resolve(true);
  await s.pass();
  assert.equal(s.pane.repaints, repaints);
  assert.equal(s.button().disabled, true);
  answer.asked[1].reject(new Error("offline"));
  await s.pass();
  assert.equal(s.button().disabled, false);
  assert.equal(s.said(), "info-affiliations-unavailable");
});

/* ------------------------------------------------------------------ */
/* names                                                               */

test("an author opens the menu of what can be done with them, under the name or at the pointer", () => {
  const s = setup({ papers: [{ author: "Researcher1, A" }] });
  const author = s.pane.find(".zest-info-author");
  assert.equal(author.localName, "button");
  assert.equal(author.type, "button");
  assert.equal(author.textContent, "A Researcher1");
  Object.assign(s.main, { mozInnerScreenX: 100, mozInnerScreenY: 200 });
  author.getBoundingClientRect = () => ({ left: 12, bottom: 38 });
  author.click({ detail: 0 });
  let menu = s.menu();
  assert.deepEqual([menu.openedAt.x, menu.openedAt.y], [113, 239]);
  assert.equal(menu.children[0].getAttribute("label"), "A Researcher1");
  menu.hidePopup();
  author.click({ screenX: 503, screenY: 607 });
  menu = s.menu();
  assert.deepEqual([menu.openedAt.x, menu.openedAt.y], [504, 608]);
  menu.choose("author-menu-scholar");
  assert.match(s.did.launched[0], /scholar\.google\.com.*Researcher1/);
});

test("selecting a name, or a click meant for Zotero, opens no menu", () => {
  const s = setup({ papers: [{ author: "Researcher1, A" }] });
  const author = s.pane.find(".zest-info-author");
  const name = author.firstChild;
  s.main.getSelection = () => ({
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => ({ startContainer: name, endContainer: name }),
    toString: () => "Researcher",
  });
  author.click();
  assert.equal(s.menu(), null);
  author.click({ detail: 0 });
  assert.ok(s.menu(), "the keyboard doesn't select");
  s.menu().hidePopup();
  delete s.main.getSelection;
  for (const more of [
    { button: 2 },
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
  ])
    author.click(more);
  assert.equal(s.menu(), null);
  author.click();
  assert.ok(s.menu());
});

/* ------------------------------------------------------------------ */
/* who and where                                                       */

const PLACES = [
  "University One, Department of Thoracic Oncology",
  "University Two, Research Center",
  "University Three, Clinical Trials Unit",
  "University Four, Medical School",
];
const SIX = [0, 1, 3, 1, 2, 0].map((at, i) =>
  row(i + 1, {
    p: i === 0 ? "first" : i === 5 ? "last" : "middle",
    c: i === 4,
    af: [{ i: `I${at}`, n: PLACES[at] }],
  }),
);

test("first and corresponding authors show with their institutions; the rest unfold", () => {
  const s = setup({ count: 6, rows: SIX });
  assert.deepEqual(
    s.authors().map(({ role, shown }) => [role, shown]),
    [
      [FIRST, true],
      [undefined, false],
      [undefined, false],
      [undefined, false],
      [CORRESPONDING, true],
      // the last author is not taken for the corresponding one
      [undefined, false],
    ],
  );
  assert.equal(s.allAuthors().textContent, "info-authors-all[6]");
  assert.equal(s.allAuthors().getAttribute("aria-expanded"), "false");
  assert.equal(s.pane.find(".zest-info-institutions").localName, "ul");
  assert.deepEqual(
    s
      .places()
      .map(({ name }) => name)
      .sort(),
    [...PLACES].sort(),
    "each once",
  );
  assert.deepEqual(
    shownNames(s.places()).sort(),
    [PLACES[0], PLACES[2]].sort(),
  );
  const roles = () => PLACES.map((name) => place(s, name).roles);
  const known = [
    ["info-affiliation-first"],
    [],
    ["info-affiliation-corresponding"],
    [],
  ];
  assert.deepEqual(roles(), known);
  assert.match(place(s, PLACES[0]).title, /A Researcher1/);
  assert.match(place(s, PLACES[2]).title, /A Researcher5/);
  assert.equal(s.allPlaces().textContent, "info-affiliations-all[4]");
  s.allAuthors().click();
  s.allPlaces().click();
  const everything = () => {
    assert.equal(shownNames(s.authors()).length, 6);
    assert.equal(shownNames(s.places()).length, 4);
    assert.deepEqual(roles(), known, "unfolding claims nothing new");
    assert.equal(s.allAuthors().textContent, "info-collapse");
  };
  everything();
  s.refreshInfoSections(s.library[0].id);
  everything();
  s.pane.to(s.library[1]);
  assert.equal(shownNames(s.authors()).length, 2, "another paper starts short");
  assert.equal(s.allPlaces().getAttribute("aria-expanded"), "false");
  assert.deepEqual(s.asked, []);
});

test("the comma after a name goes with the name that follows it", () => {
  const s = setup({ count: 6, rows: SIX });
  const read = () =>
    s.pane
      .all(".zest-info-author-entry")
      .filter((entry) => !entry.hidden)
      .flatMap((entry) => entry.children)
      .filter((node) => !node.hidden)
      .map((node) => node.textContent)
      .join("");
  assert.equal(
    read(),
    `A Researcher1${FIRST}, A Researcher5${CORRESPONDING}`,
    "none at the end",
  );
  s.allAuthors().click();
  assert.match(read(), /, A Researcher6$/);
});

test("three authors are folded by their part in the paper, not by their number", () => {
  const s = setup({
    count: 3,
    rows: [
      row(1, { p: "first", af: ["First University"] }),
      row(2, { af: ["Second University"] }),
      row(3, { p: "last", c: true, af: ["Third University"] }),
    ],
  });
  assert.deepEqual(
    s.authors().map(({ shown }) => shown),
    [true, false, true],
  );
  assert.deepEqual(shownNames(s.places()).sort(), [
    "First University",
    "Third University",
  ]);
});

test("a first author who is also the corresponding one appears once, with both parts and every institution", () => {
  const s = setup({
    count: 1,
    rows: [row(1, { p: "first", c: true, af: ["Core One", "Core Two"] })],
  });
  assert.deepEqual(s.authors(), [
    {
      name: "A Researcher1",
      role: `${FIRST} · ${CORRESPONDING}`,
      shown: true,
    },
  ]);
  for (const { roles, shown, title } of s.places()) {
    assert.deepEqual(roles, [
      "info-affiliation-first",
      "info-affiliation-corresponding",
    ]);
    assert.equal(shown, true);
    assert.match(title, /A Researcher1/);
  }
  assert.equal(s.places().length, 2);
  assert.equal(s.allAuthors(), null);
  assert.equal(s.allPlaces(), null);
});

test("while the corresponding author isn't known the last one shows, called no more than that, and details can be asked for", async () => {
  const s = setup({
    count: 3,
    rows: ["First University", "Another University", "Last University"].map(
      (a, i) => ({ i: `A${i + 1}`, n: `A Researcher${i + 1}`, a }),
    ),
  });
  assert.deepEqual(
    s.authors().map(({ role, shown }) => [role, shown]),
    [
      [FIRST, true],
      [undefined, false],
      [LAST, true],
    ],
  );
  assert.equal(
    s.pane.all(".zest-info-author-role")[1].title,
    "info-author-last-tip",
  );
  assert.deepEqual(place(s, "Last University").roles, [
    "info-affiliation-last",
  ]);
  assert.deepEqual(place(s, "Another University").roles, []);
  assert.doesNotMatch(s.pane.body.textContent, /corresponding/);
  assert.equal(s.button().textContent, "info-authorships-fetch");
  await s.ask();
  assert.equal(s.asked[0].options.details, true);
});

test("with nothing looked up the order of the authors is all there is to go by", () => {
  const s = setup({ count: 4 });
  assert.deepEqual(
    s.authors().map(({ role, shown }) => [role, shown]),
    [
      [FIRST, true],
      [undefined, false],
      [undefined, false],
      [LAST, true],
    ],
  );
  assert.deepEqual(s.places(), []);
  const alone = setup({ count: 1 });
  assert.deepEqual(alone.authors(), [
    { name: "A Researcher1", role: FIRST, shown: true },
  ]);
  assert.equal(alone.allAuthors(), null);
});

test("an institution two of them share is listed once with both parts", () => {
  const s = setup({
    count: 3,
    rows: [
      row(1, { p: "first", af: [{ i: "I1", n: "Shared Institution" }] }),
      row(2, { c: true, af: [{ i: "I1", n: "Shared Institution" }] }),
      row(3, { p: "last", af: [{ i: "I2", n: "Other Institution" }] }),
    ],
  });
  const check = () => {
    assert.deepEqual(
      s.places().map(({ name, roles }) => [name, roles]),
      [
        [
          "Shared Institution",
          ["info-affiliation-first", "info-affiliation-corresponding"],
        ],
        ["Other Institution", []],
      ],
    );
    assert.match(place(s, "Shared Institution").title, /1; A Researcher2/);
  };
  check();
  assert.equal(place(s, "Other Institution").shown, false);
  s.allPlaces().click();
  assert.equal(place(s, "Other Institution").shown, true);
  s.refreshInfoSections(s.library[0].id);
  check();
});

test("where the source names another first author, it is right and Zotero's order is not", () => {
  const s = setup({
    count: 4,
    rows: [1, 2, 3, 4].map((n) =>
      row(n, {
        p: n === 3 ? "first" : n === 4 ? "last" : "middle",
        c: n === 2,
        af: [{ i: `I${n}`, n: `Institute ${n}` }],
      }),
    ),
  });
  assert.deepEqual(
    s.authors().map(({ role, shown }) => [role, shown]),
    [
      [undefined, false],
      [CORRESPONDING, true],
      [FIRST, true],
      [undefined, false],
    ],
  );
  assert.deepEqual(place(s, "Institute 3").roles, ["info-affiliation-first"]);
  assert.deepEqual(place(s, "Institute 2").roles, [
    "info-affiliation-corresponding",
  ]);
});

test("institutions of names that match nobody are listed without a claim about whose they are", () => {
  const s = setup({
    count: 3,
    rows: [
      {
        ...row(90, { p: "first", c: true, af: ["Place One"] }),
        n: "Unmatched Scientist",
      },
      {
        ...row(91, { p: "last", af: ["Place Two"] }),
        n: "Another Scientist",
      },
    ],
  });
  assert.deepEqual(
    s.authors().map(({ shown }) => shown),
    [true, false, true],
  );
  assert.doesNotMatch(s.pane.body.textContent, /corresponding/);
  assert.deepEqual(
    s.places().map(({ roles, shown }) => [roles, shown]),
    [
      [[], true],
      [[], true],
    ],
  );
});

test("of many institutions three show, one of each part among them, and none loses its part", () => {
  const s = setup({
    count: 3,
    rows: [
      row(1, {
        p: "first",
        af: [0, 1, 2, 3].map((n) => ({ i: `I${n}`, n: `First ${n}` })),
      }),
      row(2, { c: true, af: [{ i: "I4", n: "Corresponding Institution" }] }),
      row(3, { p: "last" }),
    ],
  });
  const shown = s.places().filter((one) => one.shown);
  assert.equal(shown.length, 3);
  for (const part of [
    "info-affiliation-first",
    "info-affiliation-corresponding",
  ])
    assert.ok(shown.some(({ roles }) => roles.includes(part)));
  const folded = s.places().filter((one) => !one.shown);
  assert.equal(folded.length, 2);
  for (const { roles } of folded)
    assert.deepEqual(roles, ["info-affiliation-first"]);
  // A row is a label and what it says. A button between the two pushed the
  // list under the label, and the label's column took the width of the pane.
  assert.deepEqual(
    s
      .allPlaces()
      .parentNode.children.map((node) => node.className.split(" ")[0]),
    ["zest-info-key", "zest-info-value", "zest-link"],
  );
  s.allPlaces().click();
  assert.equal(shownNames(s.places()).length, 5);
});

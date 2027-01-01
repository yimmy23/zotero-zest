const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { zoteroHost } = require("./zotero-fixture.cjs");

const PAPERS = [
  { title: "Kept with its DOI", doi: "https://doi.org/10.9999/A", year: 2016 },
  {
    title: "Évidence‐based <i>medicine</i>: what it is, and isn't",
    year: 1996,
  },
  { title: "Introduction", year: 2001 },
  { title: "肺癌免疫治疗专家共识", year: 2020 },
  { title: "Annual guideline on the care of asthma", year: 2019 },
  { title: "Annual guideline on the care of asthma", year: 2023 },
  { title: "Under a title of the reader's own", year: 2010 },
];

test("the library's own copy is found by DOI, by Refs, or by a title that says enough", async () => {
  const host = zoteroHost({ papers: PAPERS });
  const { load } = createHarness(host.options);
  const { Holdings } = load("src/works/holdings.ts");
  const holdings = await Holdings.of(1);
  const work = (known) => ({ id: "W1", doi: "", title: "", ...known });
  const found = (known) => host.library.indexOf(holdings.copyOf(work(known)));

  assert.equal(found({ doi: "10.9999/a", title: "Another title" }), 0);
  assert.equal(
    found({
      doi: "10.9999/not-here",
      title: "EVIDENCE-BASED MEDICINE: What it is and isn’t",
      year: 1997,
    }),
    1,
    "case, accents, marks and markup differ from place to place",
  );
  assert.equal(found({ title: "Introduction", year: 2001 }), -1);
  assert.equal(found({ title: "肺癌免疫治疗专家共识", year: 2020 }), 3);
  assert.equal(found({ title: "" }), -1);

  const guideline = PAPERS[4].title;
  assert.equal(found({ title: guideline, year: 2019 }), 4);
  assert.equal(found({ title: guideline, year: 2022 }), 5);
  assert.equal(found({ title: guideline, year: 2015 }), -1, "another edition");
  assert.equal(found({ title: guideline }), 4);

  const own = host.library[6];
  const held = `${own.libraryID}/${own.key}`;
  assert.equal(found({ title: "Its real title", held }), 6);
  own.deleted = true;
  assert.equal(found({ title: "Its real title", held }), -1);
  assert.equal(Holdings.none.copyOf(work({ doi: "10.9999/a" })), undefined);
});

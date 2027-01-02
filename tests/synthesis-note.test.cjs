const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { Blob, Buffer } = require("node:buffer");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

const PNG = (name) =>
  `data:image/png;base64,${Buffer.from(name).toString("base64")}`;

/** A library, a group, and the way Zotero 10 and 11 write an annotation. */
function setup(options) {
  const host = zoteroHost(options);
  const { Zotero, paper, items } = host;
  /** everything that happens, in its order */
  const log = [];
  const broken = new Set();
  const does = (what) => {
    log.push(what);
    if (broken.has(what.split(" ")[0])) throw new Error(`${what} failed`);
  };
  /** unlike the other items here, it has no number until it is saved */
  class Note {
    html = "";
    collections = [];
    getNote = () => this.html;
    setNote = (html) => (this.html = html);
    addToCollection = (id) => this.collections.push(id);
    async saveTx({ notifierQueue, skipSelect }) {
      assert.ok(notifierQueue && skipSelect, "told later, nothing selected");
      does(this.html ? "save note" : "save empty");
      assert.doesNotMatch(this.html, /src="data:/);
      this.id ??= 9000;
      items.set(this.id, this);
    }
    async eraseTx() {
      does("erase");
      items.delete(this.id);
    }
  }
  Zotero.Item = Note;
  Zotero.Notifier.Queue = class {};
  Zotero.Notifier.commit = async () => does("tell");
  host.main.Blob = Blob;
  host.main.atob = (data) => Buffer.from(data, "base64").toString("latin1");
  Zotero.Attachments = {
    async importEmbeddedImage({ blob, parentItemID, saveOptions }) {
      assert.ok(items.get(parentItemID) && saveOptions.notifierQueue);
      assert.equal(blob.type, "image/png");
      const name = Buffer.from(await blob.arrayBuffer()).toString();
      does(`picture ${name}`);
      return { key: `FILE${name}` };
    },
  };
  const [mine, group] = Zotero.Libraries.getAll();
  group.filesEditable = true;
  mine.filesEditable = true;
  const editor = (Zotero.EditorInstance = {
    template: (mark, text) => `<p>${text} ${mark.annotationComment}</p>`,
    async createNoteFromAnnotations([mark, ...more], options) {
      assert.equal(more.length, 0);
      assert.deepEqual({ ...options }, { noSave: true, noHeader: true });
      const { parentItem: file } = mark;
      const work = file.parentItem;
      const { picture, annotationText: text, annotationComment } = mark;
      const shown = picture
        ? `<p><img class="image" src="${PNG(picture)}" width="9" data-annotation="x"/></p>`
        : text || annotationComment
          ? editor.template(mark, text)
          : "";
      const works = work
        ? [{ uris: [work.key], itemData: { title: work.fields.title } }]
        : [];
      const note = new Note();
      note.html = `<div data-citation-items="${encodeURIComponent(JSON.stringify(works))}" data-schema-version="${mark.annotationType === "underline" ? 10 : 9}">${
        work ? "" : "<h3>A &lt;file&gt;.pdf</h3>\n"
      }${shown}\n</div>`;
      if (editor.saves) note.id = 77;
      return note;
    },
  });
  const harness = createHarness(host.options);
  const { createSynthesisNote } = harness.load("src/synthesis/note.ts");
  const ref = (mark) =>
    `${mark.libraryID === 1 ? "user" : "group-99"}/${mark.key}`;
  return {
    ...host,
    log,
    broken,
    editor,
    group,
    ref,
    create: createSynthesisNote,
    load: harness.load,
    /** the marks of a paper that was published then */
    marks: (year, marks, data) => {
      const item = paper({ title: `T${year}`, year, marks, ...data });
      const file = items.get(item.kids[0]);
      return file.getAnnotations();
    },
    /** "q1", with what is on its sides */
    question: (id, sides, conclusion = "") => ({
      id,
      text: `${id}?`,
      conclusion,
      evidence: Object.entries(sides).flatMap(([side, all]) =>
        all.map((one) =>
          one.ref
            ? { was: "", side, ...one }
            : { ref: ref(one), was: "", side },
        ),
      ),
    }),
  };
}
const body = (note) => /^<div [^>]*>([^]*)<\/div>$/.exec(note.html)[1];
const works = (note) =>
  JSON.parse(
    decodeURIComponent(/data-citation-items="([^"]*)"/.exec(note.html)[1]),
  );
const synthesis = (...questions) => ({
  id: "s1",
  name: "Mine & <yours>",
  questions,
  loose: [{ ref: "user/LOOSE", was: "" }],
});

test("question by question, side by side, and the earliest paper first", async () => {
  const t = setup();
  const late = t.marks(2022, [{ text: "late one" }, { text: "late two" }]);
  const [early] = t.marks(2017, [{ text: "early", type: "underline" }]);
  const [limit] = t.marks(2019, [{ text: "only some" }]);
  const made = await t.create(
    synthesis(
      t.question(
        "q1",
        {
          limits: [limit],
          for: [
            late[0],
            { ref: t.ref(early), figure: "HR <0.5" },
            { ref: t.ref(late[1]), figure: "" },
          ],
        },
        "It does & <how>.",
      ),
      t.question("q2", { against: [late[0]] }),
      t.question("q3", {}),
    ),
    { id: 5, libraryID: 1 },
  );
  assert.deepEqual(body(made.note).split("\n"), [
    "<h1>Mine &amp; &lt;yours&gt;</h1>",
    "<h2>q1?</h2>",
    "<p><strong>It does &amp; &lt;how&gt;.</strong></p>",
    "<h3>synthesis-side-for</h3>",
    "<p>early </p>",
    "<p>synthesis-note-figure[HR &lt;0.5]</p>",
    "<p>late one </p>",
    "<p>late two </p>",
    "<h3>synthesis-side-limits</h3>",
    "<p>only some </p>",
    "<h2>q2?</h2>",
    "<p>synthesis-no-conclusion</p>",
    "<h3>synthesis-side-against</h3>",
    "<p>late one </p>",
    "<h2>q3?</h2>",
    "<p>synthesis-no-conclusion</p>",
  ]);
  assert.deepEqual(
    works(made.note).map(({ itemData }) => itemData.title),
    ["T2017", "T2022", "T2019"],
    "each paper once",
  );
  assert.match(made.note.html, /data-schema-version="10"/, "the highest");
  assert.deepEqual([made.used, made.missing, made.long], [4, 0, false]);
  assert.deepEqual(made.note.collections, [5]);
  assert.equal(made.note.libraryID, 1);
  assert.deepEqual(t.log, ["save note", "tell"]);
});

test("the last line names who has a part in what stands above, each once with its days", async () => {
  const t = setup();
  const [a] = t.marks(2020, [{ text: "first" }]);
  const [b] = t.marks(2021, [{ text: "second" }]);
  const [BY, LATER, AI] = [
    "Ollama · a<b · 2027-01-02",
    "Ollama · a<b · 2027-01-03",
    "AI · 2027-01-02",
  ];
  const last = async (...questions) =>
    (await t.create(synthesis(...questions))).note.html
      .replace(/<\/div>$/, "")
      .trim()
      .split("\n")
      .at(-1);
  const one = {
    ...t.question("q1", { for: [{ ref: t.ref(a), by: BY }] }, "Said."),
    by: [AI, LATER],
  };
  const other = t.question("q2", { against: [b] }, "By hand.");
  assert.match(
    await last(one, other),
    /^<p>synthesis-note-ai\[AI · 2027-01-02,Ollama · a&lt;b · 2027-01-03, 2027-01-02\]<\/p>/,
  );
  assert.doesNotMatch(await last(other), /note-ai/, "this question alone");
  assert.doesNotMatch(await last({ ...other, by: [] }), /note-ai/);
  // evidence that has gone isn't in the note
  const gone = t.question("q3", { for: [{ ref: "user/GONE", by: BY }, b] });
  assert.doesNotMatch(await last(gone), /note-ai/);
});

test("only the name of a file without a paper is left out, no heading of the reader's", async () => {
  const t = setup();
  t.editor.template = (_, text) => `<h3>Quote</h3><p>${text}</p>`;
  const [inPaper, alone] = [2020, 2021].map((year) =>
    t.marks(year, [{ text: `from ${year}` }]),
  );
  delete alone[0].parentItem.parentID;
  const { note } = await t.create(
    synthesis(t.question("q1", { for: [...alone, ...inPaper] })),
  );
  assert.deepEqual(body(note).split("\n").slice(4), [
    "<h3>Quote</h3><p>from 2020</p>",
    "<h3>Quote</h3><p>from 2021</p>",
  ]);
  assert.equal(works(note).length, 1);
});

test("what is in the trash, has gone or says nothing is counted, not written", async () => {
  const t = setup();
  const [kept] = t.marks(2020, [{ text: "kept" }]);
  const [trashed] = t.marks(2021, [{ text: "trashed" }]);
  trashed.parentItem.parentItem.deleted = true;
  const [empty] = t.marks(2022, [{ type: "ink" }]);
  const { note, used, missing } = await t.create(
    synthesis(
      t.question("q1", {
        for: [
          trashed,
          empty,
          { ref: "user/GONE0000" },
          { ref: "group-5/ELSEWHERE" },
          kept,
        ],
        against: [empty],
      }),
    ),
  );
  assert.deepEqual([used, missing], [1, 4]);
  assert.match(body(note), /for<\/h3>\n<p>kept <\/p>$/, "no empty side");

  // the words of the reader are still worth a note
  const bare = await t.create(synthesis(t.question("q1", {}, "No idea.")));
  assert.equal(bare.used, 0);
  assert.match(bare.note.html, /^<h1>[^]*<strong>No idea\.<\/strong><\/p>$/);
});

test("a picture becomes one file, and nobody hears of the note before", async () => {
  const t = setup();
  const marks = t.marks(2020, [{ type: "image" }, { type: "image" }]);
  marks[0].picture = "ONE";
  marks[1].picture = "TWO";
  const { note } = await t.create(
    synthesis(
      t.question("q1", { for: marks }),
      t.question("q2", { limits: [marks[0]] }),
    ),
  );
  assert.deepEqual(t.log, [
    "save empty",
    "picture ONE",
    "picture TWO",
    "save note",
    "tell",
  ]);
  assert.deepEqual(
    [...note.html.matchAll(/<img class="image" (\S+) width/g)].map(
      ([, key]) => key,
    ),
    ["ONE", "TWO", "ONE"].map((name) => `data-attachment-key="FILE${name}"`),
  );
});

test("it is kept with its evidence, or in My Library when that can't be", async () => {
  const t = setup();
  const [mine] = t.marks(2020, [{ text: "mine" }]);
  const theirs = t.marks(2021, [{ text: "theirs" }, { type: "image" }], {
    libraryID: 2,
  });
  theirs[1].picture = "ONE";
  const place = async (...all) => {
    const { note, used } = await t.create(
      synthesis(t.question("q1", { for: all })),
      { id: 5, libraryID: 2 },
    );
    assert.equal(used, all.length);
    return [note.libraryID, ...note.collections];
  };
  assert.deepEqual(await place(theirs[0]), [2, 5]);
  assert.deepEqual(await place(mine, theirs[0]), [1]);
  t.group.filesEditable = false;
  assert.deepEqual(await place(theirs[0]), [2, 5]);
  assert.deepEqual(await place(...theirs), [1], "no place for a picture");
  t.group.editable = false;
  assert.deepEqual(await place(theirs[0]), [1]);
});

test("a group that isn't loaded yet is waited for", async () => {
  const t = setup();
  const [mark] = t.marks(2021, [{ text: "theirs" }], { libraryID: 2 });
  const find = t.Zotero.Items.getByLibraryAndKey;
  let loaded = false;
  t.Zotero.Items.getByLibraryAndKey = (libraryID, key) => {
    if (libraryID === 2 && !loaded) throw new Error("not yet loaded");
    return find(libraryID, key);
  };
  t.group.waitForDataLoad = async (type) => (loaded = type === "item");
  const { used } = await t.create(synthesis(t.question("q1", { for: [mark] })));
  assert.equal(used, 1);
});

test("nothing is left of a note that fails halfway", async () => {
  const t = setup();
  const marks = t.marks(2020, [{ type: "image" }]);
  marks[0].picture = "ONE";
  const one = synthesis(t.question("q1", { for: marks }));
  for (const what of ["picture", "save"]) {
    t.log.length = 0;
    t.broken.add(what);
    await assert.rejects(t.create(one), /failed/);
    t.broken.clear();
    assert.equal(t.items.has(9000), false);
    assert.ok(!t.log.includes("tell"));
  }
  // should Zotero save what it was told not to save, it doesn't stay
  t.items.set(77, {});
  t.editor.saves = true;
  await assert.rejects(t.create(one), /not to save/);
  assert.deepEqual(t.log.slice(-1), ["erase"]);
  assert.equal(t.items.has(77), false);

  t.editor.saves = false;
  t.editor.createNoteFromAnnotations = async () => ({ getNote: () => "<p/>" });
  await assert.rejects(t.create(one), /another way/);
});

test("Zotero waits for a note when it closes, and takes away one that takes too long", async () => {
  for (const slow of [1000, 9000]) {
    const time = clock();
    const t = setup({ time });
    const marks = t.marks(2020, [{ type: "image" }, { type: "image" }]);
    marks.forEach((mark, i) => (mark.picture = `N${i}`));
    const { importEmbeddedImage } = t.Zotero.Attachments;
    t.Zotero.Attachments.importEmbeddedImage = async (options) => {
      await new Promise((done) => time.setTimeout(done, slow));
      return importEmbeddedImage(options);
    };
    const { createNotes } = t.load("src/workbench/notes.ts");
    const { features } = t.load("src/features.ts");
    const at = (id) => features.findIndex((one) => one.id === id);
    // they end in the opposite order
    assert.ok(at("notes") > at("syntheses"));
    const notes = createNotes(
      { library: () => undefined, scope: { collection: () => undefined } },
      { show() {}, gone: false },
    );
    void notes.fromQuestions(synthesis(t.question("q1", { for: marks })));
    await time.pass(500);
    assert.equal(t.items.get(9000).html, "", "half of it");
    let over = false;
    void features[at("notes")].quit().then(() => (over = true));
    await time.pass(slow === 1000 ? 1000 : 7900);
    assert.equal(over, false);
    await time.pass(slow === 1000 ? 600 : 2200);
    assert.ok(over, "and not for ever");
    if (slow === 1000) assert.match(t.items.get(9000).html, /FILEN1/);
    else assert.equal(t.items.has(9000), false);
  }
});

test("a note that is too long to be synced says so", async () => {
  const t = setup();
  const [mark] = t.marks(2020, [{ text: "x".repeat(500_000) }]);
  const { long } = await t.create(synthesis(t.question("q1", { for: [mark] })));
  assert.equal(long, true);
});

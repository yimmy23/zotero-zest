/**
 * Phase E regression probe — run inside the DEV Zotero instance:
 *   scripts/dev-eval.sh -f scripts/phase-e-probe.js
 *
 * One assertion per defect the Phase E audit confirmed. It creates and deletes
 * its own probe items, restores every preference it touches, and never talks to
 * the network.
 */
if (
  !String(PathUtils.profileDir).endsWith("/.scaffold/dev-profile") ||
  !String(Zotero.DataDirectory.dir).endsWith("/.scaffold/dev-data")
)
  throw Error("Isolated development profile and data directory required");
const out = { zotero: Zotero.version, ok: [], fail: [], notes: [] };
const win = Zotero.getMainWindow();
const libraryHost = dev.library.activeHost(win);
const doc = win.document;
const delay = (ms) => Zotero.Promise.delay(ms);
// what is picked is saved; an earlier run may have left some
dev.picks.picksOf(win).clear();
const check = (name, cond, note) => {
  (cond ? out.ok : out.fail).push(name);
  if (note) out.notes.push(`${name}: ${note}`);
};
const prefKey = (name) => `extensions.zotero.zest.${name}`;
const saved = new Map();
const setPref = (name, value) => {
  if (!saved.has(name)) saved.set(name, Zotero.Prefs.get(prefKey(name), true));
  Zotero.Prefs.set(prefKey(name), value, true);
};

const mk = async (fields, creators) => {
  const item = new Zotero.Item("journalArticle");
  item.libraryID = 1;
  for (const [k, v] of Object.entries(fields)) item.setField(k, v);
  if (creators) item.setCreators(creators);
  await item.saveTx();
  return item;
};
const trash = [];

/** Waits for something that is about to be so. */
const waitFor = async (condition, what) => {
  for (let i = 0; i < 160; i++) {
    if (condition()) return;
    await delay(25);
  }
  throw new Error(`${what}: not there after four seconds`);
};
const visible = (node) => !!node?.getClientRects().length;

/* ---------- controls, exact copy and labels ---------- */
{
  const row = { text: "Literal <text>", comment: "Comment\nline" };
  const before = JSON.stringify(row);
  check(
    "ui.annotationCopyIsExactAndReadOnly",
    dev.annotationActions.annotationCopyText(row) ===
      "Literal <text>\n\nComment\nline" && JSON.stringify(row) === before,
  );
  const button = dev.annotationActions.annotationActionButton(
    doc,
    "copy",
    "probe",
  );
  check(
    "ui.annotationActionsAreNamedNativeButtons",
    button.localName === "button" &&
      button.type === "button" &&
      !!button.getAttribute("aria-label")?.trim(),
  );
  // A label is a light wash with dark ink of the same hue, and nothing more.
  const label = doc.createElement("span");
  label.className = `zest-badge ${dev.hues.hueClass("teal")}`;
  label.textContent = "Probe";
  label.style.cssText = "position:fixed;left:-10000px;top:0";
  doc.documentElement.append(label);
  try {
    const style = win.getComputedStyle(label);
    const dark = win.matchMedia("(prefers-color-scheme: dark)").matches;
    const [wash, ink] = dev.hues.SHADES.teal[dark ? "dark" : "light"].map(
      (hex) =>
        `rgb(${hex
          .match(/\w\w/g)
          .map((part) => parseInt(part, 16))
          .join(", ")})`,
    );
    check(
      "ui.labelIsAWashWithInkOfItsHue",
      style.backgroundColor === wash &&
        style.color === ink &&
        ["::before", "::after"].every((part) =>
          ["none", "normal"].includes(
            win.getComputedStyle(label, part).content,
          ),
        ),
      `${style.color} on ${style.backgroundColor}`,
    );
  } finally {
    label.remove();
  }
}

/* ---------- author identity: strict shared matcher, entirely in memory ---------- */
{
  const name = (family, given) => ({ family, given });
  const author = (n, i = "A1") => ({ i, n });
  try {
    const match = dev.authorIdentity.matchAuthorships;
    check(
      "authors.noSurnameOrPositionIdentityFallback",
      [name("Smith", "Alice"), name("Jones", "Robert")].every(
        (creator) => !match([creator], [author("John Smith")])[0],
      ),
    );
    check(
      "authors.allGivenTokensMustAgree",
      !match([name("Smith", "John Robert")], [author("John Richard Smith")])[0],
    );
    check(
      "authors.noRomanisationOrSurnameSubstringGuess",
      !match([name("Muller", "John")], [author("John Mueller")])[0] &&
        !match([name("Jones", "Robert")], [author("Robert Jones-Smith")])[0],
    );
    check(
      "authors.bidirectionalAmbiguityRemainsUnmatched",
      !match(
        [name("Smith", "J")],
        [author("John Smith"), author("Jane Smith", "A2")],
      )[0] &&
        match(
          [name("Smith", "John Paul"), name("Smith", "John Peter")],
          [author("John Smith")],
        ).every((row) => !row) &&
        match(
          [name("Smith", "John"), name("Smith", "John")],
          [author("John Smith")],
        ).every((row) => !row),
    );
    check(
      "authors.compatibleCJKHyphenAndInitialFormsSurvive",
      [
        [name("王", "明"), "王明"],
        [name("Müller", "Jean-Pierre"), "Muller, Jean Pierre"],
        [name("Wang", "Xiao-Ming"), "Xiaoming Wang"],
        [name("Smith", "J. R."), "John Robert Smith"],
      ].every(
        ([creator, display]) =>
          match([creator], [author(display)])[0]?.i === "A1",
      ),
    );
    const local = [name("Smith", "J"), name("Smith", "John")];
    const preferred = match(local, [author("John Smith")]);
    check(
      "authors.exactNameOwnsProviderRow",
      !preferred[0] && preferred[1]?.i === "A1",
    );
    check(
      "authors.duplicateProviderIDCannotBindTwoCreators",
      match(
        [name("Smith", "Alice"), name("Smith", "John")],
        [author("Alice Smith"), author("John Smith")],
      ).every((row) => !row),
    );
  } catch (e) {
    check("authors.strictIdentityProbeCompleted", false, String(e));
  }
}

/* ShowJCR provenance remains attached to its metric and every subject. */
{
  const parsed = dev.dataset.parseDataset(
    "Journal,ISSN,EISSN,IF(2025),Category_1,IF Quartile(2025)_1,IF Rank(2025)_1,Category_2,IF Quartile(2025)_2,IF Rank(2025)_2\nCANCER IMMUNOLOGY IMMUNOTHERAPY,0340-7004,1432-0851,5.8,IMMUNOLOGY,Q1,40/183,ONCOLOGY,Q1,67/333",
    "csv",
  );
  const jcr = parsed.rows[0]?.jcr;
  check(
    "rank.showjcrKeepsYearSourceAndAllCategories",
    jcr?.year === 2025 &&
      jcr.provider === "showjcr" &&
      jcr.percentileMethod === "rank" &&
      jcr.categories.length === 2 &&
      Math.abs(jcr.categories[0].percentile - 78.41530054644808) < 0.00001 &&
      Math.abs(jcr.categories[1].percentile - 80.03003003003003) < 0.00001,
  );
}

/* ---------- evidence synthesis: what is read from the library ---------- */
/** A paper with a PDF and these highlights in it, one on each page. */
const annotated = async (title, ...texts) => {
  const paper = await mk({ title });
  trash.push(paper);
  const file = new Zotero.Item("attachment");
  file.libraryID = paper.libraryID;
  file.parentID = paper.id;
  file.attachmentLinkMode = Zotero.Attachments.LINK_MODE_IMPORTED_FILE;
  file.attachmentContentType = "application/pdf";
  file.attachmentPath = "storage:probe.pdf";
  await file.saveTx();
  const marks = [];
  for (const [page, words] of texts.entries()) {
    const mark = new Zotero.Item("annotation");
    mark.libraryID = file.libraryID;
    mark.parentID = file.id;
    mark.annotationType = "highlight";
    mark.annotationText = words;
    mark.annotationColor = "#ffd400";
    mark.annotationPageLabel = String(page + 1);
    mark.annotationSortIndex = `${String(page).padStart(5, "0")}|000000|00000`;
    mark.annotationPosition = JSON.stringify({
      pageIndex: page,
      rects: [[10, 10, 90, 20]],
    });
    await mark.saveTx();
    marks.push(mark);
  }
  return { paper, file, marks };
};
let evidence;
try {
  evidence = {
    a: await annotated(
      "Phase E evidence A",
      "First mark of A",
      "Second mark of A",
    ),
    b: await annotated("Phase E evidence B", "Only mark of B"),
    c: await annotated("Phase E evidence C"),
  };
  const { a, b } = evidence;
  const { collectMatrix } = dev.matrixSource;
  const rows = collectMatrix([a.paper, b.paper]);
  check(
    "matrix.nativeAnnotations",
    rows.map(({ text }) => text).join() ===
      "First mark of A,Second mark of A,Only mark of B",
    rows.map(({ text }) => text).join(),
  );
  check(
    "matrix.expandedRowsDeduplicated",
    collectMatrix([a.paper, a.file, ...a.marks, a.paper]).length === 2,
  );
  const [single, ...more] = collectMatrix([a.marks[1]]);
  check(
    "matrix.directAnnotationScope",
    !more.length && single?.key === a.marks[1].key,
  );
  check("matrix.directAttachmentScope", collectMatrix([a.file]).length === 2);
  const markdown = dev.matrixModel.toMarkdown([single]);
  check(
    "matrix.exportSourceLink",
    markdown.includes(`zotero://open-pdf/library/items/${a.file.key}`) &&
      markdown.includes(`annotation=${a.marks[1].key}`),
    markdown.replace(/\n/g, " | "),
  );
  check(
    "matrix.exportReadOnly",
    a.marks[1].annotationText === "Second mark of A" &&
      typeof Zotero.Utilities.Internal.copyTextToClipboard === "function",
  );
} catch (error) {
  check("matrix.sourceCompleted", false, String(error));
}

/* ---------- evidence synthesis: the page follows the library's list ---------- */
if (evidence) {
  const { a, b, c } = evidence;
  const filterName = "phase-e-evidence";
  const view = () => dev.library.itemsViewOf(libraryHost);
  const before = win.ZoteroPane.getSelectedItems().map((item) => item.id);
  const select = async (...chosen) => {
    if (chosen.length)
      await view().selectItems(
        chosen.map(({ paper }) => paper.id),
        true,
        true,
      );
    else view().selection.clearSelection();
  };
  const narrow = async (filter) => {
    dev.itemFilter.setItemFilter(libraryHost, filterName, filter);
    await dev.itemFilter.refreshItemView(libraryHost);
  };
  // Counts how often A is read, and can make its file unreadable.
  const { getAnnotations } = a.file;
  let reads = 0;
  let broken = false;
  a.file.getAnnotations = function (...args) {
    reads++;
    if (broken) throw new Error("Unreadable file fixture");
    return getAnnotations.apply(this, args);
  };
  try {
    await dev.reveal.clearZestFilters(libraryHost);
    await win.ZoteroPane.collectionsView.selectByID("L1");
    await waitFor(() => {
      const listed = new Set(
        (view()?.getSortedItems() ?? []).map((item) => item.id),
      );
      return [a, b, c].every(({ paper }) => listed.has(paper.id));
    }, "probe papers in the list");
    await select(a, b);
    dev.workbench.openWorkbench(win, "synthesis", libraryHost, "selected");
    await waitFor(
      () => dev.workbench.pageWindow(win, "synthesis"),
      "evidence page",
    );
    const page = dev.workbench.pageWindow(win, "synthesis");
    const d = page.document;
    const all = (selector) => [...d.querySelectorAll(selector)];
    const passages = () =>
      d.querySelector(".zest-evidence").hidden
        ? []
        : all(".zest-evidence .zest-passage");
    const scope = (name) =>
      page.parent.document.querySelector(`.zest-wb-nav[data-scope="${name}"]`);
    const shows = (count, step) =>
      waitFor(() => passages().length === count, step);
    await shows(3, "the selected papers");
    check(
      "matrix.selectedPapersAreRead",
      scope("selected").getAttribute("aria-pressed") === "true" &&
        all(".zest-evidence-paper").length === 2,
    );
    const id = `${a.paper.libraryID}/${a.marks[0].key}`;
    const first = () => d.querySelector(`[data-focus="mark-${id}"]`);
    const cards = () => all(".zest-pool .zest-annot-card").length;
    // what the menu of 未归类 has to offer, by its place
    const more = (place) => {
      d.querySelector(".zest-pool-head button").click();
      const popup = d.querySelector("popupset").lastChild;
      [...popup.children].at(place).doCommand();
      popup.hidePopup();
    };
    const picked = () =>
      first()?.getAttribute("aria-checked") === "true" && cards() === 1;
    first().click();
    let seen = reads;
    await select(a, b, c);
    await waitFor(() => reads > seen, "the longer selection");
    await delay(200);
    check(
      "matrix.passiveAdditionKeepsOneOfThree",
      picked() && passages().length === 3,
    );

    broken = true;
    scope("selected").click();
    await waitFor(() => d.querySelector(".zest-notice-error"), "partial list");
    check(
      "matrix.incompleteScanPreservesReadableSibling",
      passages().length === 1 &&
        passages()[0].textContent.includes("Only mark of B") &&
        cards() === 1,
    );
    broken = false;
    d.querySelector(".zest-notice-error .zest-notice-action").click();
    await shows(3, "the retry");
    check(
      "matrix.retryRestoresExactPick",
      picked() && !d.querySelector(".zest-notice-error"),
    );

    scope("view").click();
    await narrow((items) => items.filter((item) => item.id === a.paper.id));
    await shows(2, "the narrowed list");
    const onlyA = passages().every((each) =>
      /mark of A/.test(each.textContent),
    );
    await narrow(null);
    await waitFor(() => passages().length > 2, "the whole list again");
    check("matrix.followsTheListAsItIsNarrowed", onlyA);

    await select(a, b);
    scope("selected").click();
    await shows(3, "the selection again");
    dev.workbench.openWorkbench(win, "stats");
    await waitFor(() => dev.workbench.pageWindow(win, "stats"), "statistics");
    await delay(300);
    seen = reads;
    await select(a, b, c);
    await delay(600);
    const asleep = reads === seen;
    dev.workbench.openWorkbench(win, "synthesis");
    await waitFor(() => reads > seen, "the page in front again");
    await delay(200);
    check(
      "matrix.hiddenPageReadsNothingAndCatchesUp",
      asleep && passages().length === 3,
      `${reads - seen} reads on return`,
    );

    more(-1);
    // the first button with a menu exports; the funnel beside it has no words
    const save = d.querySelector(
      '.zest-page-bar .zest-btn[aria-haspopup="menu"]',
    );
    await select(b);
    await shows(1, "another selection");
    check(
      "matrix.changedSelectionIsShown",
      passages()[0].textContent.includes("Only mark of B") && !save.disabled,
    );
    await select();
    const whole = () =>
      d.querySelector(
        '.zest-page-empty [data-focus="workbench-whole-library"]',
      );
    await waitFor(() => visible(whole()), "an empty selection");
    check(
      "matrix.emptySelectionSaysSoAndExportsNothing",
      !passages().length &&
        !!d.querySelector(".zest-page-empty").textContent.trim() &&
        save.disabled,
    );
    await select(a);
    await shows(2, "the first paper again");
    check("matrix.restoredSelectionIsShown", !save.disabled);
  } catch (error) {
    check("matrix.pageCompleted", false, String(error));
  } finally {
    delete a.file.getAnnotations;
    dev.workbench.closeWorkbenches();
    await narrow(null);
    if (before.length) await win.ZoteroPane.selectItems(before);
    else view().selection.clearSelection();
  }
}

/* ---------- statistics: the records are only read ---------- */
{
  const encode = () =>
    JSON.stringify([...dev.readingStore.entries()], (_key, value) =>
      value instanceof Map ? [...value] : value,
    );
  const before = encode();
  dev.readingStats.aggregateReadingStats(
    dev.readingStore.entries(),
    new Date(),
  );
  check("stats.readOnlySnapshot", before === encode());
}

/* ---------- AI: off by default; its transports work without a service ---------- */
{
  const root = "extensions.zotero.zest.ai.";
  check(
    "ai.offByDefault",
    Services.prefs.getDefaultBranch(root).getBoolPref("enable") === false,
  );
  const address = Zotero.Prefs.get(root + "url.lmstudio", true);
  try {
    // Nothing listens on the discard port: this checks fetch and abort only.
    Zotero.Prefs.set(root + "url.lmstudio", "http://127.0.0.1:9", true);
    const kind = await dev.aiClient
      .ask(
        "lmstudio",
        { name: "x", system: "s", input: "i", schema: {} },
        { model: "none" },
      )
      .then(
        () => "answered",
        (e) => e.kind,
      );
    check("ai.transportFailsCleanly", kind === "network", kind);
    // what sends a key belongs to no window; Zotero itself answers, with a refusal
    const port = Zotero.Prefs.get("httpServer.port");
    const status = await dev.httpMod.http.probe(
      `http://127.0.0.1:${port}/zest-dev/eval`,
      { "X-Zest-Test": "1" },
    );
    check("network.requestsWithoutWindow", status === 400, status);
  } finally {
    Zotero.Prefs.set(root + "url.lmstudio", address, true);
  }
}

/* ---------- missing journal tables: offered above the list, never fetched ---------- */
{
  const { http } = dev.httpMod;
  const request = http.requestResult;
  const offers = () =>
    [...doc.querySelectorAll(".zest-notice-info")].filter((line) =>
      line.textContent.includes("6 MB"),
    );
  let asked = 0;
  try {
    http.requestResult = async () => {
      asked++;
      return { kind: "unreachable", status: 0, value: null };
    };
    setPref("column.pubtags.enable", true);
    setPref("rank.offerTables", false);
    dev.journalTables.dropAllTables();
    setPref("rank.fields", "xr");
    setPref("rank.offerTables", true);
    await delay(200);
    const lines = offers();
    const text = lines[0]?.querySelector(".zest-notice-text");
    check(
      "tables.offeredAboveEveryList",
      lines.length === dev.library.hostsOf(win).length &&
        visible(lines[0]) &&
        text.scrollWidth <= text.clientWidth,
      `${text?.scrollWidth} of ${text?.clientWidth}px`,
    );
    check("tables.nothingIsFetchedUnasked", asked === 0);
    const [, no] = lines[0]?.querySelectorAll(".zest-notice-action") ?? [];
    no?.click();
    check(
      "tables.noThanksEndsItEverywhere",
      !offers().length &&
        Zotero.Prefs.get(prefKey("rank.offerTables"), true) === false,
    );
  } finally {
    http.requestResult = request;
    await dev.dataset.loadDatasets();
  }
}

/* ---------- the texts that Zotero looks up are those of this copy ---------- */
{
  // an update used to leave the link of the copy before, and the old texts
  const links = doc.querySelectorAll('link[href="zest-addon.ftl"]');
  const [header] = await doc.l10n.formatMessages([
    { id: "zest-reading-section-header", args: { count: 0 } },
  ]);
  const { value: label } =
    header?.attributes?.find(({ name }) => name === "label") ?? {};
  check(
    "texts.windowReadsTheseMessages",
    links.length === 1 && !!label,
    `${links.length} link, "${label}"`,
  );
}

/* ---------- API keys: in the login manager and nowhere else ---------- */
{
  const name = "deepseek";
  const plain = prefKey(`secret.${name}`);
  const inPrefs = () =>
    [plain, `${plain}PrefWins`].filter(
      (pref) => Zotero.Prefs.get(pref, true) !== undefined,
    );
  const kept = async () =>
    (
      await Services.logins.searchLoginsAsync({
        origin: "chrome://zest",
        httpRealm: name,
      })
    ).map(({ password }) => password);
  const { getSecret, setSecret, tidySecrets } = dev.secrets;
  if (await getSecret(name))
    out.notes.push("a DeepSeek key is stored here: key checks skipped");
  else
    try {
      const steps = [];
      for (const key of ["zest-probe-first", "zest-probe-second", ""])
        steps.push(`${await setSecret(name, key)} ${await kept()}`.trim());
      check(
        "secrets.savedReplacedAndRemoved",
        steps.join(", ") ===
          "saved zest-probe-first, saved zest-probe-second, removed" &&
          !inPrefs().length,
        `${steps.join(", ")}; in prefs: ${inPrefs().length}`,
      );
      // where 1.7.4 put a key on Zotero 11 when it replaced another
      await setSecret(name, "zest-probe-stale");
      Zotero.Prefs.set(plain, "zest-probe-newer", true);
      Zotero.Prefs.set(`${plain}PrefWins`, true, true);
      await tidySecrets();
      check(
        "secrets.plainTextMovesToTheLoginManager",
        (await kept()).join() === "zest-probe-newer" && !inPrefs().length,
        `${await kept()}; in prefs: ${inPrefs().length}`,
      );
    } finally {
      await setSecret(name, "");
    }
}

/* ---------- the key for OpenAlex: one record, where Refs has it ---------- */
{
  const name = "openAlexApiKey";
  const records = () =>
    Services.logins.searchLoginsAsync({
      origin: "chrome://refs",
      httpRealm: name,
    });
  if ((await records()).length)
    out.notes.push("an OpenAlex key is stored here: its check was skipped");
  else
    try {
      await dev.secrets.setSecret(name, "zest-probe-shared");
      const [record] = await records();
      check(
        "secrets.openAlexKeyIsSharedWithRefs",
        record?.username === name && record.password === "zest-probe-shared",
        record ? "" : "no record where Refs looks for it",
      );
      // a removal that is still owed spares a key that was saved after it
      record?.QueryInterface(Ci.nsILoginMetaInfo);
      check(
        "secrets.timeOfAKeyIsKnown",
        Math.abs(Date.now() - record?.timePasswordChanged) < 60_000,
        String(record?.timePasswordChanged),
      );
    } finally {
      await dev.secrets.setSecret(name, "");
    }
}

/* ---------- native reads behind the workbench and the AI material ---------- */
{
  const rows = dev.library.selectedRowsOf(libraryHost);
  check(
    "library.selectedRowsReadable",
    rows.length > 0 &&
      Number.isInteger(rows[0].ref?.libraryID) &&
      typeof rows[0].isCollection === "function",
    `${rows.length} rows`,
  );
  let pdfText;
  // Papers made by the checks above can have a PDF in name only.
  let attachment;
  for (const item of await Zotero.Items.getAll(
    Zotero.Libraries.userLibraryID,
    false,
  ))
    if (
      item.parentItemID &&
      item.attachmentContentType === "application/pdf" &&
      item.isFileAttachment() &&
      (await item.fileExists())
    ) {
      attachment = item;
      break;
    }
  if (attachment)
    pdfText = await Zotero.PDFWorker.getFullText(attachment.id, null);
  check(
    "ai.nativePageText",
    !!pdfText &&
      typeof pdfText.text === "string" &&
      pdfText.text.replace(/\f\s*$/, "").split("\f").length <=
        pdfText.totalPages,
    pdfText
      ? `${pdfText.totalPages} pages`
      : "no PDF in the development library",
  );
  if (pdfText) {
    const outcome = await dev.pageText.readPages(attachment.parentItem).then(
      ({ pages }) => (pages.length ? "pages" : "none"),
      (e) => (e instanceof dev.aiCard.AIStop ? "scan" : String(e)),
    );
    check("ai.readPages", ["pages", "scan"].includes(outcome), outcome);
  }
}

/* ---------- foundational works: with Refs, without it, and when it goes ---------- */
// Refs is a plugin of its own. A pretend one, and a pretend OpenAlex, answer
// for two papers here; no other request gets out.
{
  const { http } = dev.httpMod;
  const request = http.requestResult;
  const refsBefore = Object.getOwnPropertyDescriptor(Zotero, "Refs");
  const view = () => dev.library.itemsViewOf(libraryHost);
  const before = win.ZoteroPane.getSelectedItems().map((item) => item.id);
  const DOI = "10.5555/zest-probe-";
  const TITLE = "Phase-e works: what two papers of this library rest on";
  const WORK = "W4200000001";
  const papers = [
    await mk({ title: "phase-e works: both know it", DOI: `${DOI}citing` }),
    await mk({ title: "phase-e works: only Refs knows it" }),
    // the work itself, kept without a DOI; nobody has its references
    await mk({ title: TITLE.toUpperCase(), date: "2016" }),
  ];
  trash.push(...papers);
  const [both, onlyRefs, itself] = papers;
  http.requestResult = async (method, url) => {
    const { origin, searchParams } = new win.URL(url);
    if (origin !== "https://api.openalex.org")
      return { kind: "cancelled", status: 0, value: null };
    const filter = searchParams.get("filter");
    const results = /referenced_works/.test(searchParams.get("select"))
      ? [
          {
            doi: `https://doi.org/${DOI}citing`,
            referenced_works: [`https://openalex.org/${WORK}`],
          },
        ]
      : filter.includes(WORK) || filter.includes(`${DOI}work`)
        ? [
            {
              id: `https://openalex.org/${WORK}`,
              doi: `https://doi.org/${DOI}work`,
              title: TITLE,
              publication_year: 2016,
              authorships: [{ author: { display_name: "Ada Lovelace" } }],
              cited_by_count: 1234,
            },
          ]
        : [];
    return { kind: "ok", status: 200, value: { results } };
  };
  const cited = {
    keys: [`doi:${DOI}work`],
    doi: `${DOI}work`,
    title: TITLE,
    authors: ["Ada Lovelace"],
    year: 2016,
  };
  let readings = 0;
  const pretend = {
    api: {
      version: 1,
      async savedReferences(ids) {
        return ids.map((id) =>
          id === both.id || id === onlyRefs.id
            ? { at: Date.now(), complete: true, refs: [cited, cited] }
            : null,
        );
      },
      async readReferences(ids, { onProgress }) {
        readings++;
        onProgress(ids.length, ids.length);
        return ids.map(() => ({ at: Date.now(), complete: true, refs: [] }));
      },
    },
  };
  const page = () => dev.workbench.pageWindow(win, "works");
  const shown = (selector) =>
    [...(page()?.document.querySelectorAll(selector) ?? [])].filter(visible);
  const calm = () => !shown(".zest-notice-busy, .zest-notice-error").length;
  const again = () =>
    shown(".zest-page-tools-end > .zest-btn[aria-label]")[0]?.click();
  try {
    delete Zotero.Refs;
    await dev.reveal.clearZestFilters(libraryHost);
    await win.ZoteroPane.collectionsView.selectByID("L1");
    const ids = papers.map(({ id }) => id);
    await waitFor(() => {
      const listed = (view()?.getSortedItems() ?? []).map(({ id }) => id);
      return ids.every((id) => listed.includes(id));
    }, "the papers in the list");
    await view().selectItems(ids, true, true);
    dev.workbench.openWorkbench(win, "works", libraryHost, "selected");
    const find = () => shown(".zest-page-empty > .zest-btn-primary")[0];
    await waitFor(find, "the works page");
    check("workbench.worksPageRenders", true);
    find().click();
    // one paper has its references, so no work is shared yet
    await waitFor(
      () => calm() && !find() && shown(".zest-page-empty").length,
      "the answer of OpenAlex alone",
    );
    check(
      "workbench.worksCountsWithoutRefs",
      !shown(".zest-table-row, .zest-btn-offer").length,
    );

    Zotero.Refs = pretend;
    again();
    await waitFor(
      () => calm() && shown(".zest-table-row").length,
      "the answer of both",
    );
    const [row, ...more] = shown(".zest-table-row");
    const count = row
      .querySelector(".zest-cell-count")
      .textContent.replace(/\s/g, "");
    check(
      "workbench.worksCountsEachPaperOnce",
      count === "2/2" && !more.length,
      count,
    );
    check(
      "workbench.worksKnowsTheLibrarysOwnCopy",
      !row.querySelector(".zest-cell-add"),
    );
    check(
      "workbench.worksAsksRefsOnlyWhenTold",
      readings === 0 && shown(".zest-btn-offer").length === 1,
    );

    // the bar has all it can have now, and what it says depends on the language
    const bench = page().top;
    const size = [bench.outerWidth, bench.outerHeight];
    const outside = () =>
      shown(".zest-page-bar button, .zest-page-bar input").filter((node) => {
        const { left, right } = node.getBoundingClientRect();
        return left < -1 || right > page().innerWidth + 1;
      });
    const wide = [];
    for (const width of [1280, 1100, 900, 700, 560]) {
      bench.resizeTo(width, 760);
      await delay(150);
      await waitFor(() => !outside().length, `${width}`).catch(() =>
        wide.push(`${outside().length} at ${width}`),
      );
    }
    bench.resizeTo(...size);
    check(
      "workbench.theFullestBarFitsEveryWindow",
      !wide.length,
      wide.join(", "),
    );

    shown(".zest-btn-offer")[0]?.click();
    await waitFor(
      () => calm() && !shown(".zest-btn-offer").length,
      "the answer of Refs",
    );
    check("workbench.worksHasRefsLookOnce", readings === 1, `${readings}`);

    delete Zotero.Refs;
    again();
    await waitFor(
      () => calm() && !shown(".zest-table-row").length,
      "the answer after Refs has gone",
    );
    check("workbench.worksGoesOnWithoutRefs", true);
  } catch (e) {
    check("workbench.worksCompleted", false, String(e));
  } finally {
    http.requestResult = request;
    if (refsBefore) Object.defineProperty(Zotero, "Refs", refsBefore);
    else delete Zotero.Refs;
    dev.workbench.closeWorkbenches();
    await view().selectItems(before, true, true);
  }
}

/* ---------- item pane: three sections; the rest lives in the workbench ---------- */
{
  // Verified Zotero 10 getter: { updateID, options }, without registration writes.
  const options = Zotero.ItemPaneManager?.customSectionData?.options ?? [];
  const mine = options
    .filter((option) => option.pluginID === "zest@zotero-zest.app")
    .map((option) => option.paneID.replace(/^.*-/, ""));
  check(
    "panes.threeSectionsRegisteredOnce",
    mine.length <= 3 &&
      new Set(mine).size === mine.length &&
      !options.some((option) => /-workspace-/.test(option.paneID)),
    mine.join(", "),
  );
  dev.workbench.openWorkbench(win, "reading");
  dev.workbench.openWorkbench(win, "reading");
  try {
    await waitFor(
      () => !!dev.workbench.pageWindow(win, "reading"),
      "reading page",
    );
    const bench = dev.workbench.pageWindow(win, "reading").parent;
    check(
      "workbench.onePerMainWindow",
      [...Services.wm.getEnumerator("")].filter((w) =>
        w.document?.querySelector?.(".zest-workbench"),
      ).length === 1,
    );
    check(
      "workbench.pagesLoadOnDemand",
      bench.document.querySelectorAll("iframe").length === 1,
    );
    dev.workbench.closeWorkbenches();
    await delay(100);
    check("workbench.closes", bench.closed);
  } catch (e) {
    check("workbench.completed", false, String(e));
    dev.workbench.closeWorkbenches();
  }
}

/* ---------- 0. app shutdown disables delayed sweep recovery ---------- */
// Running APP_SHUTDOWN would destroy this probe's own transport, so pin the
// two guards non-destructively here. The real close path is exercised by the
// isolated-profile shutdown smoke test during release validation.
const appShutdownSource = String(addon.hooks.onAppShutdown);
check(
  "lifecycle.appShutdownStopsSweepRecovery",
  /addon\.data\.alive\s*=\s*false/.test(appShutdownSource) &&
    /stopPluginSweep\(\)/.test(appShutdownSource),
);

/* ---------- The WAL check must finish after the startup unlock. ---------- */
// Only disposable named databases under the guarded dev-data directory.
// Capture a committed, quiescent main/WAL pair without killing Zotero.
{
  const dir = Zotero.DataDirectory;
  const name = `zest-wal-probe-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const replay = name + "-replay";
  const files = [name, replay].flatMap((key) =>
    ["", "-wal", "-shm", "-journal"].map((ext) => dir.getDatabase(key) + ext),
  );
  const connections = [];
  let token;
  try {
    if (Zotero.locked || !dev.zestDB.ok)
      throw Error("Reading database not ready or main pane already locked");
    if ((await IOUtils.getChildren(dir.dir)).some((p) => files.includes(p)))
      throw Error("WAL fixture name collision");
    const source = new Zotero.DBConnection(name);
    connections.push(source);
    await dev.dbModule.initializeReadingSchema(source);
    await source.queryAsync("PRAGMA wal_checkpoint(TRUNCATE)");
    await source.queryAsync(
      "INSERT INTO page_time VALUES (1, 'TESTREAD', 'TESTPDF2', 7, 123)",
    );
    for (const ext of ["", "-wal"]) {
      const from = dir.getDatabase(name) + ext;
      if (!(await IOUtils.stat(from)).size) throw Error("Empty fixture " + ext);
      await IOUtils.copy(from, dir.getDatabase(replay) + ext, {
        noOverwrite: true,
      });
    }
    const db = new Zotero.DBConnection(replay);
    connections.push(db);
    let integrity;
    const query = db.valueQueryAsync;
    db.valueQueryAsync = async function (sql, ...args) {
      const value = await query.call(this, sql, ...args);
      if (/^PRAGMA integrity_check/i.test(sql)) integrity = value;
      return value;
    };
    const show = db._showProgressText;
    if (typeof show === "function") {
      db._showProgressText = function (id, ...args) {
        const current = show.call(this, id, ...args);
        if (id === "db-checking-integrity") token = current;
        return current;
      };
    }
    await dev.dbModule.initializeReadingSchema(db);
    check("lifecycle.walNativeCheckPassed", integrity === "ok");
    check(
      "lifecycle.walReadingRestored",
      (await db.valueQueryAsync("SELECT seconds FROM page_time")) === 123,
    );
    check(
      "lifecycle.walCheckReleasesPane",
      !Zotero.locked && doc.getElementById("zotero-pane-overlay")?.hidden,
    );
  } catch (e) {
    check("lifecycle.walReplayCompleted", false, String(e));
  } finally {
    // If the test catches a regression, release only our own token.
    if (token) Zotero.restoreZoteroPaneProgressMeter?.(token);
    try {
      await Promise.all(connections.map((db) => db.closeDatabase(true)));
      if (connections.length) {
        for (const path of files)
          await IOUtils.remove(path, { ignoreAbsent: true });
      }
    } catch (e) {
      check("lifecycle.walFixtureClose", false, String(e));
    }
  }
}

/* ---------- 0b. three layouts, all built on the same reading columns ---------- */
check(
  "layout.threeLayoutsShareTheReadingColumns",
  Object.keys(dev.layouts.LAYOUTS).join() === "triage,reading,review" &&
    Object.values(dev.layouts.LAYOUTS).every(({ columns }) =>
      ["title", "year", "authors", "status"].every((key) =>
        columns.includes(key),
      ),
    ),
);

/* ---------- 1. retired replacements stay gone, even with their old prefs on ---------- */
for (const name of [
  "collectionCounts.enable",
  "tabs.sidebar",
  "tabs.hideNative",
  "graph.visible",
])
  setPref(name, true);
await delay(800);
check(
  "retired.nativeTabsAndCollectionsUntouched",
  !doc.querySelector(".zest-count, #zest-tabbar, #zest-graph-pane") &&
    !doc.documentElement.classList.contains("zest-hide-native-tabs"),
);

/* ---------- 1b. every library view of the window is served on its own ---------- */
{
  // Zotero 11: open a second library tab first to make this meaningful
  const hosts = dev.library.hostsOf(win);
  const name = "phase-e-views";
  try {
    dev.itemFilter.setItemFilter(libraryHost, name, (items) => items);
    check(
      "libraryViews.separateState",
      hosts.length > 0 &&
        hosts.every(
          (host) =>
            dev.toolbarMenu.toolbarMenuInstalled(host) &&
            dev.itemFilter.activeItemFilters(host).includes(name) ===
              (host === libraryHost),
        ),
    );
  } finally {
    dev.itemFilter.setItemFilter(libraryHost, name, null);
  }
}

/* ---------- 2. reveal wins over a Zest filter ---------- */
check("reveal.guardInstalled", dev.reveal.revealGuardInstalled(win));
check("reveal.selectItemsWrapped", !!win.ZoteroPane.selectItems.__zestOriginal);

/* ---------- 3. Extra belongs to the user ---------- */
const foreign =
  "GSCC: 0001719 2025-04-25T18:45:33.000Z 2.34\n" +
  "openalex.cit_count: 88\n" +
  "Citation Key: smith2020\n" +
  "my note\n" +
  "Citations: 1 (Crossref) [2026-01-01]";
const rewritten = dev.citeExtra.withCitationLine(
  foreign,
  "Citations: 7 (OpenAlex) [2026-08-18]",
);
check(
  "extra.foreignCitationRecordsSurvive",
  rewritten.includes("GSCC: 0001719") &&
    rewritten.includes("openalex.cit_count: 88") &&
    rewritten.includes("Citation Key: smith2020") &&
    rewritten.includes("my note") &&
    rewritten.split("\n").filter((l) => /^Citations:/i.test(l)).length === 1 &&
    rewritten.includes("Citations: 7"),
  rewritten.replace(/\n/g, " | "),
);
const bothSpellings = dev.extra.upsertExtraText(
  "rate: 4\nRating: 5\nmy note",
  ["rate", "Rating"],
  "3",
);
check(
  "extra.otherSpellingSurvives",
  bothSpellings === "rate: 3\nRating: 5\nmy note",
  bothSpellings?.replace(/\n/g, " | "),
);

/* ---------- 4. CSV exports are inert in a spreadsheet ---------- */
const csvLine = dev.csv.csvRow(['=HYPERLINK("http://x","c")', "plain, text"]);
check("csv.formulaDefused", csvLine.startsWith(`"'=`), csvLine);

/* ---------- 5. authors: memo, preset, Zotero parity ---------- */
const probeItem = await mk({ title: "phase-e authors" }, [
  { firstName: "Ada", lastName: "Lovelace", creatorType: "author" },
  { firstName: "Alan", lastName: "Turing", creatorType: "author" },
  { firstName: "Grace", lastName: "Hopper", creatorType: "author" },
]);
trash.push(probeItem);
// the default preset (first N + et al.) lists every author up to N and only
// then abbreviates — the "creator-like" copy of Zotero's own column is gone
const firstN = (item, n) =>
  dev.authors
    .formatAuthors(item, {
      policy: { kind: "first", n, etAl: "append" },
      rules: { order: "auto", given: "none", initialsDot: true },
      etAlText: Zotero.getString("general.etAl"),
    })
    .parts.map((p) => p.text)
    .join("");
check(
  "authors.firstN.three",
  /Lovelace.*Turing.*Hopper/.test(firstN(probeItem, 3)) &&
    !firstN(probeItem, 3).includes(Zotero.getString("general.etAl")),
  firstN(probeItem, 3),
);
check(
  "authors.firstN.etAl",
  firstN(probeItem, 2).includes(Zotero.getString("general.etAl")),
  firstN(probeItem, 2),
);
const pair = await mk({ title: "phase-e pair" }, [
  { firstName: "Ada", lastName: "Lovelace", creatorType: "author" },
  { firstName: "Alan", lastName: "Turing", creatorType: "author" },
]);
trash.push(pair);
// the memo must notice an edited item
const before = dev.authors
  .formatAuthors(probeItem, {
    policy: { kind: "all" },
    rules: { order: "auto", given: "full", initialsDot: true },
  })
  .parts.map((p) => p.text)
  .join("");
probeItem.setCreators([
  { firstName: "Ada", lastName: "Byron", creatorType: "author" },
]);
await probeItem.saveTx();
await delay(400);
const after = dev.authors
  .formatAuthors(probeItem, {
    policy: { kind: "all" },
    rules: { order: "auto", given: "full", initialsDot: true },
  })
  .parts.map((p) => p.text)
  .join("");
check(
  "authors.memoFollowsEdits",
  before !== after && after.includes("Byron"),
  `${before} -> ${after}`,
);

/* ---------- 6. tag tree keyboard contract ---------- */
setPref("nestedTags.show", true);
setPref("nestedTags.tab", "tree");
await delay(2500);
const body = doc.querySelector(".zest-tagtree-body");
const rows = [...(body ? body.querySelectorAll(".zest-tagtree-row") : [])];
check(
  "tagtree.aria",
  body?.getAttribute("role") === "tree" &&
    rows.every((r) => r.getAttribute("role") === "treeitem") &&
    rows.every((r) => r.hasAttribute("aria-selected")),
  `${rows.length} rows`,
);
check(
  "tagtree.singleTabStop",
  rows.filter((r) => r.tabIndex === 0).length === 1,
  String(rows.filter((r) => r.tabIndex === 0).length),
);
if (rows.length > 1) {
  rows[0].focus();
  body.dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
  );
  await delay(250);
  check(
    "tagtree.arrowMovesFocus",
    doc.activeElement?.getAttribute("data-tag") ===
      rows[1].getAttribute("data-tag"),
    String(doc.activeElement?.getAttribute("data-tag")),
  );
}
// the predicate must not clear the tag cache on every pass
{
  const focus = doc.querySelector(".zest-tagtree-row");
  if (focus) {
    focus.focus();
    const path = focus.getAttribute("data-tag");
    await dev.tagTreeUI.refreshTagTree(libraryHost);
    await delay(500);
    check(
      "tagtree.refreshPreservesFocus",
      doc.activeElement?.getAttribute("data-tag") === path,
    );
  }
  const nameOf = (node) =>
    (node.getAttribute("aria-label") || node.textContent).trim();
  const controls = [
    ...doc.querySelectorAll(
      ":is(.zest-tagtree-bar, .zest-tagtree-searchbar) :is(button, input)",
    ),
  ];
  const nameless = controls.filter((node) => !nameOf(node));
  check(
    "tagtree.namedControls",
    controls.length === 6 &&
      !nameless.length &&
      controls.some((node) => node.matches(".zest-tagtree-search")) &&
      controls.filter((node) => node.matches(".zest-tagtree-tab")).length === 2,
    `${controls.length} controls, without a name: ${nameless.map((node) => node.className).join()}`,
  );
  check(
    "tagtree.multiselect",
    body?.getAttribute("aria-multiselectable") === "true",
  );
}
check(
  "tagtree.filterKeepsCache",
  typeof dev.tagScope?.invalidateTagCache === "function",
);
setPref("nestedTags.show", false);
await delay(600);
check(
  "tagtree.nativeSelectorRestored",
  doc.getElementById("zotero-tag-selector")?.hidden === false,
);

/* ---------- 6b. the two tag-pane tabs, and the idle guard behind them ------- */
// The tree stops rebuilding while the "All" tab is up. Both failure modes of
// that saving are silent: either it keeps walking the whole library to fill a
// hidden element, or it comes back from the All tab showing yesterday's tags.
// Nothing throws in either case, so both directions are pinned here.
setPref("textTags.match", "#"); // display path drops the rule's prefix
setPref("nestedTags.show", true);
setPref("nestedTags.tab", "tree");
// the tree follows Zotero's own "Display All Tags in This Library" switch
const NATIVE_SHOW_ALL = "extensions.zotero.tagSelector.displayAllTags";
const nativeShowAllBefore = Zotero.Prefs.get(NATIVE_SHOW_ALL, true);
Zotero.Prefs.set(NATIVE_SHOW_ALL, true, true);
await delay(2500);
const paneBody = doc.querySelector(".zest-tagtree-body");
const paneStrip = doc.querySelector(".zest-tagtree-tabs");
const paneTabs = [...doc.querySelectorAll(".zest-tagtree-tab")];
const paneTags = () =>
  [...(paneBody ? paneBody.querySelectorAll(".zest-tagtree-row") : [])].map(
    (r) => r.getAttribute("data-tag"),
  );
const probeTags = () => paneTags().filter((t) => /ZestTab/.test(String(t)));
check("tagpane.tabs", !!paneStrip && paneTabs.length === 2);

const tabbed = await mk({ title: "Zest tab probe" });
trash.push(tabbed);
tabbed.addTag("#ZestTabAlpha");
await tabbed.saveTx();
await delay(2000);
check(
  "tagpane.treeSeesNewTag",
  paneTags().includes("ZestTabAlpha"),
  probeTags().join("|"),
);

doc.querySelector('.zest-tagtree-row[data-tag="ZestTabAlpha"]')?.click();
await delay(500);
// the line above the list names what is picked, wherever it was picked
const filterLine = () => doc.querySelector(".zest-notice-filter");
check(
  "tagpane.selectionIsSaidAboveTheList",
  !!filterLine()?.textContent.includes("ZestTabAlpha"),
  String(filterLine()?.textContent),
);
setPref("nestedTags.tab", "native");
await delay(800);
check(
  "tagpane.preferenceClearsSelection",
  dev.tagTreeUI.selectedTagNames(libraryHost).length === 0 && !filterLine(),
);
tabbed.addTag("#ZestTabGamma");
await tabbed.saveTx();
await delay(2000);
check(
  "tagpane.idleWhileHidden",
  !paneTags().includes("ZestTabGamma"),
  "no rebuild behind the All tab",
);
check(
  "tagpane.nativeGetsTheRoom",
  paneBody &&
    win.getComputedStyle(paneBody).display === "none" &&
    doc.getElementById("zotero-tag-selector")?.hidden === false &&
    [...doc.querySelectorAll(".zest-tagtree-bar > *")].filter(
      (e) => win.getComputedStyle(e).display !== "none",
    ).length === 1,
);

// Native hidden DOM measurements can be zero. With unchanged dimensions,
// clearing that cache alone does not repaint Zotero's PureComponent.
setPref("nestedTags.tab", "tree");
await delay(150);
const nativeTagSelector = win.ZoteroPane.tagSelector;
nativeTagSelector.handleUIPropertiesChange({});
nativeTagSelector.forceUpdate();
await delay(150);
setPref("nestedTags.tab", "native");
await delay(250);
check(
  "tagpane.nativeWidthsRecoverAfterHiddenRender",
  nativeTagSelector.tagListRef.current.props.tags.length > 0 &&
    nativeTagSelector.tagListRef.current.props.tags.every((t) => t.width > 0),
);

// a roving tabindex parks the inactive tab at -1, so Tab alone can never
// reach the other view: the arrows have to work
paneTabs[1].focus();
paneStrip.dispatchEvent(
  new win.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
);
await delay(2000);
check(
  "tagpane.arrowSwitchesTab",
  Zotero.Prefs.get(prefKey("nestedTags.tab"), true) === "tree" &&
    doc.activeElement === paneTabs[0],
  `${Zotero.Prefs.get(prefKey("nestedTags.tab"), true)}, tabs ${paneStrip.isConnected ? "in place" : "replaced"}, focus on ${doc.activeElement?.textContent.slice(0, 20)}`,
);
check(
  "tagpane.catchUpOnReturn",
  paneTags().includes("ZestTabGamma"),
  probeTags().join("|"),
);
setPref("nestedTags.show", false);
await delay(600);

/* ---------- 6c. settings controls actually reach the item tree ------------- */
// Zotero fires a pref observer on an EXACT name only — a prefix registration
// never fires — so columns/index.ts carries a hand-written list of every pref
// a column reads while drawing. Nothing couples that list to the drawing code,
// and a pref missing from it produces a settings control that silently does
// nothing. One representative pref stands in for the list.
setPref("column.rating.enable", true);
setPref("rating.mark", "★");
await delay(2500);
const repaintItem = await mk({ title: "Zest repaint probe", extra: "rate: 4" });
trash.push(repaintItem);
await delay(500);
win.ZoteroPane.collectionsView.selectByID("L1");
await delay(2500);
const itemsView = win.ZoteroPane.itemsView;
let ratedRow = -1;
for (let i = 0; i < itemsView.rowCount; i++) {
  if (itemsView.getRow(i)?.ref?.id === repaintItem.id) {
    ratedRow = i;
    break;
  }
}
const starText = () =>
  doc.querySelector(`#${itemsView.id}-row-${ratedRow} .zest-stars`)
    ?.textContent ?? "NOCELL";
const starsBefore = starText();
setPref("rating.mark", "✦");
await delay(1500);
check(
  "settings.reachesTheTree",
  starsBefore !== "NOCELL" && starText() !== starsBefore,
  `${starsBefore} -> ${starText()} (no manual repaint in between)`,
);

/* ---------- 6d. teardown never removes another plugin's hook -------------- */
// Both prototype hooks used to put Zotero's own function back unconditionally,
// which deletes the wrapper of any plugin that wrapped after us — invariant 1.
{
  const p = Zotero.CollectionTreeRow.prototype;
  const zotOriginal = p.getItems.__zestOriginal || p.getItems;
  dev.itemFilter.setItemFilter(
    libraryHost,
    "phase-e-foreign",
    (items) => items,
  );
  await delay(300);
  const ours = p.getItems;
  const foreign = async function (...a) {
    return await ours.apply(this, a);
  };
  foreign.__foreignMark = true;
  p.getItems = foreign;
  dev.itemFilter.setItemFilter(libraryHost, "phase-e-foreign", null);
  await delay(300);
  check("teardown.keepsForeignGetItems", !!p.getItems.__foreignMark);
  p.getItems = zotOriginal;
}
{
  setPref("titleDecor.unreadBold", true);
  const proto = Object.getPrototypeOf(win.ZoteroPane.itemsView);
  dev.columns.uninstallTitleDecor(win);
  await delay(200);
  const zotOriginal = proto._renderCell;
  dev.columns.installTitleDecor(win);
  await delay(900);
  const ours = proto._renderCell;
  const foreign = function (...a) {
    return ours.apply(this, a);
  };
  foreign.__foreignMark = true;
  proto._renderCell = foreign;
  dev.columns.uninstallTitleDecor(win);
  await delay(300);
  check("teardown.keepsForeignRenderCell", !!proto._renderCell.__foreignMark);
  proto._renderCell = zotOriginal;
  dev.columns.installTitleDecor(win);
  await delay(500);
}

/* ---------- 6d1. from high to low, papers without a value still come last ---------- */
{
  const rows = win.ZoteroPane.itemsView.rowProvider;
  const key = dev.registry.registeredDataKey("reading");
  const compare = (direction) =>
    rows._compareField.call(
      {
        _getSortField: (field, row) => row[field],
        _sortDirection: direction,
      },
      { [key]: "" },
      { [key]: "00000060" },
      key,
    ) * direction;
  check(
    "sort.papersWithoutValueComeLast",
    !!key && compare(1) > 0 && compare(-1) > 0,
    `${key} ${compare(1)} ${compare(-1)}`,
  );
}

/* ---------- 6d2. every layout leaves the title readable --------- */
{
  const listWidth = doc.getElementById("zotero-items-tree")?.clientWidth;
  for (const id of Object.keys(dev.layouts.LAYOUTS)) {
    await dev.viewGroups.applyLayout(libraryHost, id);
    await delay(900);
    const cell = doc.querySelector("#zotero-items-tree .cell.title");
    const width = cell?.getBoundingClientRect().width ?? 0;
    check(
      `layout.titleReadable.${id}`,
      width >= 150,
      `${width} of ${listWidth} px`,
    );
    await dev.viewGroups.restorePreviousLayout(libraryHost);
  }
  await delay(500);
}

/* ---------- 6d2b. in a new profile the title isn't squeezed by our columns --------- */
{
  const tree = win.ZoteroPane.itemsView;
  const before = JSON.parse(JSON.stringify(tree._getColumnPrefs()));
  const width = () =>
    Math.round(
      win.document
        .querySelector("#zotero-items-tree .virtualized-table-header .title")
        .getBoundingClientRect().width,
    );
  try {
    // the columns a new profile has, none of them with a width of its own
    const first = [
      "reading",
      "status",
      "texttags",
      "pubtags",
      "citations",
      "rating",
    ]
      .map((key) => dev.registry.registeredDataKey(key))
      .concat("title", "firstCreator", "hasAttachment");
    tree._storeColumnPrefs(
      Object.fromEntries(
        tree.tree._columns
          .getAsArray()
          .map(({ dataKey, ordinal }) => [
            dataKey,
            { ordinal, hidden: !first.includes(dataKey) },
          ]),
      ),
    );
    await tree._resetColumns();
    await delay(300);
    const room = tree.domEl.clientWidth;
    check(
      "columns.titleKeepsItsShareInANewProfile",
      // 18% with the six columns in the narrowest window; squeezed it was under 7%
      width() >= Math.min(200, room * 0.15),
      `${width()} of ${room}px`,
    );
  } finally {
    tree._storeColumnPrefs(before);
    await tree._resetColumns();
    await delay(300);
  }
}

/* ---------- 6d3. a place with a layout of its own leaves the common columns alone --------- */
{
  const tree = win.ZoteroPane.itemsView;
  const set = () => tree.prefsId ?? tree.id;
  const before = { ...dev.zestConfig.get() };
  const given = JSON.parse(JSON.stringify(before.collectionLayouts));
  const place = dev.places.placeOf(tree.collectionTreeRows[0]);
  const common = JSON.stringify(tree._getColumnPrefs());
  const give = (all) =>
    dev.zestConfig.update((draft) => {
      draft.collectionLayouts = all;
    });
  try {
    give(place ? [{ place, layout: "zest-reading" }] : []);
    await delay(1200);
    check(
      "layout.placeHasItsOwnColumns",
      /^item-tree-main-zest-.+-default$/.test(set()) &&
        dev.viewGroups.currentView(libraryHost) === "zest-reading",
      `${place}: ${set()}`,
    );
  } finally {
    give(given);
    await delay(1200);
  }
  check(
    "layout.commonColumnsUntouched",
    set() === "item-tree-main-default" &&
      JSON.stringify(tree._getColumnPrefs()) === common,
    set(),
  );
}

/* ---------- 6e. the public API is safe for a template to interpolate ------- */
// Zotero.Zest.api is called from Better Notes templates and Actions & Tags
// scripts. A throw from any one field aborts the caller's whole template, and
// a Map or a class instance renders as "[object Object]" in a note — so the
// contract is: never throw, only interpolation-safe values.
{
  const api = Zotero.Zest?.api;
  check("api.published", !!api && typeof api.readingTime === "function");
  if (api) {
    const probeItem = await mk({
      title: "Zest api probe",
      extra:
        "rate: 4\nRead_Status: In Progress\nCitations: 42 (Crossref) [2026-08-20]",
    });
    trash.push(probeItem);
    await delay(500);
    check(
      "api.readsWhatTheColumnsShow",
      api.rating(probeItem) === 4 &&
        api.readStatus(probeItem) === "In Progress" &&
        api.citations(probeItem) === 42,
      `${api.rating(probeItem)} / ${api.readStatus(probeItem)} / ${api.citations(probeItem)}`,
    );
    // a template's `item` is often the PDF, not the parent
    check(
      "api.acceptsIdsAndChildren",
      api.rating(probeItem.id) === 4 &&
        api.readStatus(probeItem.id) === "In Progress",
    );
    const threw = [];
    for (const [name, fn] of Object.entries(api)) {
      if (typeof fn !== "function") continue;
      for (const junk of [null, undefined, 0, -1, 999999, "nope", {}, []]) {
        try {
          const v = fn(junk);
          if (v instanceof Map || v instanceof Set)
            threw.push(name + ": returned a " + v.constructor.name);
        } catch (e) {
          threw.push(name + "(" + JSON.stringify(junk) + "): " + e);
        }
      }
    }
    check("api.neverThrows", threw.length === 0, threw.slice(0, 3).join(" | "));
    // the marks have to differ in plain text even when the prefs collide,
    // because a note has no CSS to tell a filled star from an empty one
    setPref("rating.mark", "★");
    setPref("rating.option", "★");
    check(
      "api.ratingStarsReadableAsText",
      api.ratingStars(probeItem) === "★★★★☆",
      api.ratingStars(probeItem),
    );
  }
}

/* ---------- 7. accent is one knob, and legible in both themes ---------- */
const rootStyle = win.getComputedStyle(doc.documentElement);
check(
  "accent.tokenFromPref",
  rootStyle.getPropertyValue("--zest-accent-picked").trim().toLowerCase() ===
    String(Zotero.Prefs.get(prefKey("ui.accent"), true) || "").toLowerCase(),
  rootStyle.getPropertyValue("--zest-accent-picked").trim(),
);
const probeEl = doc.createElement("div");
doc.documentElement.appendChild(probeEl);
const resolve = (value) => {
  probeEl.style.backgroundColor = value;
  return win.getComputedStyle(probeEl).backgroundColor;
};
// Zotero decides light/dark from three prefs together; flipping only one of
// them does nothing, and the repaint lands a tick later than the write
const themePrefs = [
  "browser.theme.toolbar-theme",
  "browser.theme.content-theme",
  "ui.systemUsesDarkTheme",
];
const themeBefore = themePrefs.map((p) => {
  try {
    return Services.prefs.prefHasUserValue(p)
      ? Services.prefs.getIntPref(p)
      : null;
  } catch {
    return null;
  }
});
const setTheme = async (dark) => {
  Services.prefs.setIntPref("browser.theme.toolbar-theme", dark ? 0 : 1);
  Services.prefs.setIntPref("browser.theme.content-theme", dark ? 0 : 1);
  Services.prefs.setIntPref("ui.systemUsesDarkTheme", dark ? 1 : 0);
  const want = dark;
  for (let i = 0; i < 20; i++) {
    await delay(250);
    const fill = win
      .getComputedStyle(doc.documentElement)
      .getPropertyValue("--fill-primary");
    // dark theme = light text
    if (/rgba?\(\s*255/.test(fill) === want) return;
  }
};
await setTheme(false);
const light = resolve("var(--zest-accent-strong)");
const lightAccent = resolve("var(--zest-accent)");
const pickedAccent = resolve("var(--zest-accent-picked)");
await setTheme(true);
const dark = resolve("var(--zest-accent-strong)");
const darkAccent = resolve("var(--zest-accent)");
themePrefs.forEach((p, i) => {
  try {
    if (themeBefore[i] === null) Services.prefs.clearUserPref(p);
    else Services.prefs.setIntPref(p, themeBefore[i]);
  } catch {
    // restoring a pref must not fail the probe
  }
});
await delay(1200);
probeEl.remove();
check("accent.strongFollowsTheme", light !== dark, `${light} | ${dark}`);
// as picked in the light, lighter in the dark: it has to stand out from both
const channels = (color) =>
  color
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map((n) => Math.round(color.startsWith("color(") ? n * 255 : Number(n)));
const [picked, inTheLight, inTheDark] = [
  pickedAccent,
  lightAccent,
  darkAccent,
].map(channels);
check(
  "accent.drawnForTheTheme",
  picked.every((n, i) => n === inTheLight[i] && n < inTheDark[i]),
  `${pickedAccent} | ${lightAccent} | ${darkAccent}`,
);

/* ---------- 8. rating prefs reach both surfaces ---------- */
setPref("rating.mark", "♥");
setPref("rating.color", "#E0245E");
await delay(400);
const rated = await mk({ title: "phase-e rating", extra: "Rating: 3" });
trash.push(rated);
await win.ZoteroPane.selectItem(rated.id);
await delay(1600);
const panelStar = doc.querySelector(".zest-info-star.on");
check(
  "rating.panelUsesPrefs",
  !!panelStar && panelStar.textContent === "♥",
  panelStar ? panelStar.textContent : "no star",
);
check(
  "rating.strictValueNotNumericPrefix",
  ["3.5", "3 notes", "0", "6"].every(
    (value) =>
      dev.rating.getRating({ getField: () => `Rating: ${value}` }) === 0,
  ),
);
check(
  "rating.semanticStarTagsNeverImported",
  dev.starTags.parseStarRatingTag("⭐精读") === undefined &&
    dev.starTags.parseStarRatingTag("⭐⭐⭐") === 3,
);
const ratedBefore = rated.getField("extra");
const ratingPreview = dev.ratingImport.collectRatingImportPreview([rated]);
check(
  "rating.previewPreservesExistingExtra",
  ratingPreview.eligible === 0 &&
    ratingPreview.rows[0].status === "existing" &&
    rated.getField("extra") === ratedBefore,
);

/* ---------- 9. an empty readerCustomThemes is always cleaned up ---------- */
/* The sync API answers `readerCustomThemes: []` with a 400, and one rejected
   setting fails the whole POST /settings, so the library silently stops
   syncing. Zest's reader presets are gone, but the value older builds left
   behind is still cleared at startup. */
{
  const LIB = Zotero.Libraries.userLibraryID;
  const SS = Zotero.SyncedSettings;
  const backup = SS.get(LIB, "readerCustomThemes");
  const mine = {
    id: "custom-mine",
    label: "Mine",
    background: "#fff",
    foreground: "#000",
  };
  try {
    await SS.set(LIB, "readerCustomThemes", []);
    const repaired = await dev.readerThemes.repairEmptyThemeSetting();
    check(
      "readerThemes.repairsEmptyArray",
      repaired === true && SS.get(LIB, "readerCustomThemes") === null,
    );

    await SS.set(LIB, "readerCustomThemes", [mine]);
    const noop = await dev.readerThemes.repairEmptyThemeSetting();
    check(
      "readerThemes.repairLeavesRealThemesAlone",
      noop === false &&
        JSON.stringify(SS.get(LIB, "readerCustomThemes")) ===
          JSON.stringify([mine]),
    );

    await SS.clear(LIB, "readerCustomThemes");
    const absent = await dev.readerThemes.repairEmptyThemeSetting();
    check(
      "readerThemes.repairLeavesAbsentSettingAlone",
      absent === false && SS.get(LIB, "readerCustomThemes") === null,
    );
  } finally {
    if (backup === null) await SS.clear(LIB, "readerCustomThemes");
    else await SS.set(LIB, "readerCustomThemes", backup);
  }
}

/* ---------- journal catalogue identity and multi-ISSN parsing: pure only ---------- */
{
  const normalize = dev.rankNormalize;
  const jceh = "Journal of Clinical and Experimental Hematopathology";
  check(
    "rank.verifiedJCEHAliasesWorkWithoutISSN",
    [
      "Journal of clinical and experimental hematopathology : JCEH",
      "Journal of clinical and experimental hematopathology：JCEH.",
      "J Clin Exp Hematop",
      "J. Clin. Exp. Hematop.",
    ].every(
      (title) =>
        normalize.journalLookupName(title) === jceh &&
        normalize.normalizeJournal(title) === normalize.normalizeJournal(jceh),
    ),
  );
  check(
    "rank.JCEHAliasRetainsDistinctJournalsAndSubtitles",
    [
      "Journal of Hematopathology",
      `${jceh}: Experimental Studies`,
      "JCEH",
    ].every(
      (title) =>
        normalize.normalizeJournal(title) !==
          normalize.normalizeJournal(jceh) &&
        !normalize
          .journalCatalogIdentity(title)
          ?.issns.some((id) => ["1346-4280", "1880-9952"].includes(id)),
    ),
  );
  const canonical = "Cancer Immunology, Immunotherapy";
  const canonicalKey = normalize.normalizeJournal(canonical);
  check(
    "rank.verifiedCIIAliasHandlesCaseAndFullWidthPunctuation",
    [
      "Cancer Immunology, Immunotherapy : CII",
      "cancer immunology, immunotherapy : cii.",
      "Ｃａｎｃｅｒ Ｉｍｍｕｎｏｌｏｇｙ， Ｉｍｍｕｎｏｔｈｅｒａｐｙ： ＣＩＩ",
    ].every(
      (title) =>
        normalize.journalLookupName(title) === canonical &&
        normalize.normalizeJournal(title) === canonicalKey,
    ),
  );
  check(
    "rank.CIIAliasPreservesRealSubtitleAndHistoricalJournal",
    [
      "CA: A Cancer Journal for Clinicians",
      "Cancer immunology and immunotherapy",
    ].every(
      (title) =>
        normalize.normalizeJournal(title) !== canonicalKey &&
        !normalize
          .journalCatalogIdentity(title)
          ?.issns.some((id) => ["0340-7004", "1432-0851"].includes(id)),
    ) &&
      normalize.normalizeJournal("CA: A Cancer Journal for Clinicians") !==
        normalize.normalizeJournal("CA"),
  );
  const bothISSNsAndOnlyRankField = (parsed) => {
    const row = parsed.rows[0];
    return (
      parsed.rows.length === 1 &&
      row.name === canonical &&
      normalize.allISSNs(row.issn).sort().join(",") === "0340-7004,1432-0851" &&
      parsed.fields.length === 1 &&
      parsed.fields[0] === "xr" &&
      Object.keys(row.fields).length === 1 &&
      row.fields.xr === "医学2区"
    );
  };
  check(
    "rank.jsonDatasetKeepsPrintAndElectronicISSNsOutOfRankFields",
    bothISSNsAndOnlyRankField(
      dev.dataset.parseDataset(
        JSON.stringify([
          {
            name: canonical,
            pISSN: "0340-7004",
            eISSN: "1432-0851",
            xr: "医学2区",
          },
        ]),
        "json",
      ),
    ),
  );
  check(
    "rank.csvDatasetKeepsPrintAndElectronicISSNsOutOfRankFields",
    bothISSNsAndOnlyRankField(
      dev.dataset.parseDataset(
        `name,pISSN,eISSN,xr\n"${canonical}",0340-7004,1432-0851,医学2区`,
        "csv",
      ),
    ),
  );
}

/* ---------- JCR provenance stays coupled to the chosen standard JIF ---------- */
{
  const row = dev.dataset.parseDataset(
    JSON.stringify([
      {
        name: "Synthetic JCR provenance probe",
        sciif: "8.1",
        jcr: {
          year: 2024,
          impactFactor: 8.1,
          categories: [{ name: "Example category", percentile: 91.2 }],
        },
      },
    ]),
    "json",
  ).rows[0];
  const record = {
    key: "probe",
    name: row.name,
    updated: Date.now(),
    values: [{ field: "sciif", value: "8.1", source: "dataset" }],
    jcr: row.jcr,
  };
  check(
    "rank.jcrKeepsExplicitYearAndPercentile",
    dev.impactFactor.resolveImpactFactor(record, "sciif")?.jcr?.year === 2024,
  );
  check(
    "rank.jcrNeverCrossesSourceBoundary",
    !dev.impactFactor.resolveImpactFactor(
      {
        ...record,
        values: [{ field: "sciif", value: "8.1", source: "easyscholar" }],
      },
      "sciif",
    )?.jcr,
  );
  check(
    "rank.jcrNeverInventedFromQuartile",
    !dev.impactFactor.resolveImpactFactor(
      {
        ...record,
        jcr: undefined,
        values: [
          ...record.values,
          { field: "sci", value: "Q1", source: "dataset" },
        ],
      },
      "sciif",
    )?.jcr,
  );
  const panel = dev.journalMetrics.renderJournalMetrics(doc, record, "sciif");
  check(
    "info.jcrDefaultsCollapsedWithoutRepeatedMetrics",
    panel?.localName === "details" &&
      !panel.open &&
      !/IF|Q[1-4]|8\.1/.test(panel.textContent),
  );
  check(
    "info.jcrSummaryRetainsYearAndScope",
    panel?.querySelector("summary")?.textContent.includes("2024") &&
      panel.querySelectorAll(".zest-info-jcr-category").length === 1,
  );
  check(
    "info.jcrUsesTwoAccessibleMetricColumns",
    panel?.querySelectorAll("dt").length === 2 &&
      panel.querySelectorAll("dd").length === 2 &&
      !panel.querySelector("[title],[tooltip],[tooltiptext]"),
  );
  check(
    "rank.scalarJcrFieldRemainsCompatible",
    dev.dataset.parseDataset("name,jcr,sciif\nExample,Q1,8.1", "csv").rows[0]
      ?.fields.jcr === "Q1",
  );
}

/* ---------- 10. easyScholar rank labels follow the Zotero locale ---------- */
{
  const shortJournal = "European Journal of Cardio-Thoracic Surgery";
  const longJournal =
    `${shortJournal}: Official Journal of the European Association ` +
    "for Cardio-Thoracic Surgery";
  const sameLookup = (left, right) =>
    dev.rankNormalize.normalizeJournal(left) ===
    dev.rankNormalize.normalizeJournal(right);
  check(
    "rank.lookupStripsOfficialJournalDescriptor",
    sameLookup(longJournal, shortJournal) &&
      sameLookup(
        `${shortJournal}： THE OFFICIAL PUBLICATION OF Example Society`,
        shortJournal,
      ) &&
      dev.rankNormalize.journalLookupName(
        "Journal X: Series A: An Official Organ of Example Society",
      ) === "Journal X: Series A" &&
      dev.rankNormalize.journalLookupName(
        "Medicine (Baltimore): Official Journal of Example Society",
      ) === "Medicine (Baltimore)",
  );
  const realColonTitles = [
    "CA: A Cancer Journal for Clinicians",
    "Circulation: Cardiovascular Imaging",
    "Journal of Physics A: Mathematical and Theoretical",
    "Chemistry: A European Journal",
    "Title: Official Journal",
    "Title: Official Journal of",
  ];
  check(
    "rank.lookupPreservesRealColonTitles",
    realColonTitles.every(
      (title) =>
        (dev.rankNormalize.journalLookupName(title) === title ||
          !!dev.rankNormalize.journalCatalogIdentity(title)) &&
        !sameLookup(title, title.split(":")[0]),
    ),
  );
  const longJournalItem = await mk({
    title: "phase-e long journal title",
    publicationTitle: longJournal,
  });
  const shortJournalItem = await mk({
    title: "phase-e short journal title",
    publicationTitle: shortJournal,
  });
  trash.push(longJournalItem, shortJournalItem);
  const longIdentity = dev.rank.journalKeyOf(longJournalItem);
  const shortIdentity = dev.rank.journalKeyOf(shortJournalItem);
  check(
    "rank.officialJournalDescriptorSharesCacheIdentity",
    longIdentity.name === longJournal &&
      sameLookup(longIdentity.queryName, shortJournal) &&
      longIdentity.key === shortIdentity.key &&
      longIdentity.key ===
        `name:${dev.rankNormalize.normalizeJournal(shortJournal)}`,
    JSON.stringify(longIdentity),
  );
  const conflictingJournal = new Zotero.Item("journalArticle");
  conflictingJournal.setField(
    "publicationTitle",
    "The New England journal of medicine",
  );
  conflictingJournal.setField("ISSN", "15560864");
  check(
    "rank.knownTitleCannotInheritAnotherJournalsISSN",
    dev.rank.journalKeyOf(conflictingJournal).key === "" &&
      !dev.rank.getJournalRecord(conflictingJournal),
  );
  const unverifiedJournal = new Zotero.Item("journalArticle");
  unverifiedJournal.setField(
    "publicationTitle",
    "Journal of Clinical and Experimental Hematopathology: Official Journal of an Unverified Historical Society",
  );
  check(
    "rank.unverifiedDescriptorDoesNotProveCurrentIdentity",
    dev.rank.journalKeyOf(unverifiedJournal).key === "" &&
      !dev.rank.getJournalRecord(unverifiedJournal),
  );

  const baltimore = await mk({
    title: "phase-e journal identity Baltimore",
    publicationTitle: "Medicine (Baltimore)",
    ISSN: "0025-7974",
  });
  const abingdon = await mk({
    title: "phase-e journal identity Abingdon",
    publicationTitle: "Medicine (Abingdon)",
    ISSN: "1357-3039",
  });
  trash.push(baltimore, abingdon);
  check(
    "rank.distinctISSNsNeverShareIdentity",
    dev.rank.journalKeyOf(baltimore).key === "issn:0025-7974" &&
      dev.rank.journalKeyOf(abingdon).key === "issn:1357-3039" &&
      dev.rankNormalize.normalizeJournal("Medicine (Baltimore)") !==
        dev.rankNormalize.normalizeJournal("Medicine (Abingdon)"),
  );

  const medicine = {
    field: "sciUp",
    value: "医学1区",
    source: "easyscholar",
  };
  const multidisciplinary = {
    field: "sciUp",
    value: "综合性期刊1区",
    source: "easyscholar",
  };
  const medDisplay = dev.rankDisplay.rankValueDisplay(medicine);
  const multiDisplay = dev.rankDisplay.rankValueDisplay(multidisciplinary);
  const chineseUI = /^zh(?:-|$)/i.test(String(Zotero.locale || ""));
  check(
    "rank.displayFollowsLocale",
    chineseUI
      ? medDisplay.text === "中科院 医学1区" &&
          multiDisplay.text === "中科院 综合性期刊1区"
      : medDisplay.text === "CAS Z1 · Med." &&
          multiDisplay.text === "CAS Z1 · Multidisc." &&
          medDisplay.description ===
            "CAS Journal Ranking (historical) — Medicine, Zone 1" &&
          multiDisplay.description ===
            "CAS Journal Ranking (historical) — Multidisciplinary, Zone 1",
    `${Zotero.locale}: ${medDisplay.text} / ${multiDisplay.text}`,
  );
  const unknown = dev.rankDisplay.rankValueDisplay({
    field: "custom",
    value: "用户自定义分级",
    source: "easyscholar",
  });
  const collidingCustom = dev.rankDisplay.rankValueDisplay({
    field: "myCustom",
    value: "医学1区",
    source: "easyscholar",
  });
  const dataset = dev.rankDisplay.rankValueDisplay({
    field: "sciUp",
    value: "医学1区",
    source: "dataset",
  });
  setPref("rank.map", "sciUp=CAS");
  const mapped = dev.rank.displayValuesForUI(
    {
      key: "rank-display-fixture",
      name: "Rank display fixture",
      values: [medicine],
      updated: Date.now(),
    },
    ["sciUp"],
  )[0];
  const mappedDisplay = dev.rankDisplay.rankValueDisplay(
    mapped,
    mapped.sourceField,
  );
  check(
    "rank.displayPreservesUnknownAndHandlesMigratedCache",
    unknown.text === "用户自定义分级" &&
      collidingCustom.text === "医学1区" &&
      dataset.text === (chineseUI ? "中科院 医学1区" : "CAS Z1 · Med."),
  );
  check(
    "rank.displayKeepsFieldMapAndLocalization",
    mapped.field === "CAS" &&
      mappedDisplay.text === (chineseUI ? "中科院 医学1区" : "CAS Z1 · Med."),
  );
  check(
    "rank.displayDoesNotMutateSourceValue",
    medicine.value === "医学1区" && multidisciplinary.value === "综合性期刊1区",
  );
  const defaultFields = dev.rankDisplay.rankFieldsForDisplay([
    "xr",
    "sci",
    "sciif",
  ]);
  const customFields = dev.rankDisplay.rankFieldsForDisplay([
    "sciUp",
    "sci",
    "sciif",
  ]);
  const expectedDefaultFields = chineseUI ? "xr,sci,sciif" : "sci,xr,sciif";
  check(
    "rank.displayOrderFollowsLocale",
    defaultFields.join(",") === expectedDefaultFields &&
      customFields.join(",") === "sciUp,sci,sciif",
    `${Zotero.locale}: ${defaultFields.join(" ")} | ${customFields.join(" ")}`,
  );
}

/* ---------- default ranking and writing key remain read-only ---------- */
{
  const xr = { field: "xr", value: "医学2区", source: "easyscholar" };
  const cas = { field: "sciUp", value: "医学1区", source: "easyscholar" };
  const record = {
    key: "zest-default-rank-probe",
    name: "Probe",
    values: [xr, cas],
    updated: Date.now(),
  };
  const original = JSON.stringify(record);
  const fields = ["xr", "sci", "sciif"];
  check(
    "rank.defaultPrefersXR",
    dev.rankDisplay.rankFieldsForDisplay(fields, record).includes("xr") &&
      !dev.rankDisplay.rankFieldsForDisplay(fields, record).includes("sciUp"),
  );
  check(
    "rank.defaultNeverShowsCAS",
    !dev.rankDisplay
      .rankFieldsForDisplay(fields, { ...record, values: [cas] })
      .includes("sciUp"),
  );
  check(
    "rank.customBothSchemesSurvive",
    dev.rankDisplay
      .rankFieldsForDisplay(["xr", "sciUp", "sciif"], record)
      .join(",") === "xr,sciUp,sciif",
  );
  check(
    "rank.defaultSelectionNeverMutatesRecord",
    JSON.stringify(record) === original,
  );
  check(
    "rank.invalidXRIsNotShown",
    dev.rankDisplay
      .rankFieldsForDisplay(fields, {
        ...record,
        values: [{ ...xr, value: "医学99区" }, cas],
      })
      .every((field) => !["xr", "sciUp"].includes(field)),
  );
  const item = await mk({
    title: "phase-e citation key",
    citationKey: "Wang2025NSCLC",
    extra: "Custom_Field: untouched",
  });
  trash.push(item);
  const before = item.getField("extra");
  check(
    "info.citationKeyUsesNativeField",
    dev.citationKey.citationKeyOf(item) === "Wang2025NSCLC",
  );
  check(
    "info.citationKeyReadPreservesExtra",
    item.getField("extra") === before,
  );
  const noKey = await mk({ title: "phase-e missing citation key" });
  trash.push(noKey);
  check(
    "info.citationKeyNeverUsesInternalKey",
    !!noKey.key && !dev.citationKey.citationKeyOf(noKey),
  );
}

/* ---------- visible panel: offline by default and reversible ---------- */
/** The section that is on screen and has this part in it. */
const sectionWith = (part) =>
  [...doc.querySelectorAll(".zest-info")].find(
    (body) => visible(body) && body.querySelector(part),
  );
// Assessment has the title; question, finding and notes are in Reading.
const assessment = () => sectionWith(".zest-info-title");
const reading = () => sectionWith(".zest-info-kept");
// Rendering the default panel must remain offline; the manual control is the
// explicit network action. Stub the transport so this probe never sends a DOI.
{
  setPref("info.enable", true);
  setPref("info.affiliations.autoFetch", false);
  setPref("rank.autoFetch", false);
  const item = await mk({
    title: "phase-e manual affiliations",
    DOI: "10.0000/zest-affiliation-probe",
  });
  trash.push(item);
  const keyBefore = {
    citationKey: item.getField("citationKey"),
    extra: item.getField("extra"),
    key: item.key,
  };
  const request = dev.httpMod.http.requestResult;
  let requests = 0;
  dev.httpMod.http.requestResult = async () => {
    requests++;
    return {
      kind: "ok",
      status: 200,
      value: {
        authorships: [
          {
            author: {
              id: "https://openalex.org/A0000000001",
              display_name: "Zest Probe",
            },
            institutions: [{ display_name: "Zest Probe Institute" }],
          },
        ],
      },
    };
  };
  try {
    await dev.reveal.clearZestFilters(libraryHost);
    await win.ZoteroPane.selectItem(item.id);
    await delay(900);
    setPref("info.enable", false);
    await delay(150);
    check("info.disabledSectionHidden", !assessment() && !!reading());
    setPref("info.enable", true);
    await delay(250);
    const button = assessment()?.querySelector(".zest-affiliations-fetch");
    check("info.sameItemCanReopen", visible(button));
    check("info.affiliationsDefaultOffline", requests === 0 && !!button);
    // no key, no row, and none is made up from Zotero's own item key
    const keyRow = () => assessment()?.querySelector(".zest-info-citation-key");
    check(
      "info.noCitationKeyNoRow",
      !keyRow() &&
        !dev.citationKey.citationKeyOf(item) &&
        item.getField("citationKey") === keyBefore.citationKey &&
        item.getField("extra") === keyBefore.extra &&
        item.key === keyBefore.key,
    );
    const rounded = [
      ...doc.querySelectorAll(".zest-info .zest-btn, .zest-info-input"),
    ].filter(visible);
    const radius = parseFloat(
      win
        .getComputedStyle(doc.documentElement)
        .getPropertyValue("--zest-control-radius"),
    );
    const corners = [
      "borderTopLeftRadius",
      "borderTopRightRadius",
      "borderBottomRightRadius",
      "borderBottomLeftRadius",
    ];
    check(
      "ui.mainButtonsShareRoundedCorners",
      radius > 0 &&
        rounded.length > 1 &&
        rounded.every((element) => {
          const style = win.getComputedStyle(element);
          return corners.every((corner) =>
            style[corner]
              .split(/\s+/)
              .every((value) => parseFloat(value) === radius),
          );
        }),
      `radius=${radius}; controls=${rounded.length}`,
    );
    const ours = doc.getElementById("zest-tb-menu");
    const native = ours?.parentElement?.querySelector(
      "toolbarbutton.zotero-tb-button:not(#zest-tb-menu)",
    );
    check(
      "ui.toolbarButtonMatchesNativeCorners",
      !!native &&
        corners.every(
          (corner) =>
            win.getComputedStyle(ours)[corner] ===
            win.getComputedStyle(native)[corner],
        ),
      ours && win.getComputedStyle(ours).borderTopLeftRadius,
    );
    // what stands where a value would be is a link: words, no box
    const linkStyle = button && win.getComputedStyle(button);
    check(
      "info.linksArePlainText",
      linkStyle?.borderTopWidth === "0px" &&
        linkStyle.paddingLeft === "0px" &&
        linkStyle.backgroundColor === "rgba(0, 0, 0, 0)" &&
        linkStyle.color !== win.getComputedStyle(assessment()).color,
    );
    const input = reading()?.querySelector(".zest-info-input");
    check(
      "info.fieldsStayInTheValueColumn",
      !!input &&
        win.getComputedStyle(input).margin === "0px" &&
        input.getBoundingClientRect().right <=
          reading().getBoundingClientRect().right + 1,
    );
    button?.click();
    await delay(600);
    check(
      "info.affiliationsManualFetch",
      requests === 1 &&
        !!assessment()?.textContent.includes("Zest Probe Institute"),
    );
    // Exercise Zotero's real item modify notification. Calling our refresh
    // helper here would mask a missing notifier subscription in the plugin.
    item.setField("citationKey", "ZestNotifierProbe");
    await item.saveTx();
    await delay(300);
    check(
      "info.savedCitationKeyRefreshesWithoutReselection",
      keyRow()?.querySelector(".zest-info-citation-key-value")?.textContent ===
        "ZestNotifierProbe" &&
        keyRow().querySelector("button")?.disabled === false,
    );
    item.setField("citationKey", "");
    await item.saveTx();
    await delay(300);
    check(
      "info.clearedCitationKeyRefreshesWithoutReselection",
      !keyRow() && item.getField("extra") === keyBefore.extra,
    );
  } finally {
    dev.httpMod.http.requestResult = request;
    dev.cache.remove("oaAuthors", `${item.libraryID}/${item.key}`);
    dev.cache.remove("oaAuthorsMiss", `${item.libraryID}/${item.key}`);
  }
}

/* ---------- abstract preview: complete, readable and field-preserving ---------- */
{
  const isolated = /\/\.scaffold\/dev-data\/?$/.test(
    String(Zotero.DataDirectory.dir),
  );
  check("abstract.isolatedProfile", isolated);
  if (isolated) {
    setPref("info.enable", true);
    setPref("info.abstract", true);
    setPref("info.affiliations.autoFetch", false);
    setPref("rank.autoFetch", false);
    setPref("authors.order", "given-family");
    setPref("authors.given", "full");
    setPref("authors.markLast", true);
    const creators = [
      ["Ada", "Lovelace"],
      ["Alan", "Turing"],
      ["Grace", "Hopper"],
      ["Katherine", "Johnson"],
      ["Chien-Shiung", "Wu"],
      ["Dorothy", "Hodgkin"],
      ["Mary", "Jackson"],
    ].map(([firstName, lastName]) => ({
      firstName,
      lastName,
      creatorType: "author",
    }));
    const authorNames = creators.map(
      ({ firstName, lastName }) => `${firstName} ${lastName}`,
    );
    const institutions = [
      "Zest Probe Institute for Clinical Research and Long Institution Names",
      "Zest Probe University Medical Center",
      "Zest Probe Department of Translational Medicine",
      "Zest Probe International Research Collaboration",
    ];
    const institutionOrder = [0, 3, 1, 2].map((index) => institutions[index]);
    // New each time, as what was translated once is kept on disk.
    const doi = `10.0000/zest-abstract-probe-${Date.now()}`;
    const resultTail = "The complete final result remains visible.";
    const resultText =
      "The primary endpoint was evaluated in all randomized participants. ".repeat(
        8,
      ) + resultTail;
    const jats =
      '<jats:abstract xmlns:jats="http://jats.nlm.nih.gov">' +
      "<jats:sec><jats:title>Background</jats:title><jats:p>This isolated fixture tests a complete structured abstract.</jats:p></jats:sec>" +
      "<jats:sec><jats:title>Methods</jats:title><jats:p>A randomized study compared two assigned treatments.</jats:p></jats:sec>" +
      `<jats:sec><jats:title>Results</jats:title><jats:p>P&lt;0.001; HR 0.58 (95% CI 0.46–0.72); response &gt;90%; α=0.05. A&lt;B and C&gt;D; literal &lt;b&gt; and &amp;lt; remain. ${resultText}</jats:p></jats:sec>` +
      `<jats:sec><jats:title>Conclusions</jats:title><jats:p>The full conclusion of ${doi} is retained without modifying Zotero fields.</jats:p></jats:sec>` +
      "</jats:abstract>";
    const originalExtra =
      "Rating: 4\nRemark: A deliberately long reading note that should wrap in the sidebar rather than create horizontal scrolling.\nCustom_Field: untouched";
    const request = dev.httpMod.http.requestResult;
    const hadTranslationPlugin = Object.hasOwn(Zotero, "PDFTranslate");
    const translationPlugin = Zotero.PDFTranslate;
    const translationCalls = [];
    const clickTranslation = [
      "**目的**",
      "这是一条用于界面验证的中文译文，**不覆盖**文献的原始字段。",
      "",
      "__方法__",
      "- __完整段落__：点击按钮后才展示这段译文。",
      "- 保留 P<0.001、字面 <b> 和 &lt;；95% CI 0.46–0.72。",
      "",
      "## 结果",
      "4. A<B and C>D。",
      "7. 未配对 **标记和单个 *。",
      "",
      "HR 0.58**; OR 0.65**。",
      "`P<0.001. Methods: **原文**`",
      "<script>alert(1)</script> <img src=x onerror=alert(1)>",
      "[来源](javascript:alert(1)) ![图](https://example.test/tracker.png)",
    ].join("\n");
    let item;
    let cacheKey;
    const sized = [];
    const calls = [];
    let unexpectedRequests = 0;
    // Only these fixture URLs receive data. Every other request is cancelled,
    // never delegated to the real transport, even if another feature wakes up.
    dev.httpMod.http.requestResult = async (method, url, options = {}) => {
      if (options.shouldContinue?.() === false)
        return { kind: "cancelled", status: 0, value: null };
      const parsed = new win.URL(url);
      if (
        method === "GET" &&
        parsed.origin === "https://www.ebi.ac.uk" &&
        parsed.pathname === "/europepmc/webservices/rest/search" &&
        parsed.searchParams.get("query") === `DOI:"${doi}"`
      ) {
        calls.push("Europe PMC");
        return {
          kind: "ok",
          status: 200,
          value: { hitCount: 0, resultList: { result: [] } },
        };
      }
      if (
        method === "GET" &&
        url === `https://api.crossref.org/works/${encodeURIComponent(doi)}`
      ) {
        calls.push("Crossref");
        return {
          kind: "ok",
          status: 200,
          value: { message: { DOI: doi, abstract: jats } },
        };
      }
      unexpectedRequests++;
      return { kind: "cancelled", status: 0, value: null };
    };
    try {
      // Scope this no-network API substitute to the fixture and restore the
      // exact plugin handle afterward. The real adapter still runs normally.
      Zotero.PDFTranslate = {
        api: {
          async translate(raw, options) {
            translationCalls.push({ raw, options });
            return {
              status: "success",
              result: clickTranslation,
              service: "probe",
            };
          },
        },
      };
      item = await mk(
        {
          title: "phase-e structured abstract readability and retrieval",
          publicationTitle:
            "European Journal of Cardio-Thoracic Surgery: A Long Publication Name for Layout Testing",
          DOI: doi,
          extra: originalExtra,
        },
        creators,
      );
      cacheKey = dev.abstractSource.abstractIdentity(item)?.key;
      // Seed only this newly created fixture's compact OpenAlex cache. The
      // existing finally removes this exact key; no live metadata is fetched.
      dev.cache.set(
        "oaAuthors",
        `${item.libraryID}/${item.key}`,
        institutions.map((a, index) => ({
          i: `A970000000${index + 1}`,
          n: authorNames[index],
          a,
          v: 2,
          p: index === 0 ? "first" : "middle",
          c: index === 3,
          d: doi.toLowerCase(),
          af: [{ i: `I970000000${index + 1}`, n: a }],
        })),
      );
      await dev.reveal.clearZestFilters(libraryHost);
      await win.ZoteroPane.selectItem(item.id);
      await delay(900);
      let body = assessment();
      const button = body?.querySelector(".zest-abstract-fetch");
      check(
        "abstract.emptyStateIsOffline",
        !body?.querySelector(".zest-info-abstract-text") &&
          !body?.querySelector(".zest-abstract-translate") &&
          visible(button) &&
          !button.disabled &&
          calls.length === 0 &&
          translationCalls.length === 0 &&
          unexpectedRequests === 0,
      );
      button?.click();
      for (
        let attempt = 0;
        attempt < 20 && !dev.abstractSource.cachedAbstract(item);
        attempt++
      ) {
        await delay(100);
      }
      await delay(100);
      body = assessment();
      const abstract = body?.querySelector(".zest-info-abstract");
      const text = abstract?.querySelector(".zest-info-abstract-text");
      const source = abstract?.querySelector(".zest-info-abstract-source");
      const headings = [
        ...(text?.querySelectorAll(".zest-info-abstract-heading") || []),
      ].map((heading) => heading.textContent);
      check(
        "abstract.identifierFallbackAndSource",
        calls.join(",") === "Europe PMC,Crossref" &&
          source?.textContent.includes("Crossref") &&
          dev.abstractSource.cachedAbstract(item)?.source === "Crossref",
      );
      check(
        "abstract.structuredParagraphsAreComplete",
        headings.join(",") === "Background,Methods,Results,Conclusions" &&
          text?.querySelectorAll("p").length === 4 &&
          text.textContent.includes(resultTail) &&
          text.textContent.includes("full conclusion"),
      );
      check(
        "abstract.scientificSymbolsSurvive",
        text?.textContent.includes("P<0.001") &&
          text.textContent.includes("95% CI 0.46–0.72") &&
          text.textContent.includes("response >90%") &&
          text.textContent.includes("α=0.05") &&
          text.textContent.includes(
            "A<B and C>D; literal <b> and &lt; remain.",
          ) &&
          !text.querySelector("script, img, b, jats\\:abstract"),
      );
      check(
        "abstract.fetchNeverOverwritesFields",
        !item.getField("abstractNote") &&
          item.getField("extra") === originalExtra,
      );
      const authorEntries = [
        ...(body?.querySelectorAll(".zest-info-author-entry") || []),
      ];
      const authorsToggle = () =>
        body?.querySelector(".zest-info-authors > .zest-info-metadata-toggle");
      const authorToggle = authorsToggle();
      check(
        "info.authorsNativeWholeEntryDisclosure",
        authorEntries.length === 7 &&
          authorEntries.every((entry, index) => {
            const author = entry.querySelector(".zest-info-author");
            return (
              author?.localName === "button" &&
              author.type === "button" &&
              author.textContent === authorNames[index] &&
              entry.hidden === ![0, 3].includes(index) &&
              !!entry.getClientRects().length === [0, 3].includes(index)
            );
          }) &&
          authorToggle?.getAttribute("aria-expanded") === "false" &&
          authorEntries[3].querySelector(".zest-info-author-separator")
            ?.hidden === true,
      );
      check(
        "info.keyAuthorsUseExplicitRoles",
        !!authorEntries[0]?.querySelector(".zest-info-author-role")
          ?.textContent &&
          authorEntries[3]
            ?.querySelector(".zest-info-author-role")
            ?.getAttribute("title") === "OpenAlex" &&
          !authorEntries[6]?.querySelector(".zest-info-author-role") &&
          authorEntries[6]?.hidden === true,
      );
      authorToggle?.click();
      const expandedAuthors = authorEntries.every(
        (entry) => !entry.hidden && entry.getClientRects().length,
      );
      dev.paneState.refreshInfoSections(item.id);
      await delay(100);
      body = assessment();
      check(
        "info.authorsSameItemRefreshKeepsExpanded",
        expandedAuthors &&
          authorsToggle()?.getAttribute("aria-expanded") === "true" &&
          body.querySelectorAll(".zest-info-author-entry:not([hidden])")
            .length === 7,
      );
      const institutionList = body?.querySelector(".zest-info-institutions");
      const institutionEntries = [...(institutionList?.children || [])];
      const institutionToggle = body?.querySelector(
        ".zest-info-affiliations-block > .zest-info-metadata-toggle",
      );
      check(
        "info.affiliationsWholeEntryDisclosure",
        institutionList?.localName === "ul" &&
          institutionEntries.length === 4 &&
          institutionEntries.every(
            (entry, index) =>
              entry.localName === "li" &&
              entry.querySelector(".zest-info-institution-name")
                ?.textContent === institutionOrder[index] &&
              entry.hidden === index >= 2 &&
              !!entry.getClientRects().length === index < 2,
          ) &&
          institutionToggle?.getAttribute("aria-expanded") === "false",
      );
      check(
        "info.institutionOwnershipLabels",
        !!institutionEntries[0]?.querySelector('[data-role="first"]') &&
          !!institutionEntries[1]?.querySelector(
            '[data-role="corresponding"]',
          ) &&
          !institutionEntries[2]?.querySelector(
            ".zest-info-institution-role",
          ) &&
          institutionEntries[0]?.title.includes(authorNames[0]) &&
          institutionEntries[1]?.title.includes(authorNames[3]),
      );
      institutionToggle?.click();
      const expandedInstitutions = institutionEntries.every(
        (entry) => !entry.hidden && entry.getClientRects().length,
      );
      dev.paneState.refreshInfoSections(item.id);
      await delay(100);
      body = assessment();
      check(
        "info.affiliationsSameItemRefreshKeepsExpanded",
        expandedInstitutions &&
          body
            ?.querySelector(
              ".zest-info-affiliations-block > .zest-info-metadata-toggle",
            )
            ?.getAttribute("aria-expanded") === "true" &&
          body.querySelectorAll(".zest-info-institutions > li:not([hidden])")
            .length === 4,
      );
      // where it was published, who wrote it, how to cite it, what it says
      const places = [
        "zest-info-title",
        "zest-info-venue",
        "zest-info-authors-block",
        "zest-info-affiliations-block",
        "zest-info-abstract",
        "zest-info-links",
      ].map((name) =>
        [...(body?.children ?? [])].findIndex((node) =>
          node.classList.contains(name),
        ),
      );
      check(
        "info.partsStandInTheOrderTheyAreRead",
        places.every(
          (place, i) => place >= 0 && place > (places[i - 1] ?? -1),
        ) &&
          !!body.querySelector(".zest-info-venue > .zest-info-venue-name")
            ?.textContent,
        places.join(),
      );
      const translated =
        "背景：已有译文首段\n\nMethods: 已有译文方法段\nResults: 已有译文结果段\nConclusions: 已有译文结论段";
      const translatedExtra = `abstractTranslation: ${translated}\nPMID: 123456\nCustom_Field: retained`;
      // This probe writes only its own fixture; the assertions above cover the
      // production fetch action. Keep the DOI identity unchanged for the cache.
      item.setField("abstractNote", "An existing short local abstract.");
      item.setField(
        "extra",
        translatedExtra.replace(
          "PMID: 123456",
          "Rating: 4\nRemark: A deliberately long reading note that should wrap in a narrow sidebar without creating horizontal scrolling.",
        ),
      );
      await item.saveTx();
      dev.paneState.refreshInfoSections(item.id);
      await delay(200);
      body = assessment();
      check(
        "abstract.structuredTranslationStopsAtRealFields",
        dev.extra.getExtraBlockText(translatedExtra, ["abstractTranslation"])
          ?.value === translated &&
          !body?.textContent.includes("已有译文") &&
          body?.querySelectorAll(".zest-info-abstract-text").length === 1 &&
          body
            .querySelector(".zest-info-abstract-text")
            ?.textContent.includes(resultTail) &&
          item.getField("abstractNote") === "An existing short local abstract.",
      );
      const originalAbstract = item.getField("abstractNote");
      const extraBeforeTranslation = item.getField("extra");
      const translationButton = body?.querySelector(".zest-abstract-translate");
      check(
        "abstract.translationIsClickOnly",
        translationCalls.length === 0 &&
          translationButton?.localName === "button" &&
          translationButton.getAttribute("aria-pressed") === "false" &&
          body
            ?.querySelector(".zest-info-abstract-text")
            ?.getAttribute("data-language") === "original" &&
          !body.textContent.includes(clickTranslation),
      );
      translationButton?.click();
      for (let attempt = 0; attempt < 30; attempt++) {
        await delay(50);
        if (
          assessment()
            ?.querySelector(".zest-info-abstract-text")
            ?.getAttribute("data-language") === "translation"
        )
          break;
      }
      body = assessment();
      const translationText = body?.querySelector(".zest-info-abstract-text");
      const sent = translationCalls[0];
      check(
        "abstract.translationUsesCustomAPIWithoutItemWrites",
        translationCalls.length === 1 &&
          sent?.raw === dev.abstractSource.cachedAbstract(item)?.text &&
          sent?.options?.pluginID === "zest@zotero-zest.app" &&
          sent.options.langfrom === "en-US" &&
          sent.options.langto === "zh-CN" &&
          !Object.hasOwn(sent.options, "itemID") &&
          item.getField("abstractNote") === originalAbstract &&
          item.getField("extra") === extraBeforeTranslation,
      );
      check(
        "abstract.translationReplacesOneBodySafely",
        body?.querySelectorAll(".zest-info-abstract-text").length === 1 &&
          translationText?.getAttribute("data-language") === "translation" &&
          translationText.textContent.includes(
            "这是一条用于界面验证的中文译文",
          ) &&
          translationText.textContent.includes("P<0.001、字面 <b>") &&
          !translationText.querySelector("b, script, img, a, iframe") &&
          !translationText.textContent.includes(resultTail),
      );
      const translatedHeadings = [
        ...(translationText?.querySelectorAll(".zest-info-abstract-heading") ||
          []),
      ].map((node) => node.textContent);
      const translatedStrong = [
        ...(translationText?.querySelectorAll("strong") || []),
      ].map((node) => node.textContent);
      const translatedOrdered = translationText?.querySelector("ol");
      check(
        "abstract.translationMarkdownUsesStructuralDOM",
        JSON.stringify(translatedHeadings) ===
          JSON.stringify(["目的", "方法", "结果"]) &&
          translatedStrong.includes("不覆盖") &&
          translatedStrong.includes("完整段落") &&
          translationText?.querySelectorAll("ul > li").length === 2 &&
          translatedOrdered?.querySelectorAll(":scope > li").length === 2 &&
          translatedOrdered.getAttribute("start") === "4" &&
          translatedOrdered.children[1].getAttribute("value") === "7" &&
          !/\*\*目的\*\*|__方法__|## 结果|\*\*不覆盖\*\*|__完整段落__/.test(
            translationText.textContent,
          ),
      );
      check(
        "abstract.translationMarkdownPreservesInertLiteralContent",
        [
          "P<0.001",
          "95% CI 0.46–0.72",
          "A<B and C>D",
          "<b> 和 &lt;",
          "未配对 **标记和单个 *",
          "HR 0.58**; OR 0.65**",
          "P<0.001. Methods: **原文**",
          "<script>alert(1)</script>",
          "<img src=x onerror=alert(1)>",
          "[来源](javascript:alert(1))",
          "![图](https://example.test/tracker.png)",
        ].every((literal) => translationText?.textContent.includes(literal)) &&
          translationText.querySelector("code")?.textContent ===
            "P<0.001. Methods: **原文**" &&
          !translatedStrong.some((text) => /HR 0\.58|OR 0\.65/.test(text)) &&
          !translationText.querySelector("b, script, img, a, iframe") &&
          unexpectedRequests === 0,
      );
      body?.querySelector(".zest-abstract-translate")?.click();
      await delay(75);
      body = assessment();
      const restoredOriginal =
        body?.querySelectorAll(".zest-info-abstract-text").length === 1 &&
        body
          ?.querySelector(".zest-info-abstract-text")
          ?.getAttribute("data-language") === "original" &&
        body
          ?.querySelector(".zest-info-abstract-text")
          ?.textContent.includes(resultTail) &&
        !body
          ?.querySelector(".zest-info-abstract-text")
          ?.querySelector("ul, ol");
      body?.querySelector(".zest-abstract-translate")?.click();
      await delay(75);
      body = assessment();
      check(
        "abstract.translationToggleReusesSingleResult",
        restoredOriginal &&
          body?.querySelectorAll(".zest-info-abstract-text").length === 1 &&
          body
            ?.querySelector(".zest-info-abstract-text")
            ?.getAttribute("data-language") === "translation" &&
          translationCalls.length === 1 &&
          item.getField("abstractNote") === originalAbstract &&
          item.getField("extra") === extraBeforeTranslation &&
          unexpectedRequests === 0,
      );
      // Continue existing long-abstract layout/focus assertions on the original.
      body?.querySelector(".zest-abstract-translate")?.click();
      await delay(75);
      body = assessment();
      const details = body?.querySelector(".zest-info-abstract");
      if (details) details.open = false;
      await delay(75);
      dev.paneState.refreshInfoSections(item.id);
      await delay(100);
      body = assessment();
      check(
        "abstract.sameItemRefreshKeepsDisclosure",
        body?.querySelector(".zest-info-abstract")?.open === false,
      );
      const freshDetails = body?.querySelector(".zest-info-abstract");
      if (freshDetails) freshDetails.open = true;
      await delay(50);
      for (const node of [body, reading()]) {
        if (!node) continue;
        sized.push([node, node.getAttribute("style")]);
        node.style.setProperty("width", "320px", "important");
        node.style.setProperty("max-width", "320px", "important");
        node.style.setProperty("min-width", "0", "important");
        node.style.setProperty("box-sizing", "border-box", "important");
      }
      await delay(75);
      const input = reading()?.querySelector(".zest-info-remark");
      check(
        "abstract.narrowCardsAndRemarkDoNotOverflow",
        sized.length === 2 &&
          input?.localName === "textarea" &&
          sized.every(([node]) => {
            const bounds = node.getBoundingClientRect();
            const inner = [
              ...node.querySelectorAll(
                ".zest-info-row, .zest-info-value, .zest-info-input, .zest-info-abstract, .zest-info-links",
              ),
            ].filter(visible);
            return (
              Math.abs(bounds.width - 320) <= 1 &&
              node.scrollWidth <= node.clientWidth + 1 &&
              inner.length > 2 &&
              inner.every((child) => {
                const rect = child.getBoundingClientRect();
                return (
                  rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
                );
              })
            );
          }),
      );
      const metadataRows = [
        ...(body?.querySelectorAll(".zest-info-metadata") || []),
      ];
      check(
        "info.labelsAndValuesShareOneGrid",
        metadataRows.length === 2 &&
          metadataRows.every((row) => {
            const value = row
              .querySelector(":scope > .zest-info-value")
              ?.getBoundingClientRect();
            const key = row
              .querySelector(":scope > .zest-info-key")
              ?.getBoundingClientRect();
            const first = metadataRows[0]
              .querySelector(".zest-info-value")
              .getBoundingClientRect();
            return (
              !!key &&
              value?.left >= key.right &&
              Math.abs(value.left - first.left) <= 1 &&
              Math.abs(value.right - row.getBoundingClientRect().right) <= 1
            );
          }),
      );
      const stars = [...(reading()?.querySelectorAll(".zest-info-star") || [])];
      check(
        "info.accessibleRatingAndRemark",
        stars.length === 5 &&
          stars.every(
            (star, index) =>
              star.localName === "button" &&
              star.type === "button" &&
              !!star.getAttribute("aria-label")?.trim() &&
              star.getAttribute("aria-pressed") === String(index === 3),
          ) &&
          !!input?.getAttribute("aria-label")?.trim(),
      );
      check(
        "abstract.oneTextInTheChosenLanguage",
        body.querySelectorAll(".zest-info-abstract-text").length === 1 &&
          body
            .querySelector(".zest-info-abstract-text")
            ?.getAttribute("data-language") === "original" &&
          unexpectedRequests === 0,
      );
      const extraBeforeDraft = item.getField("extra");
      const draft =
        "Uncommitted fixture draft: selection and keyboard focus must survive a same-item refresh.";
      input?.focus({ preventScroll: true });
      if (input) {
        input.value = draft;
        input.dispatchEvent(new win.Event("input", { bubbles: true }));
        input.setSelectionRange(5, 27, "backward");
      }
      const hadFocusedDraft =
        doc.activeElement === input &&
        input?.selectionStart === 5 &&
        input.selectionEnd === 27 &&
        input.selectionDirection === "backward";
      dev.paneState.refreshInfoSections(item.id);
      await delay(100);
      body = assessment();
      const refreshedInput = reading()?.querySelector(".zest-info-remark");
      check(
        "info.remarkDraftSurvivesFocusedRefresh",
        hadFocusedDraft &&
          refreshedInput !== input &&
          refreshedInput?.value === draft &&
          doc.activeElement === refreshedInput &&
          refreshedInput.selectionStart === 5 &&
          refreshedInput.selectionEnd === 27 &&
          refreshedInput.selectionDirection === "backward" &&
          item.getField("extra") === extraBeforeDraft &&
          !item.getField("extra").includes(draft),
      );
      // Only replace this fixture's cache: simulate no explicit correspondence,
      // then explicit/shared institutions, without hitting a metadata service.
      const authorshipKey = `${item.libraryID}/${item.key}`;
      const shared = { i: "Ishared", n: "Zest Probe Shared Institute" };
      const ownershipRows = creators.map((creator, index) => ({
        i: `A970000000${index + 1}`,
        n: authorNames[index],
        v: 2,
        d: doi.toLowerCase(),
        c: false,
        af: [
          { i: `Iown${index}`, n: `Zest Probe Author Institute ${index + 1}` },
          ...([0, 6].includes(index) ? [shared] : []),
        ],
      }));
      dev.cache.set("oaAuthors", authorshipKey, ownershipRows);
      dev.paneState.refreshInfoSections(item.id);
      await delay(100);
      body = assessment();
      const collapseMetadata = () => {
        body
          .querySelectorAll('.zest-info-metadata-toggle[aria-expanded="true"]')
          .forEach((button) => button.click());
      };
      collapseMetadata();
      const fallbackAuthors = [
        ...body.querySelectorAll(".zest-info-author-entry:not([hidden])"),
      ];
      const sharedEntry = [
        ...body.querySelectorAll(".zest-info-institutions > li"),
      ].find(
        (entry) =>
          entry.querySelector(".zest-info-institution-name")?.textContent ===
          shared.n,
      );
      check(
        "info.firstLastFallbackVisible",
        fallbackAuthors.length === 2 &&
          fallbackAuthors[0].querySelector(".zest-info-author")?.textContent ===
            authorNames[0] &&
          fallbackAuthors[1].querySelector(".zest-info-author")?.textContent ===
            authorNames[6] &&
          !!fallbackAuthors[1].querySelector(".zest-info-author-role")?.title &&
          !!body.querySelector(
            '.zest-info-institutions > li:not([hidden]) [data-role="first"]',
          ) &&
          !!body.querySelector(
            '.zest-info-institutions > li:not([hidden]) [data-role="last"]',
          ) &&
          !body.querySelector('[data-role="corresponding"]'),
      );
      check(
        "info.sharedInstitutionKeepsBothRoles",
        !!sharedEntry?.querySelector('[data-role="first"]') &&
          !!sharedEntry?.querySelector('[data-role="last"]') &&
          sharedEntry.title.includes(authorNames[0]) &&
          sharedEntry.title.includes(authorNames[6]) &&
          [...body.querySelectorAll(".zest-info-institution-name")].filter(
            (entry) => entry.textContent === shared.n,
          ).length === 1,
      );
      ownershipRows[3].c = true;
      ownershipRows[3].af.push(shared);
      dev.cache.set("oaAuthors", authorshipKey, ownershipRows);
      dev.paneState.refreshInfoSections(item.id);
      await delay(100);
      body = assessment();
      check(
        "info.explicitCorrespondingReplacesPositionalFallback",
        [...body.querySelectorAll(".zest-info-author-entry:not([hidden])")]
          .map((entry) => entry.querySelector(".zest-info-author")?.textContent)
          .join("|") === [authorNames[0], authorNames[3]].join("|") &&
          !body.querySelector('[data-role="last"]') &&
          !!body.querySelector(
            '.zest-info-institutions > li:not([hidden]) [data-role="corresponding"]',
          ) &&
          unexpectedRequests === 0,
      );
    } catch (e) {
      check("abstract.probeCompleted", false, String(e));
    } finally {
      try {
        for (const [node, style] of sized) {
          if (style === null) node.removeAttribute("style");
          else node.setAttribute("style", style);
        }
        if (cacheKey) dev.cache.remove("abstracts", cacheKey);
        if (item) {
          dev.cache.remove("oaAuthors", `${item.libraryID}/${item.key}`);
          dev.cache.remove("oaAuthorsMiss", `${item.libraryID}/${item.key}`);
          dev.cache.remove(
            "oaAuthorsMiss",
            `${item.libraryID}/${item.key}/${doi.toLowerCase()}`,
          );
          dev.cache.remove(
            "oaAuthorsDetailsRetry",
            `${item.libraryID}/${item.key}/${doi.toLowerCase()}`,
          );
          await item.eraseTx();
        }
      } finally {
        dev.httpMod.http.requestResult = request;
        if (hadTranslationPlugin) Zotero.PDFTranslate = translationPlugin;
        else delete Zotero.PDFTranslate;
      }
    }
  }
}

/* ---------- real sqlite: failed imports do not poison a retry ---------- */
{
  setPref("tracker.enable", false);
  await dev.readingStore.flush();
  const item = await mk({ title: "phase-e atomic reading import" });
  trash.push(item);
  const incoming = {
    libraryID: item.libraryID,
    itemKey: item.key,
    pages: 4,
    page: { 0: 25, 1: 35 },
    days: { "2026-09-06": 60 },
  };
  const writeBatch = dev.zestDB.writeBatch;
  let rejected = false;
  dev.zestDB.writeBatch = function (batch, mode) {
    if (batch.meta?.some((row) => row.itemKey === item.key)) {
      return Promise.reject(new Error("phase-e injected write failure"));
    }
    return writeBatch.call(this, batch, mode);
  };
  try {
    await dev.readingStore.mergeRecord(incoming, "max").catch(() => {
      rejected = true;
    });
    check(
      "reading.failedImportLeavesMemoryUntouched",
      rejected && !dev.readingStore.getForItem(item),
    );
  } finally {
    dev.zestDB.writeBatch = writeBatch;
  }
  try {
    await dev.readingStore.mergeRecord(incoming, "max");
    await dev.readingStore.mergeRecord(incoming, "max");
    const persisted = (await dev.zestDB.loadAll()).pages.filter(
      (row) => row.itemKey === item.key,
    );
    check(
      "reading.retryPersistsExactlyOnce",
      dev.readingStore.getForItem(item)?.total === 60 &&
        persisted.reduce((n, row) => n + row.seconds, 0) === 60,
    );
    const exported = dev.exportImport
      .collectExport()
      .filter((row) => row.itemKey === item.key);
    const json = dev.exportImport.fromJSON(dev.exportImport.toJSON(exported));
    json[0].libraryID += 9000;
    const csv = dev.exportImport.fromCSV(dev.exportImport.toCSV(exported));
    csv[0].libraryID += 9000;
    const jsonResult = await dev.exportImport.importItems(json, "max");
    const csvResult = await dev.exportImport.importItems(csv, "max");
    check(
      "reading.portableJSONAndCSVResolveIdentity",
      jsonResult.items === 1 &&
        csvResult.items === 1 &&
        dev.readingStore.getForItem(item)?.total === 60,
    );
  } finally {
    await dev.readingStore.clearItem(item.libraryID, item.key);
  }
}

check(
  "extra.appendPreservesUserWhitespace",
  dev.extra.upsertExtraText("my note\r\n\r\n  \r\n", ["Remark"], "value") ===
    "my note\r\n\r\n  \r\n\r\nRemark: value",
);

/* ---------- Phase A: preservation and ownership regressions ---------- */
{
  const plan = dev.tagRename.planTagRenames(
    [
      ["#A", "#A/B"],
      ["#A/B", "#A/B/B"],
    ],
    new Set(["#A", "#A/B"]),
  );
  check(
    "tags.renameDependenciesBeforeSources",
    JSON.stringify(plan.ordered) ===
      JSON.stringify([
        ["#A/B", "#A/B/B"],
        ["#A", "#A/B"],
      ]) && plan.merges === 0,
  );
  const prefix = `#PhaseE${Date.now()}`;
  const a = await mk({ title: "Phase E rename source" });
  const b = await mk({ title: "Phase E rename descendant" });
  trash.push(a, b);
  a.addTag(prefix);
  b.addTag(`${prefix}/B`);
  await a.saveTx();
  await b.saveTx();
  const nativePlan = dev.tagRename.planTagRenames(
    [
      [prefix, `${prefix}/B`],
      [`${prefix}/B`, `${prefix}/B/B`],
    ],
    new Set([prefix, `${prefix}/B`]),
  );
  for (const [from, to] of nativePlan.ordered)
    await Zotero.Tags.rename(a.libraryID, from, to);
  check(
    "tags.nativeRenameKeepsDistinctItems",
    a.hasTag(`${prefix}/B`) &&
      !a.hasTag(`${prefix}/B/B`) &&
      b.hasTag(`${prefix}/B/B`),
  );
}
{
  const button = doc.getElementById("zest-tb-menu");
  try {
    button?.remove();
    dev.toolbarMenu.installToolbarMenu(libraryHost);
    check(
      "toolbar.repairsLegacySweep",
      dev.toolbarMenu.toolbarMenuInstalled(libraryHost) &&
        doc.querySelectorAll("#zest-tb-menu").length === 1,
    );
  } finally {
    dev.toolbarMenu.installToolbarMenu(libraryHost);
  }
}
{
  const target = Zotero.Utilities.Internal;
  dev.exportPatch.uninstallExportPatch();
  const original = target.itemToExportFormat;
  try {
    setPref("extra.stripOnExport", true);
    target.itemToExportFormat = () => ({
      extra: "User note\nRemark: private\nRating: 4",
    });
    dev.exportPatch.installExportPatch();
    const prior = target.itemToExportFormat;
    const foreign = (...args) => ({ ...prior(...args), foreign: true });
    target.itemToExportFormat = foreign;
    dev.exportPatch.uninstallExportPatch();
    dev.exportPatch.installExportPatch();
    const result = target.itemToExportFormat();
    check(
      "export.reinstallPreservesForeignChain",
      result.extra === "User note\n" && result.foreign,
    );
    dev.exportPatch.uninstallExportPatch();
    check(
      "export.retiredWrappersStayDisabled",
      target.itemToExportFormat === foreign &&
        foreign().extra.includes("Rating: 4"),
    );
  } finally {
    dev.exportPatch.uninstallExportPatch();
    target.itemToExportFormat = original;
    dev.exportPatch.installExportPatch();
  }
}
{
  const item = await mk({ title: "Phase E day-only history" });
  trash.push(item);
  try {
    const history = {
      libraryID: item.libraryID,
      itemKey: item.key,
      pages: 0,
      page: {},
      days: { "2026-01-01": 3600 },
    };
    await dev.readingStore.mergeRecord(history, "max");
    dev.readingStore.addSample(item.libraryID, item.key, "PHASEA01", 0, 5, 1);
    await dev.readingStore.flush();
    await dev.readingStore.mergeRecord(history, "max");
    const record = dev.readingStore.getForItem(item);
    check(
      "reading.dayOnlyTimeSurvivesLiveSampleAndReimport",
      record?.total === 3605 && record.unallocatedSeconds === 3600,
    );
    const data = await dev.zestDB.loadAll();
    check(
      "reading.dayAndPageRowsRemainIntact",
      data.days
        .filter((r) => r.itemKey === item.key)
        .reduce((sum, r) => sum + r.seconds, 0) === 3605 &&
        data.pages
          .filter((r) => r.itemKey === item.key)
          .reduce((sum, r) => sum + r.seconds, 0) === 5,
    );
  } finally {
    await dev.readingStore.clearItem(item.libraryID, item.key);
  }
}
check(
  "migration.ambiguousKeysNeverPickFirst",
  dev.exportImport.resolveUniqueLibrary("SAMEKEY1", [1, 2], () => true) ===
    "ambiguous",
);
check(
  "cite.replacementPreservesUserLineEndings",
  dev.citeExtra.withCitationLine(
    "User\r\nCitations: 42 (Crossref) [2026-01-01]\nOther\n\n",
    "Citations: 43 (Crossref) [2026-01-02]",
  ) === "User\r\nCitations: 43 (Crossref) [2026-01-02]\nOther\n\n",
);
{
  const target = { kind: "attachment", libraryID: 1, key: "SUPPLEM1" };
  const config = dev.configModule.sanitizeConfig({
    tabSessions: [
      {
        id: "phase-a",
        name: "phase-a",
        items: ["1/PARENT01", target],
        selected: target,
      },
    ],
  });
  check(
    "tabs.exactTargetAndLegacySessionSurviveConfig",
    config.tabSessions[0]?.items[0] === "1/PARENT01" &&
      config.tabSessions[0]?.items[1].key === "SUPPLEM1" &&
      config.tabSessions[0]?.selected?.key === "SUPPLEM1",
  );
}

/* ---------- author work stops even when items have no creators ---------- */
{
  let reads = 0,
    cancelled = false;
  const empty = Array.from({ length: 1000 }, () => ({
    getCreators() {
      reads++;
      return [];
    },
  }));
  try {
    await dev.authorIdentity.buildAuthorResolverAsync(empty, {
      maxSteps: 1,
      shouldContinue: () => reads < 1,
    });
  } catch (error) {
    cancelled = error.name === "WorkCancelled";
  }
  check("authors.creatorlessScanYieldsAndCancels", cancelled && reads === 1);
}

/* ---------- Phase B: whole-file atomicity, tag branches and parsing ---------- */
{
  const first = await mk({ title: "Phase B atomic first" });
  const second = await mk({ title: "Phase B atomic second" });
  trash.push(first, second);
  try {
    await dev.readingStore.mergeRecord(
      {
        libraryID: second.libraryID,
        itemKey: second.key,
        days: { "2026-09-15": 100 },
      },
      "max",
    );
    let rejected = false;
    try {
      await dev.readingStore.mergeRecords(
        [first, second].map((item) => ({
          libraryID: item.libraryID,
          itemKey: item.key,
          page: { 0: 60 },
        })),
        "sum",
      );
    } catch {
      rejected = true;
    }
    check(
      "reading.invalidLaterRecordRejectsWholeImport",
      rejected &&
        !dev.readingStore.getForItem(first)?.total &&
        dev.readingStore.getForItem(second)?.total === 100,
    );
    const rows = await dev.zestDB.loadAll();
    check(
      "reading.rejectedFileDoesNotPersistEarlierRows",
      !rows.pages.some(
        (row) => row.libraryID === first.libraryID && row.itemKey === first.key,
      ),
    );
  } finally {
    for (const item of [first, second])
      await dev.readingStore.clearItem(item.libraryID, item.key);
  }
}
{
  const matcher = dev.tagMatch.parseTagRule("/^#(.+)/y");
  check(
    "tags.stickyRuleHasNoAlternatingState",
    Array.from({ length: 6 }, () => matcher.test("#Method/Cohort")).every(
      (value) => value === "Method/Cohort",
    ),
  );
  const filter = dev.tagBranches.compileTagBranches({
    branches: [
      { path: "Method", names: [] },
      { path: "Design", names: [] },
    ],
    linkSymbol: "/",
    matchRule: "/^#(.+)/",
  });
  check(
    "tags.branchesUseDelimiterAndOrWithinAndBetween",
    filter(["#Method/Cohort", "#Design/Prospective"]) &&
      !filter(["#Methodology", "#Design/Prospective"]) &&
      !filter(["#Method/Cohort"]),
  );
}
check(
  "extra.replacePreservesMixedLineEndings",
  dev.extra.upsertExtraText(
    "User  \r\nrate: 1\nOther\r\n\r\n",
    ["rate"],
    "3",
  ) === "User  \r\nrate: 3\nOther\r\n\r\n",
);
check(
  "rank.unknownAndNegativeNeverBecomeNumbers",
  ["N/A", "-12", "unknown", "1.2.3"].every(
    (value) => dev.rankTypes.parseRankNumber(value) === undefined,
  ) && dev.rankTypes.parseRankNumber("0") === 0,
);

/* ---------- cleanup ---------- */
check(
  "rating.importAppendPreservesMixedLineEndings",
  dev.extra.upsertExtraText(
    "User note\r\nCitation Key: demo\n\nOther: preserve",
    ["rate"],
    "3",
  ) === "User note\r\nCitation Key: demo\n\nOther: preserve\r\nrate: 3",
);
// Check a real Extra field and two independent native chrome dialogs.
{
  const item = await mk({
    title: "Zest reading status probe",
    extra: "Read_Status: Review later\nRemark: keep",
  });
  const windows = [];
  const located = [];
  // A second main window as far as the workbench can tell: this one, with a
  // library pane of its own.
  const owner = (name) => {
    const own = {
      openDialog(...args) {
        const dialog = win.openDialog(...args);
        windows.push(dialog);
        return dialog;
      },
      addEventListener() {},
      removeEventListener() {},
      focus() {},
      ZoteroPane: { selectItem: (id) => located.push([name, id]) },
    };
    return new Proxy(
      {},
      {
        get(_target, key) {
          if (key in own) return own[key];
          const value = win[key];
          return typeof value === "function" ? value.bind(win) : value;
        },
      },
    );
  };
  try {
    const before = item.getField("extra");
    setPref("statusAuto.enable", true);
    setPref("statusAuto.readThreshold", 90);
    setPref("statusAuto.minMinutes", 5);
    dev.statusAuto.seedAutoStatus(item);
    await dev.statusAuto.onReadingStarted(item);
    dev.readingStore.addSample(item.libraryID, item.key, "TESTFILE", 0, 315, 1);
    await dev.statusAuto.onReadingProgress(item);
    check(
      "status.thresholdPreservesCustomExtra",
      dev.status.readThresholdMet(dev.readingStore.getForItem(item)) &&
        item.getField("extra") === before,
    );
    await dev.status.setReadStatus(item, "In Progress");
    const a = owner("A"),
      b = owner("B");
    dev.workbench.openWorkbench(a);
    dev.workbench.openWorkbench(b);
    const row = (host) =>
      [
        ...(dev.workbench
          .pageWindow(host, "reading")
          ?.document.querySelectorAll(".zest-table-row") ?? []),
      ].find((each) => each.textContent.includes("Zest reading status probe"));
    await waitFor(
      () => windows.length === 2 && [a, b].every(row),
      "workbench windows",
    );
    // chosen as a pointer does, then shown in the library with the key for it
    const page = dev.workbench.pageWindow(b, "reading");
    const chosen = row(b);
    for (const type of ["mousedown", "mouseup", "click"])
      chosen.dispatchEvent(
        new page.MouseEvent(type, { bubbles: true, cancelable: true }),
      );
    page.document.body.dispatchEvent(
      new page.KeyboardEvent("keydown", { key: "l", bubbles: true }),
    );
    await waitFor(() => located.length, "the paper shown in the library");
    await delay(100);
    check(
      "workbench.locateUsesItsOwnWindow",
      located.length === 1 &&
        located[0][0] === "B" &&
        located[0][1] === item.id,
      JSON.stringify(located),
    );
    windows[0].close();
    await delay(100);
    dev.workbench.openWorkbench(b);
    check("workbench.closingOneKeepsOther", windows.length === 2 && !!row(b));
  } catch (error) {
    check("statusAndStats.completed", false, String(error));
  } finally {
    for (const dialog of windows) if (!dialog.closed) dialog.close();
    dev.statusAuto.forgetAutoStatus(item);
    await dev.readingStore.clearItem(item.libraryID, item.key);
    await item.eraseTx();
  }
}
if (nativeShowAllBefore === undefined || nativeShowAllBefore === null)
  Zotero.Prefs.clear(NATIVE_SHOW_ALL, true);
else Zotero.Prefs.set(NATIVE_SHOW_ALL, nativeShowAllBefore, true);
for (const [name, value] of saved) {
  if (value === undefined) Zotero.Prefs.clear(prefKey(name), true);
  else Zotero.Prefs.set(prefKey(name), value, true);
}
for (const item of trash) {
  try {
    await item.eraseTx();
  } catch {
    // already gone
  }
}
await delay(600);
const errors = Zotero.getErrors(true).filter(
  (e) => /zest/i.test(String(e)) && !/already installed/i.test(String(e)),
);
check("noPluginErrors", errors.length === 0, errors.slice(0, 2).join(" | "));

out.summary = `${out.ok.length} passed, ${out.fail.length} failed`;
return JSON.stringify(out, null, 1);

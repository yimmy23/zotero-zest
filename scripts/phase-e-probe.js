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
const doc = win.document;
const delay = (ms) => Zotero.Promise.delay(ms);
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

/* ---------- Phase C: native controls, exact copy and semantic colours ---------- */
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
      !!button.textContent.trim(),
  );
  const badge = doc.createElement("span");
  badge.className = "zest-badge";
  dev.uiColor.setSemanticBadge(badge, [128, 128, 128], 1);
  check(
    "ui.autoBadgeUsesNativeTextAndPreservesNeutralColour",
    badge.classList.contains("zest-readable-text") &&
      !badge.style.color &&
      badge.style.getPropertyValue("--zest-badge-rgb") === "128,128,128",
  );
  const sampleHost = doc.createElement("div");
  sampleHost.style.cssText =
    "position:fixed;left:-10000px;top:0;pointer-events:none";
  const nativeSurface = doc.createElement("span");
  nativeSurface.style.color = "var(--fill-primary)";
  nativeSurface.style.backgroundColor = "var(--material-background)";
  badge.textContent = "Probe";
  dev.uiColor.setSemanticBadge(badge, [64, 196, 99], 0.15);
  sampleHost.append(badge, nativeSurface);
  doc.documentElement.appendChild(sampleHost);
  try {
    const badgeStyle = win.getComputedStyle(badge);
    const nativeStyle = win.getComputedStyle(nativeSurface);
    check(
      "ui.autoBadgeUsesTintedBackgroundWithoutSquareMarker",
      ["::before", "::after"].every((pseudo) =>
        ["none", "normal"].includes(
          win.getComputedStyle(badge, pseudo).content,
        ),
      ) &&
        badgeStyle.backgroundColor !== nativeStyle.backgroundColor &&
        badgeStyle.color === nativeStyle.color,
      `background=${badgeStyle.backgroundColor}; native=${nativeStyle.backgroundColor}`,
    );
  } finally {
    sampleHost.remove();
  }
  check(
    "ui.neutralAnnotationBorderStaysNeutral",
    dev.uiColor.readableTextColor([128, 128, 128], false).includes(" 0%,"),
  );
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

/* ---------- matrix: native read-only scope and deduplication ---------- */
const matrixItems = win.ZoteroPane.itemsView.getSortedItems();
const matrixRows = dev.matrix.collectMatrix(matrixItems);
check("matrix.nativeAnnotations", matrixRows.length > 0);
check(
  "matrix.expandedRowsDeduplicated",
  dev.matrix.collectMatrix([...matrixItems, ...matrixItems]).length ===
    matrixRows.length,
);
if (matrixRows.length) {
  const first = matrixRows[0];
  const before = first.annotation.annotationText;
  const single = dev.matrix.collectMatrix([first.annotation]);
  check(
    "matrix.directAnnotationScope",
    single.length === 1 && single[0].key === first.key,
  );
  check(
    "matrix.directAttachmentScope",
    dev.matrix.collectMatrix([first.attachment]).length ===
      matrixRows.filter((r) => r.attachment.id === first.attachment.id).length,
  );
  const markdown = dev.matrix.toMarkdown(single);
  check(
    "matrix.exportSourceLink",
    markdown.includes("zotero://open-pdf/") &&
      markdown.includes("annotation=" + first.key),
  );
  check("matrix.exportReadOnly", before === first.annotation.annotationText);
  check(
    "matrix.clipboardSourceAndNativeAPI",
    markdown.includes("annotation=" + first.key) &&
      first.annotation.annotationText === before &&
      typeof Zotero.Utilities.Internal.copyTextToClipboard === "function",
  );
}

// Predictable last pages without writing a document or a single annotation.
function matrixFixture(count, id = 800000) {
  return {
    id,
    key: "A" + id,
    libraryID: Zotero.Libraries.userLibraryID,
    isRegularItem: () => false,
    isAttachment: () => true,
    getField: () => "Phase E",
    getAnnotations() {
      return Array.from({ length: count }, (_, i) => ({
        id: id + 1 + i,
        parentItemID: id,
        key: "Z" + String(id + i).padStart(7, "0"),
        libraryID: this.libraryID,
        isAnnotation: () => true,
        annotationType: "highlight",
        annotationText: "Mark " + (i + 1),
        getTags: () => [],
      }));
    },
  };
}
const matrixIdle = (d) =>
  d?.querySelector(".zest-matrix-list")?.getAttribute("aria-busy") === "false";
const matrixOutputs = (d, disabled) =>
  ["copy-md", "export-md", "export-csv"].every(
    (key) => d.querySelector(`.zest-matrix-${key}`)?.disabled === disabled,
  );
const matrixTotal = (d, count) => {
  const summary = d.querySelector(".zest-matrix-export summary");
  const hint = d.querySelector(".zest-matrix-export-hint");
  const hasCount = (text) => text?.replace(/\D/g, "") === String(count);
  return (
    hasCount(summary?.textContent) &&
    hasCount(summary.getAttribute("aria-label") || summary.textContent) &&
    hasCount(hint?.textContent) &&
    summary.getAttribute("aria-describedby") === hint.id
  );
};
async function waitForMatrix(condition, step = "refresh") {
  for (let i = 0; i < 120; i++) {
    if (condition()) return;
    await delay(25);
  }
  throw new Error(`Matrix ${step} did not settle`);
}

/* ---------- matrix: empty scopes do not advertise unusable choices ---------- */
{
  const frame = doc.createElementNS("http://www.w3.org/1999/xhtml", "iframe");
  frame.style.cssText =
    "position:fixed;left:-10000px;width:360px;height:600px;border:0;padding:0;max-width:none";
  frame.src = "chrome://zest/content/panel.xhtml";
  doc.documentElement.append(frame);
  let controller;
  try {
    await waitForMatrix(
      () =>
        frame.contentWindow?.location.href === frame.src &&
        frame.contentDocument?.readyState === "complete",
      "frame load",
    );
    controller = dev.matrix.mountMatrix(frame.contentWindow, win, {
      allowViewScope: false,
      getItems: () => [],
    });
    const matrixDoc = frame.contentDocument;
    const idle = () => matrixIdle(matrixDoc);
    await waitForMatrix(idle);
    check(
      "matrix.emptyScopeDisablesUnavailableFilters",
      ["item", "type", "color", "tag", "sort"].every(
        (key) => matrixDoc.querySelector(`.zest-matrix-${key}`)?.disabled,
      ),
    );
    const hint = addon.data.locale.current.formatMessagesSync([
      { id: "zest-matrix-empty-current-hint" },
    ])[0]?.value;
    check(
      "matrix.readerEmptyHintMatchesAvailableScope",
      !!hint &&
        matrixDoc.querySelector(".zest-matrix-empty p")?.textContent === hint &&
        matrixDoc.querySelector(".zest-matrix-scope")?.disabled,
    );

    // Use Zotero's native dispatcher, which runs after collection/search/tag
    // refreshes. Only this iframe's in-memory source changes; library selection
    // and stored annotations stay untouched.
    const itemsView = win.ZoteroPane.itemsView;
    if (
      typeof itemsView.runListeners !== "function" ||
      typeof itemsView.onRefresh?.addListener !== "function" ||
      !matrixRows.length
    )
      throw new Error(
        "Native refresh dispatcher or annotation fixture missing",
      );
    let sourceItems = [];
    let sourceReads = 0;
    controller.dispose();
    controller = dev.matrix.mountMatrix(frame.contentWindow, win, {
      allowViewScope: true,
      getItems: () => {
        sourceReads++;
        return sourceItems;
      },
    });
    await waitForMatrix(idle);
    const scope = matrixDoc.querySelector(".zest-matrix-scope");
    scope.value = "view";
    scope.dispatchEvent(new frame.contentWindow.Event("change"));
    await waitForMatrix(idle);
    const selectedBefore = JSON.stringify(
      win.ZoteroPane.getSelectedItems().map((item) => item.id),
    );
    const emptyReads = sourceReads;
    sourceItems = [matrixRows[0].annotation];
    await itemsView.runListeners("refresh");
    await waitForMatrix(() => sourceReads > emptyReads && idle());
    check(
      "matrix.nativeViewRefreshRestoresEmptyFiltersWithoutSelectionChange",
      matrixDoc.querySelectorAll(".zest-matrix-row").length === 1 &&
        ["item", "type"].every(
          (key) => !matrixDoc.querySelector(`.zest-matrix-${key}`).disabled,
        ) &&
        JSON.stringify(
          win.ZoteroPane.getSelectedItems().map((item) => item.id),
        ) === selectedBefore,
    );

    controller.setActive(false);
    const hiddenReads = sourceReads;
    const hiddenHTML = matrixDoc.body.innerHTML;
    sourceItems = [];
    await itemsView.runListeners("refresh");
    await itemsView.runListeners("refresh");
    await delay(50);
    check(
      "matrix.hiddenViewRefreshDoesNotScanOrPaint",
      sourceReads === hiddenReads && matrixDoc.body.innerHTML === hiddenHTML,
    );
    controller.setActive(true);
    await waitForMatrix(() => sourceReads > hiddenReads && idle());
    check(
      "matrix.hiddenViewRefreshCoalescesAndUpdatesOnResume",
      sourceReads === hiddenReads + 1 &&
        matrixDoc.querySelectorAll(".zest-matrix-row").length === 0 &&
        ["item", "type", "color", "tag"].every(
          (key) => matrixDoc.querySelector(`.zest-matrix-${key}`).disabled,
        ),
    );
    check("matrix.emptyScopeDisablesOutput", matrixOutputs(matrixDoc, true));
    const find = (key) => matrixDoc.querySelector(".zest-matrix-" + key);
    const first = matrixFixture(2);
    sourceItems = [first, matrixFixture(1, 810000)];
    controller.refresh();
    await waitForMatrix(idle);
    find("pick").click();
    find("pick-row").click();
    const picked = () =>
      find("pick").getAttribute("aria-pressed") === "true" &&
      find("pick-row")?.checked &&
      find("export summary").textContent.replace(/\D/g, "") === "1" &&
      matrixOutputs(matrixDoc, false);
    const reads = sourceReads;
    sourceItems.push(matrixFixture(0, 820000));
    await itemsView.runListeners("refresh");
    await waitForMatrix(() => sourceReads > reads && idle());
    check(
      "matrix.passiveAdditionKeepsOneOfThree",
      picked() && matrixDoc.querySelectorAll(".zest-matrix-row").length === 3,
    );
    const original = first.getAnnotations;
    first.getAnnotations = () => {
      throw new Error("Unreadable file fixture");
    };
    find("refresh").click();
    await waitForMatrix(idle);
    check(
      "matrix.incompleteScanPreservesReadableSibling",
      matrixOutputs(matrixDoc, true) &&
        !!find("retry") &&
        matrixDoc.querySelectorAll(".zest-matrix-row").length === 1,
    );
    first.getAnnotations = original;
    find("retry").click();
    await waitForMatrix(idle);
    check("matrix.retryRestoresExactPick", picked() && !find("retry"));
    find("pick").click();
    sourceItems = [matrixFixture(26)];
    controller.refresh();
    await waitForMatrix(idle);
    find("next").click();
    find("export summary").click();
    check(
      "matrix.sidebarFinalPageExportsAllMatches",
      matrixDoc.querySelectorAll(".zest-matrix-row").length === 1 &&
        find("text")?.textContent === "Mark 26" &&
        matrixTotal(matrixDoc, 26) &&
        matrixOutputs(matrixDoc, false),
    );
    for (const width of [320, 360, 380, 700, 701, 1100]) {
      frame.style.width = width + "px";
      await waitForMatrix(
        () => frame.contentWindow.innerWidth === width,
        "width",
      );
      check(
        `matrix.exportVisibleAt${width}`,
        [
          "export summary",
          "export-hint",
          "copy-md",
          "export-md",
          "export-csv",
        ].every((key) => {
          const node = find(key);
          const rect = node.getBoundingClientRect();
          return (
            rect.height > 0 &&
            rect.width > 0 &&
            rect.left >= -1 &&
            rect.right <= width + 1 &&
            node.scrollWidth <= node.clientWidth + 1
          );
        }),
      );
    }
    const search = find("search");
    const input = (value) => {
      search.value = value;
      search.dispatchEvent(
        new frame.contentWindow.Event("input", { bubbles: true }),
      );
    };
    input("absent");
    check(
      "matrix.openMenuDisablesNoMatchesImmediately",
      matrixOutputs(matrixDoc, true) &&
        matrixTotal(matrixDoc, 0) &&
        !find("row"),
    );
    input("");
    check(
      "matrix.openMenuRestoresCountWithoutWaitingForDebounce",
      matrixTotal(matrixDoc, 26) && matrixOutputs(matrixDoc, false),
    );
    find("copy-md").focus();
    find("copy-md").dispatchEvent(
      new frame.contentWindow.KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
      }),
    );
    check(
      "matrix.escapeRestoresSummaryFocus",
      !find("export").open &&
        matrixDoc.activeElement === find("export summary"),
    );
  } catch (error) {
    check("matrix.emptyScopeProbeCompleted", false, String(error));
  } finally {
    controller?.dispose();
    frame.remove();
  }
}

/* ---------- matrix: real selection events and two independent dialogs ---------- */
{
  const pane = win.ZoteroPane;
  const view = pane.itemsView;
  const selectedIDs = () => pane.getSelectedItems().map((item) => item.id);
  const savedSelection = selectedIDs();
  const dialogs = [];
  // Private host identities prevent reusing (or closing) a pre-existing dialog.
  // Both windows use the real library pane, without replacing any host methods.
  async function openProbeMatrix(source) {
    let dialog;
    dev.matrix.openMatrix(
      {
        ZoteroPane: pane,
        openDialog(...args) {
          dialog = win.openDialog(...args);
          dialogs.push(dialog);
          return dialog;
        },
      },
      source,
    );
    await waitForMatrix(() => matrixIdle(dialog?.document), "dialog open");
    return dialog;
  }
  let touchedSelection = false;
  try {
    const pinned = await openProbeMatrix({
      getItems: () => [matrixFixture(101)],
    });
    const pinnedDoc = pinned.document;
    pinnedDoc.querySelector(".zest-matrix-next").click();
    pinnedDoc.querySelector(".zest-matrix-export summary").click();
    const last = pinnedDoc.querySelector(".zest-matrix-text");
    check(
      "matrix.dialogFinalPageExportsAllMatches",
      pinnedDoc.querySelectorAll(".zest-matrix-row").length === 1 &&
        last?.textContent === "Mark 101" &&
        matrixTotal(pinnedDoc, 101) &&
        matrixOutputs(pinnedDoc, false),
    );
    const canSelect =
      typeof view.onSelect?.addListener === "function" &&
      typeof view.onSelect?.removeListener === "function" &&
      typeof view.selectItems === "function" &&
      typeof view.selection?.clearSelection === "function";
    check("matrix.nativeSelectEventAvailable", canSelect);
    if (!canSelect) throw Error("Native selection API unavailable");

    // Only select rows already in the view; never expand a parent or reset
    // a collection/search to find a hidden attachment. One marked item suffices.
    const marked = new Set(matrixRows.map((row) => row.itemID));
    const papers = matrixItems.filter(
      (item) => item.isRegularItem?.() || item.isAttachment?.(),
    );
    const a =
      papers.find((item) => marked.has(item.id)) ||
      papers.find((item) => item.id === matrixRows[0]?.attachment.id);
    if (!a) throw Error("No visible annotated item");
    const b =
      papers.find((item) => item.id !== a.id && marked.has(item.id)) ||
      papers.find((item) => item.id !== a.id);
    touchedSelection = true;
    await view.selectItems([a.id], true, true);
    const live = await openProbeMatrix();
    const d = live.document;
    const scope = d.querySelector(".zest-matrix-scope");
    scope.value = "selected";
    scope.dispatchEvent(new live.Event("change", { bubbles: true }));
    await waitForMatrix(() => matrixIdle(d), "first selection");
    const matches = (item) => {
      const rows = item ? dev.matrix.collectMatrix([item]) : [];
      return (
        d.querySelectorAll(".zest-matrix-row").length ===
          Math.min(100, rows.length) &&
        matrixOutputs(d, !rows.length) &&
        (rows.length
          ? matrixTotal(d, rows.length) &&
            (!rows[0].itemTitle ||
              d.querySelector(".zest-matrix-item-title")?.textContent ===
                rows[0].itemTitle)
          : matrixTotal(d, 0) && !!d.querySelector(".zest-matrix-empty p"))
      );
    };
    check("matrix.selectedItemReady", matches(a) && matrixOutputs(d, false));
    d.querySelector(".zest-matrix-export summary").click();
    async function select(item, step) {
      let notified = false;
      let blocked = false;
      // Registered after the matrix: inspect inside the native dispatch,
      // before its zero-delay refresh can complete. Never invoke output itself.
      const inspect = () => {
        const ids = selectedIDs();
        if (item ? ids.length !== 1 || ids[0] !== item.id : ids.length) return;
        if (notified) return;
        notified = true;
        blocked =
          matrixOutputs(d, true) &&
          d.querySelector(".zest-matrix-list")?.getAttribute("aria-busy") ===
            "true" &&
          !d.querySelector(".zest-matrix-row");
      };
      view.onSelect.addListener(inspect);
      try {
        if (item) await view.selectItems([item.id], true, true);
        else view.selection.clearSelection();
        await waitForMatrix(() => notified && matrixIdle(d), step);
        check(`matrix.${step}BlocksOldOutputOnSelect`, blocked);
        check(`matrix.${step}SettlesOnNewScope`, matches(item));
      } finally {
        view.onSelect.removeListener(inspect);
      }
    }
    if (b) await select(b, "changedSelection");
    else
      out.notes.push("matrix: only one selectable item, testing A → empty → A");
    await select(null, "clearedSelection");
    await select(a, "restoredSelection");
    check(
      "matrix.pinnedDialogUnaffectedByLibrarySelection",
      last?.isConnected &&
        matrixTotal(pinnedDoc, 101) &&
        pinnedDoc.querySelector(".zest-matrix-export").open,
    );
  } catch (error) {
    check("matrix.selectionProbeCompleted", false, String(error));
  } finally {
    for (const dialog of dialogs.reverse())
      if (dialog && !dialog.closed) dialog.close();
    if (touchedSelection) {
      if (savedSelection.length)
        await view.selectItems(savedSelection, true, true);
      else view.selection.clearSelection();
      check(
        "matrix.selectionRestored",
        selectedIDs().length === savedSelection.length &&
          selectedIDs().every((id) => savedSelection.includes(id)),
      );
    }
  }
}

/* ---------- statistics: read-only aggregation and bounded title lookup ---------- */
const statsEntries = [...dev.readingStore.entries()];
const statsEncode = (entries) =>
  JSON.stringify(entries, (_key, value) =>
    value instanceof Map ? [...value] : value,
  );
const statsBefore = statsEncode(statsEntries);
const statsLookup = Zotero.Items.getByLibraryAndKey;
let statsLookups = 0;
try {
  Zotero.Items.getByLibraryAndKey = function (...args) {
    statsLookups++;
    return statsLookup.apply(this, args);
  };
  const snapshot = dev.stats.collectStats();
  check(
    "stats.readOnlySnapshot",
    statsBefore === statsEncode([...dev.readingStore.entries()]),
  );
  check(
    "stats.boundedTitleLookup",
    statsLookups === snapshot.topItems.length && statsLookups <= 12,
  );
  const now = new Date();
  const compact = dev.readingStats.aggregateReadingGoals(statsEntries, now);
  const full = dev.readingStats.aggregateReadingStats(statsEntries, now);
  check(
    "stats.compactGoalsMatchFullSnapshot",
    JSON.stringify(dev.readingStats.readingGoals(compact, 30, 5)) ===
      JSON.stringify(dev.readingStats.readingGoals(full, 30, 5)),
  );
  let dayReads = 0;
  const boundedDays = {
    get() {
      dayReads++;
      return 60;
    },
    [Symbol.iterator]() {
      throw Error("Compact rings must not traverse reading history");
    },
  };
  const bounded = dev.readingStats.aggregateReadingGoals(
    [["1/PERFONLY", { days: boundedDays }]],
    now,
  );
  check(
    "stats.compactUsesAtMostSevenDailyLookupsAndNoPages",
    dayReads > 0 && dayReads <= 7 && bounded.byDay.size <= 7,
  );
} finally {
  Zotero.Items.getByLibraryAndKey = statsLookup;
}

/* ---------- sidebar: native registrations, explicit sources and safe teardown ---------- */
// No section expansion, selection change, iframe mounting or real window close
// here. Detached bodies exercise cheap lifecycle hooks only; the dedicated
// sidebar-loading probe verifies visible startup with native callbacks withheld.
{
  try {
    // Verified Zotero 10 getter: { updateID, options }, without registration writes.
    const options = Zotero.ItemPaneManager?.customSectionData?.options;
    const kinds = ["stats", "matrix", "graph"];
    const enabledKinds = kinds.filter(
      (kind) => Zotero.Prefs.get(prefKey(`sidebar.${kind}`), true) !== false,
    );
    const sectionOptions = Array.isArray(options)
      ? options.filter(
          (option) =>
            option.pluginID === "zest@zotero-zest.app" &&
            kinds.some((kind) => option.paneID.endsWith(`-workspace-${kind}`)),
        )
      : [];
    check(
      "sidebar.nativeSectionRegistrationMatchesPreferences",
      sectionOptions.length === enabledKinds.length &&
        kinds.every(
          (kind) =>
            sectionOptions.filter((option) =>
              option.paneID.endsWith(`-workspace-${kind}`),
            ).length === (enabledKinds.includes(kind) ? 1 : 0),
        ),
    );
    const iconNames = {
      stats: "reading-stats",
      matrix: "matrix",
      graph: "local-graph",
    };
    check(
      "sidebar.nativeIconsAndLazyHooks",
      sectionOptions.length === enabledKinds.length &&
        sectionOptions.every((option) => {
          const kind = kinds.find((value) =>
            option.paneID.endsWith(`-workspace-${value}`),
          );
          const name = iconNames[kind];
          return (
            option.header?.icon === `chrome://zest/content/icons/${name}.svg` &&
            option.sidenav?.icon ===
              `chrome://zest/content/icons/20/${name}.svg` &&
            ["onAsyncRender", "onItemChange", "onToggle", "onDestroy"].every(
              (hook) => typeof option[hook] === "function",
            ) &&
            option.sectionButtons?.some(
              (button) =>
                button.type === "zest-popout" &&
                button.icon === "chrome://zest/content/icons/open-window.svg",
            )
          );
        }),
    );

    const current =
      matrixItems.find((item) => item.isRegularItem?.()) ||
      matrixRows[0]?.attachment;
    check("sidebar.currentItemFixtureAvailable", !!current);
    if (current) {
      for (const kind of ["stats", "matrix"]) {
        const option = sectionOptions.find((entry) =>
          entry.paneID.endsWith(`-workspace-${kind}`),
        );
        if (!option) continue;
        const body = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
        const props = { body, doc, item: current, tabType: "reader" };
        const schedule = win.setTimeout;
        let scheduled = 0;
        win.setTimeout = function (...args) {
          scheduled++;
          return schedule.apply(this, args);
        };
        try {
          option.onInit(props);
          option.onItemChange(props);
          option.onRender(props);
          option.onToggle(props);
          check(
            `sidebar.${kind}HiddenShellDoesNotNeedAsyncRenderOrMountContent`,
            body.querySelector(".zest-sidebar-shell")?.dataset.loadState ===
              "loading" &&
              !body.querySelector("iframe") &&
              !body.hasAttribute("data-zest-sidebar-requested"),
          );
          check(
            `sidebar.${kind}HiddenShellDoesNotScheduleReadinessPolling`,
            scheduled === 0,
          );
        } finally {
          win.setTimeout = schedule;
          option.onDestroy({ body, doc });
        }
        check(
          `sidebar.${kind}DetachedBodyTeardownClearsShell`,
          !body.querySelector(".zest-sidebar-shell"),
        );
      }
      const sourceView = [current];
      let viewReads = 0;
      let selectionReads = 0;
      const sourceOwner = {
        ZoteroPane: {
          itemsView: {
            getSortedItems() {
              viewReads++;
              return sourceView;
            },
          },
          getSelectedItems() {
            selectionReads++;
            throw new Error("Sidebar must use its pane item, not selection");
          },
        },
      };
      const library = dev.sidebarSections.sidebarMatrixSource(
        current,
        "library",
        sourceOwner,
      );
      const selected = library.getItems("selected");
      check(
        "sidebar.currentItemNotLibrarySelection",
        library.allowViewScope === true &&
          library.selectedLabel === "matrix-scope-current" &&
          selected.length === 1 &&
          selected[0] === current &&
          viewReads === 0 &&
          selectionReads === 0,
      );
      check(
        "sidebar.libraryViewIsExplicit",
        library.getItems("view") === sourceView &&
          viewReads === 1 &&
          selectionReads === 0,
      );
      const reader = dev.sidebarSections.sidebarMatrixSource(
        current,
        "reader",
        sourceOwner,
      );
      const readerView = reader.getItems("view");
      check(
        "sidebar.readerNeverReadsBackgroundLibrary",
        reader.allowViewScope === false &&
          reader.getItems("selected")[0] === current &&
          readerView.length === 1 &&
          readerView[0] === current &&
          viewReads === 1 &&
          selectionReads === 0,
      );
      const readerOnlyOwner = {
        get ZoteroPane() {
          throw new Error("A reader window has no source library pane");
        },
      };
      const readerOnly = dev.sidebarSections.sidebarMatrixSource(
        current,
        "reader",
        readerOnlyOwner,
      );
      const emptyReader = dev.sidebarSections.sidebarMatrixSource(
        undefined,
        "reader",
        readerOnlyOwner,
      );
      check(
        "sidebar.readerSourceDoesNotRequireMainWindow",
        readerOnly.getItems("selected")[0] === current &&
          readerOnly.getItems("view")[0] === current &&
          emptyReader.getItems("view").length === 0,
      );
    }

    // Like the APP_SHUTDOWN guard below, pin the production close boundaries
    // without invoking them against another probe's open dialogs. Functional
    // main/iframe exclusion is tested with isolated owner doubles in unit tests.
    const matrixClose = String(dev.matrix.closeMatrix);
    const statsClose = String(dev.stats.closeStatsDialog);
    check(
      "sidebar.matrixCloseRequiresStandaloneHost",
      /\.location\?\.href\s*===\s*HOST_URL\d*\b/.test(matrixClose) &&
        /!\w+\.frameElement/.test(matrixClose) &&
        matrixClose.includes('".zest-matrix"'),
    );
    check(
      "sidebar.statsCloseRequiresStandaloneMarker",
      /\.location\?\.href\s*===\s*panelURL\b/.test(statsClose) &&
        statsClose.includes('".zest-stats-standalone"') &&
        !statsClose.includes('".zest-stats"'),
    );
    check(
      "sidebar.embeddingLifecycleExportsAvailable",
      typeof dev.matrix.mountMatrix === "function" &&
        typeof dev.stats.mountStats === "function" &&
        typeof dev.sidebarSections.closeSidebarSectionsForWindow ===
          "function" &&
        typeof dev.sidebarSections.unregisterSidebarSections === "function",
    );
  } catch (e) {
    check("sidebar.invariantProbeCompleted", false, String(e));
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

/* ---------- 0b. the recommended layout is the production default ---------- */
check(
  "layout.recommendedMatchesProduction",
  JSON.stringify(dev.viewGroups.RECOMMENDED_LAYOUT) ===
    JSON.stringify({
      columns: [
        "title",
        "remark",
        "year",
        "authors",
        "reading",
        "status",
        "rating",
        "publicationTitle",
        "pubtags",
        "if",
        "citations",
        "dateAdded",
        "hasAttachment",
      ],
      sortField: "dateAdded",
      sortDirection: -1,
    }),
);

/* ---------- 1. collection counts never suppress selection events ---------- */
setPref("collectionCounts.enable", true);
setPref("collectionCounts.mode", 2);
await delay(2600);
const cv = win.ZoteroPane.collectionsView;
check("counts.badges", doc.querySelectorAll(".zest-count").length > 0);
check(
  "counts.selectionNotSuppressed",
  cv.selection?.selectEventsSuppressed === false,
  String(cv.selection?.selectEventsSuppressed),
);
const collectionRows = [...Array(cv.rowCount).keys()].filter((i) =>
  cv.getRow(i)?.isCollection?.(),
);
if (collectionRows.length) {
  const seen = [];
  for (const row of collectionRows.slice(0, 2)) {
    cv.selection.select(row);
    await delay(1200);
    seen.push({
      name: cv.getRow(row)?.ref?.name,
      rows: win.ZoteroPane.itemsView?.rowCount ?? -1,
      suppressed: cv.selection?.selectEventsSuppressed,
    });
  }
  check(
    "counts.collectionClickStillLoads",
    seen.every((s) => s.suppressed === false && s.rows >= 0),
    JSON.stringify(seen),
  );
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
    await dev.tagTreeUI.refreshTagTree(win);
    await delay(500);
    check(
      "tagtree.refreshPreservesFocus",
      doc.activeElement?.getAttribute("data-tag") === path,
    );
  }
  check(
    "tagtree.namedControls",
    !!doc.querySelector(".zest-tagtree-search")?.getAttribute("aria-label") &&
      doc.querySelectorAll(".zest-tagtree-tab span").length === 2,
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
check("tagpane.selectionChip", !!doc.querySelector(".zest-tagtree-chip"));
setPref("nestedTags.tab", "native");
await delay(800);
check(
  "tagpane.preferenceClearsSelection",
  dev.tagTreeUI.selectedTagNames(win).length === 0,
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
  String(Zotero.Prefs.get(prefKey("nestedTags.tab"), true)),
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
  doc.querySelector(`#item-tree-main-default-row-${ratedRow} .zest-stars`)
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
  dev.itemFilter.setItemFilter(win, "phase-e-foreign", (items) => items);
  await delay(300);
  const ours = p.getItems;
  const foreign = async function (...a) {
    return await ours.apply(this, a);
  };
  foreign.__foreignMark = true;
  p.getItems = foreign;
  dev.itemFilter.setItemFilter(win, "phase-e-foreign", null);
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

/* ---------- 6d2. the recommended layout leaves the title readable --------- */
{
  const listWidth = doc.getElementById("zotero-items-tree")?.clientWidth;
  await dev.viewGroups.applyRecommendedLayout(win);
  await delay(900);
  const cell = doc.querySelector("#zotero-items-tree .cell.title");
  const width = cell?.getBoundingClientRect().width ?? 0;
  check("layout.titleReadable", width >= 150, `${width} of ${listWidth} px`);
  await dev.viewGroups.restorePreviousLayout(win);
  await delay(500);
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
  rootStyle.getPropertyValue("--zest-accent").trim().toLowerCase() ===
    String(Zotero.Prefs.get(prefKey("ui.accent"), true) || "").toLowerCase(),
  rootStyle.getPropertyValue("--zest-accent").trim(),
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
await setTheme(true);
const dark = resolve("var(--zest-accent-strong)");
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
  const legacyDefaultFields = dev.rankDisplay.rankFieldsForDisplay([
    "sciUp",
    "sciif",
    "sci",
  ]);
  const defaultFields = dev.rankDisplay.rankFieldsForDisplay([
    "sciUp",
    "sci",
    "sciif",
  ]);
  const customFields = dev.rankDisplay.rankFieldsForDisplay(["sciUp", "sci"]);
  const expectedDefaultFields = chineseUI
    ? "sciUp,sci,sciif"
    : "sci,sciUp,sciif";
  check(
    "rank.displayOrderFollowsLocale",
    legacyDefaultFields.join(",") === expectedDefaultFields &&
      defaultFields.join(",") === expectedDefaultFields &&
      customFields.join(",") === "sciUp,sci",
    `${Zotero.locale}: legacy=${legacyDefaultFields.join(" ")} current=${defaultFields.join(" ")}`,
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
    "rank.defaultFallsBackToHistoricalCAS",
    dev.rankDisplay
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
    "rank.invalidXRDoesNotSuppressFallback",
    dev.rankDisplay
      .rankFieldsForDisplay(fields, {
        ...record,
        values: [{ ...xr, value: "医学99区" }, cas],
      })
      .includes("sciUp"),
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
    await dev.reveal.clearZestFilters(win);
    await win.ZoteroPane.selectItem(item.id);
    await delay(900);
    setPref("info.enable", false);
    await delay(150);
    check(
      "info.disabledPanelHidden",
      ![...doc.querySelectorAll(".zest-info")].some(
        (el) => el.getClientRects().length,
      ),
    );
    setPref("info.enable", true);
    await delay(250);
    const button = doc.querySelector(".zest-affiliations-fetch");
    check("info.sameItemCanReopen", !!button?.getClientRects().length);
    check("info.affiliationsDefaultOffline", requests === 0 && !!button);
    const link = doc.querySelector(".zest-info-link");
    const linkStyle = link && win.getComputedStyle(link);
    const visibleInfo = [...doc.querySelectorAll(".zest-info")].find(
      (el) => el.getClientRects().length,
    );
    const keyRow = visibleInfo?.querySelector(".zest-info-citation-key");
    const keyValue = keyRow?.querySelector(".zest-info-citation-key-value");
    const keyCopy = keyRow?.querySelector("button");
    check(
      "info.emptyCitationKeyShowsExplainedDisabledPlaceholder",
      !!keyRow?.getClientRects().length &&
        keyValue?.classList.contains("zest-info-placeholder") &&
        !!keyValue?.textContent.trim() &&
        !!keyValue?.title &&
        !!keyValue?.getAttribute("aria-label") &&
        keyCopy?.disabled === true &&
        !keyRow.querySelector('input,textarea,[contenteditable="true"]'),
    );
    const clipboard = Zotero.Utilities.Internal.copyTextToClipboard;
    let emptyCopies = 0;
    try {
      Zotero.Utilities.Internal.copyTextToClipboard = () => emptyCopies++;
      keyCopy?.click();
      check(
        "info.emptyCitationKeyCannotCopyGenerateOrWriteFields",
        emptyCopies === 0 &&
          !dev.citationKey.citationKeyOf(item) &&
          item.getField("citationKey") === keyBefore.citationKey &&
          item.getField("extra") === keyBefore.extra &&
          item.key === keyBefore.key,
      );
    } finally {
      Zotero.Utilities.Internal.copyTextToClipboard = clipboard;
    }
    const rounded = [button, link, keyCopy, doc.getElementById("zest-tb-menu")];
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
        rounded.every((element) => {
          if (!element) return false;
          const style = win.getComputedStyle(element);
          return corners.every((corner) =>
            style[corner]
              .split(/\s+/)
              .every((value) => parseFloat(value) === radius),
          );
        }),
      `radius=${radius}; controls=${rounded.filter(Boolean).length}`,
    );
    check(
      "info.linkSpacingAndSubtleBorder",
      linkStyle?.margin === "0px" &&
        linkStyle.borderTopWidth === "1px" &&
        linkStyle.borderTopColor !== linkStyle.color,
    );
    const input = doc.querySelector(".zest-info-input");
    const inputStyle = input && win.getComputedStyle(input);
    check(
      "info.remarkAlignedToContentColumn",
      inputStyle?.margin === "0px" &&
        input.getBoundingClientRect().right <=
          input.parentElement.getBoundingClientRect().right + 1,
    );
    button?.click();
    await delay(600);
    check(
      "info.affiliationsManualFetch",
      requests === 1 &&
        doc
          .querySelector(".zest-info")
          ?.textContent.includes("Zest Probe Institute"),
    );
    // Exercise Zotero's real item modify notification. Calling our refresh
    // helper here would mask a missing notifier subscription in the plugin.
    item.setField("citationKey", "ZestNotifierProbe");
    await item.saveTx();
    await delay(300);
    check(
      "info.savedCitationKeyRefreshesWithoutReselection",
      doc.querySelector(".zest-info-citation-key-value")?.textContent ===
        "ZestNotifierProbe" &&
        doc.querySelector(".zest-info-citation-key button")?.disabled === false,
    );
    item.setField("citationKey", "");
    await item.saveTx();
    await delay(300);
    check(
      "info.clearedCitationKeyRefreshesWithoutReselection",
      !!doc.querySelector(".zest-info-citation-key .zest-info-placeholder") &&
        doc.querySelector(".zest-info-citation-key button")?.disabled ===
          true &&
        item.getField("extra") === keyBefore.extra,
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
    setPref("graph.mode", "related");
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
      "<jats:sec><jats:title>Conclusions</jats:title><jats:p>The full conclusion is retained without modifying Zotero fields.</jats:p></jats:sec>" +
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
    let sizedBody;
    let previousStyle;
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
    const visibleBody = () =>
      [...doc.querySelectorAll(".zest-info")].find(
        (body) => body.getClientRects().length,
      );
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
      await dev.reveal.clearZestFilters(win);
      await win.ZoteroPane.selectItem(item.id);
      await delay(900);
      let body = visibleBody();
      const empty = body?.querySelector(".zest-info-abstract-empty");
      const button = body?.querySelector(".zest-abstract-fetch");
      check(
        "abstract.emptyStateIsOffline",
        !empty &&
          !body?.querySelector(".zest-info-abstract-text") &&
          !body?.querySelector(".zest-info-abstract-note") &&
          !body?.querySelector(".zest-abstract-translate") &&
          !!button?.getClientRects().length &&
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
      body = visibleBody();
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
      const authorToggle = body?.querySelector(
        ".zest-info-authors-block > .zest-info-metadata-toggle",
      );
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
      dev.infoSection.refreshInfoSections(item.id);
      await delay(100);
      body = visibleBody();
      check(
        "info.authorsSameItemRefreshKeepsExpanded",
        expandedAuthors &&
          body
            ?.querySelector(
              ".zest-info-authors-block > .zest-info-metadata-toggle",
            )
            ?.getAttribute("aria-expanded") === "true" &&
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
      dev.infoSection.refreshInfoSections(item.id);
      await delay(100);
      body = visibleBody();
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
      const bibliography = body?.querySelector(".zest-info-bibliography");
      const bibliographyChildren = [...(bibliography?.children || [])];
      const titleIndex = bibliographyChildren.findIndex((node) =>
        node.classList.contains("zest-info-heading"),
      );
      const sourceIndex = bibliographyChildren.findIndex((node) =>
        node.classList.contains("zest-info-source"),
      );
      const authorsIndex = bibliographyChildren.findIndex((node) =>
        node.classList.contains("zest-info-authors-block"),
      );
      const citationKeyIndex = bibliographyChildren.findIndex((node) =>
        node.classList.contains("zest-info-citation-key"),
      );
      check(
        "info.sourceBeforeAuthors",
        titleIndex >= 0 &&
          citationKeyIndex === titleIndex + 1 &&
          sourceIndex === citationKeyIndex + 1 &&
          authorsIndex > sourceIndex &&
          !!bibliographyChildren[sourceIndex].querySelector(
            ".zest-info-venue-name",
          )?.textContent,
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
      dev.infoSection.refreshInfoSections(item.id);
      await delay(200);
      body = visibleBody();
      check(
        "abstract.structuredTranslationStopsAtRealFields",
        dev.extra.getExtraBlockText(translatedExtra, ["abstractTranslation"])
          ?.value === translated &&
          !body?.textContent.includes("已有译文") &&
          body?.querySelectorAll(".zest-info-abstract-text").length === 1 &&
          body
            .querySelector(".zest-info-abstract-text")
            ?.textContent.includes(resultTail) &&
          !body.querySelector(".zest-info-abstract-original") &&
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
          visibleBody()
            ?.querySelector(".zest-info-abstract-text")
            ?.getAttribute("data-language") === "translation"
        )
          break;
      }
      body = visibleBody();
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
          !translationText.textContent.includes(resultTail) &&
          !body.querySelector(".zest-info-abstract-note"),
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
      body = visibleBody();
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
      body = visibleBody();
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
      body = visibleBody();
      const details = body?.querySelector(".zest-info-abstract");
      if (details) details.open = false;
      await delay(75);
      dev.infoSection.refreshInfoSections(item.id);
      await delay(100);
      body = visibleBody();
      check(
        "abstract.sameItemRefreshKeepsDisclosure",
        body?.querySelector(".zest-info-abstract")?.open === false,
      );
      const freshDetails = body?.querySelector(".zest-info-abstract");
      if (freshDetails) freshDetails.open = true;
      await delay(50);
      sizedBody = body;
      previousStyle = sizedBody?.getAttribute("style");
      sizedBody?.style.setProperty("width", "320px", "important");
      sizedBody?.style.setProperty("max-width", "320px", "important");
      sizedBody?.style.setProperty("min-width", "0", "important");
      sizedBody?.style.setProperty("box-sizing", "border-box", "important");
      await delay(75);
      const bounds = sizedBody?.getBoundingClientRect();
      const layoutNodes = [
        ...(sizedBody?.querySelectorAll(
          ".zest-info-card, .zest-info-row, .zest-info-input, .zest-info-links, .zest-info-link",
        ) || []),
      ];
      const input = sizedBody?.querySelector(".zest-info-input");
      check(
        "abstract.narrowCardsAndRemarkDoNotOverflow",
        !!bounds &&
          Math.abs(bounds.width - 320) <= 1 &&
          sizedBody.scrollWidth <= sizedBody.clientWidth + 1 &&
          input?.localName === "textarea" &&
          layoutNodes.length > 4 &&
          layoutNodes.every((node) => {
            const rect = node.getBoundingClientRect();
            return (
              rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
            );
          }),
      );
      const metadataRows = [
        ...(sizedBody?.querySelectorAll(".zest-info-metadata") || []),
      ];
      check(
        "info.metadataUsesFullWidth",
        metadataRows.length === 3 &&
          metadataRows.every((row) => {
            const value = row.querySelector(":scope > .zest-info-value");
            const key = row.querySelector(":scope > .zest-info-key");
            if (!value || !key) return false;
            const style = win.getComputedStyle(value);
            const rowBounds = row.getBoundingClientRect();
            const valueBounds = value.getBoundingClientRect();
            return (
              style.gridColumnStart === "1" &&
              style.gridColumnEnd === "-1" &&
              style.gridRowStart === "2" &&
              Math.abs(valueBounds.left - rowBounds.left) <= 1 &&
              Math.abs(valueBounds.right - rowBounds.right) <= 1 &&
              valueBounds.top >= key.getBoundingClientRect().bottom - 1
            );
          }),
      );
      const stars = [...(sizedBody?.querySelectorAll(".zest-info-star") || [])];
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
      const regions = [
        ...sizedBody.querySelectorAll(
          ":scope > .zest-info-bibliography, :scope > .zest-info-abstract, :scope > .zest-info-workspace, :scope > .zest-info-open",
        ),
      ];
      check(
        "abstract.readingOrderAndPreviewBoundary",
        regions.length === 4 &&
          regions[0].classList.contains("zest-info-bibliography") &&
          regions[1].classList.contains("zest-info-abstract") &&
          regions[2].classList.contains("zest-info-workspace") &&
          regions[3].classList.contains("zest-info-open") &&
          !body.querySelector(".zest-info-abstract-note") &&
          !body.querySelector(".zest-info-abstract-original") &&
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
      dev.infoSection.refreshInfoSections(item.id);
      await delay(100);
      body = visibleBody();
      const refreshedInput = body?.querySelector(".zest-info-input");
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
      dev.infoSection.refreshInfoSections(item.id);
      await delay(100);
      body = visibleBody();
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
      dev.infoSection.refreshInfoSections(item.id);
      await delay(100);
      body = visibleBody();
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
        if (sizedBody?.isConnected) {
          if (previousStyle === null) sizedBody.removeAttribute("style");
          else sizedBody.setAttribute("style", previousStyle || "");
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

/* ---------- graph controls: layout and keyboard interaction ---------- */
{
  const wasVisible = dev.graphPane.isGraphVisible(win);
  setPref("graph.mode", "related");
  const first = await mk({ title: "phase-e graph keyboard first" });
  const second = await mk({ title: "phase-e graph keyboard second" });
  trash.push(first, second);
  first.addRelatedItem(second);
  await first.saveTx();
  await dev.reveal.clearZestFilters(win);
  await win.ZoteroPane.selectItem(first.id);
  dev.graphPane.hideGraphPane(win);
  dev.graphPane.showGraphPane(win);
  await delay(1200);
  const pane = doc.querySelector(".zest-graph-pane");
  check(
    "graph.statusHasOwnRow",
    !!pane?.querySelector(".zest-graph-footer .zest-graph-status"),
  );
  check(
    "graph.savedLinksNeedNoFallback",
    pane?.querySelector(".zest-graph-try-mixed")?.hidden === true,
  );
  const scopeButtons = pane?.querySelectorAll(".zest-graph-range button");
  check(
    "graph.scopeIsLocalAndAccessible",
    scopeButtons?.length === 2 &&
      scopeButtons[1].getAttribute("aria-pressed") === "true",
  );
  const modes = pane?.querySelector(".zest-graph-modes");
  check(
    "graph.combinedIsOptIn",
    modes?.children.length === 5 &&
      modes.children[0].getAttribute("aria-pressed") === "true" &&
      modes.children[4].getAttribute("aria-pressed") === "false",
  );
  const fitButton = pane?.querySelector(".zest-graph-fit");
  check("graph.fitViewControl", !!fitButton?.textContent && !!fitButton?.title);
  fitButton?.click();
  check(
    "graph.selectedModeAccessible",
    modes?.querySelectorAll('[aria-pressed="true"]').length === 1,
  );
  const activeMode = modes?.querySelector('[aria-pressed="true"]');
  const inactiveMode = modes?.querySelector('[aria-pressed="false"]');
  check(
    "graph.segmentedControlsHaveOwnSpacing",
    !!activeMode &&
      !!inactiveMode &&
      win.getComputedStyle(activeMode).margin === "0px" &&
      win.getComputedStyle(activeMode).backgroundColor !==
        win.getComputedStyle(inactiveMode).backgroundColor,
  );
  const nodes = [...(pane?.querySelectorAll(".zest-graph-node") || [])];
  check(
    "graph.singleKeyboardEntry",
    nodes.length > 1 &&
      nodes.filter((node) => node.getAttribute("tabindex") === "0").length ===
        1,
  );
  const initial = nodes.find((node) => node.getAttribute("tabindex") === "0");
  initial?.focus({ preventScroll: true });
  initial?.dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
  );
  check(
    "graph.keyboardMovesFocus",
    !!initial &&
      doc.activeElement !== initial &&
      nodes.includes(doc.activeElement),
  );
  const selected = doc.activeElement;
  selected?.dispatchEvent(
    new win.KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    }),
  );
  const back = pane?.querySelector(".zest-graph-back");
  check(
    "graph.keyboardPinsNeighborhood",
    selected?.getAttribute("aria-pressed") === "true" && back?.hidden === false,
  );
  selected?.dispatchEvent(
    new win.KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
  check(
    "graph.escapeRestoresOverview",
    selected?.getAttribute("aria-pressed") === "false" && back?.hidden === true,
  );
  if (!wasVisible) dev.graphPane.hideGraphPane(win);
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
    dev.toolbarMenu.installToolbarMenu(win);
    check(
      "toolbar.repairsLegacySweep",
      dev.toolbarMenu.toolbarMenuInstalled(win) &&
        doc.querySelectorAll("#zest-tb-menu").length === 1,
    );
  } finally {
    dev.toolbarMenu.installToolbarMenu(win);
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

/* ---------- hidden graph work stops even when items have no creators ---------- */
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
  check("graph.creatorlessScanYieldsAndCancels", cancelled && reads === 1);
  let graphReads = 0;
  await dev.graphBuild.buildGraph(
    [
      {
        isRegularItem() {
          graphReads++;
          return true;
        },
      },
    ],
    "author",
    { maxNodes: 250, shouldContinue: () => false },
  );
  check("graph.cancelledBuildDoesNotReadItems", graphReads === 0);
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
  const owner = (name) => ({
    openDialog(...args) {
      const dialog = win.openDialog(...args);
      windows.push(dialog);
      return dialog;
    },
    ZoteroPane: { selectItem: (id) => located.push([name, id]) },
  });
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
    dev.stats.openStatsDialog(a);
    dev.stats.openStatsDialog(b);
    const locate = (w) =>
      w?.document.querySelector(`[data-focus="resume-${item.id}"]`);
    await waitForMatrix(
      () => windows.length === 2 && windows.every(locate),
      "statistics windows",
    );
    locate(windows[1]).click();
    await delay(50);
    check(
      "stats.resumeUsesRequestingWindow",
      located.length === 1 &&
        located[0][0] === "B" &&
        located[0][1] === item.id,
    );
    windows[0].close();
    await delay(50);
    dev.stats.openStatsDialog(b);
    check(
      "stats.closingOneKeepsOther",
      windows.length === 2 && !!locate(windows[1]),
    );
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

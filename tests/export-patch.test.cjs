const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

function load(Zotero, prefs = { enabled: true }) {
  return createHarness({
    globals: { Zotero },
    mocks: {
      "src/utils/prefs.ts": { getPref: () => prefs.enabled },
      "src/reading/status.ts": {
        STATUS_KEYS: ["Read_Status"],
        STATUS_DATE_KEYS: ["Read_Status_Date"],
      },
      "src/columns/rating.ts": { RATING_KEYS: ["Rating"] },
      "src/columns/remark.ts": { REMARK_KEYS: ["Remark"] },
      "src/reading/notes.ts": {
        QUESTION_KEYS: ["Research_Question"],
        VALUE_KEYS: ["Research_Value"],
      },
    },
  }).load("src/modules/exportPatch.ts");
}

for (const ordering of ["retire-first", "install-first"]) {
  test(`export upgrade keeps foreign behavior and current stripping: ${ordering}`, () => {
    const native = function (suffix) {
      return { extra: this.extra + suffix };
    };
    const target = {
      itemToExportFormat: native,
      extra: "User note\nRating: 5",
    };
    const Zotero = { Utilities: { Internal: target } };
    const a = load(Zotero);
    const b = load(Zotero);
    a.installExportPatch();
    const oldWrapper = target.itemToExportFormat;
    const foreign = function (...args) {
      return { ...oldWrapper.apply(this, args), foreign: true };
    };
    target.itemToExportFormat = foreign;
    if (ordering === "retire-first") a.uninstallExportPatch();
    b.installExportPatch();
    const current = target.itemToExportFormat;
    b.installExportPatch();
    assert.equal(target.itemToExportFormat, current);
    if (ordering === "install-first") a.uninstallExportPatch();
    const result = target.itemToExportFormat("\nOther: kept");
    assert.equal(result.extra, "User note\nOther: kept");
    assert.equal(result.foreign, true);
    assert.equal(target.extra, "User note\nRating: 5");
    b.uninstallExportPatch();
    assert.equal(target.itemToExportFormat, foreign);
    assert.equal(target.itemToExportFormat("").extra, target.extra);
    b.installExportPatch();
    // Removing the final owned line leaves the user's preceding delimiter.
    assert.equal(target.itemToExportFormat("").extra, "User note\n");
    b.uninstallExportPatch();
  });
}

test("legacy global marker cannot prevent a new export patch installing", () => {
  const native = () => ({ extra: "User note\nRating: 4" });
  const target = {
    itemToExportFormat: native,
    __zestOrigItemToExportFormat: native,
  };
  const patch = load({ Utilities: { Internal: target } });
  patch.installExportPatch();
  assert.equal(target.itemToExportFormat().extra, "User note\n");
  patch.uninstallExportPatch();
  assert.equal(target.itemToExportFormat, native);
});

test("export wrappers retire per installation and never restore over a foreign hook", () => {
  const native = () => ({ extra: "Rating: 2" });
  const target = { itemToExportFormat: native };
  const patch = load({ Utilities: { Internal: target } });
  patch.installExportPatch();
  const first = target.itemToExportFormat;
  const foreign = () => ({ ...first(), foreign: true });
  target.itemToExportFormat = foreign;
  patch.installExportPatch();
  patch.uninstallExportPatch();
  assert.equal(target.itemToExportFormat, foreign);
  assert.equal(foreign().extra, "Rating: 2");
  patch.installExportPatch();
  assert.equal(foreign().extra, "Rating: 2");
  assert.equal(target.itemToExportFormat().extra, "");
});

// The real key lists, so a field Zest adds later cannot be missed by a mock.
function exportedExtra(extra, enabled = true) {
  const target = { itemToExportFormat: () => ({ extra }) };
  const Zotero = { Utilities: { Internal: target } };
  const patch = createHarness({
    globals: { Zotero },
    mocks: {
      "src/utils/prefs.ts": { getPref: () => enabled },
      "src/utils/timers.ts": {},
    },
  }).load("src/modules/exportPatch.ts");
  patch.installExportPatch();
  return target.itemToExportFormat().extra;
}

for (const key of ["Remark", "remark", "简记"]) {
  test(`a private remark stays out of exported references: ${key}`, () => {
    const extra = `Publisher note\r\n${key}: weak controls, do not cite\r\n\r\nPMID: 1\n`;
    assert.equal(exportedExtra(extra), "Publisher note\r\n\r\nPMID: 1\n");
    assert.equal(exportedExtra(extra, false), extra);
  });
}

test("every spelling of an owned line is stripped, other fields are not", () => {
  assert.equal(
    exportedExtra(
      "rate: 4\nRead_Status: Read\nRating: 5\nRemark: a\nRead_Status_Date: 2026-01-01\n简记: b\nGSCC: 0000012\nCitations: 42 (Crossref) [2026-08-18]\nRemarkable: kept",
    ),
    "GSCC: 0000012\nCitations: 42 (Crossref) [2026-08-18]\nRemarkable: kept",
  );
});

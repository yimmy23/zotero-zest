/**
 * Phase F probe — run inside the DEV Zotero instance:
 *   scripts/dev-eval.sh -f scripts/phase-f-probe.js
 *
 * Covers the read status that comes from the reading record and the picker that
 * overrules it, which value stands for a journal's impact factor, and what was
 * taken out for good (nothing registered in the reader, no type-filter menu).
 * Creates and deletes its own probe items, restores every preference it
 * touches, never talks to the network.
 */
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
const mk = async (fields) => {
  const item = new Zotero.Item("journalArticle");
  item.libraryID = 1;
  for (const [k, v] of Object.entries(fields)) item.setField(k, v);
  await item.saveTx();
  return item;
};
const trash = [];

/* ---------- 1. derived status: nothing to read → no opinion ---------- */
setPref("status.derive", true);
const bare = await mk({ title: "phase-f bare" });
trash.push(bare);
let eff = dev.status.effectiveStatus(bare);
check(
  "status.bare.none",
  eff.source === "none" && eff.status === "",
  JSON.stringify(eff),
);

/* ---------- 2. a set status wins, and clears back to automatic ---------- */
await dev.status.setReadStatus(bare, "To Read");
eff = dev.status.effectiveStatus(bare);
check("status.manual", eff.source === "manual" && eff.status === "To Read");
check(
  "status.extra.line",
  /^Read_Status: To Read$/m.test(bare.getField("extra")) &&
    /^Read_Status_Date: /m.test(bare.getField("extra")),
);
await dev.bulk.setStatusForAll([bare], null);
eff = dev.status.effectiveStatus(bare);
check(
  "status.cleared",
  eff.source === "none" && !/Read_Status/.test(bare.getField("extra")),
);

/* ---------- 3. derived from the reading record ---------- */
const read = await mk({ title: "phase-f read" });
trash.push(read);
dev.readingStore.addSample(read.libraryID, read.key, "", 0, 40, 0);
await delay(100);
eff = dev.status.effectiveStatus(read);
check(
  "status.auto.inProgress",
  eff.source === "auto" && eff.status === "In Progress",
  JSON.stringify(eff),
);
// enough pages + minutes → Read (thresholds from prefs)
setPref("statusAuto.readThreshold", 50);
setPref("statusAuto.minMinutes", 1);
for (let p = 0; p < 4; p++)
  dev.readingStore.addSample(read.libraryID, read.key, "", p, 20, 4);
await delay(100);
eff = dev.status.effectiveStatus(read);
check(
  "status.auto.read",
  eff.source === "auto" && eff.status === "Read",
  JSON.stringify(eff),
);
setPref("status.derive", false);
eff = dev.status.effectiveStatus(read);
check("status.derive.off", eff.source === "none");
setPref("status.derive", true);

/* ---------- 4. the Status column: dot, words, and the picker that writes ---------- */
const view = win.ZoteroPane.itemsView;
await delay(400);
const rowOf = (item) => {
  for (let i = 0; i < view.rowCount; i++)
    if (view.getRow(i).ref?.id === item.id) return i;
  return -1;
};
const rowIdx = rowOf(read);
if (rowIdx < 0) {
  out.notes.push("status.column: probe item not in the current view — skipped");
} else {
  view.ensureRowIsVisible(rowIdx);
  await delay(200);
  const cellOf = () =>
    doc.querySelector(
      `#item-tree-main-default-row-${rowOf(read)} .cell.zest-status`,
    );
  const picture = (node) => {
    const css = node && win.getComputedStyle(node);
    return css
      ? {
          fill: css.backgroundColor,
          line: `${css.borderTopWidth} ${css.borderTopStyle}`,
          ink: css.borderTopColor,
        }
      : null;
  };
  // Zotero selects what has just been added
  view.selection.clearSelection();
  await delay(200);
  const dot = cellOf()?.querySelector(".zest-status-dot");
  const drawn = picture(dot);
  check(
    "status.column.readIsAFullDot",
    !!drawn &&
      dot.classList.contains("zest-status-read") &&
      drawn.fill === drawn.ink &&
      drawn.fill !== "rgba(0, 0, 0, 0)",
    JSON.stringify(drawn),
  );
  const wordsAndRow = () => {
    const cell = cellOf();
    const words = cell?.querySelector(".cell-text");
    return {
      automatic: !!words?.classList.contains("zest-status-auto-text"),
      text: words?.textContent,
      ink: words && win.getComputedStyle(words).color,
      row: cell && win.getComputedStyle(cell.closest(".row")).color,
    };
  };
  const quiet = wordsAndRow();
  check(
    "status.column.derivedWordsAreQuieter",
    quiet.automatic &&
      quiet.text === dev.status.statusLabel("Read") &&
      quiet.ink !== quiet.row,
    JSON.stringify(quiet),
  );
  await view.selectItems([read.id]);
  await delay(200);
  const chosen = wordsAndRow();
  check(
    "status.column.selectedRowIsReadable",
    chosen.automatic && chosen.ink === chosen.row,
    JSON.stringify(chosen),
  );
  const press = (type) =>
    new win.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      view: win,
      screenX: 300,
      screenY: 300,
    });
  // selecting a row draws it anew
  for (const type of ["mousedown", "mouseup"])
    cellOf()?.querySelector(".zest-status-dot")?.dispatchEvent(press(type));
  await delay(300);
  const popup = doc.querySelector("#zest-popupset menupopup");
  const labels = popup
    ? [...popup.querySelectorAll("menuitem")].map((m) =>
        m.getAttribute("label"),
      )
    : [];
  check(
    "status.picker.opens",
    !!popup && ["open", "showing"].includes(popup.state) && labels.length === 7,
    labels.join(" | "),
  );
  const choices = popup
    ? [...popup.querySelectorAll('menuitem[type="radio"]')]
    : [];
  const checked = choices.find((m) => m.getAttribute("checked") === "true");
  check(
    "status.picker.checked",
    checked?.getAttribute("label") === dev.status.statusLabel("Read"),
  );
  check(
    "status.picker.everyStatusHasItsDot",
    choices.length === 5 &&
      new Set(choices.map((m) => m.getAttribute("image"))).size === 5 &&
      choices.every((m) => /^data:image\/svg/.test(m.getAttribute("image"))),
  );
  choices[1]?.dispatchEvent(new win.Event("command", { bubbles: true })); // To Read
  popup?.hidePopup?.();
  await delay(800);
  check(
    "status.picker.writes",
    dev.status.getReadStatus(read) === "To Read",
    dev.status.getReadStatus(read),
  );
  check("status.picker.closed", !doc.querySelector("#zest-popupset menupopup"));
  const set = picture(cellOf()?.querySelector(".zest-status-dot"));
  check(
    "status.column.setStatusIsShownAtOnce",
    !!set &&
      set.fill !== set.ink &&
      !cellOf().querySelector(".zest-status-auto-text") &&
      cellOf().querySelector(".cell-text").textContent ===
        dev.status.statusLabel("To Read"),
    JSON.stringify(set),
  );
  await dev.bulk.setStatusForAll([read], null);
}

/* ---------- 5. IF metric resolution ---------- */
const metricRecord = {
  key: "probe:if",
  name: "IF probe",
  updated: Date.now(),
  values: [{ field: "sciif", value: "6.8", source: "dataset" }],
};
const metric = dev.impactFactor.resolveImpactFactor(metricRecord, "missing");
check(
  "if.valueAndSource",
  metric?.value === 6.8 &&
    metric.field === "sciif" &&
    metric.source === "dataset",
);
check("if.noInventedPercentile", metric?.jcr === undefined);
check(
  "if.retiredStyleIsCleared",
  Zotero.Prefs.get(prefKey("if.style"), true) === undefined &&
    Zotero.Prefs.get(prefKey("if.progress"), true) === undefined,
);

/* ---------- 6. removals ---------- */
check("removed.typeFilter", !dev.typeFilter);
check("removed.colorSchemes", !dev.colorSchemes);
const listeners = (Zotero.Reader._registeredListeners || [])
  .filter((l) => l.pluginID === "zest@zotero-zest.app")
  .map((l) => l.type);
check("reader.noListeners", listeners.length === 0, listeners.join(","));

/* ---------- restore ---------- */
for (const [name, value] of saved) {
  if (value === undefined) Zotero.Prefs.clear(prefKey(name), true);
  else Zotero.Prefs.set(prefKey(name), value, true);
}
for (const item of trash) {
  try {
    await dev.readingStore.clearItem(item.libraryID, item.key);
    await item.eraseTx();
  } catch (e) {
    out.notes.push(`cleanup failed: ${e}`);
  }
}
out.summary = `${out.ok.length} ok · ${out.fail.length} fail`;
return JSON.stringify(out, null, 1);

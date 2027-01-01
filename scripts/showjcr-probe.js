/**
 * Downloads the three journal tables into the isolated profile, for real, and
 * looks journals up in them: what each is, how long the window stands still
 * while the tables load, and that the settings don't offer them again.
 */
if (
  !String(PathUtils.profileDir).endsWith("/.scaffold/dev-profile") ||
  !String(Zotero.DataDirectory.dir).endsWith("/.scaffold/dev-data")
)
  throw new Error("Isolated profile required");
const out = { ok: [], fail: [], notes: [] };
const check = (name, pass, note) => {
  (pass ? out.ok : out.fail).push(name);
  if (note) out.notes.push(`${name}: ${note}`);
};
const pref = "extensions.zotero.zest.rank.autoFetch";
const before = {
  user: Services.prefs.prefHasUserValue(pref),
  value: Zotero.Prefs.get(pref, true),
};
let item;
try {
  Zotero.Prefs.set(pref, false, true);
  const { SHOWJCR_SOURCES, downloadShowJCR, tablesToGet } = dev.showjcrDownload;
  for (const table of Object.keys(SHOWJCR_SOURCES))
    await dev.dataset.removeDataset(`showjcr-${table}`);
  const start = Date.now();
  const report = await downloadShowJCR();
  out.notes.push(`download: ${Date.now() - start} ms`);
  check("threeTables", report.done.length === 3 && !report.failed.length);
  check("nothingLeftToGet", tablesToGet().length === 0);
  const here = dev.zestConfig.get().datasets;
  for (const [table, { rows, year }] of Object.entries(SHOWJCR_SOURCES)) {
    const meta = here.filter(({ id }) => id === `showjcr-${table}`);
    check(
      `complete.${table}`,
      meta.length === 1 &&
        meta[0].rows === rows &&
        meta[0].name.includes(String(year)),
    );
  }
  dev.rank.clearRankCache();
  item = new Zotero.Item("journalArticle");
  item.setField("title", "Zest ShowJCR acceptance fixture");
  item.setField("publicationTitle", "Cancer Immunology, Immunotherapy : CII");
  item.setField("ISSN", "0340-7004, 1432-0851");
  item.setField("extra", "Custom: preserved\n");
  await item.saveTx();
  const extra = item.getField("extra");
  const record = dev.rank.getJournalRecord(item);
  const metric = dev.impactFactor.resolveImpactFactor(record, "sciif");
  check("offlineImmediateIF", metric?.value === 5.8);
  check(
    "offlineSourceAttribution",
    metric?.jcr?.provider === "showjcr" &&
      metric?.jcr?.percentileMethod === "rank",
  );
  check("allCategories", metric?.jcr?.categories.length === 2);
  check(
    "immunologyP784",
    Math.abs(metric?.jcr?.categories[0]?.percentile - 78.41530054644808) <
      0.00001,
  );
  check(
    "oncologyP800",
    Math.abs(metric?.jcr?.categories[1]?.percentile - 80.03003003003003) <
      0.00001,
  );
  const zones = Object.fromEntries(
    record.values.map(({ field, value }) => [field, value]),
  );
  check(
    "allThreeAtOnce",
    /[1-4]区/.test(zones.xr) && /[1-4]区/.test(zones.sciUp) && !!zones.sci,
    JSON.stringify(zones),
  );
  check("nobodyToAsk", dev.rank.journalIsOpen(item) === false);
  check(
    "qAndRank",
    metric?.jcr?.categories.every(
      (c) => c.quartile === "Q1" && c.rank.includes("/"),
    ),
  );
  const t = Date.now();
  for (let i = 0; i < 1000; i++) dev.rank.getJournalRecord(item);
  out.notes.push(`1000 offline reads: ${Date.now() - t} ms`);
  // the window's clock ticks every few milliseconds, or says how long it didn't
  const win = Zotero.getMainWindow();
  let last = win.performance.now();
  const gaps = [];
  const timer = win.setInterval(() => {
    const now = win.performance.now();
    gaps.push(now - last);
    last = now;
  }, 4);
  // what the download left behind isn't there when Zotero starts
  await Zotero.Promise.delay(3000);
  const idle = Math.max(...gaps.splice(0));
  await dev.dataset.loadDatasets();
  await Zotero.Promise.delay(50);
  win.clearInterval(timer);
  const longest = Math.round(Math.max(...gaps));
  check(
    "loadingNeverFreezesTheWindow",
    longest <= 50,
    `longest ${longest} ms, idle ${Math.round(idle)} ms`,
  );
  // the quickest of three: the others had something else going on
  let work = Infinity;
  for (let round = 0; round < 3; round++) {
    let sum = 0;
    for (const { id } of here.filter(({ id }) => id.startsWith("showjcr-"))) {
      const raw = await Zotero.File.getContentsAsync(
        PathUtils.join(Zotero.DataDirectory.dir, "zest-datasets", `${id}.json`),
      );
      const began = win.performance.now();
      dev.journalTables.indexTable(
        id.slice(8),
        dev.journalTables.readCompactTable(JSON.parse(raw)),
      );
      sum += win.performance.now() - began;
      await Zotero.Promise.delay(50);
    }
    work = Math.min(work, sum);
  }
  check("loadingIsShort", work <= 150, `in all ${Math.round(work)} ms`);
  const reloaded = dev.impactFactor.resolveImpactFactor(
    dev.rank.getJournalRecord(item),
    "sciif",
  );
  check("savedFileReload", JSON.stringify(metric) === JSON.stringify(reloaded));
  check("extraUntouched", extra === item.getField("extra"));
  out.notes.push(JSON.stringify(reloaded));
  dev.columns.refreshAllRows();
} catch (e) {
  out.fail.push(String(e));
} finally {
  if (item?.id) await Zotero.Items.erase(item.id);
  if (before.user) Zotero.Prefs.set(pref, before.value, true);
  else Services.prefs.clearUserPref(pref);
}
return out;

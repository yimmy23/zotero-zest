// Reading tracker
pref("tracker.enable", true);
pref("tracker.sampleSeconds", 5);
pref("tracker.idleSeconds", 120);
pref("tracker.flushSeconds", 15);

// Read status
// derive New / In Progress / Read from the reading record (and Zotero's own
// last-read stamp) when Extra has no status; a set status always wins
pref("status.derive", true);
// automation that WRITES the status into Extra (Reading List compatible)
pref("statusAuto.enable", true);
pref("statusAuto.readThreshold", 90);
pref("statusAuto.minMinutes", 5);

// Columns
pref("layout.seeded", false);
pref("column.reading.enable", true);
pref("column.status.enable", true);
pref("column.rating.enable", true);
// off by default: Zotero already paints the same swatches in the Title cell;
// this column is for sorting by tag and for hiding them from the title
pref("column.tags.enable", false);
pref("column.textTags.enable", true);
// Annotations column: off by default (walking every attachment costs on first sort)
pref("column.annots.enable", false);
pref("annots.style", "bar");
pref("annots.color", "");
pref("ai.enable", false);
pref("ai.service", "openai");
pref("ai.model.openai", "gpt-6.2-sol");
pref("ai.model.claude", "claude-opus-5-6");
pref("ai.model.deepseek", "deepseek-v4-pro");
pref("ai.model.ollama", "");
pref("ai.model.lmstudio", "");
pref("ai.url.ollama", "http://localhost:11434");
pref("ai.url.lmstudio", "http://localhost:1234");
pref("matrix.layout", "papers");
pref("matrix.colorNames", "{}");

// Accent colour for every Zest surface. The other colour preferences are empty
// unless the user set one before Zest had a palette of its own.
pref("ui.accent", "#3B6FD8");
// the winter surprise: on until it has come once. Refs has the same switch,
// and they go together
pref("snow", true);
// Reading dashboard targets; editable only by the user in its goal controls.
pref("stats.dailyGoalMinutes", 30);
pref("stats.weeklyGoalDays", 5);
// the Reading column: grid, row, curve or time
pref("reading.look", "grid");
pref("heat.color", "");
pref("titleDecor.unreadBold", true);
pref("titleDecor.unreadIncludesEmpty", false);

// Tags
pref("tags.hideInTitle", false);
pref("textTags.match", "#");
pref("textTags.color", "");
// which hue each top-level tag was given, so that it keeps it
pref("tags.hues", "{}");

// Rating
pref("rating.mark", "★");
pref("rating.option", "★");
pref("rating.color", "");
pref("rating.extraKey", "rate");
pref("rating.display", "column");

// Network (used by ranking / citation sources)
pref("network.email", "");
pref("network.cacheTTLHours", 168);

// Read-status automation: also mark items WITHOUT any status as In Progress
pref("statusAuto.markEmpty", false);
// Strip Read_Status / Read_Status_Date / Rating / Remark lines from exported Extra
pref("extra.stripOnExport", true);

// Who translates abstracts: auto (the service chosen in Translate for Zotero,
// else Microsoft's, else Google in Translate for Zotero), plugin or microsoft
pref("translate.service", "auto");

// Nested tag tree
pref("nestedTags.show", false);
pref("nestedTags.tab", "tree");
pref("nestedTags.linkSymbol", "/");
pref("nestedTags.sort", "az");
pref("nestedTags.matchChildTags", true);

// Journal rank / impact factor
// Off here, and switched on once in a new profile (src/features.ts). Shipping
// them switched on would also bring them back for whoever switched them off:
// Zotero doesn't keep a choice that is the same as what ships.
pref("column.pubtags.enable", false);
pref("column.if.enable", false);
pref("column.venue.enable", false);
// XinRui is the zone that shows; CAS (sciUp) only when the reader adds it.
pref("rank.fields", "xr, sci, sciif");
pref("rank.sortBy", "");
pref("rank.map", "");
pref("rank.colors", "");
pref("rank.defaultColor", "");
pref("rank.ttlDays", 30);
pref("rank.useEasyScholar", true);
pref("rank.useOpenAlex", true);
// off by default: fetching journal ranks talks to third-party APIs, so the
// user opts in (local datasets and the cache work without it)
pref("rank.autoFetch", false);
// a line above the list while the journal tables are missing, until it is
// answered with no
pref("rank.offerTables", true);
// IF column
pref("if.field", "sciif");
pref("if.standardOnly", false);

// Author columns (all off by default; Zotero's own Creator column stays)
pref("column.authors.enable", false);
pref("column.firstAuthor.enable", false);
pref("column.lastAuthor.enable", false);
pref("authors.preset", "first3");
pref("authors.count", 3);
pref("authors.order", "auto");
pref("authors.given", "full");
pref("authors.initialsDot", true);
pref("authors.markLast", false);
pref("authors.lastMark", "†");
pref("authors.selfNames", "");
// "" = per script pair (、 between two CJK names, ", " otherwise)
pref("authors.separator", "");
// "" = Zotero's own localized "et al."
pref("authors.etAl", "");
// marker where names were left out ("" = …)
pref("authors.omitted", "");

// Citation counts (fetched on request only, never automatically)
// off here for the same reason as column.pubtags.enable
pref("column.citations.enable", false);
// only while the plugin Refs is there to count
pref("column.within.enable", true);
pref("cite.useCrossref", true);
pref("cite.useOpenAlex", true);
pref("cite.useSemanticScholar", false);
pref("cite.staleDays", 90);

// Remark column and the sections of the item pane
pref("column.remark.enable", false);
pref("reading.section", true);
pref("annots.section", true);
pref("info.enable", true);
pref("info.affiliations.autoFetch", false);
// One abstract body; translation is displayed only after an explicit click.
pref("info.abstract", true);

// how far the preferences above have been moved over from older releases
pref("migrated", 0);

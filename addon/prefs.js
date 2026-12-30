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
pref("ai.service", "paste");
pref("ai.model.openai", "gpt-6.2-sol");
pref("ai.model.claude", "claude-opus-5-6");
pref("ai.model.deepseek", "deepseek-v4-pro");
pref("ai.model.ollama", "");
pref("ai.model.lmstudio", "");
pref("ai.model.chatgpt", "");
pref("ai.token.client", "");
pref("ai.token.host", "");
pref("ai.url.ollama", "http://localhost:11434");
pref("ai.url.lmstudio", "http://localhost:1234");
pref("matrix.layout", "papers");
pref("matrix.colorNames", "{}");

// Reading heat (Reading column + optional title decoration)
// Accent colour for every Zest surface (heat map and #tag badges have their
// own colours; the settings pane can push this one onto them)
pref("ui.accent", "#3B6FD8");
// Reading dashboard targets; editable only by the user in its goal controls.
pref("stats.dailyGoalMinutes", 30);
pref("stats.weeklyGoalDays", 5);
pref("heat.color", "#3B6FD8");
pref("heat.opacity", "0.62");
pref("titleDecor.heat", true);
pref("titleDecor.unreadBold", true);
pref("titleDecor.unreadIncludesEmpty", false);

// Tags
pref("tags.hideInTitle", false);
pref("textTags.match", "#");
pref("textTags.color", "#3B6FD8");
pref("textTags.textColor", "auto");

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

// Nested tag tree
pref("nestedTags.show", false);
pref("nestedTags.tab", "tree");
pref("nestedTags.linkSymbol", "/");
pref("nestedTags.sort", "az");
pref("nestedTags.matchChildTags", true);

// Journal rank / impact factor
// off by default: enabling it starts journal lookups for every visible row
pref("column.pubtags.enable", false);
pref("column.if.enable", false);
pref("column.venue.enable", false);
// Default partition slot: XinRui when available, otherwise CAS (sciUp).
pref("rank.fields", "xr, sci, sciif");
pref("rank.sortBy", "");
pref("rank.map", "");
pref("rank.colors", "");
pref("rank.defaultColor", "");
pref("rank.textColor", "auto");
pref("rank.opacity", "0.15");
pref("rank.ttlDays", 30);
pref("rank.useEasyScholar", true);
pref("rank.useOpenAlex", true);
// off by default: fetching journal ranks talks to third-party APIs, so the
// user opts in (local datasets and the cache work without it)
pref("rank.autoFetch", false);
pref("secret.easyscholar", "");
// IF column
pref("if.field", "sciif");
pref("if.standardOnly", false);
// percentile (IF above the JCR percentile marker) | none (number only)
pref("if.style", "percentile");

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
pref("column.citations.enable", false);
pref("cite.useCrossref", true);
pref("cite.useOpenAlex", true);
pref("cite.useSemanticScholar", false);
pref("cite.staleDays", 90);
pref("secret.semanticscholar", "");

// Remark column and the literature info panel
pref("column.remark.enable", false);
pref("info.enable", true);
pref("info.affiliations.autoFetch", false);
// One abstract body; translation is displayed only after an explicit click.
pref("info.abstract", true);

// Optional item-pane tools; hiding them never disables their standalone menus.

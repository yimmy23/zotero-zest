# ---- columns ----
column-reading = Reading
column-status = Status
column-rating = Rating
column-tags = Tags
column-texttags = #Tags
column-annots = Annotations
annots-cell-tip = { $count } annotations · { $chars } characters highlighted or commented

reading-cell-tip = { $time } read · { $read } pages seen{ $pages }

status-new = New
status-to-read = To Read
status-in-progress = In Progress
status-read = Read
status-not-reading = Not Reading
status-set-tip = Click to set the read status
status-auto-tip = Read from your reading: { $status }. Click to set it yourself
status-auto-label = { $status } (auto)
status-menu-header-none = No status
status-menu-header-auto = Now: { $status }, from your reading
status-menu-header-manual = Now: { $status }
status-menu-header-many = { $count } papers

rating-tip = Click a star to rate; click the current star again to clear
rating-title-tip = Rating: { $rating } stars, shared with the rating column and sidebar
notice-clear = Clear
label-filter-active = Showing { $count } items tagged { $label }
rating-import-title = Import star ratings
rating-import-subtitle = Review pure 1–5-star tags on selected papers. Confirmation writes to Extra without changing titles, deleting tags, or overwriting existing ratings.
rating-import-summary = { $total } selected · { $eligible } eligible · { $skipped } skipped
rating-import-col-title = Paper
rating-import-col-existing = Existing rating
rating-import-col-tags = Star tags
rating-import-col-outcome = Outcome
rating-import-outcome-ready = Ready to import as { $rating } stars
rating-import-outcome-no-tag = No pure-star tag
rating-import-outcome-conflict = Conflicting star tags; skipped
rating-import-outcome-existing = Existing rating field; preserved
rating-import-outcome-nonregular = Not a regular paper; skipped
rating-import-outcome-readonly = Read-only paper; skipped
rating-import-outcome-deleted = Deleted; skipped
rating-import-outcome-duplicate = Duplicate item; skipped
rating-import-outcome-changed = Changed since preview; skipped
rating-import-outcome-failed = Save failed
rating-import-outcome-imported = Imported
rating-import-outcome-unavailable = Temporarily unavailable; skipped
rating-import-empty = Select papers in your library before importing.
rating-import-range = { $start }–{ $end } of { $total } papers
rating-import-previous = Previous
rating-import-next = Next
rating-import-confirm = Import { $count } papers
rating-import-cancel = Close
rating-import-working = Importing…
rating-import-result = { $imported } imported · { $skipped } skipped · { $failed } failed
rating-import-closed = Import stopped. Ratings already saved are retained.

# ---- menus ----
menu-root =
    .label = Zest
menu-status =
    .label = Read Status
menu-rating =
    .label = Rating
menu-clear-reading =
    .label = Clear reading record…
menu-resume =
    .label = Continue reading
menu-notes =
    .label = Write reading notes…
menu-compare =
    .label = Compare their annotations…
menu-works =
    .label = Find their foundational works…
menu-reveal =
    .label = Show in Library
menu-refresh =
    .label = Update citations and journal data
menu-refresh-selected = Update citations and journal data of the selection
menu-settings =
    .label = Settings…
status-menu-new =
    .label = New
status-menu-to-read =
    .label = To Read
status-menu-in-progress =
    .label = In Progress
status-menu-read =
    .label = Read
status-menu-not-reading =
    .label = Not Reading
status-menu-clear =
    .label = Follow my reading
rating-menu-5 =
    .label = ★★★★★
rating-menu-4 =
    .label = ★★★★
rating-menu-3 =
    .label = ★★★
rating-menu-2 =
    .label = ★★
rating-menu-1 =
    .label = ★
rating-menu-clear =
    .label = Clear rating

# ---- batch / dialogs ----

export-title = Export reading data
export-nothing = There is no reading record to export yet
export-done = Exported the reading record of { $count ->
    [one] 1 paper
   *[other] { $count } papers
    }
import-title = Import reading data
import-busy = Importing reading records
import-mode-question = { $count ->
    [one] 1 record was
   *[other] { $count } records were
    } found. What should happen where they overlap with yours?
import-mode-max = Keep the larger
import-mode-sum = Add them up
import-parse-failed = This file can't be read: { $error }
import-nothing = There are no reading records in this file
import-result = Imported { $count ->
    [one] 1 paper
   *[other] { $count } papers
    }, { $hours } h in all{ $skipped ->
    [0] {""}
   *[other] ; { $skipped } without a matching paper
    }{ $ambiguous ->
    [0] {""}
   *[other] {" "}({ $ambiguous } with several matches)
    }
import-write-failed = Nothing was imported: the database didn't save, and your records are unchanged. { $error }

migrate-title = Import reading records from Zotero Style
migrate-scanning = Looking for Zotero Style reading records in every library
migrate-nothing = No Zotero Style reading records found ({ $parents } data items and { $notes } notes were checked)
migrate-done = Merged { $merged ->
    [one] 1 paper
   *[other] { $merged } papers
    }, { $hours } h in all. The old data is untouched
migrate-details = Details
migrate-report-line = Data items { $parents }, notes { $notes }, files { $files }, read { $parsed }, skipped { $skipped }, page numbers corrected { $offset }, paper not found { $unresolved }, several matches { $ambiguous }, merged { $merged } ({ $hours } h)
import-sum-unallocated = These histories have different page and date coverage, so their sum cannot be preserved exactly. No changes were made to this record. Use the larger-value (max) merge, or import matching page/date detail.
migrate-legacy-kept = The old notes and files are unchanged. Once everything looks right you can move “Addon Item” to the trash yourself.

db-unavailable = The reading database can't be opened. Time is kept in memory and written as soon as it opens.

# ---- nested tag tree ----
tags-view-label = Tag view
tags-search-clear = Clear search
tags-remove-selection = Remove filter: { $path }
tags-expand-all = Expand all groups
tags-collapse-all = Collapse all groups
tags-loading = Loading tags…
tags-load-failed = Tags could not be loaded
tags-retry = Retry
tags-no-results = No matching tags. Try another keyword.
tags-sort-tip = Sort order — click to cycle
tags-sort-az = Sorting: tag A→Z
tags-sort-za = Sorting: tag Z→A
tags-sort-freq-desc = Sorting: most used first
tags-sort-freq-asc = Sorting: least used first
tags-collapse-tip = Expand or collapse everything
tags-clear-tip = Clear the tag filter
tags-tab-tree = Nested
tags-tab-all = All
tags-tree-toggle =
    .label = Nested tag tree
tags-search-placeholder = Filter tags
tags-empty = No tags match the current rule
tags-row-tip = { $path } · { $items } papers · { $tags } tags in this branch
tags-menu-rename = Rename branch…
tags-menu-copy = Copy tag
tags-menu-copy-full = Copy full tag
tags-menu-color = Colour
tags-menu-color-clear = Automatic
tags-menu-emoji = Set an emoji…
tags-menu-delete = Delete tags…
tags-rename-title = Rename tag branch
tags-rename-label = New prefix for { $count } tags
tags-rename-confirm-merge = { $merges ->
    [one] 1 of the new names is already a tag. The two will be merged,
   *[other] { $merges } of the new names are already tags. They will be merged,
    } which can't be undone.
tags-rename-merge-title = Merge tags?
tags-rename-merge-button = Merge tags
tags-rename-busy = Renaming tags
tags-rename-done = Renamed { $count ->
    [one] 1 tag
   *[other] { $count } tags
    }{ $skipped ->
    [0] {""}
   *[other] ; { $skipped } could not be traced back and stayed as they are
    }
tags-rename-failed = Renaming stopped. { $count ->
    [one] 1 tag keeps its new name.
   *[other] { $count } tags keep their new names.
    }
tags-delete-title = Delete { $count ->
    [one] 1 tag
   *[other] { $count } tags
    }?
tags-delete-text = “{ $path }” and the tags under it are taken off every paper in this library. This can't be undone.
tags-delete-button = Delete tags
tags-delete-busy = Deleting tags
tags-delete-done = Deleted { $count ->
    [one] 1 tag
   *[other] { $count } tags
    }
tags-delete-failed = { $count ->
    [one] 1 tag
   *[other] { $count } tags
    } could not be deleted
tags-emoji-title = Tag emoji
tags-emoji-label = Emoji shown in front of this branch (leave empty to remove)
menu-tagtree =
    .label = Nested tag tree

# ---- annotation cards ----
anno-section-header =
    .label = Annotations
anno-section-sidenav =
    .tooltiptext = Zest · Annotations: filter and jump
annots-action-copy =
    .tooltiptext = Copy all annotations shown
anno-page = p. { $page }
anno-copy = Copy text
anno-pick = Add to the picks for Evidence Synthesis
anno-unpick = Remove from the picks
anno-color-filter = Show only this colour; click again to clear
anno-rest = Show { $count } more
anno-no-text = { $type } annotation, open it to see it
anno-empty-no-attachment = No PDF or EPUB attached.
anno-empty-no-annotation = No annotations yet.
anno-empty-filtered = No annotation has the tags selected in the tag tree.

# ---- journal rank columns ----
column-pubtags = Publication Tags
column-if = IF
column-venue = Venue
if-cell-tip = { $field } = { $value } (source: { $source })
if-marker-five-year = 5Y
if-marker-oa = OA 2y
if-name-five-year = Five-year Journal Impact Factor
if-name-oa = OpenAlex two-year mean citation count
if-standard-missing = No standard Journal Impact Factor available. This column is set to show standard JIF only.
if-jcr-detail = JCR { $year } · { $category }: P{ $percentile } · Rank: { $rank }
if-percentile-missing = JCR percentile not provided; quartiles cannot determine the exact percentile.
if-percentile-not-applicable = This metric is not the standard JIF; JCR JIF percentiles do not apply.
rank-badge-tip = { $value } (field: { $field }; source: { $source })
rank-category-medicine = Medicine
rank-category-medicine-short = Med.
rank-category-internal-medicine = Medicine: Internal Medicine
rank-category-internal-medicine-short = Med.: Internal Med.
rank-category-clinical-medicine = Clinical Medicine
rank-category-clinical-medicine-short = Clinical Med.
rank-category-multidisciplinary = Multidisciplinary
rank-category-multidisciplinary-short = Multidisc.
rank-category-general-medicine-health = General Medicine & Health
rank-category-general-medicine-health-short = Gen. Med. & Health
rank-category-mathematics = Mathematics
rank-category-mathematics-short = Math
rank-category-physics-astronomy = Physics & Astronomy
rank-category-physics-astronomy-short = Physics & Astron.
rank-category-chemistry = Chemistry
rank-category-chemistry-short = Chem.
rank-category-materials-science = Materials Science
rank-category-materials-science-short = Materials
rank-category-geosciences = Geosciences
rank-category-geosciences-short = Geosci.
rank-category-environment-ecology = Environmental Sciences & Ecology
rank-category-environment-ecology-short = Env. & Ecology
rank-category-agriculture-forestry = Agricultural & Forest Sciences
rank-category-agriculture-forestry-short = Agri. & Forestry
rank-category-engineering-technology = Engineering & Technology
rank-category-engineering-technology-short = Eng. & Tech.
rank-category-biology = Biology
rank-category-biology-short = Biology
rank-category-social-sciences = Social Sciences
rank-category-social-sciences-short = Social Sci.
rank-category-management = Management
rank-category-management-short = Mgmt.
rank-value-xr-short = XR { $value }
rank-value-xr-long = XinRui Journal Ranking — { $value }
rank-value-cas-short = CAS { $value }
rank-value-cas-long = CAS Journal Ranking (historical) — { $value }
rank-value-cas-zone-short = CAS Z{ $zone } · { $category }
rank-value-cas-upgraded-zone-long = CAS Journal Ranking (Upgraded) — { $category }, Zone { $zone }
rank-value-cas-basic-zone-long = CAS Journal Ranking (Basic) — { $category }, Zone { $zone }
rank-value-category-zone-short = Z{ $zone } · { $category }
rank-value-category-zone-long = { $category }, Zone { $zone }
rank-value-zone-short = Zone { $zone }
rank-value-zone-long = Zone { $zone }
rank-value-cas-grade-short = CAS { $grade } · { $category }
rank-value-cas-grade-long = CAS Journal Ranking — { $category }, { $grade }
rank-value-category-grade-short = { $grade } · { $category }
rank-value-category-grade-long = { $category }, { $grade }
rank-value-class = Class { $grade }
rank-value-core-collection = Core Collection
rank-value-china-st-core = Chinese Science & Technology Core Journal
rank-value-national-tier-one = National Tier-1 Academic Journal
rank-value-first-class-discipline = First-Class Discipline Journal
rank-value-premier-journal = Premier Journal
rank-value-top-journal = Top Journal

# ---- view groups ----
views-menu = Zest layouts
views-empty = No layouts of your own yet
views-add = Save these columns as a layout…
views-add-label = Name of the layout
views-update = Update with these columns
views-delete = Delete a layout
views-deleted = Deleted the layout “{ $name }”
views-switched = Switched to the layout “{ $name }”
views-restore = Bring the earlier columns back
views-untitled = New layout
views-previous = Earlier columns

# ---- settings pane (rendered from JS) ----
pref-key-save = Save
pref-rank-clear = Clear ranking cache
pref-dataset-import = Import dataset…
pref-config-export = Export configuration…
pref-config-import = Import configuration…
pref-key-plaintext = Stored in plain text: the login manager was unavailable
pref-key-saved = Key stored in the login manager
pref-key-cleared = Key removed
pref-key-clear-pending = Key disabled in Zest. The login manager could not confirm deletion; unlock it and click Save again to retry removal.
pref-key-stored = A key is stored (in the system login manager; never shown back here). Click into the box and type to replace it, or clear it and save to remove it.
pref-key-none = No key stored yet
pref-key-testing = Checking…
pref-key-valid = Key works ({ $detail })
pref-key-invalid = The service rejected this key — wrong or expired
pref-key-rate = The service is rate-limiting right now; the key may still be fine — try again in a minute
pref-key-network = Could not reach the service (offline, proxy, or blocked)
pref-datasets-empty = No local dataset imported yet
pref-dataset-remove = Remove
pref-dataset-empty = No usable rows in that file
pref-dataset-import-done = Imported “{ $name }”: { $rows } journals, { $fields } fields
pref-views-empty = No saved column views yet
pref-view-rename = Rename
pref-view-remove = Delete
pref-config-export-done = Exported { $prefs } preferences, { $views } views and { $rules } tag rules
pref-config-import-done = Imported { $prefs } preferences · { $views } views · { $rules } tag rules · { $skipped } entries skipped
pref-rank-cleared = Journal cache cleared

# ---- author columns ----
column-authors = Authors
column-first-author = First Author
column-last-author = Last Author
authors-cell-tip = { $count } creators
authors-import-done = Imported from better-authors: { $applied }; not mapped: { $skipped }

# ---- citation counts ----
column-citations = Citations
citations-cell-tip = { $count } citations · { $source } · { $date }

# ---- remark ----
column-remark = Remark
remark-tip = Double-click to edit this one-line remark (stored in Extra)
remark-prompt = Your one-sentence takeaway

# ---- literature info panel ----
info-section-header =
    .label = Assessment
info-section-sidenav =
    .tooltiptext = Zest · Assessment: ranking, citations, abstract
info-action-refresh =
    .tooltiptext = Update citations and journal data
info-figure-if = impact factor
info-figure-cited = citations
info-figure-top = in its field
info-figure-top-value = Top { $percent }%
info-figure-top-tip = The journal ranks { $rank } in { $category } (JCR { $year })
info-no-doi = No DOI, so its journal and citations can't be looked up.
info-add-doi = Add DOI
info-authors = Authors
info-authors-all = All { $count } authors
info-author-first = First
info-author-corresponding = Corresponding
info-author-last = Last
info-author-last-tip = No explicit correspondence marker; showing the last author in this item's creator list
info-affiliation-first = First author
info-affiliation-corresponding = Corresponding author
info-affiliation-last = Last author
info-authorships-fetch = Complete author details
info-affiliations-all = All { $count } affiliations
info-rating-set = Set rating to { $rating }
info-rating-clear = Clear rating
info-rating-save-failed = Rating not saved. Try again.
info-remark-save-failed = Finding not saved. Your text is kept; edit it to save again.
info-title = Title
info-copy-selected =
    .label = Copy selected text
info-copy-field =
    .label = Copy this field
info-abstract = Abstract
info-collapse = Show less
info-abstract-fetch = Fetch abstract
info-abstract-read-all = Read full abstract
info-abstract-complete = Find full abstract
info-abstract-fetch-tip = Look up this DOI / PMID in Europe PMC, PubMed or Crossref
info-abstract-loading = Fetching…
info-abstract-source-link = View source
info-abstract-missing = No abstract found.
info-abstract-throttled = The source is rate-limiting requests. Please try again later.
info-abstract-offline = The abstract source could not be reached. Check your connection and retry.
info-abstract-error = The source abstract could not be verified or read. Please try again later.
info-abstract-translate = Translate
info-abstract-translating = Translating…
info-abstract-original = Original
info-abstract-translation-source = Translation · { $source }
info-abstract-translate-tip = Translate into Chinese · { $source }
info-abstract-translation-throttled = Too many translation requests. Please try again later.
info-abstract-translation-error = Translation unavailable. Please try again.
info-affiliations = Affiliations
info-affiliations-fetch = Fetch affiliations
info-affiliations-fetch-tip = Send this item's DOI to OpenAlex to look up author affiliations
info-affiliations-loading = Fetching…
info-affiliations-unavailable = No affiliations available yet. Try again later.
info-venue = Source
info-citation-key = Citation key
info-citation-key-copy = Copy citation key
info-citation-key-copied = Citation key copied
info-citation-key-copy-failed = Copy failed; select the text to copy it manually
info-citations = Citations
info-citations-none = not fetched yet
info-citations-loading = Updating…
info-citations-updated = Updated.
info-journal-not-found = No data was found for this journal.
info-citations-unchanged = Already up to date.
info-citations-no-id = No DOI or PMID to look this up with.
info-citations-not-found = The sources do not list this paper.
info-citations-throttled = The source is unreachable or rate-limiting requests. Please try again later.
info-citations-failed = Update failed. Please try again later.
info-refresh = Refresh
info-reading = Reading
info-reading-value = { $pages }/{ $total } pp. · { $time }
info-reading-pages = { $pages } pp. · { $time }
info-reading-none = Not read yet
info-status = Status
info-status-none = No status
info-open = Open in
info-heat-page = Page { $page }
info-heat-pages = Pages { $from }–{ $to }
info-heat-unread = not read
info-heat-last = you stopped here
info-heat-label = Reading time by page; click to open the page

# ---- reading statistics ----
stats-title = Reading statistics
stats-zero-time = 0 min
stats-hours = { $value } h
stats-minutes = { $value } min
stats-seconds = { $value } s
stats-back = Back to Reading
stats-goal-daily = { $value } minutes a day
stats-goal-weekly = { $value } days a week
stats-of-minutes = { $value } / { $target } min
stats-of-hours = { $value } / { $target } h
stats-of-days = { $value } / { $target } days
stats-of-papers = { $value } / { $target } papers
workbench-reveal = Show in Library
stats-not-ready = Loading reading records…
stats-empty = Nothing recorded yet
stats-empty-how = Open a PDF or EPUB, read for a while, and the numbers appear here.
stats-empty-scope = Nothing recorded in this scope yet
stats-undated = Another { $time } has no date: it counts in the total, not in the charts.
stats-inconsistent = In some imported records the days add up to more than the total, so the charts and the total differ.
stats-tracker-off = Reading isn’t being recorded
stats-tracker-off-how = What you read now leaves no record.
stats-tracker-start = Start recording
stats-trend = Reading per day
stats-period = Last { $range } days
stats-period-sum = { $total } in all, { $average } a day
stats-period-more = { $total } in all, { $average } a day, { $percent }% more than the { $range } days before
stats-period-less = { $total } in all, { $average } a day, { $percent }% less than the { $range } days before
stats-period-times = { $total } in all, { $average } a day, { $times } times the { $range } days before
stats-period-none = Nothing recorded in these days
stats-week = Weekly rhythm
stats-week-most = Most on { $day }
stats-year = Past year
stats-year-days = { $count ->
        [one] 1 day
       *[other] { $count } days
    } with reading, most on { $day }: { $time }
stats-year-none = Nothing recorded in the past year
stats-range = Time range
stats-less = Less
stats-more = More
stats-most = Most read
stats-most-none = No papers read in these days
stats-day = { $count ->
        [one] 1 paper
       *[other] { $count } papers
    }, { $time }
stats-see = Show last { $range } days
stats-gone = No longer in the library
stats-milestones = Milestones
stats-milestones-count = { $count } of { $total } reached
stats-rule-time = { $time } of reading in all
stats-rule-items = { $target } papers, at least 5 minutes each
stats-rule-days = { $target } days in a row, at least 5 minutes each
stats-achievement-first-reading = First steps
stats-achievement-time-1h = One hour
stats-achievement-time-10h = Ten hours
stats-achievement-time-50h = Fifty hours
stats-achievement-items-10 = Ten papers
stats-achievement-items-50 = Fifty papers
stats-achievement-streak-3 = Three-day rhythm
stats-achievement-streak-7 = A week of reading
stats-achievement-streak-30 = Thirty-day rhythm
stats-total = Total { $time }
stats-papers = { $count ->
        [one] 1 paper
       *[other] { $count } papers
    }
stats-days = { $count } days
stats-export = Export
stats-export-json = All reading records (JSON)…
stats-export-csv = All reading records (CSV)…
stats-goal-today = Today { $amount }
stats-goal-week = This week { $amount }
stats-goal-days = On target { $amount }
stats-goal-today-tip = { $time } today, in every scope. The goal is { $minutes } minutes a day; click to change it
stats-goal-week-tip = { $time } since Monday, in every scope. The goal is { $days } days a week, { $minutes } minutes each; click to change it
stats-goal-days-tip = Days this week with { $minutes } minutes or more, in every scope. Click to change the goal
stats-streak = { $count }-day streak
stats-streak-tip = Longest streak: { $count } days
stats-pages = { $count ->
        [one] 1 page
       *[other] { $count } pages
    }
stats-pages-tip = Pages seen for 5 seconds or more, each counted once
stats-nothing = nothing read

# ---- annotation matrix ----
matrix-title = Evidence Synthesis
synthesis-about = { $scope } · { $papers ->
        [one] 1 paper
       *[other] { $papers } papers
    }, { $count ->
        [one] 1 annotation
       *[other] { $count } annotations
    }
matrix-search-placeholder = Search annotations, comments, papers or tags
matrix-all-colors = All colours
matrix-all-tags = All tags
matrix-count = { $shown } of { $total } annotations
matrix-partial = Some annotations could not be read. The { $shown } here can't be exported yet.
matrix-partial-picked = Some annotations could not be loaded. Selections kept: { $count }.
matrix-partial-hint = Retry to load all annotations before copying or exporting in bulk.
matrix-export-csv = Export CSV…
matrix-export-md = Export Markdown…
matrix-copy-md = Copy as Markdown
matrix-copied-md = Copied { $count } annotations, ready to paste into Obsidian or another Markdown editor
matrix-col-item = Item
matrix-col-page = Page
matrix-col-text = Annotation
matrix-col-tags = Tags
matrix-subtitle = Compare methods and findings across papers, with a source for every claim
matrix-refresh = Refresh
matrix-export = Export
matrix-export-count = Export { $count }
matrix-filtering = Filtering…
matrix-find-item = Find a paper by title
matrix-find-tag = Find a tag
matrix-filters = Filters
matrix-remove-filter = Remove filter “{ $filter }”
matrix-more-filters = { $count } more
matrix-removed-filters = Not in this scope, so no longer filtered by: { $filters }
matrix-missing-filter = { $filter } (no matches)
matrix-scope = Scope
matrix-scope-view = Current view
matrix-scope-selected = Selected items
matrix-type = Annotation type
matrix-color = Colour
matrix-all-items = All papers
matrix-all-types = All types
matrix-search-help = Space: all words; |: any of them; -word: without it; quotes: exact phrase
matrix-comments-only = With comments
matrix-sort = Sort
matrix-sort-source = As in the library list
matrix-sort-title = By title
matrix-reset = Reset
matrix-preset-apply = Apply
matrix-preset-rename = Rename…
matrix-preset-delete = Delete…
matrix-preset-remove = Delete
matrix-preset-question = Delete saved filters “{ $name }”?
matrix-preset-cancel = Cancel
matrix-preset-duplicate = This name is already in use. Choose another name.
matrix-preset-required = Enter a filter name.
matrix-preset-confirm = Save
matrix-preset-fields = Saves only tag, type, colour, comment filter and sort order.
matrix-preset-list = Saved filters
matrix-preset-name = Filter name
matrix-preset-save = Save current filters…
matrix-preset-session = For this window only
matrix-pagination = Result pages
matrix-pick = Select
matrix-end-pick = End selection
matrix-pick-row = Select
matrix-pick-export = Export selected ({ $count })
matrix-pick-hint = Only the { $count } selected annotations will be exported. Hidden by filters: { $hidden }.
matrix-pick-start = Select annotations across pages. Ending selection clears your choices.
matrix-pick-lost = { $count } selected annotations have been deleted
matrix-pick-link = Source link available
matrix-pick-no-link = No source link
matrix-position-moved = The previous annotation is no longer in these results. Showing the nearest match.
matrix-previous = Previous
matrix-next = Next
matrix-range = { $start }–{ $end } of { $total }
matrix-loading = Gathering annotations…
matrix-unavailable = Annotations temporarily unavailable
matrix-empty-filter = No matching annotations
matrix-empty-filter-hint = Try another query or reset your filters.
matrix-empty = No annotations in this scope
matrix-empty-hint = Select papers or attachments with annotations and refresh, or switch to the current view.
matrix-empty-current-hint = No Zotero annotations are available for the current item. Add annotations, then click Refresh.
matrix-untitled = Untitled paper
matrix-filter-item = Filter to this paper
matrix-filter-tag = Filter by tag: { $tag }
matrix-page = Page { $page }
matrix-comment = Comment
matrix-no-text = This annotation has no text. Open the source to view it.
matrix-expand = More
matrix-collapse = Less
matrix-open = Open in the paper
matrix-copied = Copied
matrix-copy-failed = Could not copy. Please try again.
matrix-open-failed = Could not open the source. Check that the attachment is available.
matrix-load-failed = Could not read the annotations
matrix-export-hint = Copy or export all { $count } matching annotations, with source links.
matrix-exported = Exported { $count } annotations
matrix-cancel-export = Cancel export
matrix-exporting = Preparing { $count } annotations…
matrix-cancelled = Export cancelled.
matrix-export-failed = Export failed. Check the save location and try again.
matrix-type-highlight = Highlight
matrix-type-underline = Underline
matrix-type-note = Note
matrix-type-text = Text
matrix-type-image = Image
matrix-type-ink = Ink

# Accent presets (settings pane swatches)
pref-accent-preset-blue = Blue
pref-accent-preset-green = GitHub green
pref-accent-preset-teal = Teal
pref-accent-preset-violet = Violet
pref-accent-preset-wood = Terracotta
pref-accent-preset-grey = Graphite
config-damaged = zest-config.json can't be read. Layouts and tag colours are unavailable for now, and Zest won't overwrite the file.
tags-tree-label = Nested tag tree
views-layout-triage = Choosing
views-layout-reading = Reading
views-layout-review = Looking back
rank-offline-tip = No local journal data is available for this item. Download ShowJCR or import a table in Zest Settings → Local Journal Datasets, or enable online journal lookups from the toolbar menu.
rank-empty-tip = No ranking data found for this journal yet. Right-click the cell to look it up again; the Chinese ranking systems need an easyScholar key.

# ---- author menu ----
author-click-tip = Click to filter the library or search online
author-menu-filter = Filter library to this author
author-menu-clear = Clear author filter
author-menu-scholar = Search on Google Scholar
author-menu-pubmed = Search on PubMed
author-menu-openalex = Open on OpenAlex
author-menu-s2 = Search on Semantic Scholar
author-filter-active = Showing { $count } items by { $name }
author-filter-loading = Looking for items by { $name }…
author-filter-none = Could not locate { $name } in this library

config-damaged-backup = zest-config.json is damaged. It was saved as { $name } and Zest starts with an empty one.
migrate-idmatch-confirm = { $count ->
    [one] 1 old record has
   *[other] { $count } old records have
    } only a number from this computer to go by. If you changed computers or rebuilt the database, the time would land on other papers.
migrate-idmatch-keep = Import them too
migrate-idmatch-skip = Skip them
tags-rename-skipped = { $count ->
    [one] 1 tag was
   *[other] { $count } tags were
    } left alone: the name shown can't be traced back to the tag
tags-rename-invalid = These tag names cannot be renamed safely in sequence. Choose a different branch name or matching rule.

info-citation-key-empty = No citation key
info-citation-key-empty-hint = Add a citation key in Zotero’s item information, or manage it with Better BibTeX.

if-jcr-showjcr-derived = ShowJCR · Percentiles calculated from category ranks
pref-showjcr-title = ShowJCR data
pref-showjcr-loading = Downloading and validating ShowJCR data…
pref-showjcr-failed = Update failed. Previous data has been retained.
pref-showjcr-summary = { $name } · { $rows } journals

info-jcr-heading = JCR { $year } · { $count ->
    [one] 1 category
   *[other] { $count } categories
    }
info-jcr-dataset = Local dataset
info-jcr-rank = Rank
info-jcr-percentile = Percentile

# Reading workbench
workbench-title = Reading workbench
workbench-loading = Loading…
workbench-load-failed = Couldn’t load this
workbench-retry = Retry
workbench-reading = In progress
workbench-reading-empty = Nothing on your desk yet
workbench-reading-empty-how = Read a PDF for half a minute, or set a paper’s status to In Progress, and it appears here.
workbench-reading-continue = Continue reading
menu-workbench =
    .label = Reading workbench
reading-section-header =
    .label = Reading
reading-section-sidenav =
    .tooltiptext = Zest · Reading: progress, status, notes
reading-action-resume =
    .tooltiptext = Continue reading
reading-action-locate =
    .tooltiptext = Locate evidence (AI): find the passages on your question
reading-action-notes =
    .tooltiptext = Write reading notes

# ---- reading section ----
reading-question = Question
reading-question-hint = What do you want to learn?
reading-question-save-failed = Question not saved. Your text is kept; edit it to save again.
notes-title = Reading Notes
notes-hint = Close the paper first and write from memory.
notes-finding = Finding
notes-finding-hint = What is its most important result?
notes-value = Value
notes-value-hint = How does it help your own work?
notes-use = Use
notes-use-background = Background
notes-use-method = Method
notes-use-comparison = Comparison
notes-use-counterpoint = Counterpoint
notes-use-unused = Not used
notes-use-filter = Show only papers for { $use }
notes-later = Later
notes-save = Save
notes-save-failed = Not saved. Your text is kept; please try again.
citedby-title = How later papers cite it
citedby-ask = Show the sentences
citedby-ask-tip = Looks this paper up on Semantic Scholar by its DOI or PMID
citedby-loading = Looking up…
citedby-count = { $count } from { $papers } citing papers in Semantic Scholar
citedby-count-more = { $count } from the first { $papers } citing papers in Semantic Scholar
citedby-none = Semantic Scholar has no citing sentences for this paper.
citedby-all = Show all
citedby-fewer = Show fewer
citedby-open-tip = Open this citing paper in the browser
citedby-not-found = Semantic Scholar does not have this paper.
citedby-throttled = Semantic Scholar is limiting requests. Try again later; a key in Settings raises the limit.
citedby-failed = Lookup failed. Check your connection and try again.

# ---- foundational works ----
works-title = Foundational Works
works-scope-view = Current library list
works-find = Find them
works-update = Look again
works-source-tip = Sends the DOIs of these papers to OpenAlex to look up their references
works-intro = Find the studies that { $count ->
        [one] this paper cites
       *[other] these { $count } papers cite in common
    }
works-intro-how = This sends their DOIs to OpenAlex.
works-none = No study is cited by two or more of these papers
works-none-how = Try a larger collection.
works-coverage = References found for { $covered } · { $date }
works-progress = Looking up references { $done } / { $total }
works-truncated = Only the first { $max } papers were checked.
works-held = In your library
works-missing = Not in your library
works-type-review = Review
works-type-guideline = Guideline
works-open = Open web page
works-add = Add to library
works-adding = Adding to your library…
works-add-failed = Could not add it. Open the web page and save it with the browser connector.
works-no-identifier = None of these papers has a DOI, so there is nothing to look up.
works-throttled = OpenAlex is limiting requests. Try again later.
works-unreachable = Could not reach OpenAlex. Check your connection and try again.
works-failed = The lookup did not finish. Please try again.

# ---- evidence synthesis ----
matrix-all-uses = All uses
matrix-color-none = No color
synthesis-layout = View as
synthesis-layout-papers = Side by side
synthesis-layout-list = In order
synthesis-search = Search marks
synthesis-col-paper = Paper
synthesis-page = p. { $page }
synthesis-color-tip = Show only this color, or all again. Right-click to name it
synthesis-color-hint = For example “Methods” or “Results”
synthesis-rename = Name this color
synthesis-pick = Add to Selected
synthesis-unpick = Remove from Selected
synthesis-picked = Selected
synthesis-picked-count = { $count } selected
synthesis-picked-empty = Click an annotation to number it and keep it here. When you have what you need, make a Zotero note from it in one step.
synthesis-clear = Clear Selected
synthesis-cleared = Cleared { $count } from Selected
synthesis-export-picked = Selected ({ $count })
synthesis-export-listed = Listed ({ $count })
synthesis-sort-year = By year, newest first
synthesis-no-query = “{ $query }” was not found in { $count } annotations.
synthesis-no-match = No annotations match
synthesis-empty = No annotations in this scope yet
synthesis-empty-how = Highlight or comment in a PDF, and they line up here by color.
synthesis-range = Papers { $start }–{ $end } of { $total }
synthesis-rename-tip = Name this color, for example “Methods” or “Results”
synthesis-note = Create Zotero note
synthesis-note-tip = Makes a standalone note from the selected annotations, with citations and links back to the source
synthesis-note-made = Note created from { $count } annotations
synthesis-note-failed = Could not create the note. Please try again.
synthesis-note-libraries = One note can only use annotations from the same library.

# ---- AI ----
ai-service-paste = Copy and paste
ai-service-chatgpt = ChatGPT plan
ai-service-openai = OpenAI API
ai-service-claude = Claude API
ai-service-deepseek = DeepSeek API
ai-service-ollama = Ollama
ai-service-lmstudio = LM Studio
ai-label = { $action } (AI)
ai-again = { $action } again (AI)
ai-preparing = Preparing…
ai-busy = Waiting for the answer…
ai-cancel = Cancel
ai-send = Send
ai-confirm-lead = Send to { $service }?
ai-confirm-local = A model on this computer handles it. Nothing leaves your computer.
ai-confirm-remote = The content goes to this service and may use your quota.
ai-size = Content: { $what }, about { $count } characters.
ai-preview = See everything that will be sent
ai-paste-lead = Answer it with your own AI subscription
ai-paste-copy = Copy prompt
ai-paste-copied = Copied. Paste it into your AI chat
ai-paste-reply = Paste the AI’s complete reply here
ai-paste-use = Check and show
ai-locate = Locate evidence
ai-locate-tip = Find passages in this PDF that bear on your research question, each checked against the page
ai-locate-found = Passages AI found possibly relevant. Every quote was checked against the PDF.
ai-locate-none = No relevant passage could be matched to the PDF text.
ai-open-page = Open page { $page }
ai-open-mark = See the annotation on page { $page }
ai-omissions = Check against annotations
ai-omissions-tip = Reads only your own annotations of this paper to see what the notes leave out
ai-omissions-found = Points AI sees in your annotations but not in your notes:
ai-omissions-none = AI found no important omission.
ai-omissions-add = Add to core finding
ai-compare = Compare
ai-compare-tip = Sorts what the selected annotations agree on, differ on and leave open
ai-compare-title = Comparison
ai-compare-copy = Copy comparison
ai-compare-note = Save the comparison and its sources as a Zotero note
ai-compare-close = Close comparison
ai-compare-draft = Comparison (AI draft, not verified)
ai-compare-found = AI draft, based on these { $count } annotations only. Points without a source were removed. Check the rest against the papers.
ai-compare-none = No point with a source came out of these annotations.
ai-compare-agree = Agree
ai-compare-differ = Differ
ai-compare-open = Open
ai-compare-empty = None
ai-rewrite = Rewrite and save as a note
ai-rewrite-save = Save as Zotero note
ai-what-pages = the research question and { $pages } pages of text
ai-what-marks = { $count } annotations and related text
ai-need-question = Write down the research question above first.
ai-need-notes = Write the core finding or research value first.
ai-need-marks = This paper has no annotations with text yet.
ai-need-papers = Select annotations from at least two papers first.
ai-no-pdf = This item has no PDF to read.
ai-pdf-not-ready = The PDF is not ready yet. Try again in a moment.
ai-no-text = This PDF has no selectable text. It may be a scan.
ai-error-prepare = Could not prepare the content. Please try again.
ai-error-address = The address is not valid. Use this computer or your local network, or https for anything else.
ai-error-cancelled = Canceled.
ai-error-eligible = This ChatGPT account cannot use its plan in other apps at the moment.
ai-error-format = The reply was incomplete or malformed and was not used. Please try again.
ai-error-key = The key is missing or was rejected. Check it in Settings.
ai-error-model = This model was not found. Check its name in Settings.
ai-error-network = Could not reach the service, or it took too long.
ai-error-quota = The quota or balance is used up.
ai-error-rate = Too many requests. Try again in a while.
ai-error-refused = The model declined to answer this.
ai-error-request = The service did not accept the request.
ai-error-server = The service has a problem. Try again later.
ai-error-signin = Not signed in to ChatGPT, or the sign-in has expired.
ai-error-toolong = The content is longer than this model can read. Nothing was cut or sent. Choose a model with a longer context.
ai-error-truncated = The reply was cut off and was not used. Please try again.
ai-signing-in = Finish signing in in your browser…
ai-signed-in = Signed in: { $account }
ai-signed-out = Signed out.
ai-signed-out-unconfirmed = Signed out on this computer, but OpenAI did not confirm it. You can disconnect Zest in ChatGPT settings.
ai-test-ok = Connected. Available models: { $models }
ai-test-no-model = Connected, but the model you entered was not found. Available models: { $models }

# ---- colour names ----
hue-red = Red
hue-orange = Orange
hue-yellow = Yellow
hue-green = Green
hue-teal = Teal
hue-blue = Blue
hue-indigo = Indigo
hue-violet = Purple
hue-magenta = Magenta
hue-plum = Rose
hue-gray = Gray

# ---- messages above the list ----
batch-progress = { $what } { $done } / { $total }
batch-stop = Stop
notice-retry = Try again
notice-undo = Undo
notice-undone = Undone
notice-undo-failed = Not everything could be undone. Check the Extra field of these papers.
bulk-failed = { $count ->
    [one] 1 paper
   *[other] { $count } papers
    } could not be saved
bulk-status-busy = Setting the read status
bulk-status-done = { $count ->
    [one] 1 paper is
   *[other] { $count } papers are
    } now “{ $status }”
bulk-status-cleared = { $count ->
    [one] 1 paper follows
   *[other] { $count } papers follow
    } your reading again
bulk-rating-busy = Rating
bulk-rating-done = Gave { $count ->
    [one] 1 paper
   *[other] { $count } papers
    } { $stars ->
    [one] 1 star
   *[other] { $stars } stars
    }
bulk-rating-cleared = Cleared the rating of { $count ->
    [one] 1 paper
   *[other] { $count } papers
    }
refresh-busy = Updating citations and journal data
refresh-nothing = These papers have no DOI and no journal to look up, so there is nothing to update.
refresh-done = { $stopped ->
    [true] Stopped.{" "}
   *[other] {""}
    }Updated { $papers ->
    [one] 1 paper
   *[other] { $papers } papers
    } and { $journals ->
    [one] 1 journal
   *[other] { $journals } journals
    }{ $missing ->
    [0] {""}
   *[other] , { $missing } without a DOI
    }{ $notFound ->
    [0] {""}
   *[other] , { $notFound } not found
    }{ $failed ->
    [0] {""}
   *[other] , { $failed } failed
    }
refresh-show-missing = Show { $count ->
    [one] it
   *[other] these { $count }
    }
refresh-silent = The source isn't answering for now; { $count ->
    [one] 1 item is
   *[other] { $count } items are
    } still to update
clear-reading-title = Clear the reading record of { $count ->
    [one] 1 paper
   *[other] { $count } papers
    }?
clear-reading-text = The time per page and per day is deleted and can't be brought back. Status, rating and notes stay.
clear-reading-button = Clear record
clear-reading-busy = Clearing the reading record
clear-reading-done = Cleared the reading record of { $count ->
    [one] 1 paper
   *[other] { $count } papers
    }
menu-layout = Column layout

# ---- workbench: shared ----
workbench-search = Search
workbench-search-clear = Clear search
workbench-filter = Filter
workbench-filter-clear = Clear filters
workbench-no-match = No papers match
workbench-inspector = Selected paper
workbench-no-selection = Select a paper to see its reading record, annotations and journal data here.
workbench-scope = Scope
workbench-scope-selected = Selected in library
workbench-about = { $scope } · { $count ->
        [one] 1 paper
       *[other] { $count } papers
    }
workbench-whole-library = Look in the whole library
workbench-col-title = Title
workbench-col-author = Author, year
workbench-col-heat = Page heat
workbench-col-pages = Pages
workbench-col-time = Time
workbench-col-marks = Marks
workbench-col-rating = Rating
workbench-col-last = Last read
workbench-locate = Guide
workbench-note = Notes
workbench-finish = Mark as read
workbench-stats = Statistics
day-today = Today
day-yesterday = Yesterday

# ---- workbench: reading ----
reading-none-here = No papers in progress or read in this scope
reading-finished = Recently finished
reading-filter-marked = With annotations
reading-filter-unkept = Without reading notes
reading-filter-rated = Four stars or more
reading-strip-today = Today { $time }
reading-strip-week = This week { $time }
reading-strip-month = Finished this month { $count }
reading-strip-days = Last 30 days. Click for reading statistics
reading-no-file = This paper has no file to open.
reading-not-shown = Couldn’t show this paper in the library.

# ---- workbench: foundational works ----
works-about = { $scope } · what { $count ->
        [one] 1 paper rests
       *[other] { $count } papers rest
    } on
works-no-papers = No papers in this scope
works-coverage-part = Stopped at { $done } / { $total }
works-col-count = Shared by
works-col-count-tip = How many of the papers with known references cite it
works-col-recent = Cited lately
works-col-recent-tip = Citations this year and last, from OpenAlex
works-col-all = All
works-figure-top = of its year and field
works-authors = { $author } et al.
works-cited-by = { $count } of your papers cite it
works-filter-review = Reviews and guidelines only
works-filter-recent = Last ten years only
works-copy = Copy reference
works-copied = Copied
works-added = Added to your library: { $title }

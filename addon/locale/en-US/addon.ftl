# ---- columns ----
column-reading = Reading
column-status = Status
column-rating = Rating
column-tags = Colored Tags
column-texttags = Tags
column-annots = Annotations
annots-cell-tip = { $count } annotations · { $chars } characters highlighted or commented

reading-cell-tip = { $time } read · { $read } pages seen{ $pages }
reading-cell-pages = Pages read: { $pages }

status-new = New
status-to-read = To Read
status-in-progress = In Progress
status-read = Read
status-not-reading = Not Reading
status-set-tip = Click to set the read status
status-auto-tip = Read from your reading: { $status }. Click to set it yourself
status-menu-header-none = No status
status-menu-header-auto = Now: { $status }, from your reading
status-menu-header-manual = Now: { $status }
status-menu-header-many = { $count } papers

rating-tip = Click a star to rate; click the current star again to clear
rating-title-tip = Rating: { $rating } stars, shared with the rating column and sidebar
notice-clear = Clear
label-filter-active = Showing { $count } items tagged { $label }
rating-import-title = Import star tags
rating-import-subtitle = Turns star tags such as “★★★” on the selected papers into Zest ratings. No tag is removed and no existing rating changes.
rating-import-summary = { $total } selected, { $eligible } to import, { $skipped } skipped
rating-import-col-title = Paper
rating-import-col-existing = Rating now
rating-import-col-tags = Star tags
rating-import-col-outcome = Result
rating-import-outcome-ready = { $rating ->
        [one] 1 star
       *[other] { $rating } stars
    }
rating-import-outcome-no-tag = No star tag
rating-import-outcome-conflict = Several different star tags
rating-import-outcome-existing = Already rated, left as it is
rating-import-outcome-nonregular = Not a paper
rating-import-outcome-readonly = This library is read-only
rating-import-outcome-deleted = Deleted
rating-import-outcome-duplicate = Selected twice
rating-import-outcome-changed = Changed since you opened this, not imported
rating-import-outcome-failed = Could not be saved
rating-import-outcome-imported = Imported
rating-import-outcome-unavailable = Can’t be read right now
rating-import-empty = Select papers in your library first.
rating-import-range = { $start }–{ $end } of { $total } papers
rating-import-previous = Previous
rating-import-next = Next
rating-import-confirm = { $count ->
        [one] Import 1 paper
       *[other] Import { $count } papers
    }
rating-import-cancel = Close
rating-import-working = Importing…
rating-import-result = { $imported } imported, { $skipped } skipped, { $failed } failed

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
export-failed = Not exported: the file could not be written. Try another place.
import-title = Import reading data
import-busy = Importing reading records
import-mode-question = { $count ->
    [one] 1 record was
   *[other] { $count } records were
    } found. What should happen where they overlap with yours?
import-mode-max = Keep the larger
import-mode-sum = Add them up
import-parse-failed = This file can’t be read: { $error }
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
import-write-failed = Nothing was imported: the database didn’t save, and your records are unchanged. { $error }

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

db-unavailable = The reading database can’t be opened. Time is kept in memory and written as soon as it opens.

# ---- nested tag tree ----
tags-view-label = Tag view
tags-search-clear = Clear search
tags-expand-all = Expand all groups
tags-collapse-all = Collapse all groups
tags-loading = Loading tags…
tags-load-failed = The tags could not be loaded
tags-retry = Retry
tags-no-results = No matching tags
tags-sort-tip = Sort order — click to cycle
tags-sort-az = Sorting: tag A→Z
tags-sort-za = Sorting: tag Z→A
tags-sort-freq-desc = Sorting: most used first
tags-sort-freq-asc = Sorting: least used first
tags-collapse-tip = Expand or collapse everything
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
tags-menu-color = Color
tags-menu-color-clear = Automatic
tags-menu-emoji = Set an emoji…
tags-menu-delete = Delete tags…
tags-rename-title = Rename tag branch
tags-rename-label = New prefix for { $count } tags
tags-rename-confirm-merge = { $merges ->
    [one] 1 of the new names is already a tag. The two will be merged,
   *[other] { $merges } of the new names are already tags. They will be merged,
    } which can’t be undone.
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
tags-delete-text = “{ $path }” and the tags under it are taken off every paper in this library. This can’t be undone.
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
anno-pick = Add to Unsorted in Evidence Synthesis
anno-pick-unsaved = Can’t be saved
anno-unpick = Remove from Unsorted
anno-color-filter = Show only this color; click again to clear
anno-rest = Show { $count } more
anno-no-text = { $type } annotation, open it to see it
anno-empty-no-attachment = No PDF or EPUB attached.
anno-empty-no-annotation = No annotations yet.

# ---- journal rank columns ----
column-pubtags = Journal Rank
column-if = IF
column-venue = Venue
if-cell-tip = { $field } = { $value } (source: { $source })
if-marker-five-year = 5Y
if-marker-oa = OA 2y
if-name-five-year = Five-year Journal Impact Factor
if-name-oa = OpenAlex two-year mean citation count
if-standard-missing = No standard impact factor. This column is set to use only the standard JIF.
if-jcr-detail = JCR { $year } · { $category }: P{ $percentile } · Rank: { $rank }
if-percentile-missing = No JCR percentile, only the quartile.
if-percentile-not-applicable = This metric is not the standard JIF; JCR JIF percentiles do not apply.
rank-badge-tip = { $value } (field: { $field }; source: { $source })
rank-source-own = your own table
rank-tip-zone = { $ranking }: { $zone }{ $top ->
    [true] , Top
   *[other] {""}
    }
rank-tip-cas-last = The 2025 edition is the last one
rank-tip-jcr = JCR { $year }: { $quartile }
rank-tip-subjects = Subjects: { $subjects }
rank-tip-warning = { $value }: marked when XinRui { $year } was published; this may have changed
rank-tip-warning-undated = { $value }: marked by XinRui; this may have changed
rank-tip-source = Source: { $source }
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
rank-category-sociology = Social Sciences
rank-category-sociology-short = Soc. Sci.
rank-category-literature = Literature & Language
rank-category-literature-short = Lit.
rank-category-education = Education
rank-category-education-short = Educ.
rank-category-economics = Economics
rank-category-economics-short = Econ.
rank-category-philosophy = Philosophy
rank-category-philosophy-short = Philos.
rank-category-history = History
rank-category-history-short = History
rank-category-computer-science = Computer Science
rank-category-computer-science-short = Comp. Sci.
rank-category-psychology = Psychology
rank-category-psychology-short = Psychol.
rank-category-art = Art
rank-category-art-short = Art
rank-value-xr-short = XR { $value }
rank-value-xr-long = XinRui Journal Ranking — { $value }
rank-value-cas-short = CAS { $value }
rank-value-cas-long = CAS Journal Ranking (historical) — { $value }
rank-value-category-zone-short = Z{ $zone } · { $category }
rank-value-category-zone-long = { $category }, Zone { $zone }
rank-value-zone-short = Zone { $zone }
rank-value-zone-long = Zone { $zone }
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
views-add = Save these columns as a new layout…
views-add-label = Name of the layout
views-save = Save the changes in “{ $name }”
views-manage = Manage layouts…
views-added = Saved as the layout “{ $name }”
views-saved = Saved these columns in the layout “{ $name }”
views-full = There is room for { $count } layouts of your own. Delete one first.
views-place = Layout for “{ $place }” only
views-place-none = None of its own
views-place-above = Same as “{ $place }”
views-given = “{ $place }” and the collections below it now use the layout “{ $name }”
views-given-narrow = “{ $place }” and the collections below it now use “{ $name }”; no room for { $columns }
views-ungiven = “{ $place }” no longer has its own layout
views-places-full = Up to { $count } collections can have their own layout. Take one away first.
views-deleted = Deleted the layout “{ $name }”
views-reset = The layout “{ $name }” is as it came again
views-switched = Switched to the layout “{ $name }”
views-switched-narrow = Switched to “{ $name }”; no room for { $columns }
views-restore = Bring the earlier columns back
views-restore-elsewhere = Those columns belong to another collection. Go back to it and use the layout menu there.
views-untitled = New layout

# ---- author columns ----
column-authors = Authors
column-first-author = First Author
column-last-author = Last Author
authors-cell-tip = { $count } creators
authors-import-done = Took over { $applied } settings from Better Authors{ $skipped ->
    [0] {""}
   *[other] ; { $skipped } have no match here
    }

# ---- citation counts ----
column-citations = Citations
citations-cell-tip = { $count } citations · { $source } · { $date }
citations-empty-tip = No citation count yet. Right-click and choose “Zest → Update citations and journal data” to look it up.

# ---- finding ----
column-within = Cited here
within-cell-tip =
    { $read ->
        [one] Of the one paper in this library whose references were read, { $count } cites it
       *[other] Of the { $read } papers in this library whose references were read, { $count } cite it
    }
refs-not-shown = Refs could not open this paper
column-remark = Finding
remark-tip = Double-click to write the finding in one line. It is kept in the Extra field.
remark-prompt = Its most important result in one sentence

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
info-look-up-citations = Look up citations
info-look-up-journal = Look up the impact factor
info-look-up-both = Look up impact factor and citations
info-get-tables = Download journal tables
info-no-doi = No DOI, so its journal and citations can’t be looked up.
info-add-doi = Add DOI
info-authors = Authors
info-authors-all = All { $count } authors
info-author-first = First
info-author-corresponding = Corresponding
info-author-last = Last
info-author-last-tip = No corresponding author is marked; this is the last one
info-affiliation-first = First author
info-affiliation-corresponding = Corresponding author
info-affiliation-last = Last author
info-authorships-fetch = Complete author details
info-affiliations-all = All { $count } affiliations
info-rating-set = Set rating to { $rating }
info-rating-clear = Clear rating
info-rating-save-failed = Rating not saved. Try again.
info-copy-selected =
    .label = Copy selected text
info-copy-field =
    .label = Copy this field
info-abstract = Abstract
info-collapse = Show less
info-abstract-fetch = Fetch abstract
info-abstract-read-all = Read full abstract
info-abstract-complete = Find full abstract
info-abstract-fetch-tip = Look up this DOI / PMID in Europe PMC, PubMed, Crossref or OpenAlex
info-abstract-loading = Fetching…
info-abstract-source-link = View source
info-abstract-missing = No abstract found.
info-abstract-throttled = The source is rate-limiting requests. Please try again later.
info-abstract-offline = The abstract source could not be reached. Check your connection and retry.
info-abstract-error = The source abstract could not be verified or read. Please try again later.
info-abstract-translate = Translate
info-abstract-original = Original
info-abstract-translation-source = Translation · { $source }
info-abstract-translate-tip = Translate into { $language } · { $source }
info-abstract-translation-throttled = Too many translation requests. Please try again later.
info-abstract-translation-error = Translation unavailable. Please try again.
# how a translation gets on
translate-microsoft = Microsoft Translator
translate-waiting = Waiting for { $source }, { $seconds } s
translate-thinking = { $source } is preparing the translation, { $seconds } s
translate-receiving =
    { $count ->
        [one] { $source } is translating: { $count } character, { $seconds } s
       *[other] { $source } is translating: { $count } characters, { $seconds } s
    }
translate-slow = { $source } has sent nothing yet, { $seconds } s so far
translate-stalled =
    { $count ->
        [1] { $source } sent nothing new for { $seconds } s, one character so far
       *[other] { $source } sent nothing new for { $seconds } s, { $count } characters so far
    }
translate-swapped = Your translation service gave no translation, so { $source } was asked.
translate-same = The text is in this language already.
translate-stopped = Translation stopped.
translate-stop = Stop
translate-switch = Use Microsoft Translator
translate-again = Translate again
info-affiliations = Affiliations
info-affiliations-fetch = Fetch affiliations
info-affiliations-fetch-tip = Send this paper’s DOI to OpenAlex to look up affiliations
info-affiliations-loading = Fetching…
info-affiliations-unavailable = No affiliations available yet. Try again later.
info-citation-key = Citation key
info-citation-key-copy = Copy citation key
info-citation-key-copied = Citation key copied
info-citation-key-copy-failed = Copy failed; select the text to copy it manually
info-citations-none = not fetched yet
info-citations-loading = Updating…
info-citations-updated = Updated.
info-journal-not-found = No data was found for this journal.
info-citations-unchanged = Already up to date.
info-citations-no-id = No DOI or PMID to look this up with.
info-citations-not-found = The sources do not list this paper.
info-citations-throttled = The source is unreachable or rate-limiting requests. Please try again later.
info-citations-failed = Update failed. Please try again later.
info-reading-value = { $pages }/{ $total } pp. · { $time }
info-reading-pages = { $pages } pp. · { $time }
info-reading-none = Not read yet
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
stats-hours-short = { $value }h
stats-minutes-short = { $value }m
stats-seconds-short = { $value }s
stats-back = Back to Reading
stats-goal-daily = { $value } minutes a day
stats-goal-weekly = { $value } days a week
stats-of-minutes = { $value } / { $target } min
stats-of-hours = { $value } / { $target } h
stats-of-days = { $value } / { $target } days
stats-of-papers = { $value } / { $target } papers
works-to-citation = Show where it cites this work
workbench-reveal = Show in Library
stats-not-ready = Loading reading records…
stats-empty = Nothing recorded yet
stats-empty-how = Open a PDF or EPUB, read for a while, and the numbers appear here.
stats-empty-scope = Nothing recorded in this scope yet
stats-undated = Another { $time } has no date: it counts in the total, not in the charts.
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
matrix-partial = Some annotations could not be read. The { $shown } here can’t be exported yet.
matrix-export-csv = Export CSV…
matrix-export-md = Export Markdown…
matrix-copy-md = Copy as Markdown
matrix-copied-md = Copied { $count } annotations, ready to paste into Obsidian or another Markdown editor
matrix-col-page = Page
matrix-col-tags = Tags
matrix-export = Export
matrix-remove-filter = Remove filter “{ $filter }”
matrix-removed-filters = Not in this scope, so no longer filtered by: { $filters }
matrix-type = Annotation type
matrix-search-help = Space: all words; |: any of them; -word: without it; quotes: exact phrase
matrix-comments-only = With comments
matrix-sort-source = As in the library list
matrix-sort-title = By title
matrix-loading = Gathering annotations…
matrix-untitled = Untitled paper
matrix-page = Page { $page }
matrix-comment = Comment
matrix-expand = More
matrix-collapse = Less
matrix-open = Open in the paper
matrix-copied = Copied
matrix-copy-failed = Could not copy. Please try again.
matrix-open-failed = Could not open the source. Check that the attachment is available.
matrix-load-failed = Could not read the annotations
matrix-exported = Exported { $count } annotations
matrix-exporting = Preparing { $count } annotations…
matrix-type-highlight = Highlight
matrix-type-underline = Underline
matrix-type-note = Note
matrix-type-text = Text
matrix-type-image = Image
matrix-type-ink = Ink

config-damaged = zest-config.json can’t be read. Layouts and tag colors are unavailable for now, and Zest won’t overwrite the file.
tags-tree-label = Nested tag tree
views-layout-triage = Choosing
views-layout-reading = Reading
views-layout-review = Looking back
rank-offline-tip = Nothing on this journal yet. In Zest’s settings, under Data, download the journal tables, import your own table, or turn on “Look up by itself”.
rank-empty-tip = No rank was found for this journal. In Zest’s settings, under Data, you can download the journal tables; other Chinese rankings need an easyScholar key. To look again, right-click and choose “Update citations and journal data”.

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
    } left alone: the name shown can’t be traced back to the tag
tags-rename-invalid = Nothing was renamed: the new names would clash. Try another name, or change the rule of the Tags column in the settings.

if-jcr-showjcr-derived = ShowJCR · Percentiles calculated from category ranks

info-jcr-heading = JCR { $year } · { $count ->
    [one] 1 category
   *[other] { $count } categories
    }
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
line-not-saved = { $field } not saved. Your text is kept.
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
notes-use-not-saved = Use not saved. Try again.
notes-later = Later
notes-done = Done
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
works-scope-view = Current list
works-find = Find them
works-update = Look again
works-source-tip = Sends the DOIs of these papers to OpenAlex to look up their references
works-source-tip-refs = Takes the references Refs has already, then sends the DOIs of these papers to OpenAlex
works-intro = Find the studies that { $count ->
        [one] this paper cites
       *[other] these { $count } papers cite in common
    }
works-intro-how = This sends their DOIs to OpenAlex.
works-intro-how-refs = This takes the references Refs has already, then sends the DOIs to OpenAlex for the rest.
works-none = No study is cited by two or more of these papers
works-none-how = Try a larger collection.
works-no-lists = No references were found for these papers
works-coverage = References found for { $covered } · { $date }
works-coverage-tip = OpenAlex has the references of { $openalex }, Refs of { $refs }. A paper that both have counts once.
works-progress = Looking up references { $done } / { $total }
works-truncated = Only the first { $max } papers were checked.
works-held = In your library
works-missing = Not in your library
works-type-review = Review
works-type-guideline = Guideline
works-open = Open web page
works-add = Add to library
works-add-no-identifier = It has no DOI, PMID or arXiv ID to add it by
works-adding = Adding to your library…
works-add-failed = Could not add it. Open the web page and save it with the browser connector.
works-no-identifier = None of these papers has a DOI, so there is nothing to look up.
works-throttled = OpenAlex is limiting requests. Try again later.
works-unreachable = Could not reach OpenAlex. Check your connection and try again.
works-failed = The lookup did not finish. Please try again.

# ---- evidence synthesis ----
matrix-color-none = No color
synthesis-layout = View as
synthesis-layout-papers = Side by side
synthesis-layout-list = In order
synthesis-search = Search annotations
synthesis-col-paper = Paper
synthesis-page = p. { $page }
synthesis-colon = { $before }: { $after }
synthesis-color-tip = Show only this color; click again to show all. Right-click to rename
synthesis-color-hint = For example, “Methods” or “Results”
synthesis-rename = Rename color
synthesis-pick = Add to Unsorted
synthesis-unpick = Remove from Unsorted
synthesis-pool = Unsorted
synthesis-pool-count = Unsorted { $count }
synthesis-pool-empty = Click an annotation to add it here.
synthesis-more = More actions
synthesis-target = Target question
synthesis-filed = Sorted into “{ $question }” · { $side }
synthesis-filed-elsewhere = Sorted
synthesis-put-back = Moved back to Unsorted
synthesis-unpicked = Removed from Unsorted
synthesis-file-in = Sort into
synthesis-to-side = Change to “{ $side }”
synthesis-to-question = Move to another question
synthesis-also-in = Also sort into
synthesis-to-pool = Move back to Unsorted
synthesis-figure-edit = Edit key figure
synthesis-figure-own = Use figure from the text
synthesis-question-edit = Edit question
synthesis-question-up = Move up
synthesis-question-down = Move down
synthesis-question-note = Create note from this question only
synthesis-question-delete = Delete question
synthesis-question-moved = Moved to position { $at }
synthesis-question-deleted = { $count ->
    [0] Question deleted
    [one] Question deleted, 1 annotation moved back to Unsorted
   *[other] Question deleted, { $count } annotations moved back to Unsorted
}
synthesis-redone = Redone
synthesis-lost = What you were editing was deleted in another window. Your last words were not saved: { $text }
synthesis-lost-copy = Copy text
synthesis-note-make = Create note
synthesis-note-making = Creating note…
synthesis-note-result = Note created with { $used ->
    [one] 1 annotation
   *[other] { $used } annotations
    }.{ $left ->
    [0] { "" }
    [one] { " " }1 unsorted annotation is not included.
   *[other] { " " }{ $left } unsorted annotations are not included.
    }{ $missing ->
    [0] { "" }
    [one] { " " }1 unavailable annotation is not included.
   *[other] { " " }{ $missing } unavailable annotations are not included.
    }{ $long ->
    [true] { " " }The note is too long to sync.
   *[other] { "" }
    }
synthesis-go-to = Go to
synthesis-clear = Clear Unsorted
synthesis-cleared = Cleared { $count } from Unsorted
synthesis-export-all = This synthesis ({ $count })
synthesis-export-listed = Listed ({ $count })
synthesis-export-missing = { $done }. { $missing ->
    [one] 1 unavailable annotation is not included.
   *[other] { $missing } unavailable annotations are not included.
    }
synthesis-name = Synthesis name
synthesis-new = New synthesis
synthesis-name-edit = Rename
synthesis-delete = Delete synthesis…
synthesis-delete-title = Delete “{ $name }”?
synthesis-delete-text = Its questions, conclusions and sorting will be deleted. Annotations are not affected.
synthesis-delete-button = Delete
synthesis-deleted = “{ $name }” deleted
synthesis-sort-year = By year, newest first
synthesis-no-query = “{ $query }” not found in { $count } annotations.
synthesis-no-match = No matching annotations
synthesis-empty = No annotations in this scope
synthesis-empty-how = Highlights and comments in PDFs appear here by color.
synthesis-note = Create Zotero note
synthesis-note-made = Note created from { $count } annotations
synthesis-note-nothing = No annotation in Unsorted is available, so no note can be created.
synthesis-note-failed = Could not create the note. Please try again.
synthesis-note-libraries = A note can only include annotations from one library.
synthesis-note-figure = Key figure: { $figure }
synthesis-note-ai = Some of the sorting or conclusions are based on AI suggestions ({ $names }), each confirmed by the reader.
synthesis-no-conclusion = No conclusion yet.
synthesis-view = View
synthesis-view-map = Evidence map
synthesis-view-detail = Evidence details
synthesis-view-marks = Annotations
synthesis-holds = { $papers ->
        [one] 1 paper
       *[other] { $papers } papers
    }, { $count ->
        [one] 1 annotation
       *[other] { $count } annotations
    }
synthesis-col-question = Question and conclusion
synthesis-question = Question
synthesis-question-new = New question
synthesis-question-tip = Click to show passages, F2 to edit
synthesis-question-hint = Enter a research question
synthesis-question-none = No matching questions
synthesis-search-questions = Search
synthesis-conclusion = Conclusion
synthesis-conclusion-hint = Add a conclusion
synthesis-first-how = Then sort annotations as for, against or limits, and write a conclusion.
synthesis-first-marks = Browse annotations
synthesis-gather = Add annotations
synthesis-figure = Key figure
synthesis-gone-trash = In the trash
synthesis-gone-deleted = Annotation deleted
synthesis-gone-no-library = Group not on this computer
synthesis-side-for = For
synthesis-side-against = Against
synthesis-side-limits = Limits
synthesis-unsaved = Evidence Synthesis couldn’t be saved
synthesis-file-newer = The Evidence Synthesis file was created by a newer version of Zest. Changes won’t be saved until you update Zest.
synthesis-file-unread = The Evidence Synthesis file can’t be read right now and was left as it is. Changes won’t be saved; restart Zotero to try again.
synthesis-file-stuck = The Evidence Synthesis file is damaged and couldn’t be set aside. Changes won’t be saved.
synthesis-file-restored = The Evidence Synthesis file { $kept ->
    [true] is damaged and was saved as { $name }.
   *[other] is missing.
    } It was restored from the backup. Recent changes may be missing.
synthesis-file-empty = The Evidence Synthesis file is damaged. It was saved as { $name }, and a new one was started.
synthesis-file-lost = Parts of the Evidence Synthesis file couldn’t be read and were skipped. The original was saved as { $name }.

# ---- evidence synthesis: sorting with AI ----
synthesis-ai-sort = Sort with AI
synthesis-ai-sort-tip = Suggest a question and a side for each unsorted annotation. Nothing is sorted until you accept it
synthesis-ai-again = Sort again with AI
synthesis-ai-doing = Sorting
synthesis-ai-what = { $questions ->
    [one] 1 question
   *[other] { $questions } questions
    }, { $count ->
    [one] 1 annotation
   *[other] { $count } annotations
    }{ $left ->
    [0] { "" }
   *[other] { " " }({ $left } without text not sent)
    }
synthesis-ai-rest = { $what }, the other { $count } next time
synthesis-ai-holds = questions, annotation text and comments, authors and years
synthesis-ai-suggested = AI suggestion
synthesis-ai-pending = { $count ->
    [one] 1 AI suggestion to review
   *[other] { $count } AI suggestions to review
    }
synthesis-ai-accept = Accept
synthesis-ai-ignore = Ignore
synthesis-ai-accept-all = Accept all
synthesis-ai-ignore-all = Ignore all
synthesis-ai-accepted = { $count ->
    [one] 1 suggestion accepted
   *[other] { $count } suggestions accepted
    }
synthesis-ai-ignored = { $count ->
    [one] 1 suggestion ignored
   *[other] { $count } suggestions ignored
    }
synthesis-ai-limits = Limits
synthesis-ai-none = No matching question
synthesis-ai-nothing = No matching question found. Add a question, then sort again.
synthesis-ai-draft = Draft with AI
synthesis-ai-draft-tip = Draft a conclusion from the sorted annotations. Nothing is written until you accept it
synthesis-ai-check = Check with AI
synthesis-ai-doing-draft = Drafting a conclusion
synthesis-ai-doing-check = Checking the conclusion
synthesis-ai-what-check = { $questions ->
    [one] 1 question with its conclusion
   *[other] { $questions } questions with their conclusions
    }, { $count ->
    [one] 1 annotation
   *[other] { $count } annotations
    }{ $left ->
    [0] { "" }
   *[other] { " " }({ $left } without text not sent)
    }
synthesis-ai-holds-check = the question and its conclusion, annotation text and comments, authors and years
synthesis-ai-pending-drafts = { $count ->
    [one] 1 AI suggestion to review.
   *[other] { $count } AI suggestions to review.
    } Numbers and quotes were checked. Please check the meaning.
synthesis-ai-draft-label = Draft
synthesis-ai-gap-label = May be missing
synthesis-ai-sources = { " " }(|; |)
synthesis-ai-source = Show annotation
synthesis-ai-unused = Not cited: { $names }
synthesis-ai-edit = Edit
synthesis-ai-written = Added to the conclusion
synthesis-ai-wordless = The annotations of this question have no text.
synthesis-ai-held = A number or quote in the draft doesn’t match the annotations. The draft is not shown.
synthesis-ai-bare = The draft doesn’t name the annotations it is based on and is not shown.
synthesis-ai-held-gaps = { $count ->
    [one] 1 point couldn’t be matched to the annotations and is not shown.
   *[other] { $count } points couldn’t be matched to the annotations and are not shown.
    }
synthesis-ai-complete = No missing conditions found. This is for reference only.

# ---- AI ----
ai-service-paste = Copy and paste
ai-service-openai = OpenAI API
ai-service-claude = Claude API
ai-service-deepseek = DeepSeek API
ai-service-ollama = Ollama
ai-service-lmstudio = LM Studio
ai-label = { $action } (AI)
ai-again = { $action } again (AI)
ai-preparing = Preparing…
ai-cancel = Cancel
ai-send = Send
ai-stop = Stop
ai-resume = Continue
ai-retry = Try again
ai-model-change = Change service and model
ai-stays-here = On this computer, not uploaded
ai-local = Local server
ai-goes-away = Sent to the cloud
ai-elsewhere = Paste into another AI
ai-settings = AI settings…
ai-sends-out = Sends { $what }
ai-sends-here = Processed on this computer, not uploaded. Includes { $what }
ai-sends-local = Sent to LM Studio on this computer. Includes { $what }
ai-sends-cloud = Sent to the cloud through Ollama. Includes { $what }
ai-sends-relay = Sent to the cloud through Ollama on { $host }. Includes { $what }
ai-sends-host = Sent to { $host }. Includes { $what }
ai-sends-chat = Copy the prompt, then paste the answer. Includes { $what }
ai-in-batches = { $what }, in { $count } requests
ai-preview = View content
ai-preview-lead = The full text to be sent: { $what }, about { $tokens } tokens, plus the answer.
ai-changed = The service or model has changed. Confirm before sending.
ai-waiting = Waiting for a response, { $seconds } s
ai-waiting-of = Waiting for a response, { $seconds } s, { $count }/{ $total } done
ai-doing = { $doing }, { $seconds } s
ai-doing-of = { $doing } { $count }/{ $total }, { $seconds } s
ai-doing-written = { $doing }, { $count } characters, { $seconds } s
ai-stalled = No response for { $seconds } s
ai-stalled-of = No response for { $seconds } s, { $count }/{ $total } done
ai-stopped = Stopped.
ai-stopped-of = Stopped, { $count }/{ $total } done.
ai-done-of = { $count }/{ $total } done.
ai-done-wait = { $count }/{ $total } done. You can continue in { $seconds } s.
ai-wait = You can try again in { $seconds } s.
ai-sentences = { $first } { $second }
ai-doing-locate = Locating evidence
ai-doing-omissions = Checking against annotations
ai-paste-copy = Copy prompt
ai-paste-copied = Copied
ai-paste-take = Paste answer
ai-paste-none = The clipboard has no usable answer. Copy the AI’s complete answer first.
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
ai-what-pages = the research question and { $pages } pages of text
ai-what-marks = { $count } annotations and related text
ai-need-question = Write down the research question above first.
ai-need-notes = Write the core finding or research value first.
ai-need-marks = This paper has no annotations with text yet.
ai-need-key = There is no key for the { $service } yet. Add one in Settings first.
ai-no-pdf = This item has no PDF to read.
ai-pdf-not-ready = The PDF is not ready yet. Try again in a moment.
ai-no-text = This PDF has no selectable text. It may be a scan.
ai-error-prepare = Could not prepare the content. Please try again.
ai-error-address = The address is not valid. Use this computer or your local network, or https for anything else.
ai-error-cancelled = Canceled.
ai-error-cut = The connection broke off before the answer was complete.
ai-error-format = The answer was incomplete or malformed.
ai-error-key = The key is missing or was rejected. Check it in Settings.
ai-error-model = This model was not found. Check its name in Settings.
ai-error-network = Could not reach the service, or it took too long.
ai-error-nofit = The content is longer than this model can read and was not sent. Choose a model with a longer context, or reduce the content.
ai-error-quota = The quota or balance is used up.
ai-error-rate = Too many requests.
ai-error-refused = The model declined to answer this.
ai-error-request = The service did not accept the request.
ai-error-server = The service has a problem.
ai-error-toolong = The content is longer than this model can read. Choose a model with a longer context.
ai-error-truncated = The answer reached its length limit and was not completed.
ai-open-settings = Open Settings

# ---- color names ----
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
notice-close = Close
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
refresh-up-to-date = Everything about these journals is on this computer already.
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
refresh-silent = { $sources } isn’t answering for now. Citations updated: { $papers }; papers with data still to update: { $count }
refresh-unreachable = Could not reach { $sources }. Check the network. Citations updated: { $papers }; papers with data still to update: { $count }
clear-reading-title = Clear the reading record of { $count ->
    [one] 1 paper
   *[other] { $count } papers
    }?
clear-reading-text = The time per page and per day is deleted and can’t be brought back. Status, rating and notes stay.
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
workbench-scope-selected = Selected items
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
works-coverage-part = OpenAlex: only { $done } / { $total } checked
works-fill = Look up { $count } more
works-fill-tip = The references of { $count ->
        [one] one paper are
       *[other] { $count } papers are
    } not counted yet. Refs looks for them in the PDFs, then in its online sources.
works-fill-progress = Refs is looking up references { $done } / { $total }
works-fill-all = Refs found the references of { $count ->
        [one] this paper; it is
       *[other] these { $count } papers; they are
    } counted now
works-fill-some = Refs found references for { $found } of these papers, but none for { $rest }
works-fill-none = Refs found no references for { $count ->
        [one] this paper
       *[other] these { $count } papers
    } either
works-fill-unreachable = Refs could not reach its online sources. { $count ->
        [one] One paper is
       *[other] { $count } papers are
    } still without references.
works-fill-gone = The lookup was cut off. Refs may have been turned off or updated.
works-col-count = Shared by
works-col-count-tip = How many of the papers with known references cite it
works-col-recent = Cited lately
works-col-recent-tip = Citations this year and last, from OpenAlex
works-col-all = All
works-figure-top = of its year and field
works-authors = { $author } et al.
works-cited-by = { $count } of your papers cite it
works-from = Sources: OpenAlex { $openalex }, Refs { $refs }
works-from-tip = A paper that both know about counts once
works-unknown = OpenAlex does not have it, so its citations are not known
works-filter-review = Reviews and guidelines only
works-filter-recent = Last ten years only
works-copy = Copy reference
works-copied = Copied
works-added = Added to your library: { $title }

# ---- settings ----
set-groups = Zest settings
set-group-failed = These settings could not be shown. Restart Zotero and try again.
set-group-list = List
set-group-side = Side pane
set-group-workbench = Workbench
set-group-colors = Colors
set-group-data = Data
set-group-ai = AI
set-more = More for { $name }
set-custom = Custom…
set-automatic = Automatic
set-days-unit = days
set-minutes-unit = minutes
set-import = Import…
set-export = Export
set-export-file = Export…
set-column-title = Title
set-title-about = Zest only adds marks
set-title-bold = Bold titles
set-title-bold-no = Never bold
set-title-bold-unread = Bold if new
set-title-bold-empty = Bold if new or no status
set-reading-about = Time spent and page heat
set-reading-look = What it shows
set-reading-look-grid = Time and heat map
set-reading-look-row = Heat map
set-reading-look-curve = Curve
set-reading-look-time = Time
set-status-about = From New to Read
set-status-derive = Without a status
set-status-derive-on = Work it out if not set
set-status-derive-off = Only what I set
set-status-write = Change the status as I read
set-status-write-hint = Opening a new paper makes it In Progress; enough pages and time make it Read. Kept in the paper’s Extra field, which Zotero syncs.
set-status-write-empty = Also for papers without a status
set-status-pages = Read once I have seen
set-status-pages-unit = % of the pages
set-status-minutes = and spent at least
set-rating-about = Click a star to rate
set-rating-place = Where ratings show
set-rating-place-column = In the Rating column
set-rating-place-title = Before the title
set-rating-place-both = In both places
set-rating-mark = Given stars
set-rating-empty = Empty stars
set-rating-line = Name in the Extra field
set-rating-line-hint = Used another rating plugin? Pick the name it writes.
set-rating-import = Import star tags…
set-tags-about = Same colors as the tag tree
set-tags-which = Which tags show
set-tags-hash = Tags starting with #
set-tags-all = All tags
set-tags-rule = Rule
set-tags-rule-hint = # shows tags that start with #, without it. ~~/ shows tags that don’t start with /; several characters are fine. /^#(.+)/ is a regular expression and shows the part in brackets. The tag tree follows the same rule.
set-tags-colored = Add a column for colored tags
set-tags-colored-hint = Only tags with a color in Zotero. You can sort by it.
set-tags-title = Hide colored tags before the title
set-annots-about = Count and colors; the first sort is slow
set-annots-style = How annotations are drawn
set-annots-bar = Heat map
set-annots-stack = Color shares
set-annots-circle = Dots
set-ranks-about = JCR and XinRui; CAS if you turn it on
set-ranks-which = Which ranks show
set-ranks-xr = JCR and XinRui
set-ranks-both = XinRui and CAS
set-ranks-cas = CAS first
set-ranks-jcr = JCR only
set-ranks-fields = Fields
set-ranks-fields-hint = Separated by commas, shown in this order. xr is XinRui, sciUp is CAS, sci is JCR. For others see easyScholar or your own table.
set-ranks-sort = Sort by
set-ranks-sort-hint = For example sci, -sciif. A minus sorts from high to low. Journals without a value come last.
set-ranks-map = Rewrite
set-ranks-map-hint = For example /^Q([1-4])$/=JCR $1. Nothing after the equals sign hides the value. Separate rules with commas.
set-metric-about = The number and its percentile
set-metric-which = Which impact factor
set-metric-jif = Standard JIF only
set-metric-any = Another value without a JIF
set-metric-five = Five-year JIF first
set-metric-openalex = OpenAlex two-year mean first
set-metric-field = Field
set-metric-field-hint = Name a column of your own table to show its numbers.
set-venue-about = Journal, conference, book or publisher
set-cited-about = Looked up only when you ask
set-within-about = Papers in this library that cite it, counted by Refs. Click the number to see them.
set-cited-from = Where counts come from
set-cited-all = All three
set-cited-none = None
set-cited-stale = Out of date after
set-cited-stale-hint = Older counts are dimmed and looked up again when you update.
set-authors-about = Format and order
set-authors-which = Which authors show
set-authors-first-last = { $count ->
    [1] First and last
   *[other] First { $count } and last
    }
set-authors-first-few = { $count ->
    [1] First et al.
   *[other] First { $count }
    }
set-authors-all = All authors
set-authors-advisor = Thesis advisor
set-authors-count = How many first
set-authors-order = Name order
set-authors-order-auto = By script: 王小明, John Smith
set-authors-order-given = Given name first
set-authors-order-family = Family name first
set-authors-given = Given names
set-authors-given-full = In full
set-authors-given-initials = Initials
set-authors-given-none = Leave out
set-authors-self = My name
set-authors-self-hint = As it appears in the list; it is shown in bold. Separate spellings with commas.
set-authors-mark-last = Mark the last author
set-authors-column-first = Add a column for the first author
set-authors-column-last = Add a column for the last author
set-authors-separator = Between names
set-authors-others = For “et al.”
set-authors-omitted = For omitted names
set-authors-import = Use my Better Authors settings
set-remark-about = The one line from your notes
set-tree = Tag tree
set-tree-about = Replaces the tag panel
set-tree-sort = Order of the tag tree
set-tree-az = A to Z
set-tree-za = Z to A
set-tree-most = Most used first
set-tree-least = Least used first
set-tree-link = Level separator
set-tree-link-hint = The tag “Method/Cohort” shows as “Cohort” under “Method”.
set-tree-children = Include tags on files, notes and annotations
set-layouts-about = Switch in the menu of a column header or Zest’s toolbar menu
set-layouts-original = Comes with Zest
set-layouts-changed = Changed, { $columns }
set-layouts-reset = Reset “{ $name }” to how it came
set-layouts-places = Collections with their own layout
set-layouts-places-none = None yet. Select a collection and choose its layout in the layout menu.
set-layouts-place-missing = A collection that isn’t on this computer
set-layouts-place-remove = Take the layout away from “{ $place }”
set-layouts-name = Name of the layout
set-layouts-columns = { $count ->
        [one] 1 column
       *[other] { $count } columns
    }
set-layouts-remove = Delete “{ $name }”
set-side-reading-about = Progress, status, rating and notes
set-side-annots-about = Annotations by color; click one to open it
set-side-info-about = Ranks, impact factor, citations, abstract
set-side-abstract = Show the abstract
set-side-translate = Abstracts are translated by
set-side-translate-hint = Translations are kept on this computer, so none is asked for twice, except those where another service had to stand in. Automatic: first the service you chose in Translate for Zotero; if that is missing or fails, Microsoft Translator, which is free, and then Google in Translate for Zotero.
set-side-translate-auto = Automatic
set-side-translate-plugin = Translate for Zotero only
set-side-translate-microsoft = Microsoft Translator only
set-side-institutions = Look up institutions by itself
set-side-institutions-hint = Sends the DOI to OpenAlex once a paper stays selected. Without it, you can still ask in the side pane.
set-tracker = Reading time
set-tracker-about = Timed by page while a PDF or EPUB is in front
set-tracker-pause = Pause when I am away for
set-tracker-pause-minutes = Pause after { $minutes ->
        [one] 1 minute
       *[other] { $minutes } minutes
    } away
set-tracker-pause-seconds = Pause after { $seconds } seconds away
set-goal = Reading goal
set-goal-about = What the statistics measure against
set-goal-daily = Minutes a day
set-goal-weekly = Days a week
set-color-names = Highlight colors
set-color-names-about = Name what each color means; used in the side pane and Evidence Synthesis
set-color-name = Name for { $color }
set-accent = Accent
set-accent-about = Buttons, progress and page heat
set-accent-blue = Blue
set-accent-green = Green
set-accent-teal = Teal
set-accent-violet = Violet
set-accent-clay = Clay
set-accent-gray = Graphite
set-accent-other = Another color
set-rank-colors-about = Click a grade to change its color
set-rank-other = Other
set-rank-color = { $grade }: { $color }
set-colors-reset = One palette
set-colors-reset-about = Drop the colors you changed one by one
set-colors-reset-button = Use the palette
set-colors-reset-done = The palette is back
set-tag-colors = Change a tag’s color in the tag tree: right-click it and choose “Color”.
set-data-own = Your record and settings
set-record = Reading record
set-record-about = Stays on this computer, not synced
set-export-json = JSON, to import again
set-export-csv = CSV, for spreadsheets
set-record-place = Where it is: { $path }
set-record-migrate = Import from Zotero Style…
set-synthesis-about = Stored only on this computer, not synced. Notes created from it do sync.
set-synthesis-move = To use it on another computer, quit Zotero on both first, then copy this file to the Zotero data directory there.
set-config = All settings
set-config-about = Without keys
set-config-export-title = Export Zest settings
set-config-import-title = Import Zest settings
set-config-exported = Exported settings, layouts ({ $views }) and tag colors ({ $rules })
set-config-imported = Imported { $prefs } settings. Layouts: { $views }, tag colors: { $rules }{ $skipped ->
        [0] {""}
       *[other] . Skipped { $skipped }
    }
set-config-import-failed = Not imported: this is not a Zest settings file.
set-data-journals = Journals and citations
set-tables = Journal tables
set-tables-about = XinRui { $xr }, CAS { $cas } and JCR { $jcr }. About 6 MB, no key, and offline once downloaded
set-tables-here = { $tables }
set-tables-partly = { $tables }. Still missing: { $missing }
set-tables-one = { $name } { $year } ({ $count } journals)
set-tables-xr = XinRui
set-tables-cas = CAS
set-tables-jcr = JCR
set-tables-get = Download
set-tables-complete = Get the rest
set-tables-update = Update
tables-offer = Journal tables not downloaded, 6 MB
tables-offer-partly = Some journal tables are missing
tables-offer-no = No thanks
tables-offer-done = Downloaded. Citations: right-click → Zest → Update citations…
set-tables-busy = Downloading { $name } ({ $at } of { $total })
set-tables-done = Downloaded: { $tables }
set-tables-failed = Not downloaded: { $tables }. What you had is unchanged.
set-tables-unreachable = GitHub can’t be reached. Not downloaded: { $tables }. You can also get the CSV files with your browser and import them as your own table.
set-tables-browser = Open in browser
set-tables-publisher = XinRui Scholar
set-tables-source = XinRui is published by { $publisher }, CAS by the National Science Library (2025 is its last edition) and JCR by Clarivate; the third-party repository ShowJCR puts them together. The data belongs to its publishers and is for personal study and research only. Zest neither includes it nor passes it on: it is saved on this computer when you press the button.
set-table = Your own table
set-table-about = CSV or JSON, used first
set-table-import-title = Import a journal table
set-table-size = { $count } journals: { $fields }
set-table-done = Imported { $name }, { $count } journals
set-table-empty = No journals in this file. It needs a column called name or issn; every other column is one kind of data.
set-table-failed = Not imported: { $error }
set-table-remove = Remove
set-table-remove-title = Remove “{ $name }”?
set-table-remove-text = Its data no longer shows in the list. To use it again, import or download it again.
set-table-remove-button = Remove
set-easyscholar-about = Adds other Chinese rankings; optional
set-easyscholar-hint = Free at easyscholar.cc.
set-openalex-about = Two-year mean citedness; key optional
set-openalex-hint = Without a key you share a small daily allowance with everyone on your network. Free at openalex.org/settings/api-key. Zest and Refs share this key: save or delete it in either.
set-lookup = Look up by itself
set-lookup-about = Fills in journals as you browse the list
set-lookup-days = Keep results for
set-lookup-clear = Clear results
set-lookup-cleared = Cleared the journal data that was looked up
set-semanticscholar-about = Counts and contexts, key optional
set-semanticscholar-hint = Without a key you share a limit with everyone and may be refused. Free at semanticscholar.org/product/api.
set-data-papers = Exporting papers
set-strip = Papers only
set-strip-about = No status, rating or finding in BibTeX and other files
set-about-guide = Guide
set-about-report = Report a problem
set-key = Key
set-key-save = Save
set-key-check = Check
set-key-has = Key saved
set-key-has-none = No key
set-key-stored = Kept in the login manager and never shown. Type a new one to replace it, or empty the field and save to delete it.
set-key-saved = Saved in the login manager.
set-key-removed = Key deleted.
set-key-pending = Zest no longer uses this key, but the login manager has not deleted it. Unlock it and press “Save” again.
set-key-unsaved = The login manager is not available, so the key was not saved. Unlock it and press “Save” again.
set-key-plain = An earlier version stored this key in plain text. Zest moves it to the login manager as soon as that is available.
set-key-none = No key saved yet.
set-key-checking = Checking…
set-key-works = The key works.
set-key-refused = The service refused this key. It may be mistyped or expired.
set-key-busy = The service is limiting requests. Check again in a minute.
set-key-network = The service could not be reached. Check your connection.
set-ai = AI help
set-ai-about = Sends only when you ask, after showing you all of it. Nothing is written to your library by itself
set-ai-service = Service
set-ai-service-about = With your own API key. Local models and copy and paste need none
set-ai-sends = What is sent
set-ai-sends-about = Locate evidence: your question and the PDF’s text
    Check against annotations: your notes and this paper’s annotations
    Sort with AI: the questions and the unsorted annotations of a synthesis
    Draft and Check with AI: one question with its annotations and conclusion
set-ai-paste-hint = Connects to nothing. Zest writes the prompt; paste it into ChatGPT, Claude, DeepSeek or another chat, then paste the answer back to have it checked.
set-ai-openai-hint = From platform.openai.com. Billed by use, not part of a ChatGPT plan.
set-ai-claude-hint = From platform.claude.com. Billed by use, not part of a Claude plan. The default model keeps requests for 30 days.
set-ai-deepseek-hint = From platform.deepseek.com. Paid in advance.
set-ai-ollama-hint = The model runs on this computer or your network, and nothing leaves it. Models with “cloud” in their names run in Ollama’s cloud; Zest tells you before sending.
set-ai-lmstudio-hint = The model runs on this computer or your network. With LM Link, content may be sent to another of your devices.
set-ai-address = Address
set-ai-model = Model
set-ai-model-first = Empty: the first one
set-ai-pick = Choose…
set-ai-check = Test the connection
set-ai-checking = Connecting…
set-ai-works = Connected.
set-ai-no-models = Connected, but this service has no models yet.
set-ai-wrong-model = Connected, but there is no model called “{ $model }”.
set-sample-1-title = Neoadjuvant immunotherapy in resectable lung cancer
set-sample-1-authors = Keller, Anna; Rossi, Marco; Tanaka, Yui; Olsen, Erik
set-sample-1-venue = Frontiers of Clinical Oncology
set-sample-2-title = Reading time as a predictor of recall: a cohort study
set-sample-2-authors = Novak, Petra; Hughes, Daniel
set-sample-2-venue = Learning and Cognition
set-sample-3-title = Methods for evidence synthesis: a review
set-sample-3-authors = Moreau, Claire; Berg, Lars, contributor
set-sample-3-venue = Methods Letters
set-sample-remark = Event-free survival was longer
set-sample-tag-topic = Lung cancer
set-sample-tag-method = Method/Cohort
set-sample-tag-kind = Review

snow-wish = Happy New Year
snow-hint = Give me a pat
snow-off = Put the Winter Surprise Away
set-snow = A small winter surprise
set-snow-about = Comes once by itself, then stays off. Turn it on to have it here for a while every winter. Refs shares this switch

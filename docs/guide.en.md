# Zest user guide

[简体中文](guide.zh-CN.md) · **English** · [Back to README](../README.en.md)

This guide uses the English interface labels in Zest for Zotero 10 and 11.
Install the plugin using the [README instructions](../README.en.md#install).

## Contents

1. [The Z menu, column layouts and the workbench](#layout)
2. [Track reading, status, ratings and goals](#reading)
3. [Configure journal data and citation counts](#journals)
4. [Read and copy citation keys](#citation-keys)
5. [Assess a paper and read its abstract](#abstracts)
6. [From choosing papers to writing: four tools](#workflow)
7. [Evidence Synthesis and annotations](#annotations)
8. [AI assistance](#ai)
9. [Organise tags and save column views](#tags-views)
10. [Export, import and back up data](#data)
11. [Frequently asked questions](#faq)

<a id="layout"></a>

## 1. The Z menu, column layouts and the workbench

1. Open a library or collection in Zotero and find **Z** in the item-list toolbar.
2. Open **Column layout** and pick the one for the job at hand:
   - **Choosing papers**: year, authors, venue, journal tags, impact factor and
     citations, newest additions first.
   - **Reading**: reading time, status and rating, most-read first.
   - **Looking back**: remark, rating, status and citations, best-rated first.
3. Select a paper to see the Zest sections in the right-hand item pane.
4. Open **Z → Zest Settings…** to adjust the columns and tools you use.

The first application enables the columns a layout needs. Later applications
respect columns you have disabled in settings. A narrow list leaves out some
columns; widen the window and apply the layout again to get them back.

To undo the latest layout switch, right-click a column header and choose
**Zest views → Restore the layout from before the last switch**.

The **Z** menu provides these shortcuts:

| Menu entry                                               | Action                                            |
| -------------------------------------------------------- | ------------------------------------------------- |
| Reading workbench…                                       | Open the workbench and continue a paper           |
| Evidence Synthesis…                                      | Compare annotations across papers, export or note |
| Reading statistics…                                      | Check goals, trends and the yearly heat map       |
| Column layout                                            | Apply one of the three layouts                    |
| Nested tag tree                                          | Toggle the nested tag selector                    |
| Refresh journal data for selected items only…            | Run a one-time lookup using enabled sources       |
| Automatically look up journal data online while browsing | Toggle automatic lookups, off by default          |
| Zest Settings…                                           | Open Zest preferences                             |

The **reading workbench** is one window with four pages: **Foundational Works**,
**Reading**, **Evidence Synthesis** and **Reading statistics**.

A selected paper has three Zest sections in the item pane: **Reading** (research
question, progress, status, rating and reading notes), **Annotations** (all marks
in this paper) and **Assessment** (journal data, authors, abstract and links).
They are also available beside an open PDF.

Zotero 11 can open several library tabs in one window. Filters, the tag tree and
the Z button belong to each tab separately.

**Tools → Zest** also provides the main tools and reading-data
import/export. Settings are grouped under **Reading**, **Bibliographic details**,
**Workspace**, **Appearance**, and **Data and advanced**.

<a id="reading"></a>

## 2. Track reading, status, ratings and goals

### Reading time and the heat strip

1. Open a PDF or EPUB in Zotero's reader.
2. Read with the document focused. Tracking is enabled by default and pauses
   after **120 seconds without input**.
3. Return to the library to see the **Reading** column and the reading strip in
   the **Reading** section. Click a strip segment to open that page.

Change tracking and idle time in **Zest Settings → Reading Tracker**. The
**Reading Heat** section controls the heat colour, opacity and title decoration.
Recorded time and pages seen describe reading activity, not comprehension or
proof of completing a paper.

### Status and automatic updates

Click a status dot in the list or choose **right-click item → Zest → Read Status**.
The choices are **New**, **To Read**, **In Progress**, **Read**, **Not Reading**,
and **Clear status**.

- A filled dot represents a status stored in `Extra`.
- A ring represents a status derived from reading records or Zotero's own
  last-read information when no status has been set. This display alone writes
  nothing to the item.
- **Also write it into Extra** is a separate setting, enabled by default.
  Starting to read an item marked New or To Read changes it to In Progress.
  Crossing the configured completion threshold can mark it Read.
  Automatic updates leave custom status labels unchanged.
- The default completion threshold is **90% of pages seen and at least
  5 minutes read**. Applying these writes to items with no status is separately
  controlled by **Also apply to items that have no status yet**, which is off
  by default.

Use the settings in **Reading Tracker** to choose whether you want derived
display, writes to `Extra`, or both. Clearing a stored status can reveal the
derived status again while automatic display is enabled.

### Ratings and a one-line remark

Click a star in the **Rating** column or the **Reading** section to set a rating. Clicking
the current star lowers it; clicking the first star again clears the rating.
The item context menu also supports ratings for selected papers.

Under **Item List Columns**, choose whether stars appear in the Rating column,
the title, or both. These displays share one value and do not modify the title.
To bring existing pure-star tags into ratings, select papers and choose
**Import star tags from selected papers…** in settings, or the star-rating import
command at **right-click → Zest → Rating → Import ratings from star tags…**.
Review the preview before confirming; existing ratings are preserved and tags
are not deleted.

Enable the **Remark** column if needed. Double-click its cell to edit a one-line
takeaway, or edit the remark in the **Reading** section. Ratings and remarks are stored
in the item's `Extra` field.

### Goals and statistics

Open **Z → Reading statistics…**. Set **Daily goal** and **Days per week**,
then explore the trend, yearly heat map and milestones. The defaults are
30 minutes per day and 5 days per week.

Statistics use local reading records. Use **Refresh** for
a new snapshot, and **View daily data** for exact chart values. Importing or
clearing reading records also changes the calculated statistics.

### Continue reading

Open **Z → Reading workbench…**. The **Reading** page lists up to five papers
marked **In Progress**, most recent first, taken from the 32 papers you read most
recently. **Continue** opens the page where you stopped, and **Show in Library**
selects the item. A status you set yourself takes priority. Each main window has
its own workbench.

<a id="journals"></a>

## 3. Configure journal data and citation counts

### Choose sources and make a first lookup

1. Open **Zest Settings → Journal Ranking** and enable the **Pub Tags**, **IF**
   or **Venue** columns you want.
2. Choose your sources. Local journal datasets take priority, followed by
   easyScholar and then OpenAlex for available fields.
3. For easyScholar, enter your key, click **Save**, then **Test**.
4. Select papers in the current library window and choose
   **Z → Refresh journal data for selected items only…**. The same command is
   available under **Zest** in the right-click menu. The toolbar command is
   disabled if you select only attachments or notes.
5. Hover over a badge to check its field and source. Select the item to inspect
   JCR metrics in the **Assessment** section.

A one-time refresh can contact enabled online sources. It leaves the automatic
lookup setting unchanged. For local-only refreshes, disable easyScholar and
OpenAlex before refreshing selected items.

Automatic lookups are **off by default**. Enable **Automatically look up journal data
online while browsing** in the **Z** menu or **Zest Settings → Journal Ranking**.
Turn it off to stop automatic lookups. Cached results and imported local
datasets remain available. The default ranking cache duration is 30 days.

The services provide different data:

| Source        | Role                                                                   |
| ------------- | ---------------------------------------------------------------------- |
| Local dataset | Your own journal ranking or institutional fields; works offline        |
| easyScholar   | Ranking and impact-factor fields available to your key and the service |
| OpenAlex      | Its own journal metrics, including two-year mean citedness and h-index |

**OpenAlex's two-year mean citedness is not a Journal Impact Factor.** Enabling
OpenAlex does not supply XinRui, CAS or JCR data. Those fields need a suitable
local dataset or easyScholar response. Select an item to check the field and
source in the **Assessment** section.
Check the data source and its reporting year when using metrics; a cache refresh
does not guarantee a newer annual ranking exists.

Keys are normally saved in Zotero's login manager and are excluded from
configuration exports. If the settings report **Stored in plain text: the login
manager was unavailable**, resolve the login-manager problem and save the key
again. You will need to configure keys separately after moving to another setup.

### XinRui first, historical CAS as a fallback

The default **Fields** value is `xr, sci, sciif`:

- The primary ranking slot uses **XinRui (`xr`)** when a usable value is present.
- Otherwise it uses **historical CAS (`sciUp`)**, if available.
- It does not duplicate XinRui and CAS in that default slot.
- `sci` is the JCR quartile field and `sciif` is the impact-factor field.

In the English interface, the default display puts JCR first, then the
XinRui/CAS slot, then IF. In the Chinese interface, the XinRui/CAS slot comes
first, and XinRui badges omit the “新锐” prefix to save space. The underlying
source remains unchanged; historical CAS badges retain their CAS label.

To request a different order or both systems explicitly, enter a custom list,
for example `sciUp, xr, sciif`. **Field mapping** can rename fields or rewrite
values; an empty right-hand side hides a match. Expand **Field mapping syntax
and examples** in settings before writing rules. Hiding a chosen XinRui value
with a rule does not bring CAS back into the default slot.

Keep **Text colour** set to **Auto** for native theme text on a tinted badge
background. Automatic text mode limits background opacity to 0.25 for
legibility; an explicit custom text colour allows the configured opacity up to 1.

### Read IF and category percentiles

The **IF** column first tries the configured **IF field**, then standard JIF,
five-year impact factor (`5Y`) and OpenAlex two-year mean citedness (`OA 2y`,
field `oa2yr`), in that order. Standard JIF has no extra label. Other custom
metrics show the field name or an abbreviation.

By default, sorting can mix these metrics. To compare standard JIF values
only, enable **Show only standard JIF in the IF column** under
**Zest Settings → Journal Ranking**. This ignores the custom field, leaves
missing values blank and excludes other metrics from the numerical sort.

Choose **Show as → IF above JCR percentile** in settings. The IF number is
centred above a marker whose position shows the JIF percentile for the same
metric year and subject category; farther right means a higher percentile.
P90 means the 90th percentile. A single-category marker at P90 or above gains
an outline. The thin grey line is the 0–100 scale; a thicker grey segment spans
multiple categories from lowest to highest percentile. **Number only** is also
available.

Select a paper to see the **Assessment** section:

- The journal name, IF and quartile badges remain visible. IF and quartile are
  shown once, without repeating them in the details.
- JCR details start collapsed. The summary shows the year and category count,
  for example **JCR 2025 · 2 categories**.
- Click the summary to expand all categories. Each category has a compact
  two-column layout: **Rank**, such as **17/321**, and **Percentile**, such as
  **94.9**. Percentile is the journal's position within that category, not a
  percentage of its IF.
- Click again to collapse. Zest keeps your open or closed choice as you select
  other papers in the same window.

The data source and calculation method are explained in
**Zest Settings → Local Journal Datasets**. The IF column does not add a hover
popup.

Without valid percentile data, the graphic stays hidden. Q1–Q4, XinRui and CAS
zones cannot determine an exact JIF percentile. Five-year IF and OpenAlex metrics
do not inherit standard JIF percentiles. easyScholar remains available for IF
and JCR quartiles; the public API documentation and responses checked so far do
not provide the required percentiles, metric years or per-category ranks. Use
ShowJCR rank data or import explicit percentiles as described below.

### Download or update ShowJCR data

1. Open **Zest Settings → Local Journal Datasets → Download / update ShowJCR**.
   Clicking this button downloads the supported JCR CSV from the third-party
   [ShowJCR repository](https://github.com/hitfyd/ShowJCR).
2. After a successful download, the data applies immediately, is stored locally
   and works offline. You do not need to refresh journal data again.
3. Click the same button when you want to update. A successful update replaces
   the existing ShowJCR dataset without adding a duplicate; a failed download,
   invalid file or save failure keeps the previous usable dataset.

Zest downloads this data only when you click the button; it does not check for
updates in the background. The button uses a verified, fixed snapshot of
JCR2025 (ShowJCR commit `c8da202c`); clicking again downloads that same snapshot.
A newer annual table requires a plugin update or manual CSV import. You can
download the original ShowJCR JCR CSV yourself and select **Import dataset…**:
Zest recognises that format without requiring you to rename its columns.

ShowJCR supplies category ranks. The source and percentile calculation method
appear in the ShowJCR settings hint. Zest uses `100 × (N − r + 0.5) / N`, where `r` and `N` are the
CSV's supplied category rank and total. It preserves tied ranks as supplied,
without reordering journals, substituting average ranks or deriving a
percentile from Q1–Q4. The metric year comes from the `IF(YYYY)` header
(`IF(2025)` in the supported file), not its download date.

The graphic covers all of a journal's categories. If any category lacks a
valid rank, including `N/A`, or IF is not an exact number, such as `<0.1`, Zest
does not draw a percentile graphic from that record.

### Import a local journal dataset

1. Prepare a CSV with the headers described below, or JSON containing a row
   array. JSON can also use an object with `name` and `rows`. For Excel, arrange
   the columns first and save as UTF-8 CSV. Zest does not directly import XLSX.
   Apart from the supported ShowJCR CSV above, raw JCR exports must be arranged
   into this format before importing.
2. Give each row a journal `name` and/or ISSN identifiers. Separate `pISSN`
   and `eISSN` columns are supported; both are treated as identifiers.
3. Put ranking values in other columns, such as `xr`, `sciUp`, `sci` or `sciif`.
   Custom field names are also supported.
4. Choose **Zest Settings → Local Journal Datasets → Import dataset…**.
5. Add any custom field names to **Journal Ranking → Fields**, refresh journal
   data for a matching paper, then inspect its badges.

All journal names, identifiers and values in these examples are fictional.
For a single-category percentile, supply `sciif`, `jcrYear`, `jcrCategory` and
`jifPercentile`; `jcrRank` is optional:

```csv
name,issn,sciif,jcrYear,jcrCategory,jifPercentile,jcrRank
Example Journal,1234-5678,8.1,2025,Oncology,91.2,20/222
```

`jcrYear` is the **JIF metric year**, not the release, download or import year.
Use the supplied percentile on a 0–100 scale, such as `91.2`, not `0.912`.
These metadata fields do not need to be added to **Journal Ranking → Fields**.

Use one row per journal. For multiple categories, use JSON `jcr.categories`
instead of repeating CSV rows:

```json
[
  {
    "name": "Example Journal",
    "issn": "1234-5678",
    "sciif": 8.1,
    "jcr": {
      "year": 2025,
      "impactFactor": 8.1,
      "categories": [
        { "name": "Oncology", "percentile": 91.2, "rank": "20/222" },
        { "name": "Immunology", "percentile": 78.4, "rank": "40/183" }
      ]
    }
  }
]
```

`jcr.impactFactor` must match the row's `sciif`. The IF and category percentiles
must describe the same metric year and source. Missing years, categories or
percentiles, or a mismatched IF, leave the percentile graphic hidden.

Keep the original dataset file for backup. Configuration export carries its
metadata, not the dataset rows. Removing a dataset from Zest does not edit your
original import file.

### Citation counts

Citation counts are separate from journal rankings. Choose sources in
**Zest Settings → Citation counts**, then select papers and use
**right-click → Zest → Update citation counts** or
**Update citation counts that are out of date**. Counts are not fetched
automatically. DOI or PMID information is needed for these item lookups.

The available sources are Crossref, OpenAlex and optionally Semantic Scholar.
Zest preserves supported count lines from other plugins and writes its own
`Citations` line in `Extra`. Source coverage and update dates can produce
different counts.

<a id="citation-keys"></a>

## 4. Read and copy citation keys

1. Select a paper and open its **Zest** item-pane section.
2. Find **Citation key** below the title.
3. Click **Copy citation key**, or select the key text and copy it yourself.

Zest reads the first available existing key in this order:

1. Zotero's native `citationKey` field.
2. A legacy `Citation Key:` line in `Extra`.
3. Better BibTeX's existing supported synchronous key cache, when available.

This is a **read-only display**: Zest does not generate keys, refresh Better
BibTeX's key database, or write to the native field or `Extra`. Zotero's internal
item key is not used as a citation key.

If no key exists, the row shows **No citation key**, with copying disabled.
Create or manage the key in Zotero's item information or Better BibTeX, then
select the item again. Better BibTeX is optional; a native or legacy key can be
displayed without it.

<a id="abstracts"></a>

## 5. Assess a paper and read its abstract

The **Assessment** section gathers the citation key, venue and journal badges,
authors, affiliations, abstract and external links, to help you decide whether a
paper deserves your time. Select text directly, or use its context menu to copy
the selection or field.

Expand the author list to see more names. Where available, **Fetch affiliations**
or **Complete author details** requests information from OpenAlex using the
paper's DOI. Automatic affiliation lookup is off by default and can be enabled
under **Item panel** settings. A last author is labelled as such unless an
explicit correspondence marker is available; position alone does not establish
the corresponding author.

### Fetch a fuller abstract

1. Check that the paper has the correct DOI or PMID.
2. In the abstract area, click **Fetch abstract** or **Find full abstract**.
3. Use **Read full abstract** to expand long text, and **View source** to inspect
   the retrieved source when available.

The lookup checks Europe PMC, PubMed or Crossref by identifier. The panel can
display a retrieved full abstract without overwriting the item's original
abstract, language or `Extra` fields. If the source cannot be verified or is
temporarily unavailable, the panel reports the problem.

### Translate an abstract

Click **Translate** to translate the displayed text, and **Original** to return
to it. The target follows Translate for Zotero's target language or Zotero's
interface language. If the abstract is already in that language, it is translated
into Chinese or English instead.

Zest uses the available **Translate for Zotero** API first. If that plugin's API
is absent, it uses **Microsoft Translator**. A failure in a selected provider
does not silently switch to another one. Translation sends the abstract text
to the selected provider only when requested and does not replace the item's
stored abstract.

<a id="workflow"></a>

## 6. From choosing papers to writing: four tools

### Foundational Works: what the field is built on

1. Open **Z → Reading workbench…** and go to **Foundational Works**.
2. Choose a collection or the current list, then start the search.
3. Results come in two groups: works your papers cite together that you already
   have, and works they often cite that you do not have yet.
4. Every entry shows its grounds: how many of your papers cite it, where it stands
   among papers of the same year and field, whether it is still being cited, and
   whether it is a review or a guideline.
5. Open one you have, or add a missing one to your library.

The search sends the DOIs of these papers to OpenAlex. A focused collection gives
the most useful result. Items without a DOI are left out.

### Guided Reading: look for the answer to a question

Write your **research question** in the **Reading** section: what do you want to
find out from this paper? It is kept in the item's `Extra` field and syncs.

- Once you have read at least four pages, the pages that held you longest are listed.
- **How later papers cite it** shows the sentences other papers cite this one in.
  It asks Semantic Scholar by DOI or PMID when you click.

### Reading Notes: close the paper and write from memory

When a paper becomes **Read** and nothing has been kept yet, the notes unfold once
in the **Reading** section. Otherwise choose **Write reading notes**.

| Field          | What to write                  | Kept in                                |
| -------------- | ------------------------------ | -------------------------------------- |
| Core finding   | Its most important result      | The remark, shown in the Remark column |
| Research value | How it helps your own work     | One line in `Extra`                    |
| Use            | Background, method, comparison | An ordinary tag such as `Use/Method`   |

All three are optional. **Later** keeps what you have typed.

### Evidence Synthesis: a source for every claim

See the next section.

<a id="annotations"></a>

## 7. Evidence Synthesis and annotations

### Compare papers side by side

1. Open a collection or search in Zotero, or select some papers.
2. Open **Z → Evidence Synthesis…**.
3. Choose **Current view** or **Selected items** in **Scope**.
4. The default view is **Paper by paper**: one row per paper, one column per
   annotation colour. The first column has the title, your remark and its use.
5. Click a column name to say what the colour stands for, such as “Results” or
   “Methods”. An empty name brings the colour's own name back.
6. Tick the annotations you want. The number is their place in the export.

Click a page number to open the source, or a title to find it in the library.
**One by one** shows every annotation in full.

### Create a Zotero note

Tick annotations and choose **Create Zotero note**. You get an ordinary standalone
Zotero note with citations and links back to the source, filed in the open
collection. One note can only use annotations from the same library.

### Scope and updates

**Current view** follows Zotero searches, tag filters and collection changes.
**Selected items** follows the library selection. Adding or editing annotations
updates the page automatically; **Refresh** reloads it. Within the same scope it
tries to keep your place and your ticks.

### Annotations of one paper

The **Annotations** section in the item pane shows the paper's PDF/EPUB
annotations with text, comments, page labels and tags. **Copy** copies the text
and comment. **Open source**, or a double-click on the page label, opens the
place. A selected branch in the nested tag tree also filters these cards.

### Filter annotations and save filters

Press **Ctrl/⌘ + F** on this page to search annotation text, comments, paper
and attachment titles, and tags. Use spaces between terms, `|` for alternatives,
`-word` to exclude a term and quotes for a phrase.

- Open **Filters** to choose a paper, type, colour, tag, use, **With comments**
  and sort order. Filters with no options are disabled. A list with more than
  200 papers or tags lets you narrow it by title or tag name.
- Close the panel and click **×** on a filter to remove it, or **N more** to
  see the rest. **Reset** clears the search and filters and restores
  the default sort order. Your scope stays the same.
- Choose **Save current filters…**, enter a name and click **Save**. Choose
  the name later to **Apply**, **Rename…** or **Delete…** it. Saved filters
  last until the workbench is closed.
- A preset saves only tag, type, colour, the comment filter and sort order.
  Applying it keeps your current scope, paper filter and search terms. If
  the tag is missing in this set of papers, the page shows zero matches.
  Remove the tag filter to broaden your search.

**No annotations in this scope** means there are no available annotations.
For **No matching annotations**, change your search or reset the filters.
When you switch scope, the page lists unavailable filters it removed.
If you see **Annotations temporarily unavailable**, click **Retry**. Your
filters are retained. Export is disabled while loading or after a read error.

### Copy or export across pages

- **Export N** includes all matching annotations across all pages by default.
- For a subset, tick annotations across pages (in **One by one**, click
  **Select** first), then open
  **Export selected (N)**. Check the titles, available page numbers and
  source link status. If you select three annotations and a filter
  hides one, all three are still included. The menu shows how many are hidden.
  In **Paper by paper**, no ticks means everything is exported.
  The preview, Markdown and CSV group selections by paper in the order you
  first selected each paper. Within a paper, selections keep their click order.
- **End selection** or manually switching the scope clears your choices.
  Library refreshes keep selections still in scope. If all selected annotations
  leave the scope, export stays disabled until you select again or end selection.
- If some annotations fail to load, you can still browse the ones that loaded.
  Choose **Retry** to restore selections still in scope and enable bulk copying
  and export once the scan is complete.

Choose **Copy as Markdown**, **Export Markdown** or **Export CSV** in the
export menu. Press **Esc** to close the menu. Paste Markdown into Obsidian
or another editor to keep available Zotero source links. Image and ink
annotations may have no text. Use **Open source** to see them, as exports
omit image files.

The export uses the annotations included when you click the command. Cancel
the save dialog to skip writing the file. For **3000 or more** annotations,
Zest prepares the output in batches. During preparation, **Cancel export**
stops the operation before it writes to the file or clipboard.

<a id="ai"></a>

## 8. AI assistance

AI is off by default. Turn it on under **Zest Settings… → AI assistance** to get
three more buttons:

| Button                    | Where                               | What it does                                                                                 |
| ------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Locate evidence           | Reading section, under the question | Finds up to five passages in this PDF that bear on your question, with a reason and page     |
| Check against annotations | Reading Notes                       | Reads only your annotations of this paper and points out what the notes leave out            |
| Compare findings          | Evidence Synthesis                  | Sorts ticked annotations into agree, differ and open; rewrite the text and save it as a note |

### Choose a service

| Service                  | What you need                                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Copy and paste           | Any AI subscription. Copy the prompt into your chat and paste the reply back                                                                              |
| ChatGPT plan             | Choose **Sign in to ChatGPT** and finish in the browser. An OpenAI preview: OpenAI decides who can use it. If it does not work, choose **Copy and paste** |
| OpenAI, Claude, DeepSeek | An API key from that platform, billed by use and separate from a subscription                                                                             |
| Ollama, LM Studio        | A model running on this computer. Nothing leaves it                                                                                                       |

Claude plans cannot be used by signing in from other apps. To use one, choose
**Copy and paste**. **Test connection** only lists the available models and uses
no quota.

### What is sent, and how it is checked

- Each click first shows where the content goes, what it contains and how long it
  is. You can open all of it. It leaves only when you choose **Send**.
- Locate evidence sends the question and the PDF text. Check against annotations
  sends your notes and annotations of this paper. Compare findings sends the
  ticked annotations and paper titles.
- Content longer than the model can read is refused with a message, never cut.
- Every quote from Locate evidence is checked against the PDF, and one that does
  not match is not shown. Compare findings drops points without a source.
- Replies are never written to your library by themselves, only when you add or
  save them.
- A scanned PDF without a text layer cannot be used with Locate evidence.

AI can misread a paper or miss something important, so rely on the paper itself.
Before sending an unpublished manuscript, check that your co-authors and the
journal allow it.

<a id="tags-views"></a>

## 9. Organise tags and save column views

### Tag badges and the nested tree

The **#Tags** column displays tags matching its rule. The default rule is `#`,
so `#method/cohort` appears without the leading `#`. Zotero's existing tag
colours take priority over the default badge colour.

1. Set **Item List Columns → Match rule** in Zest settings.
2. Enable **Z → Nested tag tree** if you want a hierarchy instead of the native
   tag selector.
3. Set the **Nesting separator** under **Nested Tag Tree**; the default is `/`.
4. Expand branches, search tags and click a branch to filter the library.
   Remove an active filter using its removal control, or clear the tag filter.

The tree uses the same matching rule as **#Tags**. The **Nested** and **All**
tabs let you switch views. Turn off **Nested tag tree** to restore Zotero's
selector. For advanced rules, expand **Match rule syntax and examples** in
settings.

Press **Tab** to enter the tree or **↓** from the search box. Use **↑ / ↓**
to move between rows and **Home / End** for the first or last visible tag.
**→** expands a branch or moves to its first child. **←** collapses a branch
or moves to its parent. **Enter / Space** toggles selection and **Tab** leaves
the tree. Press **Esc** in the search box to clear it.

The branch context menu offers copying, colour/emoji rules, renaming and
deleting tags. Renaming and deleting affect actual Zotero tags and show a
confirmation; renaming into an existing branch can merge tags.

### Save a column view

1. Arrange column visibility, order, widths and sorting.
2. Right-click a column header and choose
   **Zest views → Save current layout as a view…**.
3. Name the view, for example “Screening” or “Writing”.
4. Choose it from **Zest views** to restore the layout later.

The same menu can update or delete a view and restore the layout from before
the latest switch. Views are column layouts; switching one does not move items
between collections.

<a id="data"></a>

## 10. Export, import and back up data

Zest separates reading records, item fields and configuration:

| Data                                                  | Storage and transfer                                                                     |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reading time, page and date records                   | `zest.sqlite` in the Zotero data directory; use reading JSON/CSV export and import       |
| Stored status, rating, remark and Zest citation count | Item `Extra`; can sync through Zotero                                                    |
| Citation key                                          | Read from its existing provider; Zest does not create another copy                       |
| Column views, tag rules and dataset metadata          | `zest-config.json`; use configuration export and import                                  |
| Imported journal rows                                 | `zest-datasets/<id>.json`; retain original files for re-import or back up this directory |
| Derived lookup cache                                  | `zest-cache.json`; not a replacement for source datasets or a library backup             |
| API keys                                              | Normally the login manager; excluded from configuration export                           |

### Move reading records

1. Open **Zest Settings → Reading Data → Export JSON…** or **Export CSV…**.
   The equivalent commands are under **Tools → Zest**.
2. Transfer the file and make sure the corresponding Zotero items are present
   on the destination device.
3. Choose **Import…** under **Reading Data** and select the file.
4. Choose **Merge (keep larger)** for overlapping histories, or **Add up** for
   separate histories you intend to sum. Importing the same history with
   **Add up** can double-count time.
5. Check the imported and skipped counts, then refresh reading statistics.

Both JSON and CSV exports preserve importable reading detail. Current exports
include a stable user or group identity where available. Records from a local,
unsigned-in profile are limited to that identity; older files without portable
identity are accepted only when an item key has one unambiguous match. Missing
or ambiguous targets are skipped rather than guessed.

**Import reading data from the old plugin…** scans supported legacy notes and
files. It keeps those originals; inspect the result before removing them.
**Clear reading data of selected items…** deletes Zest's reading records after
confirmation and retains rating and status in `Extra`.

### Move settings and datasets

Use **Zest Settings → Configuration → Export configuration…**, then
**Import configuration…** on the destination setup. The bundle includes
preferences, views, tag rules and dataset metadata. It
does **not** include reading records, actual journal-dataset rows or API keys.

Transfer reading data separately, re-import your original journal datasets,
and configure API keys again. A configuration bundle is not a Zotero library
backup.

<a id="faq"></a>

## 11. Frequently asked questions

### Why are some columns missing?

Apply a layout from **Z → Column layout**, then check the corresponding
column switch in Zest settings and visibility in the column-header menu.
After the first layout application, Zest respects columns you have turned off.

### Why are journal badges or IF empty?

Check the item's publication title, ISSN and DOI, your enabled sources, and
the easyScholar key if that source is needed. Select the paper and run
**Refresh journal data for selected items only…**. An enabled source cannot
return a field it does not carry. The `OA 2y` label identifies OpenAlex's
two-year mean citedness. With **Show only standard JIF in the IF column**
enabled, the cell stays blank if only OpenAlex data is available.

Journal matching tolerates case, spacing and punctuation differences. A small
set of verified aliases covers CII, JCEH and the New England Journal of Medicine,
including `J Clin Exp Hematop` and
`Journal of clinical and experimental hematopathology : JCEH` with an empty
ISSN field. Your original Zotero metadata is preserved.

A correct ISSN remains the most reliable identifier. Conflicts with the small
verified alias set are rejected. Other title variants and abbreviations may
remain unmatched; use the source's full journal title or a correct ISSN, then
refresh the journal data. Zest does not guess arbitrary abbreviations or remove
genuine subtitles. Journals absent from the enabled sources may have no result.

The small alias list and its sources are documented in
[Journal title aliases](journal-aliases-sources.md).

### Why does Citation key show a placeholder?

None of the supported providers currently has an existing key. Manage it in
Zotero or Better BibTeX and select the paper again. Zest does not invent a key
from Zotero's internal item identifier.

### Why does opening a paper not add reading time?

Check **Reading Tracker**, focus the PDF/EPUB reader and resume interaction if
the idle threshold has elapsed. Leaving a reader open in the background does
not count as active reading. A Zotero last-read stamp can still produce a
derived status even when Zest has no recorded time.

### Why do annotations seem missing?

Check the current scope and filters. The page may be limited to selected
items; the **Annotations** section also follows selected annotation-tag
branches. Clear filters or broaden the current view before refreshing.

### Does Zest sync all its data?

No. Stored item fields can sync with Zotero, while reading records, configuration,
datasets and caches are local. Follow the [data transfer steps](#data) for
reading and setup changes between devices.

### Can templates or scripts read Zest data?

Yes. The read-only `Zotero.Zest.api` provides formatted authors, reading data,
status, rating, journal ranks and other values. See the
[API reference](../src/api.ts) for the current contract.

### Where should I report a problem?

Open an [issue](https://github.com/yimmy23/zotero-zest/issues) with the Zotero
and Zest versions, operating system and reproduction steps. For display issues,
include the theme, font size and a screenshot. Do not include API keys or
private document contents. Version changes and upgrade notes are published in
[Releases](https://github.com/yimmy23/zotero-zest/releases).

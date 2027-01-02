# Zest user guide

[简体中文](guide.zh-CN.md) · **English** · [Back to the project](../README.en.md)

This guide covers Zotero 10 and 11. To install Zest, follow the
[steps in the README](../README.en.md#install).

## Contents

1. [Where to start](#layout)
2. [Reading time, status and rating](#reading)
3. [Journal ranks, impact factors and citations](#journals)
4. [Citation keys](#citation-keys)
5. [Assessment: authors, abstract and links](#abstracts)
6. [From choosing papers to writing](#workflow)
7. [Annotations and Evidence Synthesis](#annotations)
8. [AI help](#ai)
9. [Tags, the tag tree and layouts of your own](#tags-views)
10. [Export, import and back up](#data)
11. [Questions](#faq)

<a id="layout"></a>

## 1. Where to start

You meet Zest in four places: the item list, the side pane, the reading workbench
and the settings. They share one set of colors and one right-click menu, and a
paper you select in one of them is selected in the others.

### The toolbar button

The **citrus slice** above the item list opens Zest's menu:

| Entry                                               | What it does                                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| In progress, Foundational Works, Evidence Synthesis | Opens that page of the reading workbench                                     |
| Column layout                                       | Switches the columns, saves them as a new layout, gives a collection its own |
| Nested tag tree                                     | Shows tags by level in place of Zotero's tag panel                           |
| Update citations and journal data of the selection  | Asks the sources you turned on, once                                         |
| Settings…                                           | Opens Zest's settings                                                        |

### Three column layouts

- **Choosing**: title, year, authors, journal rank, impact factor, citations and
  status, newest additions first. With Refs 2.0 also **Cited here**.
- **Reading**: title, reading time, status and rating, most read first.
- **Looking back**: title, finding, rating, status and citations, best rated first.

Using a layout for the first time turns on the Zest columns it needs. Afterwards a
line above the list offers **Bring the earlier columns back**. In a narrow window
the less important columns are left out so that titles stay readable. Widen the
window and pick the layout again to get them.

You can change these three and save others, see [Layouts of your own](#own-layouts).

### The right-click menu

Right-click a paper and choose **Zest**:

- For one paper: continue reading, write reading notes, read status, rating, update
  citations and journal data, clear the reading record.
- For several papers, **Compare their annotations…** and **Find their foundational
  works…** take the place of the first two. The rest applies to all of them.

After a change to several papers, a line above the list says how many were changed
and offers **Undo**.

### The side pane

Zest adds three sections beside a selected paper, and beside an open PDF:

- **Reading**: time per page, status, rating, your question and your notes.
- **Annotations**: every annotation of the paper, which you can filter by color.
- **Assessment**: journal ranks, impact factor, citations, authors, abstract, links.

### The reading workbench

The workbench is a window of its own. On the left you choose **the page** and
**the papers** it looks at. The list is in the middle, and the selected paper is on
the right.

- The **Scope** can be the current library list, the papers selected in the library,
  a whole library, a collection, or the papers you marked for one use.
- **Current library list** follows the collection, search and tag filter in Zotero.
- Every main window has its own workbench. In a narrow window the less important
  columns are hidden first.

Every list works from the keyboard:

| Key                                              | What it does                                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| <kbd>↑</kbd> <kbd>↓</kbd>                        | Next or previous paper. In Evidence Synthesis → Annotations: annotation, with ← and → for another color |
| <kbd>Enter</kbd>                                 | Continue reading, or open the annotation in the paper                                                   |
| <kbd>Space</kbd>                                 | In Evidence Synthesis → Annotations: add to Unsorted, or remove                                         |
| <kbd>N</kbd>                                     | In progress: write reading notes. In Evidence Synthesis: new question                                   |
| <kbd>D</kbd>                                     | In progress: mark as read                                                                               |
| <kbd>L</kbd>                                     | Show in Library                                                                                         |
| <kbd>/</kbd> or <kbd>Ctrl/⌘</kbd> + <kbd>F</kbd> | Search                                                                                                  |
| <kbd>Esc</kbd>                                   | Clears the search, then the filters, then closes the workbench                                          |

### Settings

The settings have six groups: List, Side pane, Workbench, Colors, Data and AI. Each
line shows the choice that matters most, and the arrow at its end opens the rest.
Three sample rows above **List** and **Colors** show each change at once. The search
box of Zotero's settings window finds Zest's options too.

<a id="reading"></a>

## 2. Reading time, status and rating

### Reading time

Zest times each page while a PDF or EPUB is in front in Zotero. It pauses after
**2 minutes** without the keyboard or mouse.

- The **Reading** column shows the total and the page heat: the darker a square,
  the longer you stayed on those pages. **Settings → List → Reading** can show the
  heat map alone, a curve or the time. Point at it to see which pages you read.
- In the **Reading** section, click a square of the heat map to open those pages. The
  place where you stopped is marked.
- **Continue reading** opens the page where you stopped.

Turn it off, or change the pause, under **Settings → Workbench → Reading time**.
Time says how long you stayed on a page, not how well you understood it.

### Status

There are five: New, To Read, In Progress, Read and Not Reading. The dot of a paper
in progress fills up with the pages you have seen.

Without a status of your own, Zest works it out from your reading record and from
Zotero's own last-read information, and writes it in a lighter color. A paper counts
as read after **90% of its pages** and at least **5 minutes**.

To set it yourself, click the dot in the list, or use the right-click menu or the
side pane. **Follow my reading** removes the status you set.

Under **Settings → List → Status**:

- **Change the status as I read** is on. Opening a paper marked New or To Read makes
  it In Progress, and enough pages and time make it Read. It only changes papers that
  already have a status, and never a status name you made up.
- **Also for papers without a status** is off.

A status you set is kept in the item's Extra field, syncs with Zotero, and works
with the Zotero Reading List plugin.

### Rating

Click a star in the **Rating** column. Click the current star again to clear it.
Empty stars only show when you point at a row or select it. Ratings can also show
before the title.

If you used tags such as “★★★” before, select the papers and choose **Settings →
List → Rating → Import star tags…**. You see the result for each paper first. No tag
is removed and no existing rating changes.

### Picking up where you left off

The **In progress** page of the workbench lists papers you are reading and papers you
recently finished, the latest first.

- Above it are today's and this week's reading time and the papers finished this
  month. Click the small bars for the statistics.
- The toolbar has **Continue reading**, **Notes**, **Mark as read** and **Show in
  Library**. Double-clicking a row continues reading, too.
- **Filter** can keep papers with annotations, without reading notes, or with four
  stars or more.

### Reading statistics

Choose **Statistics** on the In progress page to see:

- Today, this week and the days on target. Click one to change the goal, which starts
  at 30 minutes a day and 5 days a week.
- Reading per day over 7, 30 or 90 days, your weekly rhythm, and a calendar of the
  past year. Click a day to see what you read.
- Your most-read papers and milestones.
- **Export**, which saves the whole reading record.

<a id="journals"></a>

## 3. Journal ranks, impact factors and citations

### Where the data comes from

All sources are under **Settings → Data → Journals and citations**. The first one that
has an answer is used:

| Source         | What it needs      | What it gives                                                       |
| -------------- | ------------------ | ------------------------------------------------------------------- |
| Your own table | A CSV or JSON file | Any column of your table, before every other source                 |
| Journal tables | One **Download**   | XinRui, CAS and JCR, offline once downloaded                        |
| easyScholar    | A free key         | What the tables lack, such as the PKU core list and CSSCI           |
| OpenAlex       | No key             | Two-year mean citedness, which is **not** the Journal Impact Factor |

One **Download** is enough, and needs no key. Add an easyScholar key for the other
Chinese lists.

OpenAlex can be asked about single papers without limit. Looking up many at once, as
**Foundational Works** does, takes from a daily allowance, and without a key you share it
with everyone on your network. If it runs out, get a free key at
[openalex.org/settings/api-key](https://openalex.org/settings/api-key) and enter it in the
OpenAlex row. Refs uses the same key: enter or remove it in either.

### When Zest goes online

Only when you ask: right-click and choose **Zest → Update citations and journal data**,
or press the refresh button of the **Assessment** section. A journal in the downloaded
tables is read from there and no one else is asked; only what they lack is looked up
online. With **Settings → Data →
Look up by itself** turned on, Zest fills in missing journals as you browse the list.
Results are kept for 30 days. When a source limits requests, Zest waits; pressing
refresh again does not get around it.

### The Journal Rank column

In English, the JCR quartile comes first, then the XinRui zone. CAS zones are not shown
by default, and do not stand in where XinRui has none. The color is the grade: rose for the first, then violet, blue and
teal, and gray for anything else. Point at a label to see the year, whether it is a Top
journal, its subjects and the source. Where the quartile differs between subjects, all
are shown with the best first, such as `Q1 / Q3`; color and sorting go by the best.

An orange **Under Review** is a mark XinRui gave the journal when the ranking was
published. It may have changed since, so check XinRui’s site before you submit.

**Settings → List → Journal Rank** also offers **XinRui and CAS**, **CAS first**,
**JCR only**, or your own choice:

- **Fields**: separated by commas, shown in that order. `xr` is XinRui, `sciUp` is CAS,
  `sci` is JCR, and a column of your own table works as well.
- **Sort by**: for example `sci, -sciif`. A minus sorts from high to low.
  Journals without that value come last.
- **Rewrite**: for example `/^Q([1-4])$/=JCR $1`. Nothing after the equals sign hides
  the value.

XinRui and CAS are separate systems, and their zones are not interchangeable. CAS 2025 is
the last edition; turn it on if you are assessed by it.

### The IF column

Without a standard JIF, the column shows the five-year impact factor, marked **5Y**, or
OpenAlex's two-year mean, marked **OA 2y**. To compare standard values only, choose
**Settings → List → IF → Standard JIF only**. Other journals then stay empty.

Where category ranks are known, the **Assessment** section shows the journal's place in
its field, for example “Top 5%”. Open **JCR 2025 · 2 categories** below it for the rank
and percentile in each category. A quartile alone is never turned into a percentile.

<a id="showjcr"></a>

### Journal tables

Press **Download** at **Settings → Data → Journal tables** to get all three, about 6 MB.
Each can be used as soon as it has arrived:

| Table  | Year | Journals | What it has                        | Published by                                       |
| ------ | ---- | -------- | ---------------------------------- | -------------------------------------------------- |
| XinRui | 2026 | 22,299   | Zones, subjects, Top, Under Review | XinRui Scholar                                     |
| CAS    | 2025 | 21,772   | Zones, subjects, Top               | National Science Library; this is its last edition |
| JCR    | 2025 | 22,643   | Impact factor, quartiles and ranks | Clarivate                                          |

The third-party repository [ShowJCR](https://github.com/hitfyd/ShowJCR) puts them
together. The data belongs to its publishers and is for personal study and research only;
please follow [XinRui’s terms](https://www.xr-scholar.com/terms). Zest neither includes
the data nor passes it on: it is saved on your computer when you press the button.

If one table fails, the others work, and **Get the rest** fetches only what is missing.
If GitHub can’t be reached, **Open in browser** lets you download the CSV files and import
them as **Your own table**; the columns need no changes. The button beside it removes the
tables. What was looked up online before stays.

While data is missing, a line above the item list offers the same **Download**.
**No thanks**, or removing the tables, ends it for good.

The button fetches one checked version, commit `c8da202c`. Zest does not look for updates
in the background. When a plugin update knows a newer year, the button says **Update**.

Percentiles are `100 × (N − r + 0.5) / N`, with the category rank `r` and the number of
journals `N` from the table. Ties are kept as they are. If one category has no valid
rank, or the impact factor is not an exact number (such as `<0.1`), no percentile is
shown.

### Your own table

1. Prepare a CSV or JSON file with at least a `name` or `issn` column. Every other
   column is one kind of data. Save an Excel sheet as UTF-8 CSV first.
2. Import it at **Settings → Data → Your own table**.
3. If a column is not called `xr`, `sciUp`, `sci` or `sciif`, add its name at
   **Settings → List → Journal Rank → Fields**.

The journal, numbers and identifiers below are made up:

```csv
name,issn,eissn,xr,sciUp,sci,sciif
Example Journal,1234-5678,8765-4321,1区,2区,Q1,5.2
```

For a percentile, add `jcrYear`, `jcrCategory` and `jifPercentile`. `jcrRank` is
optional:

```csv
name,issn,sciif,jcrYear,jcrCategory,jifPercentile,jcrRank
Example Journal,1234-5678,8.1,2025,Oncology,91.2,20/222
```

`jcrYear` is the year of the metric, not of the download. `jifPercentile` runs from 0 to
100, so write `91.2`, not `0.912`.

For a journal in several categories use JSON instead of repeating CSV rows:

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

`jcr.impactFactor` has to equal `sciif`, or no percentile is shown.

### Citations

The column starts out empty: select papers, right-click and choose
**Zest → Update citations and journal data**.
Citations are looked up only when you update them, and need a DOI or PMID. Choose the
sources at **Settings → List → Citations**: OpenAlex is asked first, then Crossref for
what it doesn't have, and Semantic Scholar can be added. Sources differ in their counts.
Point at a number to see its source and date.

The result goes into the `Citations` line of the Extra field. Counts written by other
plugins stay as they are. Numbers older than 90 days are dimmed.

### When journal data is missing

Check that the column is on, that the journal tables are downloaded, that the easyScholar
key works, and that the paper has the right journal name and ISSN. Case, spaces and punctuation do not
matter. A correct ISSN is the most reliable. An abbreviated name may not match, so enter
the full name or an ISSN and update again. Zest does not guess abbreviations and never
changes your items. The few built-in aliases are listed in
[Journal title aliases](journal-aliases-sources.md).

<a id="citation-keys"></a>

## 4. Citation keys

Select a paper and find **Citation key** in the **Assessment** section. The button beside
it copies the key. Zest reads the first one it finds:

1. Zotero's own Citation Key field.
2. A `Citation Key:` line in the Extra field.
3. The key Better BibTeX has already made.

Zest only reads keys. It never makes or changes one. Without a key the line is left out;
set one in Zotero or Better BibTeX.

<a id="abstracts"></a>

## 5. Assessment: authors, abstract and links

The **Assessment** section holds what helps you decide whether to read a paper. You can
select and copy its text, or right-click to copy a whole field.

- **Authors**: the first, corresponding and last authors are marked. Click a name to show
  that author's papers in your library, or to search Google Scholar, PubMed, OpenAlex or
  Semantic Scholar.
- **Affiliations**: **Fetch affiliations** sends the DOI to OpenAlex. To have it done by
  itself, turn it on at **Settings → Side pane → Assessment**.
- **Abstract**: if it is missing or incomplete, **Fetch abstract** looks it up in Europe
  PMC, PubMed, Crossref or OpenAlex by DOI or PMID. It is only shown, never written to the
  item.
- **Translate** shows a translation, and **Original** goes back. Zest first uses the
  service and target language you chose in the Translate for Zotero plugin. Without the
  plugin, or when its service fails, Microsoft Translator takes over, which is free, and
  then Google in Translate for Zotero. Zest says so.
  Hover over **Translate** to see which one comes first.
  - **Progress**: while you wait, Zest names the service and shows the seconds and how
    many characters have arrived. Services that send their text bit by bit, as language
    models do, are shown as they write; the others appear once they are done. **Stop** ends
    the wait at any time. After 8 seconds without anything new Zest says so and offers
    Microsoft instead; after 30 silent seconds it gives that service up.
  - **How long a translation is kept**: on this computer, in the Zotero data folder, and
    never written to the item. The next time you open the paper it is there at once.
    **Translate again** asks anew, for example after you changed the service.
  - **One service only**: fix it to Translate for Zotero or to Microsoft at **Settings →
    Side pane → Assessment**. Zest then never switches to the other.
- **Links** open the paper on PubMed, Google Scholar and other sites.
- **How later papers cite it**: **Show the sentences** asks Semantic Scholar, by DOI or
  PMID, for the sentences in which others cite this paper.

The last author is not always the corresponding author. Zest says “Last” when no source
names one.

<a id="workflow"></a>

## 6. From choosing papers to writing

### Foundational Works: what your papers rest on

1. Open **Foundational Works** in the workbench and choose a collection, or the current
   library list.
2. Press **Find them**. Zest sends the DOIs of these papers to OpenAlex to look up their
   references.
3. The results are sorted by how many of your papers cite them, in two groups: **Not in
   your library** and **In your library**. An item without a DOI is recognised by its title
   and year.

Select one to see which of your papers cite it, where it stands among papers of its year
and field, and whether it is still cited. **Add to library** puts a missing work into the
collection you are looking at. **Undo** moves it to the trash. **Filter** can keep reviews
and guidelines, or the last ten years.

One search covers up to 1000 papers, and a focused collection gives the most useful list.
Results for a collection are kept. **Look again** updates them.

**With Refs** (2.0 or later; everything works without it too):

- References that Refs has found before are counted first, and OpenAlex adds the rest. So
  papers without a DOI, books and Chinese papers count as well.
- What both of them know is counted once. Select a study to see under **Sources** how many
  papers each of them names.
- When some papers still lack their references, **Look up n more** appears in the bar. Only
  when you press it does Refs read the PDFs and ask its online sources.
- The list has a **Cited here** column: how many papers of this library cite a paper.
  Only papers whose references Refs has read are counted. Click the number to see them in
  Refs.
- The workbench has a **Citation Trail** page. It shows by year whom the selected paper
  cites and who cites it.

### Guided Reading: read with a question

Write your **Question** in the **Reading** section: what do you want to learn from this
paper? It stays beside you while you read.

- Page heat shows where you spent your time.
- With AI turned on, **Locate evidence** finds the passages that bear on the question. See
  [AI help](#ai).

### Reading Notes: close the paper and write from memory

When you have just finished a paper and kept nothing yet, the notes open once by themselves
in the **Reading** section. At other times press the pen button in the section's header, or
right-click and choose **Write reading notes…**.

| Field   | What to write                                          | Where it is kept                             |
| ------- | ------------------------------------------------------ | -------------------------------------------- |
| Finding | Its most important result                              | The Extra field, shown in the Finding column |
| Value   | How it helps your own work                             | The Extra field                              |
| Use     | Background, method, comparison, counterpoint, not used | An ordinary tag such as `Use/Method`         |

All three are optional. A field is saved when you leave it, a use as soon as you choose it.
**Done** folds the notes again; if you'd rather not write now, choose **Later**. To change
only the finding, double-click it in the list.

Once papers have a use, click a use label in the list, or choose one under **Use** in the
workbench, to see all papers with that use.

### Evidence Synthesis: a source for every claim

Sort the annotations of several papers by research question, then write a conclusion. See
[Annotations and Evidence Synthesis](#annotations).

<a id="annotations"></a>

## 7. Annotations and Evidence Synthesis

### The annotations of one paper

The **Annotations** section lists them in reading order. The color labels above keep one
color. Click an annotation to open its place in the paper. The plus button adds it to
**Unsorted** in Evidence Synthesis, and the button in the header copies everything shown.

### Give the colors names

Decide what each color stands for, for example yellow for methods and green for results. Name
them at **Settings → Workbench → Highlight colors**, or right-click a color under
**Annotations** in Evidence Synthesis. The side pane and Evidence Synthesis both use the names.

### Evidence Synthesis: three views

Open **Evidence Synthesis** in the workbench. Write a research question, sort annotations as for,
against or limits, and write a conclusion.

| View             | What it shows                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evidence map     | The default view. One row per question with the evidence on both sides and the limits, each with author, year and key figure. Click a question to show the passages |
| Evidence details | Every passage of each question, for and against side by side, or one above the other in a narrow window                                                             |
| Annotations      | All annotations in the scope on the left, to search and choose from                                                                                                 |

- Evidence map and Evidence details show all evidence of the synthesis, whatever the scope is.
  Choosing a scope on the left switches to Annotations.
- Blue is for, orange is against, and limits have no color. The color of an annotation itself
  shows only in Annotations, Unsorted and the side pane.

### Sort the evidence

1. Enter a research question in **Evidence map**. To add another, choose **New question**.
2. Switch to **Annotations** and choose a scope on the left. Or select papers in the list,
   right-click and choose **Zest → Compare their annotations…**.
3. Click an annotation to add it to **Unsorted** on the right, and again to remove it.
   Double-click it, or click the page number, to open it in the paper.
4. At the bottom of Unsorted choose the target question, then **For**, **Against** or **Limits**.
5. Go back to **Evidence map** and click **Add a conclusion**.

Unsorted is closed in Evidence map at first; open it with **Unsorted** in the top bar. An
annotation can belong to several questions: right-click sorted evidence and choose **Also sort
into**. When you delete a question, its evidence moves back to Unsorted, except what another
question also has.

Everything works from the keyboard too:

| Key                                                             | What it does                                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Arrow keys                                                      | Move between questions, conclusions and evidence                                               |
| <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>                          | Sort as for, against or limits; sorted evidence changes to that side                           |
| <kbd>Q</kbd>                                                    | Choose the target question                                                                     |
| <kbd>N</kbd>                                                    | New question, in Evidence map and Evidence details                                             |
| <kbd>F2</kbd>                                                   | Edit the question, conclusion or key figure                                                    |
| <kbd>Alt</kbd> + <kbd>↑</kbd> <kbd>↓</kbd>                      | Move the question up or down                                                                   |
| <kbd>Enter</kbd>                                                | Open the paper; on a question in Evidence map, show or hide passages; on a conclusion, edit it |
| <kbd>Delete</kbd>, or Backspace on macOS                        | Move evidence back to Unsorted; in Unsorted, remove it                                         |
| <kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd>, with <kbd>Shift</kbd> to redo | Undo. Earlier steps can't be undone after you quit Zotero                                      |

In Annotations you can press <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> directly, without adding the
annotation to Unsorted first.

### Find annotations

- **Side by side** has one row per paper and one column per color, which suits comparing
  methods and results. **In order** reads from top to bottom.
- Click the name of a color to see only that color, and again to see all. **Filter** chooses
  colors, annotation types and tags, keeps those with comments, and changes the order.
- In the search, a space means all words, `|` means any of them, `-word` means without it, and
  quotes mean an exact phrase.
- If some annotations could not be read, the page says so and the listed ones can't be exported
  yet. Press **Retry**.

### Key figures

The key figures in Evidence map are copied from the text of the annotation: effect sizes,
percentages, times and P values. If the text has none, Zest looks for effect sizes and
percentages in your comment. It copies and never calculates, and leaves the place empty when
unsure.

A figure can be the wrong one, such as a baseline value. **Check it against the paper before you
use it in your own.** Press <kbd>F2</kbd> to change or clear it. To go back, right-click and
choose **Use figure from the text**.

### Several syntheses

Click the name in the top bar to create, switch, rename or delete a synthesis. Each has its own
questions, conclusions and unsorted annotations. Deleting one does not affect the annotations and
can be undone.

### Create a note and export

- **Create note** makes a standalone Zotero note by question: the question, the conclusion and the
  evidence of each side, with citations and links back to the source. Unsorted annotations are
  not included. Each time a new note is made; earlier ones are not overwritten.
- For one question only, choose **Create note from this question only** in its ⋯ menu.
- Without any question, the note is made from the unsorted annotations, which must all be from one
  library.
- **Export** copies as Markdown, or saves as Markdown or CSV, by question and side, with the
  unsorted annotations last. In Annotations you can also export only what is listed.
- Markdown links lead back to Zotero from Obsidian and other editors. For image and ink
  annotations the link is exported, not the picture.
- The CSV has one line per annotation, and one for each question it belongs to. A synthesis adds
  four columns at the end: `question`, `conclusion`, `side` and `keyFigure`.

### Where it is kept

Questions, conclusions and sorting are saved automatically in `zest-synthesis.json` in the Zotero
data directory. **Zotero doesn't sync this file**, but it syncs the notes you create. To move to
another computer, quit Zotero on both and copy the file to the Zotero data directory there.
**Settings → Data → Evidence Synthesis** shows where the file is.

Evidence follows changes to its annotation. If the annotation is deleted or in the trash, its
place stays and says why.

<a id="ai"></a>

## 8. AI help

AI is off by default. Turn it on under **Settings → AI** to get five more features:

| Feature                   | Where                                                             | What it does                                                                                    |
| ------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Locate evidence           | Reading, in the side pane and the workbench                       | Finds up to five passages in this PDF that bear on your question, with a reason and page        |
| Check against annotations | Reading Notes                                                     | Reads only your annotations of this paper and points out what the notes leave out               |
| Sort with AI              | Evidence Synthesis, at the top of Unsorted                        | Suggests a question and a side for each unsorted annotation                                     |
| Draft with AI             | Evidence Synthesis, on a question without a conclusion            | Drafts a one-sentence conclusion from the annotations sorted under that question                |
| Check with AI             | Evidence Synthesis, in the ⋯ menu of a question with a conclusion | Points out up to three conditions, limits or contrary results that the conclusion may leave out |

### AI in Evidence Synthesis

1. Write your research questions, add annotations to **Unsorted**, and click **Sort with AI**.
2. The line above the list says where the content goes and how many questions and annotations it
   includes. Click the name of the service and model to change it, or **View content** for the
   full text and an estimate of its tokens.
3. Click **Send**. Many annotations go in several requests. You can **Stop** at any time and keep
   what is done; **Continue** sends only the rest.
4. Suggestions have a gray background. An annotation is sorted, and turns blue or orange, only
   when you accept the suggestion.
5. When the evidence is sorted, click **Draft with AI** on a question without a conclusion. If it
   has one, choose **Check with AI** in its ⋯ menu.

| Key                                    | What it does                                                        |
| -------------------------------------- | ------------------------------------------------------------------- |
| <kbd>A</kbd>                           | Accept the suggestion                                               |
| <kbd>X</kbd>                           | Ignore the suggestion                                               |
| <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> | Sort the suggested annotation as for, against or limits             |
| <kbd>F2</kbd>                          | Edit the draft; Enter writes the conclusion, Esc restores the draft |

- The gray text in a draft names the papers it is based on. Click one to go to the annotation.
  Papers for or against that the draft doesn't use are listed below it under **Not cited**.
- Accepting, editing and ignoring can be undone. A suggestion you ignored does not come back. To
  start over, choose **Sort again with AI** in the ⋯ menu of Unsorted.
- With copy and paste, sorting takes up to 40 annotations at a time. Paste the answer to go on to
  the next ones.
- A note that has sorting or conclusions based on AI suggestions names the service, the model and
  the day in its last line.

### Connect an AI service

Zest connects with your own API key. Create one on the platform, paste it into **Key** in the
settings and choose **Save**. The key is kept in the login manager of your system only, never in
a settings file, a log or an export.

| Service                              | What you need                                                                                                                                                                                                    |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI API, Claude API, DeepSeek API | An API key from that platform. It is billed by use and not part of a ChatGPT, Claude or other plan                                                                                                               |
| Ollama, LM Studio                    | A model running on this computer or your network. No key. Ollama's cloud models send the content to the cloud, and Zest tells you before sending. With LM Link, LM Studio may send it to another of your devices |
| Copy and paste                       | No connection. Paste the prompt into any AI chat, then paste the reply back to have it checked                                                                                                                   |

**Test the connection** only lists the available models and uses no quota.

### What is sent, and how it is checked

- Each click first shows where the content goes, and what it contains. You can
  open all of it. It leaves only when you choose **Send**.
- Locate evidence sends the question and the PDF text. Check against annotations sends your notes
  and annotations of this paper.
- Sort with AI sends all questions and the unsorted annotations. Draft and Check send one question
  and its annotations; Check also sends the conclusion. An annotation goes with its text, comment,
  author and year, but not the title of the paper.
- Content longer than the model can read is refused with a message, never cut.
- Every quote from Locate evidence is checked against the PDF, and one that does not match is not
  shown.
- Numbers and quotes from Draft and Check are compared with the annotations they are based on. If
  one doesn't match, the draft is not shown and you can try again; from a check only that point is
  left out. **The meaning can't be checked**: two groups may be swapped, or a result that is not
  significant called significant. Compare with the paper before you accept.
- Replies are never written to your library by themselves, only when you add, accept or save them.
- A scanned PDF without a text layer cannot be used with Locate evidence.

AI can misread a paper or miss something important, so rely on the paper itself. Before sending an
unpublished manuscript, check that your co-authors and the journal allow it.

<a id="tags-views"></a>

## 9. Tags, the tag tree and layouts of your own

### The Tags column

**Tags** shows the tags that start with `#`. `#Method/Cohort` shows as “Cohort”, with the full name
in the tooltip. Labels that do not fit become “+2”; point at it to read them.

- Select a paper, then click one of its tags to keep only papers with that tag. A line above the
  list says so, and **Clear** brings the rest back.
- Choose which tags show at **Settings → List → Tags**: all of them, or a rule of your own.
- Tags with a color in Zotero can have a column of their own, **Colored Tags**.

A tag has the same color in the list, the tag tree, the side pane and the workbench. A color set in
Zotero is drawn as the nearest one of Zest's palette, and the other tags get a color by their top
level. Zest only changes how tags look, never the colors saved in your library.

### The nested tag tree

Turn it on in Zest's toolbar menu. It takes the place of Zotero's tag panel, splits tags at `/`, and
follows the same rule as the Tags column. Switch to **All**, or use the menu again, to go back to
Zotero's own panel.

- Click a level to keep the papers with any tag below it. Tags on files, notes and annotations count
  as well.
- Right-click a level to copy it, change its color, add an emoji, rename the branch or delete it.
- Renaming and deleting change the real tags in your library. If a new name already exists, the two
  tags are merged and this can't be undone. You are told how many before you confirm.

On the keyboard, <kbd>↑</kbd> <kbd>↓</kbd> move, <kbd>→</kbd> opens a level, <kbd>←</kbd> closes it, and
<kbd>Enter</kbd> or <kbd>Space</kbd> selects it. From the search box, <kbd>↓</kbd> goes to the list and
<kbd>Esc</kbd> clears the search.

<a id="own-layouts"></a>

### Layouts of your own

Zest's toolbar menu has **Column layout**. Right-clicking a column header gives the same menu as **Zest layouts**.

1. Arrange the columns, their order and widths, and the sorting.
2. Choose **Save these columns as a new layout…** and name it. A name that is taken saves into that layout.
3. Switch to it in the same menu.

**To change a layout**, switch to it, adjust the columns and choose **Save the changes in “…”**. That works
for the three that come with Zest as well. **Manage layouts…** opens **Settings → List → Column layout**, where
you rename and delete layouts or reset one of the three.

**To give a collection its own layout**, select it and pick one under **Layout for “…” only**. From then on the
collection and those below it open with these columns, and the columns of all others stay as they are. With a
library or group selected, it applies to the whole library. A subcollection can still have another one.

- Switching the layout inside such a collection changes the layout it has.
- Widths, order and sorting that you change there stay there. Once saved in the layout, they also reach the
  other collections that use it and were not changed by hand.
- **None of its own** brings the common columns back.

<kbd>Alt</kbd> + <kbd>,</kbd> and <kbd>Alt</kbd> + <kbd>.</kbd> step through your own layouts.

### Colors

**Settings → Colors** changes the accent, which is used for buttons, progress and page heat, and the
color of each journal grade. **Use the palette** drops the colors you once changed one by one.

<a id="data"></a>

## 10. Export, import and back up

| Data                                                     | Where it is kept                                   | On another computer                           |
| -------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------- |
| Reading time, by page and by day                         | `zest.sqlite` in the Zotero data directory         | Export and import. **Zotero doesn't sync it** |
| Status, rating, question, notes, citations               | The item's Extra field                             | Synced by Zotero                              |
| Use                                                      | An ordinary tag                                    | Synced by Zotero                              |
| Questions, conclusions and sorting in Evidence Synthesis | `zest-synthesis.json` in the Zotero data directory | Copy the file. **Zotero doesn't sync it**     |
| Settings, layouts, tag colors                            | Zotero's preferences and `zest-config.json`        | Export and import “All settings”              |
| Journal data                                             | The `zest-datasets` folder                         | Download or import again                      |
| Results that were looked up                              | `zest-cache.json`                                  | Nothing to do; they are looked up again       |
| Translated abstracts                                     | `zest-translations.json`                           | Nothing to do; they can be translated again   |
| Keys                                                     | The login manager                                  | Enter them again                              |

### The reading record

Export and import it at **Settings → Data → Reading record**. JSON can be imported again in full, and
CSV is easier to read in a spreadsheet. Both can be imported.

1. Sync the items of the same account or group on the other computer first.
2. If records overlap with yours, choose **Keep the larger**. Choose **Add them up** only when you
   know that they do not overlap.
3. Records without a matching paper are skipped, and you are told how many.

If you used Zotero Style before, open the line and choose **Import from Zotero Style…**. The old data
is not changed.

### Settings

**Settings → Data → All settings** exports options, layouts and tag colors. It has no keys, reading
record or journal data in it.

### When you export papers

Exports such as BibTeX and CSL JSON leave out your status, rating and finding, so nobody else sees
them. To keep them, turn off **Settings → Data → Papers only**.

<a id="faq"></a>

## 11. Questions

**I can't see a feature after installing.**

Check that you run Zotero 10 or 11 and have restarted it. For a missing column, pick a layout in
Zest's toolbar menu or turn the column on at **Settings → List**.

**Clicking a tag does nothing.**

Tags only respond on the row that is already selected. The first click selects the paper, the next one
filters.

**My list is suddenly shorter.**

Look for a line above the list that begins with “Showing”, and press **Clear**.

**There is OpenAlex data, but no rank or impact factor.**

OpenAlex has its own metric only. Download the [journal tables](#showjcr) at **Settings → Data**; no key is
needed.

**Reading time doesn't grow, or is missing on another computer.**

Check that **Settings → Workbench → Reading time** is on and that the reader is in front. Reading time
stays on this computer until you [export and import it](#data).

**An abstract, affiliation or citation count can't be found.**

Check the DOI or PMID. If a source is limiting requests, try again later.

**How do I get plain Zotero back?**

Turn off the nested tag tree and the columns you don't need at **Settings → List**. When you disable or
remove the plugin, Zotero looks as it did before.

**Can templates or scripts read Zest's data?**

Yes, through the read-only `Zotero.Zest.api`. See [src/api.ts](../src/api.ts).

**Where do I report a problem?**

Open an [issue](https://github.com/yimmy23/zotero-zest/issues) with your Zotero and Zest versions, your
system and the steps, and a screenshot if you can. Leave out keys and private content.

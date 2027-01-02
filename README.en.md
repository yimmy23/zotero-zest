# Zest

[简体中文](README.md) · **English**

A reading workbench inside Zotero.

Zest is a plugin for **Zotero 10 and 11** that stays with you from choosing
papers, through reading and keeping what matters, to writing a review. Its
source is public, and it is free for noncommercial use.

[Download](https://github.com/yimmy23/zotero-zest/releases/latest) ·
[User guide](docs/guide.en.md) ·
[Report an issue](https://github.com/yimmy23/zotero-zest/issues)

## Preview

This existing project screenshot illustrates the reading columns and library
layout. Menus and appearance may differ in the current version.

![Example Zest item list and reading layout](https://github.com/user-attachments/assets/e0f74c95-d707-4da9-9e75-b18559bbd1ce)

## Features

| Feature            | What it does                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundational Works | Finds the key studies that several papers in a collection cite together, and adds the ones you are missing                                                                                          |
| Guided Reading     | Read with a research question, see time per page, and see the sentences later papers cite this one in                                                                                               |
| Reading Notes      | Keep the core finding, its value to you and its use; they sync with Zotero                                                                                                                          |
| Evidence Synthesis | One row per paper, one column per annotation colour; turn picks into a Zotero note with citations, or export Markdown or CSV                                                                        |
| Assessment         | Journal rankings, impact factor, citations, affiliations, abstracts and translation, from XinRui, CAS and JCR tables downloaded with one press and no key, your own table, easyScholar and OpenAlex |
| Columns            | Three layouts for choosing, reading and looking back, layouts of your own, a layout per collection, and an optional nested tag tree                                                                 |
| AI assistance      | Optional, off by default. Locate evidence, check notes, compare papers; with your own OpenAI, Claude or DeepSeek API key, or a local model                                                          |

Features can be enabled as needed. AI, nested tags and automatic
journal lookups are off by default. Reading tracking and the Zest item-pane
sections are on by default.

## Requirements

- **Zotero 10.x or 11.x**.
- Works on its own; no other plugin is needed.
- With [Refs 2.0](https://github.com/yimmy23/zotero-refs), the workbench has a Citation Trail
  page, the list can show how often a paper is cited in your library, and Foundational
  Works uses the references Refs has read. Its lists show the journal metrics and reading
  status of Zest.
- Core reading and organisation features work locally.
- Online data and translation need access to their services. Some sources also
  require an API key.

## Install

1. Download `zest.xpi` from the
   [latest release](https://github.com/yimmy23/zotero-zest/releases/latest).
2. In Zotero, open **Tools → Plugins**, then choose
   **Install Plugin From File…** from the gear menu and select the file.
3. Restart Zotero if prompted.
4. Click the citrus slice above the item list and pick a layout under
   **Column layout**.

See the [English user guide](docs/guide.en.md) for setup, data sources and
everyday workflows.

## Let an AI install and download it

Copy this to an AI assistant that can use your computer. One that can only chat will
tell you what to press, step by step.

```text
Please install the Zotero plugin Zest for me and download the journal data it uses.

1. Check that my Zotero is version 10 or 11. If it isn't, stop and tell me.
2. Open https://github.com/yimmy23/zotero-zest/releases/latest and download zest.xpi. In Firefox, right-click the link and choose "Save Link As…".
3. In Zotero, open Tools → Plugins, choose "Install Plugin From File…" in the gear menu and select zest.xpi. Restart Zotero if it asks for it.
4. In Zotero's settings, open Zest → Data and press "Download" in the row "Journal tables". These are three tables, about 6 MB, and need no key. It is done when the row lists XinRui, CAS and JCR with their years. If it lists them already, skip this step.
5. Ask me which papers should get citation counts. Select them, right-click and choose "Zest → Update citations and journal data". The result goes into the Extra field of these papers.
6. Look whether the columns "Journal Rank" and "Citations" of the item list have content. If a column isn't there, switch it on under Zest → List in Zotero's settings. Then tell me what worked and what didn't.

Do the steps you can do for me. For the others, tell me what to press, one step at a time.
Use only the official addresses above. Don't change Zotero's database or profile folder, and don't ask me for passwords or API keys. If a step fails, show me the original message and don't switch to another download source.
```

## Documentation

- [English user guide](docs/guide.en.md): layout, reading, annotations, journal
  data and backups.
- [中文使用教程](docs/guide.zh-CN.md): the guide in Simplified Chinese.
- [Read-only API](src/api.ts): `Zotero.Zest.api` for templates and scripts.
- [Development guidelines](AGENTS.md): code structure, data boundaries and checks.
- [Releases](https://github.com/yimmy23/zotero-zest/releases): version notes and
  downloads.

## Data and online access

Reading time is stored in `zest.sqlite` in the Zotero data directory. It
**does not sync automatically through Zotero**; use reading-data export and
import to move it between devices.

Statuses you set, ratings, research questions and notes are kept in each item's `Extra`
field and can sync with Zotero items. Citation keys are read from existing
values; Zest does not generate or edit them.

Automatic journal and affiliation lookups are off by default. Abstracts,
translation, citation counts, foundational works and citing sentences are looked up
only when you click. AI sends content only after you turn it on, click and confirm.
Keys are kept in Zotero's login manager.

The guide's [data section](docs/guide.en.md#data) explains the separate backups
for reading records, configuration and journal datasets.

## Build from source

You need Node.js, npm and Git. Dependency versions are recorded in
[package-lock.json](package-lock.json).

```bash
git clone https://github.com/yimmy23/zotero-zest.git
cd zotero-zest
npm ci
npm run build
```

The plugin is built at `.scaffold/build/zest.xpi`.

### Development checks

```bash
npm run gate
npm start
```

`npm run gate` runs the CI regression and package checks using Node.js and Python 3.9+.
See the [incident history and regression tests (Chinese)](docs/zest-core-review.zh-CN.md).
`npm start` serves a configured development instance. Development and native
checks must use `.scaffold/dev-profile`, separate from your everyday library.
See [AGENTS.md](AGENTS.md) for the development workflow.

## Issues and contributions

Report problems or suggestions in
[Issues](https://github.com/yimmy23/zotero-zest/issues). Include your Zotero and
Zest versions, operating system, steps to reproduce, and expected and actual
results. For visual issues, include a screenshot and note the theme and font size.

For journal-data problems, a public journal title, ISSN or DOI and the enabled
sources help reproduce the lookup. Keep API keys, private libraries and sensitive
document contents out of reports.

Before contributing code, read [AGENTS.md](AGENTS.md), keep changes focused and
describe the relevant checks.

## Licence

Copyright © 2026 the Zest authors.

Zest is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).
**Commercial use is not permitted.**

- **Allowed:** personal study, research and hobby use, and use by schools,
  public research organizations, charities and government institutions. You may
  also change and share it for noncommercial purposes, together with the licence
  and copyright notice.
- **Not allowed:** selling Zest or a modified version, using it in a commercial
  product or service, or using it at a company for commercial work.

This is a summary; the text in [LICENSE](LICENSE) applies. For a commercial
licence, get in touch through
[Issues](https://github.com/yimmy23/zotero-zest/issues).

Versions up to 1.7.4 were released under AGPL-3.0-or-later, and copies already
obtained stay under it. Third-party code bundled with Zest keeps its own
licence, see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

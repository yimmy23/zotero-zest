# AGENTS.md — working on Zest

Zest is a Zotero 10 and 11 plugin (TypeScript, esbuild, zotero-plugin-scaffold). This file is the contract:
what the pieces are, what must stay true, and how to prove a change works. The README is for users.

Read the kind you are about to touch in the [record of failures](docs/failures.zh-CN.md):
what each looked like, why, how it was noticed and which test holds it. `npm run failures`,
part of the gate, refuses a case without a test that exists and runs. What to do when
something was wrong is under [A failure and the next one](#a-failure-and-the-next-one).
Every contributor and assistant uses the same gates below.

## Layout

```
src/
  index.ts hooks.ts addon.ts   when Zest starts and ends
  features.ts                  what that means, as one list: each feature says how it starts, what it
                               adds to a window and how it ends, in the opposite order
  kit/                         shared with Refs and identical there: the feature list, palette, accent,
                               keys, request limits, names of works, what outlives a window (lasting),
                               translation (who is asked, progress, what is kept),
                               a small winter surprise, keeping the item pane still. The master is here: after a change
                               run `npm run kit:lock`, then `npm run kit:sync` in zotero-refs
  api.ts                       `Zotero.Zest.api` — read-only surface for Better Notes templates,
                               Actions & Tags scripts and Run JavaScript. Never throws, never
                               returns an internal type, never writes
  host/library.ts              Zotero 10 window / Zotero 11 library views: lookup, active view, IDs
  columns/                     every item-tree column + registry helpers + title decoration. What a
                               cell looks like is in ui/marks.ts and ui/listStyles.ts, which the
                               settings' sample uses too. sorting.ts keeps papers without a value last
                               in either direction, for these columns only
  authors/                     pipeline.ts (resolveRoles → normalize → select → format → decorate),
                               authorIdentity (name clustering + cached OpenAlex ids),
                               authorFetch (bounded authorship top-up), authorMenu (library
                               filter + online search)
  cite/                        citation counts: Extra format, sources (OpenAlex, Crossref, S2, in this order)
  rank/                        journal ranks. For each field: own table → downloaded tables
                               (sources/journalTables, one press, never in the repo) → easyScholar →
                               OpenAlex. open.ts says who is still to be asked: nobody, for a field that
                               a downloaded table answers. The cache holds what the network said only;
                               records.ts looks up and keeps, shown.ts says what a cell shows
  reading/                     tracker, store (zest.sqlite), heat, read status (manual layer in
                               Extra + the automatic layer derived from the record and Zotero's own
                               last-read stamp), the status picker popup, automation, import/export
  annots/                      annotation summaries for the column and the panel cards (density),
                               what 标注 in 证据综合 lists (matrixSource, matrixModel), and picks.ts,
                               which puts annotations into 未归类 from anywhere
  synthesis/                   证据综合 without its page: model.ts (questions, sides, what a model suggests
                               for them, and every change as a pure function), store.ts (zest-synthesis.json, its backup, undo, one
                               copy for all windows), evidence.ts (what a reference stands for now, or
                               why it can't be shown), figure.ts (key figures, copied from the text),
                               note.ts (a Zotero note by question), export.ts (Markdown, CSV)
  works/                       奠基文献: which works the papers of a list have in common.
                               foundational.ts asks and describes, tally.ts counts (one work under
                               several names, one paper counted once), holdings.ts knows which of
                               them the library has and adds the others
  links/                       the sibling plugin Refs, should it be there: refs.ts (lists, pages, jumps)
  ai/                          the optional AI layer: service.ts (services, prefs), stream.ts (what each
                               service sends while it answers, and how it ends), client.ts (one
                               request per service, one error type), tasks.ts (prompts, reply
                               checks), claims.ts (are the numbers, names and quotes of a sentence in
                               the passages it rests on), card.ts (from the press to the result: confirm, one request
                               after the other, stop, go on with the rest), bar.ts (the line that
                               shows it), modelMenu.ts (services and models under its button)
  tags/                        nested tag tree (nestedTree installs it; tree*.ts are its state, rows,
                               selection, refresh and keys; optionsMenu), scope pass, rules, tag context menu, the labels of a
                               paper and their hues (labels, hue), "only papers with this label"
                               (labelFilter, with the line above the list in filterNotice)
  views/                       getItems filter pipeline, column layouts (layouts, viewGroups, viewMenu,
                               viewShortcuts; columnPrefs keeps them in Zotero's own column preferences),
                               a layout for one collection (places, columnSets: a set of columns of its
                               own beside Zotero's common one, chosen in the item tree's setId),
                               libraryViews (what one library view gets), reveal guard
  reader/                      the readerCustomThemes repair only — Zest adds nothing to the reader
                               (maintainer's call, 2026-08-23)
  panes/                       item-pane sections: paneState (shared registration and per-pane state),
                               readingSection 阅读, annotSection 标注, infoSection 判断依据
  workbench/                   window.ts: one workbench per main window, each page in its own
                               panel.xhtml iframe, loaded when its tab is first shown; the pages
                               (worksPage, readingPage, synthesisPage, statsPage), the list of
                               scopes, and the right-hand column that embeds the item-pane sections;
                               guestPage.ts shows a page of Refs in a frame.
                               证据综合 is in parts: synthesisPage (the bar, the three views, keys,
                               undo), chooser (several syntheses, by name), questions (证据分布 and
                               证据详情), marksView with passages (标注), pool (未归类),
                               sorting (giving annotations to questions, 1/2/3 and the menus),
                               suggestions (AI 归类, AI 起草, AI 检查: the line above the list, one request for all windows;
                               the views draw what it suggests, A and X decide), notes
                               and exporter, gridKeys (arrow keys, one Tab stop), editLine (writing
                               in place)
  settings/                    the pane in Zotero's settings: pane.ts (six groups behind tabs), one
                               file per group, form.ts (rows and controls), preview.ts (the sample),
                               keys.ts (API keys). preferences.xhtml only holds the six boxes
  modules/                     menus (menus.ts, paperMenu.ts), work on several papers (bulk.ts),
                               the export patch, the dev-only eval endpoint
  core/                        config store, JSON caches, sqlite, HTTP, secrets, and openalex.ts, which
                               every request to OpenAlex goes through
  ui/                          hues.ts (every colour a label can have), accent and stylesheets,
                               icons, controls, marks, native menus (popup), messages (notices,
                               say), confirmation, undo, batch runner
  utils/                       Extra lines, CSV, guard, prefs, timers, locale, item helpers
addon/                         manifest, prefs.js, locales (en-US, zh-CN), preferences pane, dialog host
scripts/                       dev-eval.sh, dev-shot.py, the probes of the gate and for one subject,
                               upgrade-probe.js (destructive; upgrade ordering)
assets/                        icon sources; NOT shipped (build packs addon/** only).
                               favicon.svg regenerates addon/content/icons/favicon{,@0.5x}.png
                               via `rsvg-convert -w 96 -h 96` / `-w 48 -h 48`
```

Everything under `addon/` ends up in the xpi, so an unreferenced file there is dead weight that
users download. Design sources live in `assets/`.

## Invariants

These are not style preferences. Breaking one is a bug even if everything still compiles.

1. **Zest extends Zotero; it never degrades it.** Anything that replaces a native surface (nested tag
   tree) is off by default, reversible, and disables itself when
   its feature probe fails. Title decoration only adds to the Title cell (bold, stars) and ships on;
   it is still reversible and probe-gated. **Zest does not duplicate what Zotero 10 already ships**:
   no reader colour presets, no Creator-column copy, no item-type filter, nothing
   inside the reader — a native feature is the answer, not a second copy (see the 2026-08-23 audit
   in session-notes). But "derived from, consolidates or visualises a native feature" is NOT
   duplication — the maintainer's rule (2026-08-23): Zest's job is exactly that. So the Venue
   column (one column across item types), the Authors columns (Creator column with rules), the
   panel's title / one-line author list / abstract (with the translation plugin's translations shown
   whole — read from Extra, never written) and its row of outbound links all stay. Filters compose with Zotero's own search rather than
   overriding it. Native gestures stay native: a modified click (Shift/Cmd/Ctrl/Alt, non-primary
   button) belongs to Zotero's selection handling — see `isPlainClick` in `columns/registry.ts`.
2. **`Extra` is the user's field.** Write only on an explicit user action, only the line you own, and
   never reformat, reorder or delete anything else — including blank lines and other plugins' records
   (`GSCC:`, `ZSCC:`, `openalex.cit_count:`). All writes go through `utils/extra.ts` or
   `cite/extraFormat.ts`; never use toolkit's `replaceExtraFields`.
3. **Secrets never leave the login manager.** No key in prefs, in a log line, in Zotero's URL cache, in
   an exported bundle, or in an error message. One that the login manager refuses is not saved, and the
   settings say so; what 1.7.4 and older put into a pref is moved at start (`tidySecrets`). Zotero 10
   removes a login with `removeLogin`, Zotero 11 with `removeLoginAsync`, and neither has both.
   Secret-bearing requests go through `core/http.ts` with `secret`, which bypasses Zotero's HTTP
   logging: `"header"` when the key is in a header only, `true` when the address has it, which also
   keeps the answer out of the cache. Zest and Refs share the key for OpenAlex, as one record of the
   login manager (`kit/logins.ts`); neither hands it out through its API. It goes with lists only:
   single records are free, and a wrong key must not get in their way.
4. **Nothing hits the network unless the user asked.** Auto-fetch is a preference; a batch goes on without
   a source that throttles or doesn't answer; back-off is never cleared by a "force" flag.
5. **Full teardown restores Zotero exactly — and nothing else.** And the other way round: Zotero
   strips every registration under our plugin ID when a copy finishes shutting down (item-tree
   columns, item-pane sections, menus, reader listeners, the settings pane — `PluginAPIBase`'s
   shutdown observer). An in-place upgrade overlaps the outgoing copy's async teardown with the
   incoming copy's startup, so `hooks.ts` watches `Zotero.Plugins` and re-registers everything when
   the sweep hits a copy that is still alive. Every install has an uninstall that
   puts back the prototype method, the DOM, the stylesheet, the menus and the native tag selector — verified per window and on plugin shutdown. A prototype hook goes back **only
   while our own wrapper is still the function on the prototype**: another plugin, or the incoming
   copy during an upgrade, may have wrapped on top of us, and restoring the original there would
   delete their hook. When that happens, leave the chain in place and switch our own wrapper off
   (`itemFilter.uninstall`, `uninstallTitleDecor`). The install side needs the same test before it
   unwinds a previous wrapper. **The same rule covers the plugin's own global**: `onShutdown` hands
   `Zotero[addonInstance]` back only when it still points at this copy's `addon`, and `index.ts`
   claims it whenever this copy has no `addon` yet. Deleting a global the incoming copy already owns
   leaves a running plugin with no handle — the UI keeps working and `Zotero.Zest.api` is gone.
6. **Never touch the user's own Zotero.** Development runs against `.scaffold/dev-profile` only; the
   kill command is scoped to that path. Do not read, write or launch `/Applications/Zotero.app` with
   the user's profile.
7. **Render paths stay cheap, and hidden surfaces compute nothing.** `dataProvider` and `renderCell`
   run per row per frame: no DB call, no recursive walk, no JSON parse, no network. Anything expensive
   is precomputed off the render path and repainted through `refreshItems` / `redraw`. A surface that
   is off screen does no work at all: the nested tag tree stops refreshing behind the "All" tab and
   while its master switch is off (`treeActive` in `tags/nestedTree.ts`). The other half of that deal
   is that everything which brings it back — a tab, the toolbar menu, Settings, a hand-edited pref —
   goes through `syncTagPanes`, which refetches; skip it and the pane returns showing stale tags.
8. **One state per library view.** Zotero 11 can hold several library views in one window, or none.
   Filters, tree state, notices and the toolbar button are keyed by `LibraryHost` from
   `host/library.ts`; sidebars, the workbench and dialogs by window. Closing one must not disturb another, and a
   view in the background computes nothing. Do not read `ZoteroPane.itemsView` or Zotero's element
   IDs directly for per-view work.
9. **No AI attribution** in commits, PRs or issues, and **no version bumps or releases** unless the
   maintainer asks for one.
10. **Every line here is ours to license.** Zest is under PolyForm Noncommercial, so nothing may be
    copied or adapted from AGPL or GPL code: Zotero, zotero-plugin-template and other plugins
    included. Reading their file formats and preferences is fine. A bundled library needs a
    permissive licence and an entry in `THIRD-PARTY-NOTICES.md`.
11. **Zest is whole without Refs.** Refs is a plugin of its own that can be missing, disabled, older
    or replaced at any moment. `links/refs.ts` is the only file that touches it: it looks Refs up at
    every use, checks and copies what it answers, keeps nothing of it and never throws. Where Refs
    can't help there is no button, no gap and no error, and what Zest found by itself still counts.
    Refs is asked to look something up only when the user pressed a button for just that.

## Conventions

- Zotero CSS variables only in the main window (`--fill-*`, `--accent-*`, `--zotero-font-size`); the
  two dialog windows carry their own palette because they do not inherit Zotero's stylesheet.
- `--material-border-*` is a complete border shorthand, not a colour; use `--fill-*` in
  `border-color` or after `1px solid`. Custom HTML controls need explicit margins so Zotero's
  negative native-button margins do not collapse their gaps; the ones in `ui/controls.ts` have them.
- The accent is one preference (`ui.accent`) written onto the root as `--zest-accent`;
  `--zest-accent-strong` and `--zest-accent-wash*` derive from it in `ui/accent.ts`. It stands for
  action, progress and quantity. Everything else that is coloured takes one of the eleven hues in
  `ui/hues.ts`, each with values for both themes. Do not hardcode a colour anywhere else, and in one
  column let a colour mean one thing. A colour saved in the library is drawn as the nearest hue and
  never rewritten.
- A section's icon has a hue of its own, the same beside the item pane, in its heading and in the
  workbench: `SECTION_HUES` in `kit/palette.ts`. None comes near a colour Zotero gives its own sections.
- A passage shows its colour in the words that say where it is from (author, year, page): they stand
  before its first line, in the ink of its hue (`.zest-annot-source`). In 标注, 未归类 and the side pane
  that is the hue of the annotation; under a heading of that colour the page stays gray at the end, and
  what is in 未归类 has the wash of its hue as ground in 标注. In 证据分布 and 证据详情 it follows the side,
  ground and source alike: blue for 支持, orange for 不支持, none for 条件与局限. No dots, no numbers in
  discs and no coloured bar along an edge: the maintainer turned those looks down (2027-01-01 and
  2027-01-02).
- What a model suggests has a quiet gray ground until the reader accepts it, with ✓ and × at its end;
  only who says it is in the colour of its side. Its accessible name begins with “AI 建议”. It counts
  nowhere before that: not in a note, an export or a number. What it writes is held against the
  annotations it names (`ai/claims.ts`); a draft with one number or quote that isn't there is not shown.
  A note names whose suggestions were accepted in its last line.
- Settings are built from `settings/form.ts`: a line per subject with the choice that matters most,
  the rest behind its arrow. Every control follows its preference, whoever changes it.
- Strings live in `addon/locale/*/addon.ftl`. XUL elements need Fluent **attribute** form
  (`id =\n    .label = …`); a value-form message renders blank. Keep en-US and zh-CN in sync;
  `npm run build` writes the ids into `typings/i10n.d.ts`, which `tsc` needs.
- Every private-API call is feature-probed and wrapped in `guard()`; a failed probe disables that
  feature and logs once.
- Zotero fires a preference observer on an **exact** pref name — a prefix or branch registration never
  fires (verified on 10.0). So every preference a column reads while drawing has to be named in one of
  the two lists in `columns/index.ts`: `dataProvider` reads need `refreshAllRows` (the row cache holds
  the old value), `renderCell` reads need `redrawAll`. Adding a control to the settings without
  adding its pref there produces a setting that silently does nothing until something else invalidates
  the tree.
- A new default for new readers only is written once by `src/features.ts` (`FIRST_COLUMNS`), not
  shipped in `addon/prefs.js`. Zotero keeps no choice that equals what ships, so a switch that somebody
  turned off would come back on.
- **Fixing a class of bug means sweeping its siblings**: after any fix, `grep -rn` the repo for
  the same shape and fix or report every other instance (the 2026-08-25 audit found three shipped
  fixes — CRLF preservation, `onItemChange` visibility, `keepZero` — whose twins were missed).
  Method wrappers use `utils/wrap.ts` (per-copy alive set) — never restore "the original"
  unconditionally.
- Errors are logged with `ztoolkit.log("[area] what failed", e)` and never rethrown into Zotero's own
  call stacks.

## Verifying a change

`npm run gate` runs the same checks as CI. It needs the project's Node toolchain
and Python 3.9+ with the standard library. Use the existing scripts below for
targeted diagnosis. The native suites need a seeded, disposable development library.

`tsc` is TypeScript 7 (`@typescript/native`). typescript-eslint and the tests still need the
TypeScript 6 API, so the name `typescript` points to `@typescript/typescript6`. The tools have the
same versions in zotero-refs: change them in both.

```bash
npm start                                   # dev instance with an isolated profile
npm run test:unit                            # persistence, lifecycle, cache and UI regressions
npx tsc --noEmit -p . && npx eslint src --max-warnings=0
npm run build                               # .scaffold/build/zest.xpi

scripts/dev-eval.sh 'return Zotero.version' # run arbitrary JS inside the dev instance
scripts/dev-eval.sh -f scripts/phase-c-probe.js   # tags · ranks · views · reader
scripts/dev-eval.sh -f scripts/phase-d-probe.js   # authors · citations · panels · stats · matrix · tabs
scripts/dev-eval.sh -f scripts/phase-e-probe.js   # the audit regression suite
scripts/dev-eval.sh -f scripts/reading-schema-probe.js # reading DB migration and rollback
scripts/dev-eval.sh -f scripts/phase-f-probe.js   # read-status derivation + picker, removals
scripts/dev-eval.sh -f scripts/ui-probe.js        # labels, native menus, keyboard, narrow windows, themes
scripts/dev-eval.sh -f scripts/preferences-probe.js # settings: groups, narrow layout, sample, keys, search
scripts/dev-eval.sh -f scripts/list-performance-probe.js # what all columns cost per screen of the list
scripts/dev-eval.sh -f scripts/upgrade-probe.js   # DESTRUCTIVE: shuts the plugin down; restart after
scripts/dev-shot.py out.png [selector] [--dark|--light] [--prefs|--bench|--works|--reading|--synthesis|--stats]
```

A change is done when the native probes pass, `tsc` and `eslint` are clean, and — for anything visual —
a screenshot in both themes shows the result. Prefs defaults only load at plugin startup: after editing
`addon/prefs.js`, restart the dev instance rather than relying on the hot reload.

When you touch one of the invariants above, add an assertion to `scripts/phase-e-probe.js` so the next
change cannot quietly undo it.

**Core review — reading database startup.** On Zotero 10 and 11, Phase E replays a committed
WAL in a disposable reading database after the main window has unlocked. Verify all three
`lifecycle.wal*` checks: the native integrity check passed, the reading time survived and the
library pane unlocked. For lifecycle changes, repeat with the installed build across a cold
start and disable/enable. Verify item selection and a clean subsequent restart. See the
[reproduction and acceptance criteria](docs/failures.zh-CN.md).

### A failure and the next one

1. Write the test first and see it fail on the old code by an **assertion**. A missing file or
   export proves nothing. For code that is already fixed: `git worktree add /tmp/old <commit>^`,
   link `node_modules`, copy today's `tests/` over it and run that one file.
2. Look for the same mistake elsewhere, in this plugin and in Refs. If the check of its kind (都查)
   would not have caught it, widen that check: it should go through all columns, sections, views or
   sources, not through the one that failed.
3. Add the case. What only eyes can judge goes into 发布前看 of its kind, in one line. What a test
   holds does not.

A new feature is looked at by itself, in a library of some thousand papers with real answers from the
sources.

## Releasing

1. With the release version set, start the isolated development host for each
   major in turn. In a second terminal run `npm run gate:probe -- 10`, then
   `npm run gate:probe -- 11` on the respective instance. Set `ZEST_DEV_PORT`
   to its local port if different from 23124. Close each dev host normally.
2. Set `ZOTERO_10_BIN` and `ZOTERO_11_BIN` to the two executable paths.
   Run `npm run gate:release` with no dev server writing the build directory.
   This runs CI checks locally and installs the exact built XPI in fresh temporary
   profiles for cold start, WAL replay, disable, enable and restart. Evidence lives
   under `.scaffold/gate/`. A missing, stale or failed result blocks verification.
3. `npm run eyes` writes the short list of what has to be looked at in this version. Go through it in
   Zotero 10 and 11 and tick it off. `npm run release` refuses while something on it is open, or
   after `src` or `addon` changed.
4. With maintainer authorization, push the reviewed source and wait for GitHub CI
   on that commit. Run `npm run release` immediately before using the GitHub CLI.
   It verifies the tested XPI, feed and both hosts without rebuilding or uploading.
   Use those exact files in `.scaffold/build/`. Any new build needs fresh package checks.
5. Publish the versioned `zest.xpi` first. Download it anonymously and compare bytes
   before replacing the rolling `release/update.json`. Fetch the public feed again,
   verify its version, URL and hash, then exercise the previous release's native
   updater on Zotero 10 and 11 in isolation. Verify the installed XPI after restart.

GitHub Release notes are user-facing and bilingual: include only changes, fixes and upgrade guidance.
Do not include a `验证 / Validation` section, probe or test counts, lint/build details, archive checks,
SHA-512, MD5 or other checksum values. Keep that evidence in the task record rather than the Release body.

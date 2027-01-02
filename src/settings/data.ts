import { bugs, homepage, version } from "../../package.json";
import { exportBundle, importBundle, zestConfig } from "../core/config";
import { zestDB } from "../core/db";
import { http } from "../core/http";
import {
  amount,
  declineTables,
  downloadTables,
  journalsChanged,
  tableName,
  tablesHere,
} from "../modules/journalTables";
import { clearRankCache } from "../rank";
import { fetchEasyScholar } from "../rank/sources/easyscholar";
import { tableInfo } from "../rank/sources/journalTables";
import {
  onTablesChange,
  parseDataset,
  removeDataset,
  saveDataset,
  saveShowJCRDataset,
  showJCRTableOf,
} from "../rank/sources/localDataset";
import { SHOWJCR_TABLES } from "../rank/sources/showjcr";
import { SHOWJCR_SOURCES, tablesToGet } from "../rank/sources/showjcrDownload";
import {
  exportReadingDataUI,
  importReadingDataUI,
} from "../reading/exportImport";
import { migrateLegacyUI } from "../reading/migrate";
import { syntheses } from "../synthesis/store";
import { confirmAction } from "../ui/confirm";
import { iconButton } from "../ui/icons";
import type { Notice } from "../ui/notices";
import { openPopup } from "../ui/popup";
import { noticeLine } from "../ui/say";
import { guard } from "../utils/guard";
import { getString, listed } from "../utils/locale";
import type { Form } from "./form";
import { keyField, type KeyAnswer, type KeyOptions } from "./keys";

/** Where everything comes from, where it is kept, and how to take it along. */
export function dataRows(form: Form): HTMLElement[] {
  const { win, doc, el, row, item, hint, number, button, buttons } = form;
  const caption = (text: string) => el("div", "zest-set-caption", text);
  const tell = (notice: Notice) => noticeLine("settings", win).show(notice);

  const exportMenu = button(
    getString("set-export"),
    "export reading record",
    () => {
      openPopup(
        win,
        (["json", "csv"] as const).map((format) => ({
          label: getString(`set-export-${format}`),
          run: () => exportReadingDataUI(format, win),
        })),
        { anchor: exportMenu },
      );
    },
  );
  exportMenu.setAttribute("aria-haspopup", "menu");

  return [
    caption(getString("set-data-own")),
    row({
      name: getString("set-record"),
      about: getString("set-record-about"),
      main: buttons(
        exportMenu,
        button(getString("set-import"), "import reading record", () =>
          importReadingDataUI(win),
        ),
      ),
      details: [
        hint(getString("set-record-place", { args: { path: zestDB.path } })),
        buttons(
          button(getString("set-record-migrate"), "migrate", () =>
            migrateLegacyUI(win),
          ),
        ),
      ],
    }),
    row({
      name: getString("matrix-title"),
      about: getString("set-synthesis-about"),
      details: [
        hint(
          getString("set-record-place", { args: { path: syntheses.place } }),
        ),
        hint(getString("set-synthesis-move")),
      ],
    }),
    row({
      name: getString("set-config"),
      about: getString("set-config-about"),
      main: buttons(
        button(getString("set-export-file"), "export settings", () =>
          exportSettings(tell),
        ),
        button(getString("set-import"), "import settings", () =>
          importSettings(tell),
        ),
      ),
    }),

    caption(getString("set-data-journals")),
    journalTables(form, tell),
    ownTables(form, tell),
    keyed(form, "easyscholar", {
      pref: "rank.useEasyScholar",
      name: "easyScholar",
      about: getString("set-easyscholar-about"),
      note: getString("set-easyscholar-hint"),
      // another key can see other rankings
      changed: clearRankCache,
      check: askEasyScholar,
    }),
    keyed(form, "openAlexApiKey", {
      pref: "rank.useOpenAlex",
      name: "OpenAlex",
      about: getString("set-openalex-about"),
      note: getString("set-openalex-hint"),
      check: (key) =>
        askWith("https://api.openalex.org/rate-limit", {
          Authorization: `Bearer ${key}`,
        }),
    }),
    row({
      pref: "rank.autoFetch",
      name: getString("set-lookup"),
      about: getString("set-lookup-about"),
      details: [
        item(getString("set-lookup-days"), number("rank.ttlDays", 0, 3650), {
          unit: getString("set-days-unit"),
        }),
        buttons(
          button(getString("set-lookup-clear"), "clear journal data", () => {
            clearRankCache();
            journalsChanged();
            tell({
              kind: "done",
              text: getString("set-lookup-cleared"),
              timeout: 6000,
            });
          }),
        ),
      ],
    }),
    keyed(form, "semanticscholar", {
      name: "Semantic Scholar",
      about: getString("set-semanticscholar-about"),
      note: getString("set-semanticscholar-hint"),
      check: (key) =>
        askWith(
          "https://api.semanticscholar.org/graph/v1/paper/DOI:10.1038/s41586-020-2649-2?fields=citationCount",
          { "x-api-key": key },
        ),
    }),

    caption(getString("set-data-papers")),
    row({
      pref: "extra.stripOnExport",
      name: getString("set-strip"),
      about: getString("set-strip-about"),
    }),
    about(),
  ];

  function about() {
    const line = el("div", "zest-set-caption zest-set-buttons");
    line.append(`Zest ${version}`);
    for (const [text, url] of [
      [getString("set-about-guide"), homepage],
      [getString("set-about-report"), bugs.url],
    ]) {
      const link = doc.createElement("button");
      link.type = "button";
      link.className = "zest-link";
      link.textContent = text;
      link.addEventListener(
        "click",
        guard("open link", () => Zotero.launchURL(url)),
      );
      line.append(link);
    }
    return line;
  }
}

type Tell = (notice: Notice) => void;

async function pickFile(
  mode: "open" | "save",
  title: string,
  filter: [string, string],
  name?: string,
): Promise<string | undefined> {
  const Picker = ztoolkit.FilePicker as any;
  const path = await new Picker(title, mode, [filter], name).open();
  return typeof path === "string" && path ? path : undefined;
}

/* ---------- the settings themselves ---------- */

async function exportSettings(tell: Tell) {
  const path = await pickFile(
    "save",
    getString("set-config-export-title"),
    ["JSON", "*.json"],
    "zest-config.json",
  );
  if (!path) return;
  const bundle = exportBundle();
  try {
    await Zotero.File.putContentsAsync(path, JSON.stringify(bundle, null, 1));
  } catch (e) {
    ztoolkit.log("[settings] export failed", e);
    tell({ kind: "error", text: getString("export-failed") });
    return;
  }
  tell({
    kind: "done",
    text: getString("set-config-exported", {
      args: {
        views: bundle.config.viewGroups.length,
        rules: bundle.config.tagRules.length,
      },
    }),
    timeout: 8000,
  });
}

async function importSettings(tell: Tell) {
  const path = await pickFile("open", getString("set-config-import-title"), [
    "JSON",
    "*.json",
  ]);
  if (!path) return;
  let report;
  try {
    const raw = (await Zotero.File.getContentsAsync(path)) as string;
    report = importBundle(JSON.parse(raw), false);
  } catch (e) {
    ztoolkit.log("[settings] import failed", e);
    tell({ kind: "error", text: getString("set-config-import-failed") });
    return;
  }
  const { prefs, skipped, viewGroups: views, tagRules: rules } = report;
  tell({
    kind: "done",
    text: getString("set-config-imported", {
      args: { prefs, skipped, views, rules },
    }),
    timeout: 12_000,
  });
}

/* ---------- journals on this computer ---------- */

const datasets = () => zestConfig.get().datasets;

function remove({ win }: Form, ids: string[], name: string) {
  if (
    !confirmAction(
      win,
      getString("set-table-remove-title", { args: { name } }),
      getString("set-table-remove-text"),
      getString("set-table-remove-button"),
    )
  )
    return undefined;
  return Promise.all(ids.map(removeDataset)).then(journalsChanged);
}

const trash = ({ doc }: Form, tooltip: string, run: () => unknown) => {
  const node = iconButton(doc, "trash", tooltip, "zest-btn");
  node.addEventListener("click", guard("remove table", run));
  return node;
};

/** One press brings what is missing or of an older year, and nothing else. */
function journalTables(form: Form, tell: Tell) {
  const { win, doc, el, row, button, buttons, ending } = form;
  const about = el("span");
  const get = button(getString("set-tables-get"), "download tables", () =>
    downloadTables(win),
  );
  const drop = trash(form, getString("set-table-remove"), () => {
    const removed = remove(
      form,
      datasets().flatMap(({ id }) => (showJCRTableOf(id) ? id : [])),
      getString("set-tables"),
    );
    if (!removed) return undefined;
    // whoever takes them away doesn't want to be offered them again
    declineTables();
    return removed.catch((e) => tell({ kind: "error", text: String(e) }));
  });
  const draw = () => {
    const wanted = tablesToGet();
    const missing = wanted.filter((table) => !tableInfo(table));
    const none = missing.length === SHOWJCR_TABLES.length;
    const years = Object.fromEntries(
      SHOWJCR_TABLES.map((table) => [
        table,
        String(SHOWJCR_SOURCES[table].year),
      ]),
    );
    about.textContent = none
      ? getString("set-tables-about", { args: years })
      : missing.length
        ? getString("set-tables-partly", {
            args: {
              tables: tablesHere(),
              missing: listed(
                SHOWJCR_TABLES.filter((t) => missing.includes(t)).map(
                  tableName,
                ),
              ),
            },
          })
        : getString("set-tables-here", { args: { tables: tablesHere() } });
    get.textContent = getString(
      none
        ? "set-tables-get"
        : missing.length
          ? "set-tables-complete"
          : "set-tables-update",
    );
    get.hidden = !wanted.length;
    drop.hidden = !datasets().some(({ id }) => showJCRTableOf(id));
  };
  draw();
  ending(onTablesChange(draw));
  ending(zestConfig.onChange(draw));

  const source = el("p", "zest-set-hint");
  const publisher = getString("set-tables-publisher");
  const [before, after] = getString("set-tables-source", {
    args: { publisher },
  }).split(publisher);
  const terms = doc.createElement("button");
  terms.type = "button";
  terms.className = "zest-link";
  terms.textContent = publisher;
  terms.addEventListener(
    "click",
    guard("open terms", () =>
      Zotero.launchURL("https://www.xr-scholar.com/terms"),
    ),
  );
  source.append(before, terms, after ?? "");
  return row({
    name: getString("set-tables"),
    about,
    main: buttons(get, drop),
    details: [source],
    open: true,
  });
}

function ownTables(form: Form, tell: Tell) {
  const { el, row, hint, button, ending } = form;
  const list = el("div");
  const draw = () => {
    list.textContent = "";
    for (const { id, name, rows, fields } of datasets()) {
      if (showJCRTableOf(id)) continue;
      const line = el("div", "zest-set-entry");
      line.append(
        el("span", "", name),
        hint(
          getString("set-table-size", {
            args: { count: amount(rows), fields: fields.join(", ") },
          }),
        ),
        trash(form, getString("set-table-remove"), () =>
          remove(form, [id], name)?.catch((e) =>
            tell({ kind: "error", text: String(e) }),
          ),
        ),
      );
      list.append(line);
    }
    list.parentElement?.toggleAttribute("hidden", !list.firstChild);
  };
  const node = row({
    name: getString("set-table"),
    about: getString("set-table-about"),
    main: button(getString("set-import"), "import table", () =>
      importTable(tell),
    ),
    details: [list],
    open: true,
  });
  draw();
  ending(zestConfig.onChange(draw));
  return node;
}

async function importTable(tell: Tell) {
  const path = await pickFile("open", getString("set-table-import-title"), [
    "CSV / JSON",
    "*.csv;*.tsv;*.txt;*.json",
  ]);
  if (!path) return;
  try {
    const raw = (await Zotero.File.getContentsAsync(path)) as string;
    const kind = /\.(csv|tsv|txt)$/i.test(path) ? "csv" : "json";
    const parsed = parseDataset(raw, kind);
    if (!parsed.rows.length) {
      tell({ kind: "error", text: getString("set-table-empty") });
      return;
    }
    const meta = parsed.table
      ? await saveShowJCRDataset(parsed)
      : await saveDataset(
          PathUtils.filename(path).replace(/\.[^.]+$/, ""),
          parsed,
        );
    journalsChanged();
    tell({
      kind: "done",
      text: getString("set-table-done", {
        args: { name: meta.name, count: amount(meta.rows) },
      }),
      strong: meta.name,
      timeout: 8000,
    });
  } catch (e) {
    ztoolkit.log("[settings] table import failed", e);
    tell({
      kind: "error",
      text: getString("set-table-failed", { args: { error: String(e) } }),
    });
  }
}

/* ---------- services with a key ---------- */

interface KeyedRow extends KeyOptions {
  pref?: "rank.useEasyScholar" | "rank.useOpenAlex";
  name: string;
  about: string;
}

/** The line says whether there is a key; the key is behind the arrow. */
function keyed(
  form: Form,
  secret: "easyscholar" | "semanticscholar" | "openAlexApiKey",
  { pref, name, about, ...options }: KeyedRow,
) {
  const state = form.el("span", "zest-set-about");
  return form.row({
    pref,
    name,
    about,
    main: state,
    details: [
      keyField(form, secret, {
        ...options,
        known: (stored) => {
          state.textContent = getString(
            stored ? "set-key-has" : "set-key-has-none",
          );
        },
      }),
    ],
  });
}

/** A journal that is in every table. A key that works still respects a pause. */
async function askEasyScholar(): Promise<KeyAnswer> {
  const { values, error } = await fetchEasyScholar("Nature");
  if (values.length) return "works";
  return error === "key" ? "refused" : error === "rate" ? "busy" : "network";
}

/** What a service makes of a key that goes in a header. */
async function askWith(
  url: string,
  headers: Record<string, string>,
): Promise<KeyAnswer> {
  const status = await http.probe(url, headers);
  if (status >= 200 && status < 300) return "works";
  if (status === 401 || status === 403) return "refused";
  return status === 429 ? "busy" : "network";
}

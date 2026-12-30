import { bugs, homepage, version } from "../../package.json";
import { refreshAllRows } from "../columns";
import { exportBundle, importBundle, zestConfig } from "../core/config";
import { zestDB } from "../core/db";
import { http } from "../core/http";
import { refreshInfoSections } from "../panes/paneState";
import { clearRankCache } from "../rank";
import { fetchEasyScholar } from "../rank/sources/easyscholar";
import {
  parseDataset,
  removeDataset,
  saveDataset,
  saveShowJCRDataset,
  SHOWJCR_DATASET_ID,
} from "../rank/sources/localDataset";
import { downloadShowJCR, SHOWJCR_YEAR } from "../rank/sources/showjcrDownload";
import {
  exportReadingDataUI,
  importReadingDataUI,
} from "../reading/exportImport";
import { migrateLegacyUI } from "../reading/migrate";
import { confirmAction } from "../ui/confirm";
import { iconButton } from "../ui/icons";
import type { Notice } from "../ui/notices";
import { openPopup } from "../ui/popup";
import { noticeLine } from "../ui/say";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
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
    showJCR(form, tell),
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
    row({
      pref: "rank.useOpenAlex",
      name: "OpenAlex",
      about: getString("set-openalex-about"),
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
            ranksChanged();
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
      check: askSemanticScholar,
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

function ranksChanged() {
  clearRankCache();
  refreshAllRows();
  refreshInfoSections();
}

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
    tell({ kind: "error", text: getString("set-config-export-failed") });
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

/** a number with separators, the way this language writes it */
const amount = (value: number) => value.toLocaleString(Zotero.locale);

const datasets = () => zestConfig.get().datasets;

function remove({ win }: Form, id: string, name: string) {
  if (
    !confirmAction(
      win,
      getString("set-table-remove-title", { args: { name } }),
      getString("set-table-remove-text"),
      getString("set-table-remove-button"),
    )
  )
    return undefined;
  return removeDataset(id).then(ranksChanged);
}

const trash = ({ doc }: Form, tooltip: string, run: () => unknown) => {
  const node = iconButton(doc, "trash", tooltip, "zest-btn");
  node.addEventListener("click", guard("remove table", run));
  return node;
};

function showJCR(form: Form, tell: Tell) {
  const { win, el, row, button, buttons, ending } = form;
  const about = el("span");
  const get = button(getString("set-showjcr-get"), "download ShowJCR", () =>
    downloadShowJCRUI(win),
  );
  const drop = trash(form, getString("set-table-remove"), () =>
    remove(form, SHOWJCR_DATASET_ID, "ShowJCR")?.catch((e) =>
      tell({ kind: "error", text: String(e) }),
    ),
  );
  const draw = () => {
    const table = datasets().find(({ id }) => id === SHOWJCR_DATASET_ID);
    about.textContent = table
      ? getString("set-showjcr-here", { args: { count: amount(table.rows) } })
      : getString("set-showjcr-about", {
          args: { year: String(SHOWJCR_YEAR) },
        });
    get.textContent = getString(
      table ? "set-showjcr-again" : "set-showjcr-get",
    );
    drop.hidden = !table;
  };
  draw();
  ending(zestConfig.onChange(draw));
  return row({ name: "ShowJCR", about, main: buttons(get, drop) });
}

async function downloadShowJCRUI(win: Window) {
  const line = noticeLine("showjcr", win);
  line.show({ kind: "busy", text: getString("set-showjcr-busy") });
  try {
    const { rows } = await downloadShowJCR();
    ranksChanged();
    line.show({
      kind: "done",
      text: getString("set-showjcr-done", { args: { count: amount(rows) } }),
      timeout: 8000,
    });
  } catch (e) {
    ztoolkit.log("[settings] ShowJCR failed", e);
    line.show({
      kind: "error",
      text: getString("set-showjcr-failed"),
      action: {
        label: getString("notice-retry"),
        icon: "refresh",
        run: () => void downloadShowJCRUI(win),
      },
    });
  }
}

function ownTables(form: Form, tell: Tell) {
  const { el, row, hint, button, ending } = form;
  const list = el("div");
  const draw = () => {
    list.textContent = "";
    for (const { id, name, rows, fields } of datasets()) {
      if (id === SHOWJCR_DATASET_ID) continue;
      const line = el("div", "zest-set-entry");
      line.append(
        el("span", "", name),
        hint(
          getString("set-table-size", {
            args: { count: amount(rows), fields: fields.join(", ") },
          }),
        ),
        trash(form, getString("set-table-remove"), () =>
          remove(form, id, name)?.catch((e) =>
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
    const meta =
      kind === "csv" && parsed.name.startsWith("ShowJCR ")
        ? await saveShowJCRDataset(parsed)
        : await saveDataset(
            PathUtils.filename(path).replace(/\.[^.]+$/, ""),
            parsed,
          );
    ranksChanged();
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
  pref?: "rank.useEasyScholar";
  name: string;
  about: string;
}

/** The line says whether there is a key; the key is behind the arrow. */
function keyed(
  form: Form,
  secret: "easyscholar" | "semanticscholar",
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

async function askSemanticScholar(key: string): Promise<KeyAnswer> {
  const status = await http.probe(
    "https://api.semanticscholar.org/graph/v1/paper/DOI:10.1038/s41586-020-2649-2?fields=citationCount",
    { "x-api-key": key },
  );
  if (status >= 200 && status < 300) return "works";
  if (status === 401 || status === 403) return "refused";
  return status === 429 ? "busy" : "network";
}

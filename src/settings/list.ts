import { importBetterAuthors } from "../columns/authors";
import { openRatingImport } from "../panes/ratingImport";
import { zestConfig } from "../core/config";
import { activeHost } from "../host/library";
import { refsCounts } from "../links/refs";
import { LINK_SYMBOLS } from "../tags/tree";
import { iconButton } from "../ui/icons";
import { say } from "../ui/say";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import {
  assignments,
  canApplyViews,
  dropView,
  layouts,
  renameView,
  unassign,
  views,
  type Layout,
} from "../views/viewGroups";
import { askForName } from "../views/viewMenu";
import type { Form } from "./form";

/** The item list: which columns there are, and what each of them shows. */
export function listRows(form: Form): HTMLElement[] {
  const { row, item, check, select, choice, text, number, button, buttons } =
    form;
  const option = (...args: Parameters<typeof choice>) =>
    item(args[0], choice(...args));

  const rule = text("textTags.match", "#");
  const ranks = text("rank.fields", "xr, sci, sciif");
  const metric = text("if.field", "sciif");

  return [
    row({
      name: getString("set-column-title"),
      about: getString("set-title-about"),
      main: select<"no" | "unread" | "empty">({
        label: getString("set-title-bold"),
        prefs: ["titleDecor.unreadBold", "titleDecor.unreadIncludesEmpty"],
        options: () => [
          ["no", getString("set-title-bold-no")],
          ["unread", getString("set-title-bold-unread")],
          ["empty", getString("set-title-bold-empty")],
        ],
        get: () =>
          !getPref("titleDecor.unreadBold")
            ? "no"
            : getPref("titleDecor.unreadIncludesEmpty")
              ? "empty"
              : "unread",
        set(value) {
          setPref("titleDecor.unreadBold", value !== "no");
          if (value !== "no")
            setPref("titleDecor.unreadIncludesEmpty", value === "empty");
        },
      }),
    }),
    row({
      pref: "column.reading.enable",
      name: getString("column-reading"),
      about: getString("set-reading-about"),
      main: choice(
        getString("set-reading-look"),
        "reading.look",
        [
          ["grid", getString("set-reading-look-grid")],
          ["row", getString("set-reading-look-row")],
          ["curve", getString("set-reading-look-curve")],
          ["time", getString("set-reading-look-time")],
        ],
        "column.reading.enable",
      ),
    }),
    row({
      pref: "column.status.enable",
      name: getString("column-status"),
      about: getString("set-status-about"),
      main: select<"derive" | "own">({
        label: getString("set-status-derive"),
        prefs: ["status.derive"],
        options: () => [
          ["derive", getString("set-status-derive-on")],
          ["own", getString("set-status-derive-off")],
        ],
        get: () => (getPref("status.derive") ? "derive" : "own"),
        set: (value) => setPref("status.derive", value === "derive"),
      }),
      details: [
        check(getString("set-status-write"), "statusAuto.enable", {
          note: getString("set-status-write-hint"),
        }),
        check(getString("set-status-write-empty"), "statusAuto.markEmpty", {
          needs: "statusAuto.enable",
        }),
        item(
          getString("set-status-pages"),
          number("statusAuto.readThreshold", 10, 100),
          { unit: getString("set-status-pages-unit") },
        ),
        item(
          getString("set-status-minutes"),
          number("statusAuto.minMinutes", 0, 600),
          { unit: getString("set-minutes-unit") },
        ),
      ],
    }),
    row({
      pref: "column.rating.enable",
      name: getString("column-rating"),
      about: getString("set-rating-about"),
      main: choice(
        getString("set-rating-place"),
        "rating.display",
        [
          ["column", getString("set-rating-place-column")],
          ["title", getString("set-rating-place-title")],
          ["both", getString("set-rating-place-both")],
        ],
        "column.rating.enable",
      ),
      details: [
        item(
          getString("set-rating-mark"),
          text("rating.mark", "★", "zest-set-short"),
        ),
        item(
          getString("set-rating-empty"),
          text("rating.option", "★", "zest-set-short"),
        ),
        item(
          getString("set-rating-line"),
          choice(getString("set-rating-line"), "rating.extraKey", [
            ["rate", "rate"],
            ["Rating", "Rating"],
          ]),
          { note: getString("set-rating-line-hint") },
        ),
        buttons(
          button(getString("set-rating-import"), "import ratings", () => {
            const main = Zotero.getMainWindow() as any;
            openRatingImport(main, main.ZoteroPane?.getSelectedItems?.() ?? []);
          }),
        ),
      ],
    }),
    row({
      pref: "column.textTags.enable",
      name: getString("column-texttags"),
      about: getString("set-tags-about"),
      main: select<"#" | "~~">({
        label: getString("set-tags-which"),
        prefs: ["textTags.match"],
        options: () => [
          ["#", getString("set-tags-hash")],
          ["~~", getString("set-tags-all")],
        ],
        get: () => {
          const now = String(getPref("textTags.match") || "#").trim();
          return now === "#" || now === "~~" ? now : undefined;
        },
        set: (value) => setPref("textTags.match", value),
        custom: () => form.reveal(rule),
      }),
      details: [
        item(getString("set-tags-rule"), rule, {
          note: getString("set-tags-rule-hint"),
        }),
        check(getString("set-tags-colored"), "column.tags.enable", {
          note: getString("set-tags-colored-hint"),
        }),
        check(getString("set-tags-title"), "tags.hideInTitle"),
      ],
    }),
    row({
      pref: "column.annots.enable",
      name: getString("column-annots"),
      about: getString("set-annots-about"),
      main: choice(
        getString("set-annots-style"),
        "annots.style",
        [
          ["bar", getString("set-annots-bar")],
          ["stack", getString("set-annots-stack")],
          ["circle", getString("set-annots-circle")],
        ],
        "column.annots.enable",
      ),
    }),
    row({
      pref: "column.pubtags.enable",
      name: getString("column-pubtags"),
      about: getString("set-ranks-about"),
      main: select<"xr" | "both" | "cas" | "jcr">({
        label: getString("set-ranks-which"),
        prefs: ["rank.fields"],
        options: () => [
          ["xr", getString("set-ranks-xr")],
          ["both", getString("set-ranks-both")],
          ["cas", getString("set-ranks-cas")],
          ["jcr", getString("set-ranks-jcr")],
        ],
        get: () => {
          const now = String(getPref("rank.fields") ?? "").replace(/\s/g, "");
          return RANK_CHOICES.find(
            ([, fields]) => fields.replace(/\s/g, "") === now,
          )?.[0];
        },
        set: (value) =>
          setPref("rank.fields", RANK_CHOICES.find(([id]) => id === value)![1]),
        custom: () => form.reveal(ranks),
      }),
      details: [
        item(getString("set-ranks-fields"), ranks, {
          note: getString("set-ranks-fields-hint"),
        }),
        item(getString("set-ranks-sort"), text("rank.sortBy", "sci, -sciif"), {
          note: getString("set-ranks-sort-hint"),
        }),
        item(getString("set-ranks-map"), text("rank.map", "sciUp=CAS"), {
          note: getString("set-ranks-map-hint"),
        }),
      ],
    }),
    row({
      pref: "column.if.enable",
      name: getString("column-if"),
      about: getString("set-metric-about"),
      main: select<"jif" | "sciif" | "sciif5" | "oa2yr">({
        label: getString("set-metric-which"),
        prefs: ["if.standardOnly", "if.field"],
        options: () => [
          ["jif", getString("set-metric-jif")],
          ["sciif", getString("set-metric-any")],
          ["sciif5", getString("set-metric-five")],
          ["oa2yr", getString("set-metric-openalex")],
        ],
        get: () => {
          if (getPref("if.standardOnly")) return "jif";
          const now = String(getPref("if.field") || "sciif").trim();
          return now === "sciif" || now === "sciif5" || now === "oa2yr"
            ? now
            : undefined;
        },
        set(value) {
          setPref("if.standardOnly", value === "jif");
          if (value !== "jif") setPref("if.field", value);
        },
        custom: () => form.reveal(metric),
      }),
      details: [
        item(getString("set-metric-field"), metric, {
          note: getString("set-metric-field-hint"),
        }),
      ],
    }),
    row({
      pref: "column.venue.enable",
      name: getString("column-venue"),
      about: getString("set-venue-about"),
    }),
    row({
      pref: "column.citations.enable",
      name: getString("column-citations"),
      about: getString("set-cited-about"),
      main: select({
        label: getString("set-cited-from"),
        prefs: Object.values(CITED_FROM),
        options: () =>
          (["co", "c", "o", "s", "cos"] as const).map((ids) => [
            ids,
            sourceNames(ids),
          ]),
        get: () =>
          (["co", "c", "o", "s", "cos"] as const).find(
            (ids) => ids === sourcesInUse(),
          ),
        set(value) {
          for (const [id, pref] of Object.entries(CITED_FROM))
            setPref(pref, value.includes(id));
        },
        other: () => sourceNames(sourcesInUse()),
      }),
      details: [
        item(getString("set-cited-stale"), number("cite.staleDays", 1, 3650), {
          unit: getString("set-days-unit"),
          note: getString("set-cited-stale-hint"),
        }),
      ],
    }),
    ...(refsCounts()
      ? [
          row({
            pref: "column.within.enable",
            name: getString("column-within"),
            about: getString("set-within-about"),
          }),
        ]
      : []),
    row({
      pref: "column.authors.enable",
      name: getString("column-authors"),
      about: getString("set-authors-about"),
      main: select<AuthorPreset>({
        label: getString("set-authors-which"),
        prefs: ["authors.preset", "authors.count"],
        needs: "column.authors.enable",
        options: () => {
          const args = { count: Number(getPref("authors.count")) || 3 };
          return [
            ["first-last", getString("set-authors-first-last", { args })],
            ["first3", getString("set-authors-first-few", { args })],
            ["all", getString("set-authors-all")],
            ["first", getString("column-first-author")],
            ["last", getString("column-last-author")],
            ["advisor", getString("set-authors-advisor")],
          ];
        },
        get: () => getPref("authors.preset") as AuthorPreset,
        set: (value) => setPref("authors.preset", value),
      }),
      details: [
        item(getString("set-authors-count"), number("authors.count", 1, 20)),
        option(getString("set-authors-order"), "authors.order", [
          ["auto", getString("set-authors-order-auto")],
          ["given-family", getString("set-authors-order-given")],
          ["family-given", getString("set-authors-order-family")],
        ]),
        option(getString("set-authors-given"), "authors.given", [
          ["full", getString("set-authors-given-full")],
          ["initials", getString("set-authors-given-initials")],
          ["none", getString("set-authors-given-none")],
        ]),
        item(getString("set-authors-self"), text("authors.selfNames"), {
          note: getString("set-authors-self-hint"),
        }),
        check(getString("set-authors-mark-last"), "authors.markLast"),
        check(
          getString("set-authors-column-first"),
          "column.firstAuthor.enable",
        ),
        check(getString("set-authors-column-last"), "column.lastAuthor.enable"),
        item(
          getString("set-authors-separator"),
          text("authors.separator", getString("set-automatic")),
        ),
        item(
          getString("set-authors-others"),
          text("authors.etAl", getString("set-automatic")),
        ),
        item(getString("set-authors-omitted"), text("authors.omitted", "…")),
        ...(usedBetterAuthors() ? [buttons(importAuthors(form))] : []),
      ],
    }),
    row({
      pref: "column.remark.enable",
      name: getString("column-remark"),
      about: getString("set-remark-about"),
    }),
    row({
      pref: "nestedTags.show",
      name: getString("set-tree"),
      about: getString("set-tree-about"),
      main: choice(
        getString("set-tree-sort"),
        "nestedTags.sort",
        [
          ["az", getString("set-tree-az")],
          ["za", getString("set-tree-za")],
          ["freq-desc", getString("set-tree-most")],
          ["freq-asc", getString("set-tree-least")],
        ],
        "nestedTags.show",
      ),
      details: [
        item(
          getString("set-tree-link"),
          choice(
            getString("set-tree-link"),
            "nestedTags.linkSymbol",
            LINK_SYMBOLS.map((symbol) => [symbol, symbol]),
          ),
          { note: getString("set-tree-link-hint") },
        ),
        check(getString("set-tree-children"), "nestedTags.matchChildTags"),
      ],
    }),
    row({
      name: getString("menu-layout"),
      about: getString("set-layouts-about"),
      details: layoutRows(form),
    }),
  ];
}

const RANK_CHOICES = [
  // as it ships: CAS is shown only when it is asked for
  ["xr", "xr, sci, sciif"],
  ["both", "xr, xrWarn, sciUp, sci, sciif"],
  ["cas", "sciUp, sci"],
  ["jcr", "sci"],
] as const;

type AuthorPreset =
  "first-last" | "first3" | "all" | "first" | "last" | "advisor";

const CITED_FROM = {
  c: "cite.useCrossref",
  o: "cite.useOpenAlex",
  s: "cite.useSemanticScholar",
} as const;
const SOURCE_NAMES = {
  c: "Crossref",
  o: "OpenAlex",
  s: "Semantic Scholar",
} as const;

const sourcesInUse = () =>
  Object.entries(CITED_FROM)
    .filter(([, pref]) => getPref(pref))
    .map(([id]) => id)
    .join("");

/** in the order in which they are asked */
const sourceNames = (ids: string) =>
  ids.length === 3
    ? getString("set-cited-all")
    : Object.entries(SOURCE_NAMES)
        .filter(([id]) => ids.includes(id))
        .map(([, name]) => name)
        .join(" + ") || getString("set-cited-none");

const usedBetterAuthors = () =>
  Services.prefs.getBranch("extensions.zotero.betterauthors.").getChildList("")
    .length > 0;

const importAuthors = ({ win, button }: Form) =>
  button(getString("set-authors-import"), "import author style", () => {
    const { applied, skipped } = importBetterAuthors();
    say(
      "settings",
      {
        kind: "done",
        text: getString("authors-import-done", {
          args: { applied: applied.length, skipped: skipped.length },
        }),
        timeout: 8000,
      },
      win,
    );
  });

/** Zest's three layouts, the reader's own, and who has one to itself. */
function layoutRows(form: Form): HTMLElement[] {
  const { win, doc, el, hint, ending, button, buttons } = form;
  const list = el("div");
  const places = el("div");
  let drawn: string | undefined;

  const entry = (
    first: HTMLElement,
    about: string,
    remove?: [icon: "trash" | "undo", tooltip: string, run: () => void],
  ) => {
    const line = el("div", "zest-set-entry");
    line.append(first, hint(about));
    if (remove) {
      const [icon, tooltip, run] = remove;
      const node = iconButton(doc, icon, tooltip, "zest-btn");
      node.addEventListener("click", guard("layout settings", run));
      line.append(node);
    }
    return line;
  };
  const nameField = ({ id, name }: Layout) => {
    const field = el("input", "zest-field");
    field.value = name;
    field.maxLength = 80;
    field.setAttribute("aria-label", getString("set-layouts-name"));
    field.addEventListener(
      "change",
      guard("rename layout", () => {
        renameView(id, field.value);
        field.value = views().find((one) => one.id === id)?.name ?? name;
        const remove = field.parentElement?.querySelector("button");
        const tooltip = getString("set-layouts-remove", {
          args: { name: field.value },
        });
        remove?.setAttribute("aria-label", tooltip);
        remove?.setAttribute("title", tooltip);
      }),
    );
    return field;
  };
  const drawList = () => {
    const all = layouts();
    const now = JSON.stringify(
      all.map(({ id, saved }) => [id, saved?.columns, !!saved]),
    );
    // a new name is in its field already, and the field may have the keyboard
    if (now === drawn) return;
    drawn = now;
    list.textContent = "";
    for (const layout of all) {
      const { name, saved } = layout;
      const count = saved?.columns.filter(({ hidden }) => !hidden).length;
      const columns = getString("set-layouts-columns", {
        args: { count: count ?? 0 },
      });
      if (!layout.builtIn)
        list.append(
          entry(nameField(layout), columns, [
            "trash",
            getString("set-layouts-remove", { args: { name } }),
            () => dropView(layout.id),
          ]),
        );
      else
        list.append(
          entry(
            el("span", "zest-set-entry-name", name),
            saved
              ? getString("set-layouts-changed", { args: { columns } })
              : getString("set-layouts-original"),
            saved && [
              "undo",
              getString("set-layouts-reset", { args: { name } }),
              () => dropView(layout.id),
            ],
          ),
        );
    }
  };
  const drawPlaces = () => {
    places.textContent = "";
    const all = assignments();
    places.append(
      el("div", "zest-set-subtitle", getString("set-layouts-places")),
    );
    if (!all.length) places.append(hint(getString("set-layouts-places-none")));
    for (const { place, name, layout } of all) {
      const text = name ?? getString("set-layouts-place-missing");
      const label = el("span", "zest-set-entry-name", text);
      label.title = text;
      places.append(
        entry(label, layout, [
          "trash",
          getString("set-layouts-place-remove", { args: { place: text } }),
          () => unassign(place, text),
        ]),
      );
    }
  };
  const draw = () => {
    drawList();
    drawPlaces();
  };
  draw();
  ending(zestConfig.onChange(draw));

  const add = button(getString("views-add"), "new layout", () => {
    const main = Zotero.getMainWindow() as unknown as Window | null;
    const host = main && activeHost(main);
    if (host && canApplyViews(host)) askForName(win, host);
  });
  return [list, buttons(add), places];
}

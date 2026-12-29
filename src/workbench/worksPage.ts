import type { FluentMessageId } from "../../typings/i10n";
import { api } from "../api";
import { itemsViewOf, type LibraryHost } from "../host/library";
import { effectiveStatus, statusLabel } from "../reading/status";
import { isoDay } from "../reading/statistics";
import { guard } from "../utils/guard";
import { bestAttachment, openAttachment } from "../utils/items";
import { getString } from "../utils/locale";
import {
  addByDOI,
  doiIndex,
  findFoundationalWorks,
  keepFoundationalWorks,
  savedFoundationalWorks,
  MAX_PAPERS,
  type FoundationalOutcome,
  type FoundationalResult,
  type FoundationalWork,
} from "../works/foundational";
import { keepFocus, pageElements } from "./dom";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import { pageCSS } from "./styles";

const FAILURES = {
  "no-identifier": "works-no-identifier",
  throttled: "works-throttled",
  unreachable: "works-unreachable",
  error: "works-failed",
  cancelled: "works-failed",
} as const satisfies Record<
  Exclude<FoundationalOutcome["kind"], "ok">,
  FluentMessageId
>;

interface Scope {
  libraryID: number;
  /** none: the items the library view lists now */
  collection?: Zotero.Collection;
}

/** 奠基文献 / Foundational Works */
export function mountWorksPage(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  const { el, action, header } = pageElements(doc);
  let active = true;
  let dirty = false;
  let disposed = false;
  let scope: Scope | undefined;
  let result: FoundationalResult | undefined;
  /** the running lookup; replaced or cleared to cancel it */
  let run: object | undefined;
  let owned = new Map<string, number>();
  let message = "";
  const style = el("style");
  style.textContent = pageCSS();
  const root = el("main", "zest-page zest-page-works");
  doc.body!.append(style, root);
  const alive = () => !disposed;

  const row = () => {
    const host = context.library();
    return host && itemsViewOf(host)?.collectionTreeRow;
  };
  function currentScope(): Scope | undefined {
    const selected = row();
    const libraryID =
      selected?.ref?.libraryID ??
      (context.host as any).ZoteroPane?.getSelectedLibraryID?.();
    if (!libraryID) return undefined;
    return {
      libraryID,
      collection: selected?.isCollection?.() ? selected.ref : undefined,
    };
  }
  const keyOf = (value: Scope) =>
    value.collection ? `${value.libraryID}/${value.collection.key}` : "";
  function itemsOf(value: Scope): Zotero.Item[] {
    if (!value.collection) {
      const view = itemsViewOf(context.library() as LibraryHost);
      return (view?.getSortedItems?.() ?? []).filter((item: Zotero.Item) =>
        item.isRegularItem(),
      );
    }
    const ids = new Set(
      (value.collection as any)
        .getDescendents(false, "item")
        .map((entry: { id: number }) => entry.id),
    );
    return Zotero.Items.get([...ids] as number[]).filter(
      (item) => !!item && !item.deleted && item.isRegularItem(),
    );
  }

  async function show(next = currentScope()) {
    run = undefined;
    scope = next;
    message = "";
    result = scope && savedFoundationalWorks(keyOf(scope));
    await refreshOwned();
  }

  /** Which of these works the library holds changes while the page is open. */
  async function refreshOwned() {
    const asked = scope;
    if (asked && result?.works.length) {
      try {
        const index = await doiIndex(asked.libraryID);
        if (disposed || scope !== asked) return;
        owned = index;
      } catch (e) {
        ztoolkit.log("[workbench] library DOIs unavailable", e);
      }
    }
    render();
  }

  async function update() {
    if (!scope || run) return;
    const asked = scope;
    const items = itemsOf(asked);
    const request = (run = {});
    message = "";
    const current = () => !disposed && run === request && scope === asked;
    render();
    const outcome = await findFoundationalWorks(items, {
      shouldContinue: current,
      onProgress: (done, total) => {
        if (!current()) return;
        progress.textContent = getString("works-progress", {
          args: { done, total },
        });
      },
    });
    if (!current()) return;
    run = undefined;
    if (outcome.kind === "ok") {
      result = outcome.value;
      const key = keyOf(asked);
      if (key) keepFoundationalWorks(key, result);
      if (items.length > MAX_PAPERS)
        message = getString("works-truncated", { args: { max: MAX_PAPERS } });
    } else message = getString(FAILURES[outcome.kind]);
    await refreshOwned();
  }

  const progress = el("p", "zest-page-status");
  progress.setAttribute("role", "status");

  function render() {
    if (disposed) return;
    if (!active) {
      dirty = true;
      return;
    }
    dirty = false;
    keepFocus(doc, paint);
  }

  function paint() {
    root.textContent = "";
    root.append(
      header(getString("works-title"), getString("works-subtitle")),
      toolbar(),
    );
    progress.textContent = message;
    root.append(progress);
    if (!result) {
      if (!run)
        root.append(el("p", "zest-page-empty", getString("works-intro")));
      return;
    }
    if (!result.works.length) {
      root.append(el("p", "zest-page-empty", getString("works-none")));
      return;
    }
    const held = result.works.filter((work) => itemFor(work));
    const missing = result.works.filter((work) => !itemFor(work));
    section("works-held", held);
    section("works-missing", missing);
  }

  const itemFor = (work: FoundationalWork): Zotero.Item | undefined => {
    const id = work.doi && owned.get(work.doi.toLowerCase());
    return (id && (Zotero.Items.get(id) as Zotero.Item)) || undefined;
  };

  function toolbar() {
    const bar = el("div", "zest-page-toolbar");
    const select = el("select");
    select.dataset.focus = "scope";
    select.setAttribute("aria-label", getString("works-scope"));
    const here = el("option", "", getString("works-scope-view"));
    here.value = "";
    select.append(here);
    if (scope) {
      const collections = Zotero.Collections.getByLibrary(
        scope.libraryID,
        true,
      ) as Array<Zotero.Collection & { level?: number }>;
      for (const collection of collections) {
        const option = el(
          "option",
          "",
          `${"\u2003".repeat(collection.level || 0)}${collection.name}`,
        );
        option.value = String(collection.id);
        select.append(option);
      }
      select.value = scope.collection ? String(scope.collection.id) : "";
    }
    select.disabled = !scope;
    select.addEventListener(
      "change",
      guard("workbench works scope", () => {
        if (!scope) return;
        const collection = select.value
          ? (Zotero.Collections.get(Number(select.value)) as Zotero.Collection)
          : undefined;
        return show({ libraryID: scope.libraryID, collection });
      }),
    );
    bar.append(select);
    if (result)
      bar.append(
        el(
          "span",
          "zest-page-note",
          getString("works-coverage", {
            args: {
              papers: result.papers,
              covered: result.covered,
              date: isoDay(new Date(result.at)),
            },
          }),
        ),
      );
    const go = action(
      getString(run ? "works-cancel" : result ? "works-update" : "works-find"),
      {
        name: "works update",
        focus: "update",
        primary: !result && !run,
        alive,
        run: () => {
          if (run) {
            run = undefined;
            message = "";
            render();
            return;
          }
          // The lookup outlives the click: the same button then cancels it.
          void update().catch((e) => {
            ztoolkit.log("[workbench] works lookup failed", e);
            run = undefined;
            message = getString("works-failed");
            render();
          });
        },
        failed: () => undefined,
      },
    );
    go.title = getString("works-source-tip");
    go.disabled = !scope;
    bar.append(go);
    return bar;
  }

  function section(title: FluentMessageId, works: FoundationalWork[]) {
    if (!works.length) return;
    const list = el("ol", "zest-cards");
    for (const work of works) list.append(card(work));
    root.append(el("h2", "", getString(title)), list);
  }

  function card(work: FoundationalWork) {
    const node = el("li", "zest-card");
    const item = itemFor(work);
    node.append(
      el("div", "zest-card-title", work.title),
      el(
        "div",
        "zest-card-meta",
        [work.authors, work.year, typeLabel(work.type)]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    const facts = el("ul", "zest-card-facts");
    facts.append(
      el(
        "li",
        "",
        getString("works-fact-shared", {
          args: { count: work.count, covered: result!.covered },
        }),
      ),
    );
    if (work.top)
      facts.append(
        el(
          "li",
          "",
          getString("works-fact-top", { args: { percent: work.top } }),
        ),
      );
    if (work.recent)
      facts.append(
        el(
          "li",
          "",
          getString("works-fact-recent", {
            args: { count: work.recent, total: work.citedBy },
          }),
        ),
      );
    node.append(facts);
    const footer = el("div", "zest-card-footer");
    if (item) {
      const status = effectiveStatus(item);
      const known = [
        api.journalRank(item),
        status.source === "none" ? "" : statusLabel(status.status),
      ].filter(Boolean);
      if (known.length) footer.append(el("span", "", known.join(" · ")));
    }
    const actions = el("div", "zest-card-actions");
    const failed = () => {
      progress.textContent = getString(
        item ? "stats-resume-unavailable" : "works-add-failed",
      );
    };
    const add = (
      text: FluentMessageId,
      name: string,
      primary: boolean,
      runAction: () => Promise<boolean | void> | boolean | void,
    ) =>
      actions.append(
        action(getString(text), {
          name,
          primary,
          focus: `${name}-${work.id}`,
          alive,
          run: runAction,
          failed,
        }),
      );
    if (item) {
      const attachment = bestAttachment(item);
      add("stats-resume-locate", "locate", !attachment, async () => {
        const done = await (context.host as any).ZoteroPane?.selectItem?.(
          item.id,
        );
        if (done === false) return false;
        context.host.focus();
      });
      if (attachment)
        add("works-read", "read", true, async () => {
          await openAttachment(attachment);
          context.host.focus();
        });
    } else if (work.doi) {
      add("works-open", "open", false, () =>
        Zotero.launchURL(`https://doi.org/${encodeURI(work.doi)}`),
      );
      add("works-add", "add", true, async () => {
        const asked = scope!;
        progress.textContent = getString("works-adding");
        const added = await addByDOI(
          work.doi,
          asked.libraryID,
          asked.collection?.id,
        );
        if (!added) return false;
        if (disposed || scope !== asked) return;
        owned.set(work.doi.toLowerCase(), added.id);
        message = "";
        render();
      });
    }
    footer.append(actions);
    node.append(footer);
    return node;
  }

  const typeLabel = (type: string) =>
    type === "review"
      ? getString("works-type-review")
      : type === "guideline"
        ? getString("works-type-guideline")
        : "";

  const open = guard("workbench works", () => show());
  void open();
  return {
    refresh: () => void open(),
    setActive(value) {
      active = value;
      if (active && dirty) render();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      run = undefined;
      root.remove();
      style.remove();
    },
  };
}

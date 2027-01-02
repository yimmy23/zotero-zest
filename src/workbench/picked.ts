import {
  aiCard,
  askAI,
  dropResult,
  newSession,
  redrawResult,
  stopSession,
} from "../ai/card";
import { aiEnabled } from "../ai/service";
import { GROUPS } from "../ai/tasks";
import type { MatrixRow } from "../annots/matrixModel";
import { pickIDOf, picksOf, readPicks } from "../annots/picks";
import { canCreateNote, createNoteFrom, sameLibrary } from "../annots/toNote";
import { selectedCollectionOf } from "../host/library";
import { annotationCard, openAnnotation } from "../panes/annotSection";
import { hueOf, setHue } from "../ui/hues";
import { iconButton } from "../ui/icons";
import type { NoticeStack } from "../ui/notices";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { revealPaper } from "./actions";
import { authorYear } from "./cells";
import {
  citedRows,
  comparisonText,
  prepareComparison,
  sourceName,
  type Compared,
} from "./compare";
import { keepFocus, pageElements } from "./dom";
import type { createExporter } from "./exporter";
import type { WorkbenchContext } from "./page";
import { shortPage } from "./passages";

/**
 * The right-hand column of 证据综合: the passages in 已选 and what
 * can be made of them. They may be from papers outside the scope.
 */
export function createPicked(
  win: Window,
  context: WorkbenchContext,
  {
    notices,
    exporter,
    leave,
    reread,
  }: {
    notices: NoticeStack;
    exporter: ReturnType<typeof createExporter>;
    /** the button that had the keyboard is gone, and nothing is left here */
    leave(): void;
    /** a library that Zotero has just loaded may have some of them */
    reread(): void;
  },
) {
  const doc = win.document;
  const { el, action } = pageElements(doc);
  const picks = picksOf(context.host);
  const session = newSession<Compared>();
  let rows: MatrixRow[] = [];
  let ids = new Set<string>();
  /** how many are in the list, but not in the library */
  let missing = 0;
  const awaited = new Set<number>();
  let disposed = false;

  const node = el("aside", "zest-inspector zest-picked");
  node.setAttribute("aria-label", getString("synthesis-picked"));
  const list = el("section", "zest-inspector-section");
  const comparison = el("section", "zest-inspector-section zest-compare");
  comparison.setAttribute("aria-label", getString("ai-compare-title"));
  node.append(list, comparison);

  const itemOf = ({ itemID }: MatrixRow) =>
    Zotero.Items.get(itemID) as Zotero.Item | false;
  /** "Forde 2022 · 1973 页", a button to that page */
  const sourceButton = (row: MatrixRow) => {
    const item = itemOf(row);
    const name =
      (item && authorYear(item)) ||
      row.itemTitle ||
      getString("matrix-untitled");
    const button = el(
      "button",
      "zest-annot-page",
      `${name} · ${shortPage(row.page)}`,
    );
    button.type = "button";
    button.title = `${sourceName(row)}\n${getString("matrix-open")}`;
    button.addEventListener(
      "click",
      guard("picked source", () => openAnnotation(row)),
    );
    return button;
  };

  /* ---- what can be done with them ---- */

  const failed = (name: string, text: string) =>
    notices.show(name, { kind: "error", text, timeout: 8000 });

  async function makeNote(from: MatrixRow[], lead?: string) {
    if (!sameLibrary(from)) {
      failed("note", getString("synthesis-note-libraries"));
      return;
    }
    const collection =
      context.scope.collection() ?? selectedCollectionOf(context.library());
    let note: Zotero.Item;
    try {
      note = await createNoteFrom(from, collection, lead);
    } catch (e) {
      ztoolkit.log("[synthesis] note failed", e);
      if (!disposed) failed("note", getString("synthesis-note-failed"));
      return;
    }
    if (disposed) return;
    notices.show("note", {
      kind: "done",
      text: getString("synthesis-note-made", { args: { count: from.length } }),
      timeout: 12_000,
      action: {
        label: getString("workbench-reveal"),
        icon: "reveal",
        run: () => {
          revealPaper(context, note).then(
            (shown) => {
              if (!shown) failed("note", getString("reading-not-shown"));
            },
            (e) => ztoolkit.log("[synthesis] note not shown", e),
          );
        },
      },
    });
  }

  const note = action(getString("synthesis-note"), {
    name: "note",
    primary: true,
    focus: "picked-note",
    run: () => makeNote(rows),
  });
  note.title = getString("synthesis-note-tip");
  const compare = action(getString("ai-compare"), {
    name: "compare",
    icon: "ai",
    focus: "picked-compare",
    run: () => askAI(session, () => prepareComparison(rows)),
  });
  compare.title = getString("ai-compare-tip");
  const copy = action(getString("matrix-copy-md"), {
    name: "copy",
    icon: "copy",
    quiet: true,
    focus: "picked-copy",
    run: () => exporter.run("copy", rows),
  });
  const clear = action(getString("synthesis-clear"), {
    name: "clear",
    icon: "close",
    quiet: true,
    focus: "picked-clear",
    run: () => {
      const count = rows.length;
      const back = picks.clear();
      notices.show("picks", {
        kind: "info",
        text: getString("synthesis-cleared", {
          args: { count },
        }),
        timeout: 10_000,
        action: {
          label: getString("notice-undo"),
          icon: "undo",
          run: () => {
            notices.hide("picks");
            back();
          },
        },
      });
      leave();
    },
  });

  /* ---- 已选 ---- */

  function paint() {
    keepFocus(doc, () => {
      list.textContent = "";
      const head = el("div", "zest-pane-head");
      head.append(
        el(
          "h2",
          "",
          rows.length
            ? getString("synthesis-picked-count", {
                args: { count: rows.length },
              })
            : getString("synthesis-picked"),
        ),
        el("span", "zest-pane-count"),
      );
      list.append(head);
      if (!rows.length) {
        list.append(
          el("p", "zest-picked-empty", getString("synthesis-picked-empty")),
        );
        return;
      }
      head.append(copy, clear);
      const passages = el("div", "zest-picked-list");
      rows.forEach((row, i) => passages.append(card(row, i)));
      const actions = el("div", "zest-picked-actions");
      if (canCreateNote()) actions.append(note);
      if (aiEnabled()) actions.append(compare);
      list.append(passages, actions);
    });
  }

  function card(row: MatrixRow, at: number) {
    const box = annotationCard(doc, row, sourceButton(row));
    const actions = el("div", "zest-annot-actions");
    const remove = iconButton(
      doc,
      "close",
      getString("synthesis-unpick"),
      "zest-btn zest-picked-remove",
      14,
    );
    remove.addEventListener(
      "click",
      guard("picked remove", () => {
        const focused = doc.activeElement === remove;
        picks.toggle(pickIDOf(row));
        if (!focused) return;
        const others = node.querySelectorAll<HTMLElement>(
          ".zest-picked-remove",
        );
        if (others.length) others[Math.min(at, others.length - 1)].focus();
        else leave();
      }),
    );
    actions.append(remove);
    box.append(actions);
    return box;
  }

  /* ---- 异同 ---- */

  function points(result: Compared, box: HTMLElement) {
    const { rows: sent, comparison: found } = result;
    const head = el("div", "zest-pane-head");
    head.append(
      el("h2", "", getString("ai-compare-title")),
      el("span", "zest-pane-count"),
    );
    const cited = citedRows(result);
    const quiet = (
      text: string,
      name: "copy" | "note" | "close",
      run: () => unknown,
    ) =>
      action(text, {
        name: `compare ${name}`,
        icon: name,
        quiet: true,
        focus: `compare-${name}`,
        run,
      });
    if (cited.length) {
      if (canCreateNote())
        head.append(
          quiet(getString("ai-compare-note"), "note", () =>
            makeNote(cited, comparisonText(result)),
          ),
        );
      head.append(
        quiet(getString("ai-compare-copy"), "copy", () => {
          Zotero.Utilities.Internal.copyTextToClipboard(comparisonText(result));
          notices.show("copy", {
            kind: "done",
            text: getString("matrix-copied"),
            timeout: 3000,
          });
        }),
      );
    }
    head.append(
      quiet(getString("ai-compare-close"), "close", () => dropResult(session)),
    );
    box.append(head);
    if (cited.length) {
      const table = el("div", "zest-compare-points");
      for (const group of GROUPS)
        found[group].forEach(({ point, sources }, i) => {
          const line = el("p", "zest-info-copyable", `${point} `);
          for (const source of sources) line.append(sourceLink(sent[source]));
          table.append(
            el("span", "", i ? "" : getString(`ai-compare-${group}`)),
            line,
          );
        });
      box.append(table);
    }
    box.append(
      el(
        "p",
        "zest-page-note",
        cited.length
          ? getString("ai-compare-found", { args: { count: sent.length } })
          : getString("ai-compare-none"),
      ),
    );
  }

  /** Written as at the head of its passage above, in the same colour. */
  function sourceLink(row: MatrixRow) {
    const link = sourceButton(row);
    link.classList.add("zest-annot-source");
    setHue(link, hueOf(row.color));
    return link;
  }

  comparison.append(
    aiCard(doc, session, {
      button: getString("ai-compare"),
      headless: "bare",
      prepare: () => prepareComparison(rows),
      show: points,
    }),
  );

  /** Until it is loaded, nothing of a group can be read. */
  async function awaitLibrary(libraryID: number) {
    if (awaited.has(libraryID)) return;
    awaited.add(libraryID);
    try {
      await (Zotero.Libraries.get(libraryID) as any).waitForDataLoad("item");
      if (!disposed) reread();
    } catch (e) {
      ztoolkit.log("[synthesis] library not loaded", e);
    }
  }

  return {
    node,
    get rows() {
      return rows;
    },
    /** whether one of these items is a passage here, its file or its paper */
    concerns: (ids: Set<number>) =>
      // one that has gone can come back with anything
      missing > 0 ||
      rows.some(
        ({ annotation, attachment, itemID }) =>
          ids.has(annotation.id) || ids.has(attachment.id) || ids.has(itemID),
      ),
    has: (id: string) => ids.has(id),
    /** Read the passages again: the list, or something in it, has changed. */
    refresh() {
      const { rows: next, gone, unread } = readPicks(picks.ids);
      // They stay in the list: a paper can leave the trash again.
      if (gone.length > missing)
        notices.show("picks", {
          kind: "info",
          text: getString("matrix-pick-lost", { args: { count: gone.length } }),
          timeout: 8000,
        });
      missing = gone.length;
      for (const libraryID of unread) void awaitLibrary(libraryID);
      rows = next;
      ids = new Set(rows.map(pickIDOf));
      paint();
      redrawResult(session);
    },
    dispose() {
      disposed = true;
      stopSession(session);
      node.remove();
    },
  };
}

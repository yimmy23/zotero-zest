import { effectiveStatus } from "../reading/status";
import { notesOf, saveNotes, type ReadingNotes } from "../reading/notes";
import { USE_HUES, useOfTag, USES, type PaperUse } from "../tags/uses";
import { toggleLabelFilter } from "../tags/labelFilter";
import { setRemark } from "../columns/remark";
import { buildOmissions } from "./aiReading";
import { getExtraLine } from "../utils/extra";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { badge, badgeButton } from "../ui/marks";
import { USE_LABELS } from "./useLabels";
import { grow, growing, lineEditor, trackEditor } from "./lineEditor";
import {
  libraryOf,
  refreshInfoSections,
  revealPane,
  row,
  type PaneContext,
} from "./paneState";

/**
 * 研读札记 / Reading Notes. Folded, it is the one-line finding plus whatever
 * else was kept. It unfolds by itself once, in place, when the paper has just
 * become Read and nothing has been kept yet.
 */

/** Text typed but not saved, kept for the session when moving between papers. */
const drafts = new Map<number, ReadingNotes>();
/** what the reader chose for this paper in this session */
const choices = new Map<number, "open" | "closed">();
const JUST_READ = 30 * 60_000;

function justRead(context: PaneContext, status: string): boolean {
  const { item, state } = context;
  const before = state?.lastStatus;
  if (state) state.lastStatus = status;
  if (status !== "Read") return false;
  if (before !== undefined && before !== "Read") return true;
  const date = getExtraLine(item, ["Read_Status_Date"])?.value;
  const age = date ? Date.now() - Date.parse(date) : NaN;
  return age >= 0 && age < JUST_READ;
}

export const notesOpen = (itemID: number) => choices.get(itemID) === "open";

/** The button in the section's header, and N in the workbench. */
export function openNotes({ item, state }: PaneContext) {
  choices.set(item.id, "open");
  if (state) state.focusNext = "notes-finding";
  refreshInfoSections(item.id);
}

/** the paper whose form the item pane still has to put the caret in */
let awaited: number | undefined;

/** From a menu: the pane may be shut, or not drawn for this paper yet. */
export function openNotesFor(win: Window, item: Zotero.Item) {
  choices.set(item.id, "open");
  awaited = item.id;
  revealPane(win, "reading");
  refreshInfoSections(item.id);
}

export function buildNotes(context: PaneContext): HTMLElement {
  const { doc, item, state, editable } = context;
  const saved = notesOf(item);
  const fresh = justRead(context, effectiveStatus(item).status);
  if (
    fresh &&
    editable &&
    !choices.has(item.id) &&
    !saved.finding &&
    !saved.value &&
    !saved.use
  )
    choices.set(item.id, "open");
  const wrap = doc.createElement("div");
  wrap.className = "zest-info-notes";
  if (editable && notesOpen(item.id)) {
    wrap.classList.add("open");
    if (state && !state.embedded && awaited !== undefined) {
      if (awaited === item.id) state.focusNext = "notes-finding";
      awaited = undefined;
    }
    // An unsaved quick edit moves into the form instead of being lost.
    const quick = state?.drafts?.get("remark");
    if (!drafts.has(item.id))
      drafts.set(item.id, { ...saved, finding: quick ?? saved.finding });
    buildForm(context, wrap, drafts.get(item.id)!);
    return wrap;
  }
  wrap.appendChild(
    lineEditor(context, {
      name: "remark",
      label: "notes-finding",
      placeholder: "notes-finding-hint",
      failed: "info-remark-save-failed",
      value: saved.finding,
      save: (value) => setRemark(item, value),
    }),
  );
  if (saved.value) {
    const line = row(doc, getString("notes-value"));
    const text = doc.createElement("span");
    text.className = "zest-info-value zest-info-copyable";
    text.textContent = saved.value;
    line.appendChild(text);
    wrap.appendChild(line);
  }
  if (saved.use) {
    const line = row(doc, getString("notes-use"));
    line.appendChild(useLabel(context, saved.use));
    wrap.appendChild(line);
  }
  return wrap;
}

/** Beside the item list a click narrows it, as on any other label. */
function useLabel(context: PaneContext, use: PaperUse): HTMLElement {
  const { doc, item, reader } = context;
  const name = getString(USE_LABELS[use]);
  if (reader) return badge(doc, name, USE_HUES[use]);
  const label = badgeButton(
    doc,
    name,
    USE_HUES[use],
    getString("notes-use-filter", { args: { use: name } }),
  );
  label.addEventListener(
    "click",
    guard("use label", () => {
      const host = libraryOf(context);
      const tag = item.getTags().find(({ tag }) => useOfTag(tag) === use)?.tag;
      if (host && tag) toggleLabelFilter(host, { tag, text: tag });
    }),
  );
  return label;
}

function buildForm(
  context: PaneContext,
  wrap: HTMLElement,
  draft: ReadingNotes,
) {
  const { doc, item, state } = context;
  const inputs = new Map<string, HTMLTextAreaElement>();
  const feedback = doc.createElement("span");
  feedback.className = "zest-info-feedback";
  feedback.setAttribute("role", "status");
  const hint = doc.createElement("p");
  hint.className = "zest-info-notes-hint";
  hint.textContent = getString("notes-hint");
  wrap.append(hint);
  for (const field of ["finding", "value"] as const) {
    const line = row(doc, getString(`notes-${field}`));
    const input = doc.createElement("textarea");
    input.className = `zest-info-input zest-info-notes-${field}`;
    input.rows = 2;
    input.value = draft[field];
    input.placeholder = getString(`notes-${field}-hint`);
    input.setAttribute("aria-label", getString(`notes-${field}`));
    input.addEventListener("input", () => {
      draft[field] = input.value;
      grow(input);
      feedback.textContent = "";
    });
    inputs.set(field, input);
    trackEditor(state, `notes-${field}`, input);
    line.append(growing(doc, input));
    wrap.appendChild(line);
  }
  const uses = row(doc, getString("notes-use"));
  const choicesBox = doc.createElement("div");
  choicesBox.className = "zest-info-notes-uses";
  choicesBox.setAttribute("role", "group");
  choicesBox.setAttribute("aria-label", getString("notes-use"));
  const chips = USES.map((use) => {
    const chip = badgeButton(doc, getString(USE_LABELS[use]), USE_HUES[use]);
    chip.addEventListener(
      "click",
      guard("notes use", () => {
        draft.use = draft.use === use ? undefined : use;
        mark();
      }),
    );
    choicesBox.appendChild(chip);
    return [use, chip] as const;
  });
  const mark = () => {
    for (const [use, chip] of chips)
      chip.setAttribute("aria-pressed", String(draft.use === use));
  };
  mark();
  uses.appendChild(choicesBox);
  wrap.appendChild(uses);
  const omissions = buildOmissions(
    context,
    () => draft,
    (point) => {
      const input = inputs.get("finding")!;
      draft.finding = [draft.finding.trim(), point].filter(Boolean).join(" ");
      input.value = draft.finding;
      grow(input);
      input.focus();
    },
  );
  if (omissions) wrap.appendChild(omissions);
  const actions = doc.createElement("div");
  actions.className = "zest-info-notes-actions";
  const later = button(doc, getString("notes-later"), () => {
    choices.set(item.id, "closed");
    refreshInfoSections(item.id);
  });
  const save = button(doc, getString("notes-save"), async () => {
    save.disabled = true;
    const sent = { ...draft };
    try {
      await saveNotes(item, sent);
      state?.drafts?.delete("remark");
      const now = drafts.get(item.id);
      if (
        now === draft &&
        draft.finding === sent.finding &&
        draft.value === sent.value &&
        draft.use === sent.use
      ) {
        drafts.delete(item.id);
        choices.set(item.id, "closed");
      }
      refreshInfoSections(item.id);
    } catch (e) {
      ztoolkit.log("[info] notes save failed", e);
      feedback.textContent = getString("notes-save-failed");
      save.disabled = false;
    }
  });
  save.classList.add("zest-btn-primary");
  actions.append(feedback, later, save);
  wrap.append(actions);
}

function button(doc: Document, text: string, run: () => void | Promise<void>) {
  const node = doc.createElement("button");
  node.type = "button";
  node.className = "zest-btn";
  node.textContent = text;
  node.addEventListener("click", guard("reading notes", run));
  return node;
}

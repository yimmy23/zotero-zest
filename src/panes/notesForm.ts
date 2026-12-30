import { effectiveStatus } from "../reading/status";
import { notesOf, saveNotes, type ReadingNotes } from "../reading/notes";
import { USES } from "../tags/uses";
import { setRemark } from "../columns/remark";
import { buildOmissions } from "./aiReading";
import { getExtraLine } from "../utils/extra";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { icon } from "../ui/icons";
import { USE_LABELS } from "./useLabels";
import { grow, growing, lineEditor, trackEditor } from "./lineEditor";
import { refreshInfoSections, row, type PaneContext } from "./paneState";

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
  if (editable && choices.get(item.id) === "open") {
    wrap.classList.add("open");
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
    const text = doc.createElement("span");
    text.className = "zest-info-value";
    text.textContent = getString(USE_LABELS[saved.use]);
    line.appendChild(text);
    wrap.appendChild(line);
  }
  return wrap;
}

/** The button that unfolds the form; absent while it is open. */
export function buildNotesOpen({
  doc,
  item,
  editable,
}: PaneContext): HTMLElement | null {
  if (!editable || choices.get(item.id) === "open") return null;
  const saved = notesOf(item);
  const open = button(
    doc,
    getString(
      saved.finding || saved.value || saved.use ? "notes-edit" : "notes-open",
    ),
    () => openNotes(item.id),
  );
  open.classList.add("zest-info-notes-open");
  const text = open.textContent!;
  open.textContent = "";
  open.append(icon(doc, "note"), doc.createTextNode(text));
  return open;
}

export function openNotes(itemID: number) {
  choices.set(itemID, "open");
  refreshInfoSections(itemID);
}

function buildForm(
  context: PaneContext,
  wrap: HTMLElement,
  draft: ReadingNotes,
) {
  const { doc, item, state } = context;
  const inputs = new Map<string, HTMLTextAreaElement>();
  const heading = doc.createElement("div");
  heading.className = "zest-info-notes-title";
  heading.textContent = getString("notes-title");
  const hint = doc.createElement("p");
  hint.className = "zest-info-notes-hint";
  hint.textContent = getString("notes-hint");
  wrap.append(heading, hint);
  for (const field of ["finding", "value"] as const) {
    const label = doc.createElement("label");
    label.className = "zest-info-notes-field";
    const name = doc.createElement("span");
    name.className = "zest-info-notes-label";
    name.textContent = getString(`notes-${field}`);
    const input = doc.createElement("textarea");
    input.className = `zest-info-input zest-info-notes-${field}`;
    input.rows = 2;
    input.value = draft[field];
    input.placeholder = getString(`notes-${field}-hint`);
    input.addEventListener("input", () => {
      draft[field] = input.value;
      grow(input);
      feedback.textContent = "";
    });
    inputs.set(field, input);
    trackEditor(state, `notes-${field}`, input);
    label.append(name, growing(doc, input));
    wrap.appendChild(label);
  }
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
  const uses = doc.createElement("div");
  uses.className = "zest-info-notes-uses";
  uses.setAttribute("role", "group");
  uses.setAttribute("aria-label", getString("notes-use"));
  const usesLabel = doc.createElement("span");
  usesLabel.className = "zest-info-notes-label";
  usesLabel.textContent = getString("notes-use");
  uses.appendChild(usesLabel);
  const chips = USES.map((use) => {
    const chip = button(doc, getString(USE_LABELS[use]), () => {
      draft.use = draft.use === use ? undefined : use;
      mark();
    });
    chip.classList.add("zest-info-notes-use");
    uses.appendChild(chip);
    return [use, chip] as const;
  });
  const mark = () => {
    for (const [use, chip] of chips)
      chip.setAttribute("aria-pressed", String(draft.use === use));
  };
  mark();
  const actions = doc.createElement("div");
  actions.className = "zest-info-notes-actions";
  const feedback = doc.createElement("span");
  feedback.className = "zest-info-feedback";
  feedback.setAttribute("role", "status");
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
  save.classList.add("zest-info-primary");
  actions.append(feedback, later, save);
  wrap.append(uses, actions);
}

function button(doc: Document, text: string, run: () => void | Promise<void>) {
  const node = doc.createElement("button");
  node.type = "button";
  node.className = "zest-info-btn";
  node.textContent = text;
  node.addEventListener("click", guard("reading notes", run));
  return node;
}

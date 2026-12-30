import { effectiveStatus } from "../reading/status";
import {
  notesOf,
  setUse,
  setValue,
  useOf,
  type ReadingNotes,
} from "../reading/notes";
import { USE_HUES, useOfTag, USES, type PaperUse } from "../tags/uses";
import { toggleLabelFilter } from "../tags/labelFilter";
import { setRemark } from "../columns/remark";
import { buildOmissions } from "./aiReading";
import { getExtraLine } from "../utils/extra";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { badge, badgeButton } from "../ui/marks";
import { USE_LABELS } from "./useLabels";
import { leaveEditors, lineEditor } from "./lineEditor";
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
 * become Read and nothing has been kept yet. Folded or not, a field saves when
 * it is left and a use when it is chosen.
 */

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
  if (state) state.focusNext = "remark";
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
  const kept = !!(saved.finding || saved.value || saved.use);
  const arriving = state?.lastStatus === undefined;
  const fresh = justRead(context, effectiveStatus(item).status);
  if (fresh && editable && !choices.has(item.id) && !kept)
    choices.set(item.id, "open");
  // Back at a paper whose notes were written: they are there to be read now.
  if (arriving && kept && notesOpen(item.id) && awaited !== item.id)
    choices.set(item.id, "closed");
  const open = editable && notesOpen(item.id);
  if (open && state && !state.embedded && awaited !== undefined) {
    if (awaited === item.id) state.focusNext = "remark";
    awaited = undefined;
  }

  const wrap = doc.createElement("div");
  wrap.className = open ? "zest-info-notes open" : "zest-info-notes";
  if (open) {
    const hint = doc.createElement("p");
    hint.className = "zest-info-notes-hint";
    hint.textContent = getString("notes-hint");
    wrap.append(hint);
  }
  const rows = open ? 2 : 1;
  wrap.append(
    lineEditor(context, {
      name: "remark",
      label: "notes-finding",
      placeholder: "notes-finding-hint",
      value: saved.finding,
      rows,
      save: (text) => setRemark(item, text),
    }),
  );
  // folded, a line without text takes no room, unless it is just being emptied
  if (
    open ||
    saved.value ||
    state?.drafts?.get("value") ||
    state?.failed?.has("value") ||
    state?.editorFocus?.name === "value"
  )
    wrap.append(
      lineEditor(context, {
        name: "value",
        label: "notes-value",
        placeholder: "notes-value-hint",
        value: saved.value,
        rows,
        save: (text) => setValue(item, text),
      }),
    );
  if (open) finishForm(context, wrap, saved);
  else if (saved.use) {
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

/** What only the unfolded notes have: the uses, the AI and the way out. */
function finishForm(
  context: PaneContext,
  wrap: HTMLElement,
  saved: ReadingNotes,
) {
  const { doc, item, state } = context;
  const feedback = doc.createElement("span");
  feedback.className = "zest-info-feedback zest-info-line-feedback";
  feedback.setAttribute("role", "status");
  if (state?.failed?.has("use"))
    feedback.textContent = getString("notes-use-not-saved");
  const uses = row(doc, getString("notes-use"));
  const box = doc.createElement("div");
  box.className = "zest-info-notes-uses";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", getString("notes-use"));
  const chips = USES.map((use) => {
    const chip = badgeButton(doc, getString(USE_LABELS[use]), USE_HUES[use]);
    chip.addEventListener(
      "click",
      guard("notes use", async () => {
        const next = useOf(item) === use ? undefined : use;
        press(next);
        state?.failed?.delete("use");
        try {
          await setUse(item, next);
        } catch (e) {
          ztoolkit.log("[info] use save failed", e);
          if (state?.itemID !== item.id) return;
          (state.failed ??= new Set()).add("use");
          refreshInfoSections(item.id);
        }
      }),
    );
    box.appendChild(chip);
    return [use, chip] as const;
  });
  const press = (chosen: PaperUse | undefined) => {
    for (const [use, chip] of chips)
      chip.setAttribute("aria-pressed", String(chosen === use));
  };
  press(saved.use);
  uses.append(box, feedback);
  wrap.appendChild(uses);

  const typed = (name: "remark" | "value") =>
    state?.editors?.get(name)?.input.value ?? "";
  const omissions = buildOmissions(
    context,
    () => ({ finding: typed("remark"), value: typed("value") }),
    (point) => {
      const editor = state?.editors?.get("remark");
      if (!editor) return;
      const { input, write } = editor;
      input.value = [input.value.trim(), point].filter(Boolean).join(" ");
      write();
      input.focus();
    },
  );
  if (omissions) wrap.appendChild(omissions);

  const actions = doc.createElement("div");
  actions.className = "zest-info-notes-actions";
  const done = doc.createElement("button");
  done.type = "button";
  done.className = "zest-btn zest-btn-fill";
  // nothing written yet: the reader has only just closed the paper
  const name = () => {
    const kept = typed("remark").trim() || typed("value").trim() || useOf(item);
    done.textContent = getString(kept ? "notes-done" : "notes-later");
  };
  name();
  wrap.addEventListener("input", name);
  done.addEventListener(
    "click",
    guard("reading notes", async (event: MouseEvent) => {
      // what can't be saved stays open, with the reason beside it
      if (!(await leaveEditors(state))) return;
      choices.set(item.id, "closed");
      // pressed on the keyboard: the button is gone, its place is taken here
      if (state && !event.detail) state.focusNext = "remark";
      refreshInfoSections(item.id);
    }),
  );
  actions.append(done);
  wrap.append(actions);
}

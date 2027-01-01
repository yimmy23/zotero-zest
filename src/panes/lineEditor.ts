import type { FluentMessageId } from "../../typings/i10n";
import { guard } from "../utils/guard";
import { itemIsEditable } from "../utils/items";
import { getString } from "../utils/locale";
import {
  row,
  refreshInfoSections,
  sections,
  sectionVisible,
  type PaneContext,
  type SectionState,
} from "./paneState";

export interface LineField {
  /** names the draft; unique within the section */
  name: "question" | "remark" | "value";
  label: FluentMessageId;
  placeholder: FluentMessageId;
  value: string;
  /** lines it has room for before anything is written */
  rows?: number;
  save(value: string): Promise<unknown>;
}

/**
 * A wrapping editor for one owned Extra line. It saves when it is left, as
 * Zotero's own fields do. When that fails it keeps the text, says so and
 * offers to try again.
 */
export function lineEditor(
  { doc, body, item, state, editable }: PaneContext,
  { name, label, placeholder, value, rows = 1, save }: LineField,
): HTMLElement {
  const line = row(doc, getString(label));
  const input = doc.createElement("textarea");
  input.className = `zest-info-input zest-info-${name}`;
  input.rows = rows;
  input.value = state?.drafts?.get(name) ?? value;
  input.placeholder = getString(placeholder);
  input.setAttribute("aria-label", getString(label));
  input.disabled = !editable;
  const wrap = doc.createElement("div");
  wrap.className = "zest-info-grow";
  wrap.appendChild(input);
  // CSS lays a hidden copy of the text underneath: that is how tall it is
  const grow = () => wrap.setAttribute("data-value", input.value);
  grow();
  const feedback = doc.createElement("div");
  feedback.className = `zest-info-feedback zest-info-line-feedback zest-info-${name}-feedback`;
  feedback.setAttribute("role", "status");
  const say = (failed: boolean) => {
    if (failed) (state!.failed ??= new Set()).add(name);
    else state?.failed?.delete(name);
    feedback.textContent = "";
    if (!failed) return;
    const again = doc.createElement("button");
    again.type = "button";
    again.className = "zest-link";
    again.textContent = getString("notice-retry");
    again.addEventListener("click", guard(`info ${name} again`, leave));
    feedback.append(
      getString("line-not-saved", { args: { field: getString(label) } }),
      " ",
      again,
    );
  };
  const current = () =>
    !!state && sections.get(body) === state && state.itemID === item.id;

  /** false: what was typed is still not saved */
  async function leave(): Promise<boolean> {
    const typed = current() ? state!.drafts?.get(name) : undefined;
    if (typed === undefined || !itemIsEditable(item)) return true;
    // The editor wraps visually, but the value remains one owned Extra line.
    const draft = typed.replace(/\r\n?|\n/g, " ");
    state!.drafts!.set(name, draft);
    if (input.value !== draft) input.value = draft;
    grow();
    const unchanged = () => current() && state!.drafts?.get(name) === draft;
    // Saving repaints the pane: an earlier failure must not be drawn again.
    say(false);
    try {
      await save(draft);
      if (unchanged()) state!.drafts!.delete(name);
      return true;
    } catch (e) {
      ztoolkit.log(`[info] ${name} save failed`, e);
      if (unchanged()) {
        say(true);
        if (sectionVisible(body, state!, item)) refreshInfoSections(item.id);
      }
      return false;
    }
  }

  function write() {
    grow();
    if (!current()) return;
    (state!.drafts ??= new Map()).set(name, input.value);
    say(false);
  }

  say(!!state?.failed?.has(name));
  if (state) (state.editors ??= new Map()).set(name, { input, write, leave });
  input.addEventListener("input", write);
  input.addEventListener(
    "blur",
    guard(`info ${name}`, () => leave()),
  );
  line.append(wrap, feedback);
  return line;
}

/** Save what is typed and not saved yet. False when some of it could not be. */
export async function leaveEditors(state: SectionState | undefined) {
  const saved = await Promise.all(
    [...(state?.editors?.values() ?? [])].map(({ leave }) => leave()),
  );
  return !saved.includes(false);
}

/** Put focus back after the renderer has attached the new editors. */
export function restoreEditor(state: PaneContext["state"]) {
  const next = state?.focusNext && state.editors?.get(state.focusNext)?.input;
  if (next) {
    state.focusNext = undefined;
    next.focus();
    next.setSelectionRange?.(next.value.length, next.value.length);
    return;
  }
  const focus = state?.editorFocus;
  if (!focus) return;
  const input = state!.editors?.get(focus.name)?.input;
  input?.focus?.({ preventScroll: true });
  input?.setSelectionRange?.(
    focus.start,
    focus.end,
    focus.direction ?? undefined,
  );
}

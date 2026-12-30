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
} from "./paneState";

export interface LineField {
  /** names the draft; unique within the section */
  name: "remark" | "question";
  label: FluentMessageId;
  placeholder: FluentMessageId;
  failed: FluentMessageId;
  value: string;
  save(value: string): Promise<void>;
}

/**
 * A wrapping editor for one owned Extra line. It saves when the field loses
 * focus and keeps the draft, with a message, when saving fails.
 */
export function lineEditor(
  { doc, body, item, state, editable }: PaneContext,
  { name, label, placeholder, failed, value, save }: LineField,
): HTMLElement {
  const line = row(doc, getString(label));
  const input = doc.createElement("textarea");
  input.className = `zest-info-input zest-info-${name}`;
  input.rows = 1;
  input.value = state?.drafts?.get(name) ?? value;
  input.placeholder = getString(placeholder);
  input.setAttribute("aria-label", getString(label));
  input.disabled = !editable;
  const feedback = doc.createElement("span");
  feedback.className = `zest-info-feedback zest-info-line-feedback zest-info-${name}-feedback`;
  feedback.setAttribute("role", "status");
  feedback.textContent = state?.draftMessages?.get(name) || "";
  trackEditor(state, name, input);
  const current = () =>
    !!state && sections.get(body) === state && state.itemID === item.id;
  const say = (message: string) => {
    (state!.draftMessages ??= new Map()).set(name, message);
    feedback.textContent = message;
  };
  input.addEventListener("input", () => {
    grow(input);
    if (!current()) return;
    (state!.drafts ??= new Map()).set(name, input.value);
    say("");
  });
  input.addEventListener(
    "change",
    guard(`info ${name}`, async () => {
      if (!editable || !itemIsEditable(item) || !current()) return;
      // The editor wraps visually, but the value remains one owned Extra line.
      input.value = input.value.replace(/\r\n?|\n/g, " ");
      grow(input);
      const draft = input.value;
      (state!.drafts ??= new Map()).set(name, draft);
      const unchanged = () => current() && state!.drafts?.get(name) === draft;
      // Saving repaints the pane: an earlier failure must not be drawn again.
      say("");
      try {
        await save(draft);
        if (unchanged()) state!.drafts!.delete(name);
      } catch (e) {
        ztoolkit.log(`[info] ${name} save failed`, e);
        if (unchanged()) {
          say(getString(failed));
          if (sectionVisible(body, state!, item)) refreshInfoSections(item.id);
        }
      }
    }),
  );
  line.append(growing(doc, input), feedback);
  return line;
}

/** A field as tall as its text: CSS lays a hidden copy of it underneath. */
export function growing(
  doc: Document,
  input: HTMLTextAreaElement,
): HTMLElement {
  const wrap = doc.createElement("div");
  wrap.className = "zest-info-grow";
  wrap.appendChild(input);
  grow(input);
  return wrap;
}

/** To be called whenever the text changes. */
export function grow(input: HTMLTextAreaElement) {
  input.parentElement?.setAttribute("data-value", input.value);
}

/** Let the next repaint put focus and caret back into this editor. */
export function trackEditor(
  state: PaneContext["state"],
  name: string,
  input: HTMLTextAreaElement,
) {
  if (!state) return;
  (state.editors ??= new Map()).set(name, input);
}

/** Put focus back after the renderer has attached the new editors. */
export function restoreEditor(state: PaneContext["state"]) {
  const next = state?.focusNext && state.editors?.get(state.focusNext);
  if (next) {
    state.focusNext = undefined;
    next.focus();
    next.setSelectionRange?.(next.value.length, next.value.length);
    return;
  }
  const focus = state?.editorFocus;
  if (!focus) return;
  const input = state!.editors?.get(focus.name);
  input?.focus?.({ preventScroll: true });
  input?.setSelectionRange?.(
    focus.start,
    focus.end,
    focus.direction ?? undefined,
  );
}

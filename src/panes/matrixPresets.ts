import type { FluentMessageId } from "../../typings/i10n";
import type { Filters } from "../annots/matrixModel";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";

type Preset = Pick<Filters, "tag" | "type" | "color" | "commentsOnly" | "sort">;

// A source switch can rebuild the controls in the same document. Sidebar
// matrices each have a dedicated iframe, separate from their pop-out window.
const sessions = new WeakMap<Document, Map<string, Preset>>();

/** Filter presets belong to this matrix; they never enter Zotero preferences. */
export function mountMatrixPresets(
  host: HTMLElement,
  read: () => Filters,
  apply: (filters: Preset) => void,
): void {
  if (!host.ownerDocument) return;
  const doc = host.ownerDocument;
  const presets = sessions.get(doc) ?? new Map<string, Preset>();
  sessions.set(doc, presets);
  const cls = "zest-matrix-preset-";

  function button(action: string, label: FluentMessageId, run: () => void) {
    const el = doc.createElement("button");
    el.className = "zest-flat-btn " + cls + action;
    el.type = "button";
    el.textContent = getString(label);
    el.addEventListener(
      "click",
      guard("matrix preset " + action, () => {
        if (el.isConnected && !doc.defaultView?.closed) run();
      }),
    );
    host.append(el);
    return el;
  }

  function note(text: string) {
    const el = doc.createElement("span");
    el.className = cls + "note";
    el.textContent = text;
    host.append(el);
    return el;
  }

  function show(selected = "", focus = "") {
    host.textContent = "";
    const list = doc.createElement("select");
    if (presets.size) {
      list.className = "zest-flat-select " + cls + "list";
      list.setAttribute("aria-label", getString("matrix-preset-list"));
      for (const name of presets.keys()) {
        const option = doc.createElement("option");
        option.value = option.textContent = name;
        list.append(option);
      }
      if (presets.has(selected)) list.value = selected;
      host.append(list);
      button("apply", "matrix-preset-apply", () => {
        const preset = presets.get(list.value);
        if (preset) apply({ ...preset });
      });
    }
    button("save", "matrix-preset-save", () => edit(list.value));
    if (presets.size) {
      button("rename", "matrix-preset-rename", () => edit(list.value, true));
      button("delete", "matrix-preset-delete", () => confirmDelete(list.value));
    }
    note(getString("matrix-preset-session"));
    if (focus) host.querySelector<HTMLElement>("." + cls + focus)?.focus();
  }

  function confirmDelete(name: string) {
    host.textContent = "";
    const question = note(
      getString("matrix-preset-question", { args: { name } }),
    );
    question.id = "matrix-preset-question";
    const remove = button("confirm", "matrix-preset-remove", () => {
      presets.delete(name);
      show("", presets.size ? "list" : "save");
    });
    const cancel = button("cancel", "matrix-preset-cancel", () =>
      show(name, "delete"),
    );
    for (const el of [remove, cancel]) {
      el.setAttribute("aria-describedby", question.id);
      el.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancel.click();
        }
      });
    }
    cancel.focus();
  }

  function edit(selected: string, rename = false) {
    host.textContent = "";
    const input = doc.createElement("input");
    input.type = "text";
    input.className = "zest-flat-input " + cls + "name";
    input.placeholder = getString("matrix-preset-name");
    input.setAttribute("aria-label", input.placeholder);
    if (rename) input.value = selected;
    host.append(input);
    const submit = () => {
      const name = input.value.trim();
      if (!name || (presets.has(name) && !(rename && selected === name))) {
        hint.setAttribute("role", "alert");
        hint.textContent = getString(
          name ? "matrix-preset-duplicate" : "matrix-preset-required",
        );
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      if (rename) {
        const preset = presets.get(selected);
        if (preset && selected !== name) {
          presets.delete(selected);
          presets.set(name, preset);
        }
      } else {
        // Never copy a search query, item identity or future fields.
        const { tag, type, color, commentsOnly, sort } = read();
        presets.set(name, { tag, type, color, commentsOnly, sort });
      }
      show(name, "list");
    };
    const cancel = () => show(selected, rename ? "rename" : "save");
    button("confirm", "matrix-preset-confirm", submit);
    button("cancel", "matrix-preset-cancel", cancel);
    const hintText = getString(
      rename ? "matrix-preset-session" : "matrix-preset-fields",
    );
    const hint = note(hintText);
    hint.id = "matrix-preset-hint";
    input.setAttribute("aria-describedby", hint.id);
    input.addEventListener("input", () => {
      if (input.getAttribute("aria-invalid") === "true") {
        input.setAttribute("aria-invalid", "false");
        hint.setAttribute("role", "note");
        hint.textContent = hintText;
      }
    });
    input.addEventListener(
      "keydown",
      guard("matrix preset editor", (event: KeyboardEvent) => {
        if (
          !input.isConnected ||
          event.isComposing ||
          (event.key !== "Enter" && event.key !== "Escape")
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Enter") submit();
        else cancel();
      }),
    );
    input.focus();
    if (rename) input.select();
  }

  show();
}

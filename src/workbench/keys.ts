import { guard } from "../utils/guard";

/** Fields in which letters are letters. A checkbox isn't one of them. */
const TYPING =
  'textarea, select, [contenteditable="true"], input:not([type="checkbox"])';

export interface PageKeys {
  /** by `KeyboardEvent.key`, letters in lower case */
  [key: string]: (() => unknown) | undefined;
}

/**
 * The single keys of a page. Every one of them also has a button, whose
 * tooltip names the key. Escape leaves a field first; what it does outside one
 * is the page's to say.
 */
export function pageKeys(doc: Document, keys: PageKeys) {
  const press = guard("workbench key", (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.repeat) return;
    if (event.altKey) return;
    const field = (event.target as Element | null)?.closest?.(TYPING) as
      HTMLElement | null | undefined;
    if (event.metaKey || event.ctrlKey) {
      // what finds things everywhere else finds them here, and so on
      const letter = event.key.toLowerCase();
      const run =
        letter === "z"
          ? keys[event.shiftKey ? "Redo" : "Undo"]
          : letter === "f" && !event.shiftKey
            ? keys["/"]
            : undefined;
      if (!run) return;
      // a field takes back its own letters, if it ever had any
      if (letter === "z" && field && field.dataset.untouched === undefined)
        return;
      event.preventDefault();
      run();
      return;
    }
    if (field) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      field.blur();
      return;
    }
    const run =
      keys[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!run) return;
    event.preventDefault();
    run();
  });
  doc.addEventListener("keydown", press as EventListener);
  return press;
}

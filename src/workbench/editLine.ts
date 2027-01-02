import { guard } from "../utils/guard";

/** What is kept stays on one line, whatever was pasted. */
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ");

export interface LineEdit {
  value: string;
  label: string;
  hint?: string;
  /** every change as it is typed, but nothing that is still being composed */
  typed(text: string): void;
  /** Escape: the words are to be what they were. false when it isn't for us */
  cancel(): unknown;
  /** `here`: by a key, so the keyboard stays at this place */
  done(here: boolean, text: string): void;
}

/**
 * Writing at the very place where the words will stand. Enter and leaving end
 * it, going to another window doesn't.
 */
export function editLine(doc: Document, options: LineEdit) {
  const { value, label, hint = "", typed, cancel, done } = options;
  const node = doc.createElement("div");
  node.className = "zest-info-grow zest-edit";
  const input = doc.createElement("textarea");
  input.className = "zest-info-input";
  input.rows = 1;
  input.value = value;
  input.placeholder = hint;
  input.setAttribute("aria-label", label);
  node.append(input);
  // CSS lays a hidden copy of the text underneath: that is how tall it is
  const grow = () => node.setAttribute("data-value", input.value || hint);
  grow();
  let over = false;
  let last = value;
  const report = (text = oneLine(input.value)) => {
    grow();
    if (text === last) return;
    last = text;
    typed(text);
  };
  const finish = (here: boolean) => {
    if (over) return;
    over = true;
    const text = oneLine(input.value).trim();
    // the blanks around it were only kept as long as more could follow
    if (last !== value) report(text);
    done(here, text);
  };
  const on = guard("line typed", (event: Event) => {
    if ((event as InputEvent).isComposing) grow();
    else report();
  });
  input.addEventListener("input", on);
  input.addEventListener("compositionend", on);
  input.addEventListener(
    "paste",
    guard("line pasted", (event: Event) => {
      const text = (event as ClipboardEvent).clipboardData?.getData(
        "text/plain",
      );
      if (!text || !/[\r\n]/.test(text)) return;
      event.preventDefault();
      // unlike a new value, this can be undone in the field
      doc.execCommand("insertText", false, oneLine(text.trim()));
    }),
  );
  input.addEventListener(
    "keydown",
    guard("line key", (event: Event) => {
      const { key, isComposing } = event as KeyboardEvent;
      if (isComposing || (key !== "Enter" && key !== "Escape")) return;
      if (key === "Escape") {
        if (cancel() === false) return;
        last = input.value = value;
      }
      event.preventDefault();
      event.stopPropagation();
      finish(true);
    }),
  );
  input.addEventListener(
    "blur",
    guard("line left", () => {
      const top = (doc.defaultView!.top ?? doc.defaultView!).document;
      // the field keeps its place in a window that is no longer in front
      if (doc.activeElement !== input || top.hasFocus()) finish(false);
    }),
  );
  return {
    node,
    input,
    focus() {
      input.focus();
      input.setSelectionRange?.(input.value.length, input.value.length);
    },
  };
}

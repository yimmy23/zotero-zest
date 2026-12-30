import { icon, type IconName } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";

export interface ActionOptions {
  name: string;
  icon?: IconName;
  /** the words are only a tooltip */
  quiet?: boolean;
  primary?: boolean;
  /** survives a repaint: focus returns to the same button */
  focus?: string;
  run(): Promise<boolean | void> | boolean | void;
  /** `run` threw or answered false */
  failed(): void;
  alive(): boolean;
  /** the button may be used again; pages decide by their selection */
  settled?(): void;
}

/** Small element helpers shared by the workbench pages. */
export function pageElements(doc: Document) {
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = "",
    text = "",
  ) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  /** A button that is disabled while its action runs. */
  const action = (text: string, options: ActionOptions) => {
    const node = el(
      "button",
      `zest-flat-btn${options.primary ? " zest-primary-btn" : ""}`,
    );
    node.type = "button";
    if (options.icon) node.append(icon(doc, options.icon, 15));
    if (options.quiet) {
      node.title = text;
      node.setAttribute("aria-label", text);
    } else node.append(el("span", "", text));
    if (options.focus) node.dataset.focus = options.focus;
    node.addEventListener(
      "click",
      guard(`workbench ${options.name}`, async () => {
        if (!options.alive() || node.disabled) return;
        node.disabled = true;
        let ok = false;
        try {
          ok = (await options.run()) !== false;
        } catch (e) {
          ztoolkit.log(`[workbench] ${options.name} failed`, e);
        }
        if (!options.alive()) return;
        node.disabled = false;
        options.settled?.();
        if (!ok) options.failed();
      }),
    );
    return node;
  };
  /** Name, actions, a gap, then what narrows the list. */
  const toolbar = (title: string) => {
    const bar = el("header", "zest-page-bar");
    const start = el("div", "zest-page-tools");
    const end = el("div", "zest-page-tools zest-page-tools-end");
    bar.append(el("h1", "", title), start, end);
    return { bar, start, end };
  };
  const search = (changed: (query: string) => void) => {
    const input = el("input", "zest-flat-input zest-page-search");
    input.type = "search";
    input.placeholder = getString("workbench-search");
    input.setAttribute("aria-label", input.placeholder);
    const submit = guard("workbench search", (event: Event) => {
      if (!(event as InputEvent).isComposing)
        changed(input.value.trim().toLowerCase());
    });
    input.addEventListener("input", submit);
    input.addEventListener("compositionend", submit);
    return input;
  };
  const separator = () => el("span", "zest-page-separator");
  return { el, action, toolbar, search, separator };
}

/** Run a repaint and put focus back on the control that had it. */
export function keepFocus(doc: Document, paint: () => void) {
  const focus = doc.activeElement?.getAttribute("data-focus");
  paint();
  if (focus) doc.querySelector<HTMLElement>(`[data-focus="${focus}"]`)?.focus();
}

import { guard } from "../utils/guard";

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
  const action = (
    text: string,
    options: {
      name: string;
      primary?: boolean;
      /** survives a repaint: focus returns to the same button */
      focus?: string;
      run(): Promise<boolean | void> | boolean | void;
      /** `run` threw or answered false */
      failed(): void;
      alive(): boolean;
    },
  ) => {
    const node = el(
      "button",
      `zest-flat-btn${options.primary ? " zest-primary-btn" : ""}`,
      text,
    );
    node.type = "button";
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
        if (!ok) options.failed();
      }),
    );
    return node;
  };
  const header = (title: string, subtitle: string) => {
    const node = el("header", "zest-page-header");
    const heading = el("div");
    heading.append(
      el("h1", "", title),
      el("p", "zest-page-subtitle", subtitle),
    );
    node.append(heading);
    return node;
  };
  return { el, action, header };
}

/** Run a repaint and put focus back on the control that had it. */
export function keepFocus(doc: Document, paint: () => void) {
  const focus = doc.activeElement?.getAttribute("data-focus");
  paint();
  if (focus) doc.querySelector<HTMLElement>(`[data-focus="${focus}"]`)?.focus();
}

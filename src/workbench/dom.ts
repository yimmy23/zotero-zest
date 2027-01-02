import { icon, iconButton, type IconName } from "../ui/icons";
import { NoticeStack } from "../ui/notices";
import { openPopup, type MenuLines } from "../ui/popup";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import type { PageID } from "./page";
import { pageCSS } from "./styles";

export interface ActionOptions {
  name: string;
  icon?: IconName;
  /** the words are only a tooltip */
  quiet?: boolean;
  primary?: boolean;
  /** the key that does the same; written in the tooltip */
  key?: string;
  /** survives a repaint: focus returns to the same button */
  focus?: string;
  run(): unknown;
  /** `run` threw or answered false */
  failed?(): void;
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
  /** A button that can't be pressed again while what it started goes on. */
  const action = (text: string, options: ActionOptions) => {
    const { name, quiet, primary, key, focus, run, failed } = options;
    const node = el("button", `zest-btn${primary ? " zest-btn-primary" : ""}`);
    node.type = "button";
    if (options.icon) node.append(icon(doc, options.icon, 15));
    if (quiet) node.setAttribute("aria-label", text);
    else node.append(el("span", "", text));
    // also for words that give way to their icon in a narrow bar
    if (options.icon) node.title = key ? `${text} (${key})` : text;
    if (focus) node.dataset.focus = focus;
    let busy = false;
    node.addEventListener(
      "click",
      guard(`workbench ${name}`, async () => {
        if (busy) return;
        busy = true;
        let ok = false;
        try {
          ok = (await run()) !== false;
        } catch (e) {
          ztoolkit.log(`[workbench] ${name} failed`, e);
        }
        busy = false;
        if (!ok && node.isConnected) failed?.();
      }),
    );
    return node;
  };
  const separator = () => el("span", "zest-page-separator");
  /** The search field at the end of a bar; "/" goes there. */
  const search = (
    changed: (query: string) => void,
    { hint = getString("workbench-search"), tip = "" } = {},
  ) => {
    const node = el("div", "zest-page-search");
    const input = el("input", "zest-field");
    input.type = "text";
    input.placeholder = hint;
    input.title = [`${hint} (/)`, tip].filter(Boolean).join("\n");
    input.setAttribute("aria-label", hint);
    input.dataset.focus = "search";
    const cross = iconButton(
      doc,
      "close",
      getString("workbench-search-clear"),
      "zest-btn",
      12,
    );
    cross.tabIndex = -1;
    cross.hidden = true;
    let last = "";
    const report = () => {
      cross.hidden = !input.value;
      const query = input.value.trim().toLowerCase();
      if (query === last) return;
      last = query;
      changed(query);
    };
    const typed = guard("workbench search", (event: Event) => {
      if (!(event as InputEvent).isComposing) report();
    });
    input.addEventListener("input", typed);
    input.addEventListener("compositionend", typed);
    /** false when there was nothing to clear */
    const clear = () => {
      if (!input.value) return false;
      input.value = "";
      report();
      return true;
    };
    input.addEventListener("keydown", (event) => {
      // the first Escape clears, the next one leaves
      if ((event as KeyboardEvent).key === "Escape" && clear())
        event.preventDefault();
    });
    cross.addEventListener(
      "click",
      guard("workbench search clear", () => {
        clear();
        input.focus();
      }),
    );
    node.append(icon(doc, "search", 14), input, cross);
    return {
      node,
      clear,
      focus() {
        input.focus();
        input.select?.();
      },
    };
  };
  /** The funnel beside the search field: pressed while it narrows the list. */
  const filter = (lines: () => MenuLines, on: () => boolean) => {
    const node = iconButton(
      doc,
      "filter",
      getString("workbench-filter"),
      "zest-btn",
      15,
    );
    node.setAttribute("aria-haspopup", "menu");
    const update = () => node.setAttribute("aria-pressed", String(on()));
    node.addEventListener(
      "click",
      guard("workbench filter", () => {
        openPopup(doc.defaultView!, lines(), { anchor: node });
      }),
    );
    update();
    return { node, update };
  };
  /** One of a few, all of them in sight. */
  const choice = <T extends string>(
    label: string,
    options: Array<{ value: T; text: string }>,
    current: () => T,
    choose: (value: T) => void,
  ) => {
    const node = el("div", "zest-seg");
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", label);
    const buttons = options.map(({ value, text }) => {
      const button = el("button", "", text);
      button.type = "button";
      button.dataset.value = value;
      button.addEventListener(
        "click",
        guard("workbench choice", () => {
          if (value === current()) return;
          choose(value);
          update();
        }),
      );
      return button;
    });
    const update = () => {
      for (const button of buttons)
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.value === current()),
        );
    };
    node.append(...buttons);
    update();
    return { node, update };
  };
  return { el, action, separator, search, filter, choice };
}

/** A text with the part that matters in bold: "今天 <b>38 分</b>". */
export function stressed(node: HTMLElement, text: string, part: string) {
  const at = part ? text.indexOf(part) : -1;
  if (at < 0) {
    node.textContent = text;
    return node;
  }
  const bold = node.ownerDocument!.createElement("b");
  bold.textContent = part;
  node.append(text.slice(0, at), bold, text.slice(at + part.length));
  return node;
}

/**
 * What gives way when a bar is too narrow, one after the other: the words
 * beside icons, the notes, the name of the scope; then it takes a second line.
 * How much room there is depends on the language, so it is measured.
 */
const TIGHT = [1, 2, 3, 4].map((step) => `zest-tight-${step}`);
/** px: with less than this, a name that is cut says nothing any more */
const ENOUGH = 80;

function fitBar(
  win: Window,
  bar: HTMLElement,
  name: HTMLElement,
  tools: HTMLElement[],
) {
  const { ResizeObserver } = win as any;
  if (!ResizeObserver) return () => undefined;
  const cut = (node: HTMLElement) => node.scrollWidth > node.clientWidth;
  const fit = guard("workbench bar", () => {
    bar.classList.remove(...TIGHT);
    for (const step of TIGHT) {
      if (!cut(bar) && !(cut(name) && name.clientWidth < ENOUGH)) return;
      bar.classList.add(step);
    }
  });
  // not at once: what is watched must not change while that is told
  let frame = 0;
  const watcher = new ResizeObserver(() => {
    win.cancelAnimationFrame(frame);
    frame = win.requestAnimationFrame(fit);
  });
  for (const part of [bar, name, ...tools]) watcher.observe(part);
  return () => {
    win.cancelAnimationFrame(frame);
    watcher.disconnect();
  };
}

/**
 * What every page consists of: a bar with the page's name and its actions, one
 * line per message, then the page's own contents.
 */
export function pageFrame(win: Window, id: PageID, title: string) {
  const doc = win.document;
  const { el } = pageElements(doc);
  const style = el("style");
  style.textContent = pageCSS();
  const root = el("main", `zest-page zest-page-${id}`);
  const bar = el("header", "zest-page-bar");
  /** which papers this is about: "免疫治疗 · 9 篇" */
  const note = el("span", "zest-page-scope");
  const start = el("div", "zest-page-tools");
  const end = el("div", "zest-page-tools zest-page-tools-end");
  bar.append(el("h1", "", title), note, start, end);
  const unwatch = fitBar(win, bar, note, [start, end]);
  const main = el("div", "zest-page-main");
  const messages = el("div");
  const notices = new NoticeStack(messages, () =>
    main
      .querySelector<HTMLElement>(
        ':is(.zest-table-row, .zest-evidence:not([hidden]) *, .zest-questions:not([hidden]) *)[tabindex="0"]',
      )
      ?.focus(),
  );
  /** instead of a list: what there is to say, and what can be done about it */
  const state = el("div", "zest-page-empty");
  state.setAttribute("role", "status");
  state.hidden = true;
  main.append(messages, state);
  root.append(bar, main);
  doc.body!.append(style, root);
  return {
    root,
    bar,
    note,
    start,
    end,
    main,
    /** numbers that stay in sight above the list, whatever it says */
    above: (node: HTMLElement) => state.before(node),
    notices,
    /** Said nothing, the list is back. */
    say(title = "", text = "", button?: HTMLElement) {
      state.textContent = "";
      state.hidden = !title && !text;
      if (title) state.append(el("b", "", title));
      if (text) state.append(el("span", "", text));
      if (!button) return;
      if (!button.classList.contains("zest-btn-primary"))
        button.classList.add("zest-btn-fill");
      state.append(button);
    },
    dispose() {
      unwatch();
      notices.dispose();
      root.remove();
      style.remove();
    },
  };
}

/** Run a repaint and put focus back on the control that had it. */
export function keepFocus(doc: Document, paint: () => void) {
  const focus = doc.activeElement?.getAttribute("data-focus");
  paint();
  if (focus) doc.querySelector<HTMLElement>(`[data-focus="${focus}"]`)?.focus();
}

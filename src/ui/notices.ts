import { config } from "../../package.json";
import { guard } from "../utils/guard";
import { clearTimeout, setTimeout } from "../utils/timers";
import {
  hostElement,
  itemsViewOf,
  siblingID,
  windowOf,
  type LibraryHost,
} from "../host/library";
import { icon, type IconName } from "./icons";

/**
 * One line for everything Zest has to say: which papers are hidden, how far a
 * long task is, what it did and how to take it back, what went wrong and what
 * to try. It stands above the list it is about, never in a box of its own.
 */

export interface Notice {
  kind: "filter" | "busy" | "done" | "info" | "error";
  text: string;
  /** a name inside the text to set in bold */
  strong?: string;
  /** 0 to 1: how much of a task is done */
  progress?: number;
  action?: { label: string; icon?: IconName; run: () => void };
  /** goes away by itself after this many ms */
  timeout?: number;
}

const ICONS: Record<Notice["kind"], IconName> = {
  filter: "filter",
  busy: "refresh",
  done: "check",
  info: "info",
  error: "warn",
};

function draw(doc: Document, notice: Notice): HTMLElement {
  const el = (className: string) => {
    const node = doc.createElement("span");
    node.className = className;
    return node;
  };
  const line = doc.createElement("div");
  line.className = `zest-notice zest-notice-${notice.kind}`;
  line.appendChild(icon(doc, ICONS[notice.kind]));

  const text = el("zest-notice-text");
  text.setAttribute("role", notice.kind === "error" ? "alert" : "status");
  text.title = notice.text;
  const at = notice.strong ? notice.text.indexOf(notice.strong) : -1;
  if (at < 0) text.textContent = notice.text;
  else {
    const strong = doc.createElement("strong");
    strong.textContent = notice.strong!;
    text.append(
      notice.text.slice(0, at),
      strong,
      notice.text.slice(at + notice.strong!.length),
    );
  }
  line.appendChild(text);

  if (notice.progress !== undefined) {
    const track = el("zest-notice-track");
    track.setAttribute("role", "progressbar");
    const percent = Math.round(Math.min(1, Math.max(0, notice.progress)) * 100);
    track.setAttribute("aria-valuenow", String(percent));
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    const done = el("zest-notice-done");
    done.style.width = `${percent}%`;
    track.appendChild(done);
    line.appendChild(track);
  }

  if (notice.action) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-notice-action";
    if (notice.action.icon) button.appendChild(icon(doc, notice.action.icon));
    const label = doc.createElement("span");
    label.textContent = notice.action.label;
    button.appendChild(label);
    line.appendChild(button);
  }
  return line;
}

/** A stack of notices inside one element. Each has a name and is replaced by it. */
export class NoticeStack {
  private readonly lines = new Map<string, { node: HTMLElement; timer?: number }>();

  constructor(
    private readonly node: HTMLElement,
    /** where the keyboard goes when a button that had it disappears */
    private readonly refocus: () => void = () => undefined,
  ) {
    node.className = "zest-notices";
    node.hidden = true;
  }

  show(name: string, notice: Notice) {
    const doc = this.node.ownerDocument;
    const line = draw(doc, notice);
    const button = line.querySelector<HTMLButtonElement>(".zest-notice-action");
    button?.addEventListener(
      "click",
      guard("notice action", () => {
        const focused = doc.activeElement === button;
        notice.action!.run();
        // the line may be gone now; don't leave a keyboard user on the window
        if (focused && !line.isConnected) this.refocus();
      }),
    );
    const before = this.lines.get(name);
    clearTimeout(before?.timer);
    const hadFocus = !!before?.node.contains(doc.activeElement);
    if (before) before.node.replaceWith(line);
    else this.node.appendChild(line);
    if (hadFocus) button?.focus();
    this.lines.set(name, {
      node: line,
      timer: notice.timeout
        ? setTimeout(() => this.hide(name), notice.timeout)
        : undefined,
    });
    this.node.hidden = false;
  }

  hide(name: string) {
    const line = this.lines.get(name);
    if (!line) return;
    clearTimeout(line.timer);
    this.lines.delete(name);
    line.node.remove();
    this.node.hidden = !this.lines.size;
  }

  /** forget everything, timers included */
  dispose() {
    for (const { timer } of this.lines.values()) clearTimeout(timer);
    this.lines.clear();
    this.node.remove();
  }
}

/* ------------------------------------------------------------------ */
/* above the item list of one library view                             */

const STACK_ID = `${config.addonRef}-notices`;
const stacks = new Map<LibraryHost, NoticeStack>();

function stackOf(host: LibraryHost): NoticeStack | undefined {
  const known = stacks.get(host);
  if (known) return known;
  const list = hostElement(host, "zotero-items-pane");
  const doc = windowOf(host).document;
  if (!doc || !list?.parentElement) return undefined;
  const id = siblingID(STACK_ID, list, "zotero-items-pane");
  // a leftover of an outgoing copy during an in-place upgrade
  doc.getElementById(id)?.remove();
  const node = doc.createElement("div");
  node.id = id;
  list.parentElement.insertBefore(node, list);
  const stack = new NoticeStack(node, () => itemsViewOf(host)?.focus?.());
  stacks.set(host, stack);
  return stack;
}

/** false when this view has no item list to put it over */
export function showNotice(
  host: LibraryHost,
  name: string,
  notice: Notice,
): boolean {
  const stack = stackOf(host);
  stack?.show(name, notice);
  return !!stack;
}

export function hideNotice(host: LibraryHost, name: string) {
  stacks.get(host)?.hide(name);
}

/** the view, its window or the plugin is going away */
export function removeNotices(host: LibraryHost) {
  try {
    stacks.get(host)?.dispose();
  } catch {
    // window closing
  }
  stacks.delete(host);
}

export function removeAllNotices() {
  for (const host of [...stacks.keys()]) removeNotices(host);
}

export const NOTICE_CSS = `
    .zest-notices { display: flex; flex-direction: column; flex: 0 0 auto; gap: 4px; min-width: 0; padding: 4px 6px; }
    .zest-notices[hidden] { display: none; }
    .zest-notice { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 28px; box-sizing: border-box; padding-inline: 10px 4px; border-radius: 5px;
      background-color: var(--fill-quinary); color: var(--fill-primary); font-size: calc(var(--zotero-font-size, 13px) * .962); line-height: 1.4; }
    .zest-notice > .zest-icon { color: var(--fill-secondary); }
    .zest-notice-text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .zest-notice-text > strong { font-weight: 600; }
    .zest-notice-error, .zest-notice-error > .zest-icon { color: var(--zest-error); }
    .zest-notice-track { flex: 0 1 100px; min-width: 40px; height: 3px; border-radius: 2px; background-color: var(--fill-quarternary); overflow: hidden; }
    .zest-notice-done { display: block; height: 100%; background-color: var(--zest-accent); }
    .zest-notice-action { appearance: none; display: inline-flex; align-items: center; gap: 5px; flex: 0 0 auto; min-height: 22px; margin: 0; margin-inline-start: auto; padding: 0 7px;
      border: 0; border-radius: var(--zest-control-radius, 5px); background-color: transparent; box-shadow: none; color: var(--fill-secondary); font: inherit; }
    .zest-notice-error > .zest-notice-action { color: inherit; }
    .zest-notice-action:hover { background-color: var(--fill-quinary); color: var(--fill-primary); }
    .zest-notice-action:focus-visible { outline: 2px solid var(--color-focus-border, var(--fill-primary)); outline-offset: 0; }
`;

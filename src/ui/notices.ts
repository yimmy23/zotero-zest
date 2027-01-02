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
import { getString } from "../utils/locale";
import { icon, iconButton, type IconName } from "./icons";

/**
 * One line for everything Zest has to say: which papers are hidden, how far a
 * long task is, what it did and how to take it back, what went wrong and what
 * to try. It stands above the list it is about, never in a box of its own.
 */

export interface NoticeAction {
  label: string;
  icon?: IconName;
  run: () => void;
}

export interface Notice {
  kind: "filter" | "busy" | "done" | "info" | "error";
  text: string;
  /** a name inside the text to set in bold */
  strong?: string;
  /** 0 to 1: how much of a task is done */
  progress?: number;
  action?: NoticeAction;
  /** a second way out, after the first */
  other?: NoticeAction;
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
    const fill = el("zest-notice-fill");
    fill.style.width = `${percent}%`;
    track.appendChild(fill);
    line.appendChild(track);
  }

  for (const action of actionsOf(notice)) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-btn zest-notice-action";
    if (action.icon) button.appendChild(icon(doc, action.icon));
    const label = doc.createElement("span");
    label.textContent = action.label;
    button.appendChild(label);
    line.appendChild(button);
  }
  if (canClose(notice))
    line.appendChild(
      iconButton(
        doc,
        "close",
        getString("notice-close"),
        "zest-btn zest-notice-close",
      ),
    );
  return line;
}

/** What went wrong stays until it is read, and then the reader sends it away. */
const canClose = ({ kind, timeout }: Notice) => kind === "error" && !timeout;

const actionsOf = ({ action, other }: Notice) =>
  [action, other].filter((entry) => entry !== undefined);

/** A stack of notices inside one element. Each has a name and is replaced by it. */
export class NoticeStack {
  /** its page was closed; what it still has to say is said elsewhere */
  gone = false;
  private readonly lines = new Map<
    string,
    { node: HTMLElement; timer?: number }
  >();

  constructor(
    private readonly node: HTMLElement,
    /** where the keyboard goes when a button that had it disappears */
    private readonly refocus: () => void = () => undefined,
  ) {
    node.className = "zest-notices";
    node.hidden = true;
  }

  /** a page behind another one has nobody to tell */
  get inSight() {
    return this.node.parentElement?.getClientRects?.().length !== 0;
  }

  show(name: string, notice: Notice) {
    const doc = this.node.ownerDocument!;
    const line = draw(doc, notice);
    const buttons = line.querySelectorAll<HTMLButtonElement>(
      ".zest-notice-action",
    );
    actionsOf(notice).forEach((action, at) => {
      const button = buttons[at];
      button.addEventListener(
        "click",
        guard("notice action", () => {
          const focused = doc.activeElement === button;
          action.run();
          // the line may be gone now; don't leave a keyboard user on the window
          if (focused && !line.isConnected) this.refocus();
        }),
      );
    });
    const close = line.querySelector<HTMLButtonElement>(".zest-notice-close");
    close?.addEventListener(
      "click",
      guard("notice close", () => {
        const focused = doc.activeElement === close;
        this.hide(name);
        if (focused) this.refocus();
      }),
    );
    const before = this.lines.get(name);
    clearTimeout(before?.timer);
    const hadFocus = !!before?.node.contains(doc.activeElement);
    if (before) before.node.replaceWith(line);
    else this.node.appendChild(line);
    if (hadFocus) (buttons[0] ?? close)?.focus();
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
    this.gone = true;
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
    .zest-notice > .zest-icon { color: var(--zest-note); }
    .zest-notice-text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .zest-notice-text > strong { font-weight: 600; }
    .zest-notice-error, .zest-notice-error > .zest-icon { color: var(--zest-error); }
    .zest-notice-track { flex: 0 1 100px; min-width: 40px; height: 3px; border-radius: 2px; background-color: var(--fill-quarternary); overflow: hidden; }
    .zest-notice-fill { display: block; height: 100%; background-color: var(--zest-accent); }
    .zest-notice-action { min-height: 22px; margin-inline-start: auto; }
    .zest-notice-action + .zest-notice-action { margin-inline-start: 0; }
    .zest-notice-close { min-width: 22px; min-height: 22px; margin-inline-start: auto; }
    .zest-notice-action + .zest-notice-close { margin-inline-start: -4px; }
    .zest-notice-error > :is(.zest-notice-action, .zest-notice-close) { color: inherit; }
`;

import {
  activeHost,
  hostClosed,
  libraryInFront,
  type LibraryHost,
} from "../host/library";
import { getString } from "../utils/locale";
import {
  hideNotice,
  showNotice,
  type Notice,
  type NoticeStack,
} from "./notices";

/**
 * One line for one action, from its first word to its result. It appears where
 * the reader started it: above the item list, above the list of the workbench
 * or in the settings. It stays there, so nothing jumps when they move on.
 *
 * With a PDF in front there is no list to put it over. Then Zotero's own small
 * window says it.
 */
export interface NoticeLine {
  show(notice: Notice): void;
  hide(): void;
}

interface Place extends NoticeLine {
  gone(): boolean;
}

const pages = new Map<Window, NoticeStack>();
/** once ours, always ours: a closed window can't be asked any more */
const ours = new WeakSet<Window>();

/** A window of ours, and the page now in front there. None: it is closing. */
export function setNoticePage(win: Window, stack: NoticeStack | undefined) {
  ours.add(win);
  if (stack) pages.set(win, stack);
  else pages.delete(win);
}

function pageOf(win: Window | null | undefined): NoticeStack | undefined {
  const page = win ? pages.get(win) : undefined;
  return page?.inSight ? page : undefined;
}

/**
 * `name` is the action's: running it again replaces what it said before. `win`
 * is where it was started, if not in the window that is in front.
 */
export function noticeLine(
  name: string,
  win = Zotero.getMainWindow() as unknown as Window | null,
): NoticeLine {
  let place: Place | undefined;
  return {
    show(notice) {
      if (!addon.data.alive) return;
      if (!place || place.gone()) place = front(name, win);
      place?.show(notice);
    },
    hide() {
      place?.hide();
    },
  };
}

/** How far a long task is: "正在更新被引数 12 / 40", with a bar. */
export const progressNotice = (
  what: string,
  done: number,
  total: number,
): Notice => ({
  kind: "busy",
  text:
    total > 1
      ? getString("batch-progress", { args: { what, done, total } })
      : what,
  progress: total ? done / total : 0,
});

/** Something that needs no further word. */
export const say = (name: string, notice: Notice, win?: Window) =>
  noticeLine(name, win).show(notice);

const activePage = () => pageOf((Services as any).focus?.activeWindow);

/** Whether the reader is in a list of ours, not in Zotero's. */
export const pageInFront = () => !!activePage();

function front(name: string, win: Window | null): Place | undefined {
  const page = pageOf(win) ?? activePage();
  if (page)
    return {
      show: (notice) => page.show(name, notice),
      hide: () => page.hide(name),
      gone: () => page.gone,
    };
  // what was started in the settings goes on after they are closed
  if (win && ours.has(win)) win = Zotero.getMainWindow() as unknown as Window;
  if (!win || win.closed) return undefined;
  const host = libraryInFront(win) ? activeHost(win) : undefined;
  return (host && above(name, host)) || smallWindow();
}

function above(name: string, host: LibraryHost): Place {
  let aside: Place | undefined;
  return {
    show(notice) {
      if (aside || !showNotice(host, name, notice))
        (aside ??= smallWindow()).show(notice);
    },
    hide() {
      aside?.hide();
      hideNotice(host, name);
    },
    gone: () => hostClosed(host),
  };
}

const LINE_TYPES = {
  filter: "default",
  busy: "default",
  info: "default",
  done: "success",
  error: "fail",
} as const satisfies Record<Notice["kind"], string>;

/** No room for a button there: a click on it stops a task, as it always did. */
function smallWindow(): Place {
  let window: any;
  let stop: (() => void) | undefined;
  return {
    show({ kind, text, progress = 1, action, timeout = 6000 }) {
      const line = { text, type: LINE_TYPES[kind], progress: progress * 100 };
      stop = kind === "busy" ? action?.run : undefined;
      if (window) window.changeLine(line);
      else {
        window = new ztoolkit.ProgressWindow(addon.data.config.addonName, {
          closeTime: -1,
          closeOnClick: true,
        }).createLine(line);
        const native = window.win;
        const close = native.close;
        native.close = () => {
          stop?.();
          stop = undefined;
          close.call(native);
        };
        window.show();
      }
      if (kind !== "busy") window.startCloseTimer(timeout);
    },
    hide() {
      stop = undefined;
      window?.close();
    },
    gone: () => false,
  };
}

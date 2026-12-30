import { getString } from "../utils/locale";
import { clearTimeout, setTimeout } from "../utils/timers";
import type { Notice } from "./notices";
import { noticeLine } from "./say";

export interface BatchResult {
  ok: number;
  fail: number;
  /** not reached, or stopped while it was under way */
  stopped: number;
  /** the reader stopped it, or the plugin or window went away */
  cancelled?: true;
}

interface BatchOptions {
  /** what is happening, for the line that counts: "正在更新被引数" */
  busy: string;
  /** Dependent operations must not continue after a prerequisite failed. */
  stopOnError?: boolean | ((error: unknown) => boolean);
  /** what to say at the end; nothing when it answers with nothing */
  done?: (result: BatchResult) => Notice | undefined;
}

/** A line that comes and goes sooner than this only flickers. */
const QUIET = 300;

/**
 * One thing after another, with a line that says how far it is and a button
 * that stops it. What was not reached stays as it was.
 */
export async function runBatch<T>(
  name: string,
  targets: T[],
  work: (
    target: T,
    index: number,
    shouldContinue: () => boolean,
  ) => Promise<void | "cancelled">,
  { busy, stopOnError, done }: BatchOptions,
): Promise<BatchResult | null> {
  if (!targets.length) return null;
  const win = Zotero.getMainWindow() as unknown as Window | null;
  let cancelled = false;
  const alive = () => addon.data.alive && !win?.closed;
  if (!alive()) return null;
  const shouldContinue = () => {
    if (!alive()) cancelled = true;
    return !cancelled;
  };
  const line = noticeLine(name, win);
  const total = targets.length;
  let reached = 0;
  let ok = 0;
  let fail = 0;
  let shown = false;
  const count = () => {
    if (!shouldContinue()) return;
    shown = true;
    line.show({
      kind: "busy",
      text:
        total > 1
          ? getString("batch-progress", {
              args: { what: busy, done: reached, total },
            })
          : busy,
      progress: reached / total,
      action: {
        label: getString("batch-stop"),
        run: () => {
          cancelled = true;
          line.hide();
        },
      },
    });
  };
  const timer = setTimeout(count, QUIET);
  for (const target of targets) {
    if (!shouldContinue()) break;
    let stop = false;
    try {
      if ((await work(target, reached, shouldContinue)) === "cancelled") {
        cancelled = true;
        break;
      }
      ok++;
    } catch (e) {
      fail++;
      stop =
        typeof stopOnError === "function" ? stopOnError(e) : !!stopOnError;
      ztoolkit.log(`[batch] ${name}: one failed`, e);
    }
    reached++;
    // Stopping it or unloading this plugin invalidates the pending
    // operation's guard. Do not repaint a line that is gone.
    if (!shouldContinue() || stop) break;
    if (shown && reached < total) count();
  }
  clearTimeout(timer);
  const result: BatchResult = {
    ok,
    fail,
    stopped: total - ok - fail,
    ...(cancelled ? { cancelled: true as const } : {}),
  };
  if (alive()) {
    const last = done?.(result);
    if (last) line.show(last);
    else if (shown) line.hide();
  }
  return result;
}

import { icon, iconButton, type IconName } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { promptText, type AISession, type Batch, type Target } from "./card";
import { estimateTokens } from "./client";
import { openModelMenu } from "./modelMenu";
import { serviceName, type Choice } from "./service";

/**
 * The line in which a model is asked: who gets what, how far it is, and how it
 * ended. It stands in the item pane as well as above a list.
 */

export interface BarVerbs {
  send(): void;
  stop(): void;
  cancel(): void;
  choose(choice: Choice): void;
  settings(): void;
  copy(batch: Batch): void;
  /** the answer of a chat, from the clipboard */
  take(): void;
}

/** nothing new for so long: say so instead of how far it is */
const SLOW = 8_000;

/** Two sentences, set as the language sets them. */
const both = (first: string, second: string) =>
  first && second
    ? getString("ai-sentences", { args: { first, second } })
    : first || second;

/** What the line says while a request runs and after it ended early. */
export function barText(session: AISession<any>, now = Date.now()): string {
  const { progress, phase, message = "", work } = session;
  if (!progress) return message;
  const { since, moved, count, total, heard } = progress;
  const part = !!total && count > 0;
  if (phase === "busy") {
    const quiet = now - moved;
    const slow = heard && quiet >= SLOW;
    const args = {
      doing: work?.doing ?? "",
      seconds: Math.floor((slow || !heard ? quiet : now - since) / 1000),
      count,
      total,
    };
    return getString(
      slow
        ? part
          ? "ai-stalled-of"
          : "ai-stalled"
        : !heard
          ? part
            ? "ai-waiting-of"
            : "ai-waiting"
          : total
            ? "ai-doing-of"
            : count
              ? "ai-doing-written"
              : "ai-doing",
      { args },
    );
  }
  const args = { count, total, seconds: secondsLeft(session, now) };
  if (session.stopped)
    return getString(part ? "ai-stopped-of" : "ai-stopped", { args });
  return both(
    message,
    args.seconds
      ? getString(part ? "ai-done-wait" : "ai-wait", { args })
      : part
        ? getString("ai-done-of", { args })
        : "",
  );
}

export const secondsLeft = ({ until = 0 }: AISession<any>, now = Date.now()) =>
  Math.max(0, Math.ceil((until - now) / 1000));

function sendsText({ where, host }: Target, what: string, times: number) {
  const args = { host, what };
  if (times > 1)
    args.what = getString("ai-in-batches", { args: { what, count: times } });
  return getString(`ai-sends-${where}`, { args });
}

/** Draws the line. The answer brings what changes by the second up to date. */
export function drawBar(
  box: HTMLElement,
  session: AISession<any>,
  verbs: BarVerbs,
  /** kept while the line is drawn again */
  shown: { preview?: boolean },
): (() => void) | undefined {
  const doc = box.ownerDocument!;
  const el = (tag: string, cls: string, text = "") => {
    const node = doc.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const button = (text: string, name: string, cls: string, run: () => void) => {
    const node = el("button", `zest-ai-${name} ${cls}`, text);
    (node as HTMLButtonElement).type = "button";
    node.addEventListener("click", guard("ai action", run));
    return node as HTMLButtonElement;
  };
  const start = (kind: string, name: IconName) => {
    const bar = el("div", `zest-ai-bar zest-ai-bar-${kind}`);
    bar.setAttribute("role", "group");
    bar.tabIndex = -1;
    const words = el("div", "zest-ai-words");
    const actions = el("div", "zest-ai-actions");
    bar.append(icon(doc, name), words, actions);
    box.append(bar);
    return { bar, words, actions };
  };

  function confirm() {
    const target = session.target!;
    const { service, model } = target;
    const work = session.work!;
    const paste = service === "paste";
    const all = work.batches(service);
    // by hand it is one after the other
    const batches = paste ? [session.copied ?? all[0]] : all;
    const what = work.what(paste ? batches[0] : undefined);
    const { bar, words, actions } = start("confirm", "info");

    const choice = el("button", "zest-ai-model") as HTMLButtonElement;
    choice.type = "button";
    choice.title = getString("ai-model-change");
    choice.setAttribute("aria-haspopup", "menu");
    choice.setAttribute("aria-expanded", "false");
    choice.append(
      el(
        "strong",
        "",
        paste ? getString("ai-elsewhere") : serviceName(service),
      ),
      ...(model ? [el("span", "", model)] : []),
      icon(doc, "chevron", 12),
    );
    openModelMenu(choice, { service, model }, verbs);

    const sends = el(
      "p",
      "zest-ai-note",
      sendsText(target, what, batches.length),
    );
    const look = button(getString("ai-preview"), "look", "zest-link", () => {
      shown.preview = !shown.preview;
      preview();
    });
    sends.append(" ", look);
    words.append(choice, sends);

    let text: HTMLElement | undefined;
    function preview() {
      look.setAttribute("aria-expanded", String(!!shown.preview));
      text?.remove();
      text = undefined;
      // built when it is asked for: a paper's text is long
      if (!shown.preview) return;
      const full = batches.map(promptText).join("\n\n————\n\n");
      text = el("div", "zest-ai-preview");
      const all = el("pre", "", full);
      all.tabIndex = 0;
      text.append(
        el(
          "p",
          "zest-ai-note",
          getString("ai-preview-lead", {
            args: {
              what: work.holds ?? what,
              tokens: estimateTokens(full),
            },
          }),
        ),
        all,
      );
      bar.append(text);
    }

    actions.append(
      button(getString("ai-cancel"), "cancel", "zest-btn", verbs.cancel),
    );
    if (paste) {
      const copied = !!session.copied;
      const copy = button(
        getString(copied ? "ai-paste-copied" : "ai-paste-copy"),
        "copy",
        `zest-btn zest-btn-${copied ? "fill" : "primary"}`,
        () => verbs.copy(batches[0]),
      );
      const take = button(
        getString("ai-paste-take"),
        "take",
        `zest-btn zest-btn-${copied ? "primary" : "fill"}`,
        verbs.take,
      );
      actions.append(take, copy);
    } else
      actions.append(
        button(
          getString("ai-send"),
          "send",
          "zest-btn zest-btn-primary",
          verbs.send,
        ),
      );
    if (session.message) bar.append(trouble());
    preview();
    return undefined;
  }

  function trouble() {
    const node = el(
      "p",
      `zest-ai-trouble${session.wrong ? " zest-ai-wrong" : ""}`,
      barText(session),
    );
    if (session.setting)
      node.append(
        " ",
        button(
          getString("ai-open-settings"),
          "settings",
          "zest-link",
          verbs.settings,
        ),
      );
    return node;
  }

  function busy() {
    const { words, actions } = start("busy", "refresh");
    const text = el("span", "zest-ai-text");
    words.append(text);
    const { total } = session.progress!;
    const track = el("span", "zest-notice-track");
    const fill = el("span", "zest-notice-fill");
    if (total) {
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", session.work!.doing);
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", String(total));
      track.append(fill);
      words.append(track);
    }
    actions.append(
      button(getString("ai-stop"), "stop", "zest-btn", verbs.stop),
    );
    return () => {
      const { count } = session.progress!;
      text.textContent = barText(session);
      if (!total) return;
      track.setAttribute("aria-valuenow", String(count));
      fill.style.width = `${Math.round((100 * count) / total)}%`;
    };
  }

  function ended() {
    const { stopped, progress } = session;
    const { words, actions } = start(
      stopped ? "stopped" : "error",
      stopped ? "info" : "warn",
    );
    const text = el("span", "zest-ai-text");
    words.append(text);
    const again = button(
      getString(progress?.total && progress.count ? "ai-resume" : "ai-retry"),
      "again",
      "zest-btn",
      verbs.send,
    );
    const close = iconButton(
      doc,
      "close",
      getString("notice-close"),
      "zest-ai-close zest-btn",
    );
    close.addEventListener("click", guard("ai action", verbs.cancel));
    actions.append(again, close);
    return () => {
      text.textContent = barText(session);
      again.disabled = secondsLeft(session) > 0;
    };
  }

  const live =
    session.phase === "confirm"
      ? confirm()
      : session.phase === "busy"
        ? busy()
        : ended();
  live?.();
  return live;
}

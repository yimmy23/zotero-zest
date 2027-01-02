import { openZestPreferences } from "../settings/open";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import {
  AIError,
  ask,
  inOllamaCloud,
  lacksKey,
  parseJSON,
  withSchema,
  type AIErrorKind,
  type Prompt,
} from "./client";
import {
  currentService,
  localURL,
  modelOf,
  SERVICE_LABELS,
  type Service,
} from "./service";

/**
 * One AI action, from click to checked result. Nothing leaves the computer
 * before the reader has seen where it goes and what it contains, and nothing
 * comes back into the library by itself.
 */

interface Prepared<T> {
  prompt: Prompt;
  /** what is sent, in the reader's terms: "question and 12 pages of text" */
  what: string;
  check(reply: unknown): T;
}

/** Outlives repaints of the pane it is shown in. */
export interface AISession<T> {
  phase: "idle" | "preparing" | "confirm" | "busy" | "done";
  prepared?: Prepared<T>;
  /** what the confirmation says about it */
  target?: Target;
  result?: T;
  message?: string;
  /** what the message is about is put right in the settings */
  setting?: boolean;
  pasted?: string;
  controller?: AbortController;
  /** the asking whose material is being collected */
  asking?: object;
  /** every card showing this session: the library pane and a reader's pane */
  cards?: Map<HTMLElement, () => void>;
}

export interface AICardOptions<T> {
  button: string;
  tip?: string;
  disabled?: boolean;
  /**
   * A button elsewhere starts it: nothing to see here until then. "bare" when
   * that button also asks again.
   */
  headless?: boolean | "bare";
  /** Collect and phrase the material. Throw an AIStop to explain a stop. */
  prepare(): Promise<Prepared<T>>;
  show(result: T, box: HTMLElement): void;
}

/** Where the question would go, as it is said before it is sent. */
interface Target {
  name: string;
  where: "ai-confirm-local" | "ai-confirm-cloud" | "ai-confirm-remote";
}

/** the address of a service that is not reached over the internet */
const nearURL = (service: Service) =>
  service === "ollama" || service === "lmstudio"
    ? localURL(service)
    : undefined;

function targetName(service: Service) {
  const url = nearURL(service);
  return [
    getString(SERVICE_LABELS[service]),
    service !== "paste" && modelOf(service),
    url && new URL(url).host,
  ]
    .filter(Boolean)
    .join(" · ");
}

async function target(service: Service): Promise<Target> {
  const name = targetName(service);
  const url = nearURL(service);
  // A "local" service can be given an address elsewhere: say what it is.
  const here = !!url && /^(localhost|127\.|\[::1\])/.test(new URL(url).host);
  if (!here) return { name, where: "ai-confirm-remote" };
  const away = service === "ollama" && (await inOllamaCloud(modelOf(service)));
  return {
    name,
    where: away
      ? "ai-confirm-cloud"
      : away === false
        ? "ai-confirm-local"
        : "ai-confirm-remote",
  };
}

export const newSession = <T>(): AISession<T> => ({ phase: "idle" });

/** The page or pane is going away: end the request, keep nothing painting. */
export function stopSession(session: AISession<any>) {
  session.controller?.abort();
  session.cards?.clear();
}

/** A reason the reader can read as it is. */
export class AIStop extends Error {}

function move<T>(session: AISession<T>, next: Partial<AISession<T>>) {
  Object.assign(session, "message" in next ? { setting: false } : {}, next);
  for (const [card, repaint] of [...(session.cards ?? [])])
    if (card.isConnected) repaint();
    else session.cards!.delete(card);
}

const IN_SETTINGS = new Set<AIErrorKind>([
  "address",
  "key",
  "model",
  "toolong",
]);

function explain(e: unknown): { message: string; setting?: boolean } {
  if (e instanceof AIError && e.kind === "cancelled") return { message: "" };
  if (e instanceof AIStop) return { message: e.message };
  // Kinds only: a reply or prompt never goes into the log.
  ztoolkit.log("[ai] failed", e instanceof AIError ? e.kind : "unexpected");
  if (!(e instanceof AIError))
    return { message: getString("ai-error-prepare") };
  const said = getString(`ai-error-${e.kind}`);
  return {
    message: e.detail ? `${said} ${e.detail}` : said,
    setting: IN_SETTINGS.has(e.kind),
  };
}

/** The result is no longer wanted, nor one that is still to come. */
export function dropResult(session: AISession<any>) {
  session.controller?.abort();
  move(session, {
    phase: "idle",
    asking: undefined,
    controller: undefined,
    prepared: undefined,
    pasted: "",
    result: undefined,
    message: "",
  });
}

/** Something the result refers to has changed: draw it again. */
export function redrawResult(session: AISession<any>) {
  if (session.phase === "done") move(session, {});
}

/** Collect the material, then ask before any of it is sent. */
export async function askAI<T>(
  session: AISession<T>,
  prepare: AICardOptions<T>["prepare"],
) {
  if (session.phase !== "idle" && session.phase !== "done") return;
  const before = session.result === undefined ? "idle" : "done";
  const asking = {};
  const wanted = () => session.asking === asking;
  move(session, { phase: "preparing", asking, message: "", pasted: "" });
  try {
    const service = currentService();
    // Said at once, not after the reader has read what would be sent.
    const keyless = await lacksKey(service);
    if (!wanted()) return;
    if (keyless)
      return move(session, {
        phase: before,
        message: getString("ai-need-key", {
          args: { service: getString(SERVICE_LABELS[service]) },
        }),
        setting: true,
      });
    const prepared = await prepare();
    const where = await target(service);
    if (wanted()) move(session, { phase: "confirm", prepared, target: where });
  } catch (e) {
    if (wanted()) move(session, { phase: before, ...explain(e) });
  }
}

/** The button of a headless card: ask, or show and hide what came back. */
export function pressAI<T>(
  session: AISession<T>,
  prepare: AICardOptions<T>["prepare"],
) {
  if (session.phase === "done") return move(session, { phase: "idle" });
  if (session.phase === "idle" && session.result !== undefined)
    return move(session, { phase: "done", message: "" });
  void askAI(session, prepare);
}

export function aiCard<T>(
  doc: Document,
  session: AISession<T>,
  options: AICardOptions<T>,
): HTMLElement {
  const box = doc.createElement("div");
  box.className = "zest-ai";
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls: string,
    text = "",
  ) => {
    const node = doc.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const button = (text: string, cls: string, run: () => void) => {
    const node = el("button", cls, text);
    node.type = "button";
    node.addEventListener("click", guard("ai action", run));
    return node;
  };

  async function send() {
    const { prepared } = session;
    const service = currentService();
    if (session.phase !== "confirm" || !prepared || service === "paste") return;
    // Settings changed since: show where it would go now, and ask again.
    if (targetName(service) !== session.target?.name)
      return move(session, { target: await target(service) });
    const controller = new (
      (Zotero.getMainWindow() as any).AbortController as typeof AbortController
    )();
    move(session, { phase: "busy", controller, message: "" });
    try {
      const reply = await ask(service, prepared.prompt, controller.signal);
      if (session.controller !== controller) return;
      move(session, {
        phase: "done",
        result: prepared.check(reply),
        prepared: undefined,
        controller: undefined,
      });
    } catch (e) {
      if (session.controller !== controller) return;
      move(session, {
        phase: "confirm",
        controller: undefined,
        ...explain(e),
      });
    }
  }

  function paste() {
    const { prepared, pasted } = session;
    if (!prepared || !pasted?.trim()) return;
    try {
      move(session, {
        phase: "done",
        result: prepared.check(parseJSON(pasted)),
        prepared: undefined,
        pasted: "",
        message: "",
      });
    } catch (e) {
      move(session, explain(e));
    }
  }

  function confirm() {
    const { prompt, what } = session.prepared!;
    const service = currentService();
    const panel = el("div", "zest-ai-confirm");
    const full = `${withSchema(prompt)}\n\n${prompt.input}`;
    const count = prompt.system.length + prompt.input.length;
    if (service === "paste") {
      panel.append(
        el("p", "zest-ai-lead", getString("ai-paste-lead")),
        el(
          "p",
          "zest-ai-note",
          getString("ai-size", { args: { what, count } }),
        ),
      );
    } else {
      const { name, where } = session.target!;
      panel.append(
        el(
          "p",
          "zest-ai-lead",
          getString("ai-confirm-lead", {
            args: { service: name },
          }),
        ),
        el(
          "p",
          "zest-ai-note",
          getString("ai-size", { args: { what, count } }),
        ),
        el("p", "zest-ai-note", getString(where)),
      );
    }
    const details = el("details", "zest-ai-preview");
    details.append(el("summary", "", getString("ai-preview")));
    // Built when it is opened: a paper's text is long.
    details.addEventListener(
      "toggle",
      guard("ai preview", () => {
        if (!details.open || details.querySelector("pre")) return;
        details.append(el("pre", "", full));
      }),
    );
    panel.append(details);
    const actions = el("div", "zest-ai-actions");
    const cancel = button(getString("ai-cancel"), "zest-btn", () =>
      move(session, {
        phase: session.result === undefined ? "idle" : "done",
        prepared: undefined,
        message: "",
        pasted: "",
      }),
    );
    if (service === "paste") {
      const reply = el("textarea", "zest-field zest-ai-reply");
      reply.rows = 3;
      reply.value = session.pasted || "";
      reply.placeholder = getString("ai-paste-reply");
      reply.setAttribute("aria-label", getString("ai-paste-reply"));
      const use = button(
        getString("ai-paste-use"),
        "zest-btn zest-btn-primary",
        paste,
      );
      use.disabled = !reply.value.trim();
      reply.addEventListener("input", () => {
        session.pasted = reply.value;
        use.disabled = !reply.value.trim();
      });
      const copy = button(getString("ai-paste-copy"), "zest-btn", () => {
        Zotero.Utilities.Internal.copyTextToClipboard(full);
        copy.textContent = getString("ai-paste-copied");
      });
      actions.append(cancel, use);
      panel.append(copy, reply, actions);
    } else {
      actions.append(
        cancel,
        button(
          getString("ai-send"),
          "zest-btn zest-btn-primary",
          () => void send(),
        ),
      );
      panel.append(actions);
    }
    return panel;
  }

  function paint() {
    box.textContent = "";
    const { phase, message } = session;
    if (phase === "confirm") box.append(confirm());
    else if (phase === "busy") {
      const wait = el("div", "zest-ai-actions");
      wait.append(
        el("span", "zest-ai-note", getString("ai-busy")),
        button(getString("ai-cancel"), "zest-btn", () => {
          session.controller?.abort();
          move(session, {
            phase: "confirm",
            controller: undefined,
            message: "",
          });
        }),
      );
      box.append(wait);
    } else {
      const done = phase === "done" && session.result !== undefined;
      if (done) {
        const result = el("div", "zest-ai-result");
        options.show(session.result!, result);
        box.append(result);
      }
      if (options.headless && phase === "preparing")
        box.append(el("span", "zest-ai-note", getString("ai-preparing")));
      else if (done ? options.headless !== "bare" : !options.headless) {
        const run = button(
          getString(
            phase === "preparing"
              ? "ai-preparing"
              : done
                ? "ai-again"
                : "ai-label",
            { args: { action: options.button } },
          ),
          "zest-btn zest-ai-run",
          () => void askAI(session, options.prepare),
        );
        if (options.tip) run.title = options.tip;
        run.disabled = !!options.disabled || phase === "preparing";
        box.append(run);
      }
    }
    const status = el("p", "zest-ai-status", message || "");
    status.setAttribute("role", "status");
    box.append(status);
    if (message && session.setting)
      status.append(
        " ",
        button(getString("ai-open-settings"), "zest-link", () =>
          openZestPreferences("ai"),
        ),
      );
    box.hidden = !!options.headless && phase === "idle" && !message;
  }
  (session.cards ??= new Map()).set(box, paint);
  paint();
  return box;
}

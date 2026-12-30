import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { AIError, ask, parseJSON, withSchema, type Prompt } from "./client";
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
  result?: T;
  message?: string;
  pasted?: string;
  controller?: AbortController;
  /** every card showing this session: the library pane and a reader's pane */
  cards?: Map<HTMLElement, () => void>;
}

export interface AICardOptions<T> {
  button: string;
  tip?: string;
  disabled?: boolean;
  /** Collect and phrase the material. Throw a plain Error to explain a stop. */
  prepare(): Promise<Prepared<T>>;
  show(result: T, box: HTMLElement): void;
}

function target(service: Service) {
  const local =
    service === "ollama" || service === "lmstudio"
      ? localURL(service)
      : undefined;
  const name = [
    getString(SERVICE_LABELS[service]),
    service !== "paste" && modelOf(service),
    local && new URL(local).host,
  ]
    .filter(Boolean)
    .join(" · ");
  return { name, local };
}

export const newSession = <T>(): AISession<T> => ({ phase: "idle" });

/** The page or pane is going away: end the request, keep nothing painting. */
export function stopSession(session: AISession<any>) {
  session.controller?.abort();
  session.cards?.clear();
}

/** A reason the reader can read as it is. */
export class AIStop extends Error {}

export function aiCard<T>(
  doc: Document,
  session: AISession<T>,
  options: AICardOptions<T>,
): HTMLElement {
  const box = doc.createElement("div");
  box.className = "zest-ai";
  /** service, model and address this card showed on its confirmation */
  let confirmed: string | undefined;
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
    const node = el("button", `zest-btn ${cls}`, text);
    node.type = "button";
    node.addEventListener("click", guard("ai action", run));
    return node;
  };
  const move = (next: Partial<AISession<T>>) => {
    Object.assign(session, next);
    for (const [card, repaint] of [...(session.cards ?? [])])
      if (card.isConnected) repaint();
      else session.cards!.delete(card);
  };
  const fail = (e: unknown) => {
    if (e instanceof AIError && e.kind === "cancelled") return "";
    if (e instanceof AIStop) return e.message;
    // Kinds only: a reply or prompt never goes into the log.
    ztoolkit.log("[ai] failed", e instanceof AIError ? e.kind : "unexpected");
    if (!(e instanceof AIError)) return getString("ai-error-prepare");
    const said = getString(`ai-error-${e.kind}`);
    return e.detail ? `${said} ${e.detail}` : said;
  };

  async function start() {
    if (session.phase === "preparing" || session.phase === "busy") return;
    move({ phase: "preparing", message: "", pasted: "" });
    try {
      const prepared = await options.prepare();
      move({ phase: "confirm", prepared });
    } catch (e) {
      move({ phase: session.result ? "done" : "idle", message: fail(e) });
    }
  }

  async function send() {
    const { prepared } = session;
    const service = currentService();
    if (session.phase !== "confirm" || !prepared || service === "paste") return;
    // Settings changed since: show where it would go now, and ask again.
    if (target(service).name !== confirmed) return move({});
    const controller = new (
      (Zotero.getMainWindow() as any).AbortController as typeof AbortController
    )();
    move({ phase: "busy", controller, message: "" });
    try {
      const reply = await ask(service, prepared.prompt, controller.signal);
      if (session.controller !== controller) return;
      move({
        phase: "done",
        result: prepared.check(reply),
        prepared: undefined,
        controller: undefined,
      });
    } catch (e) {
      if (session.controller !== controller) return;
      move({ phase: "confirm", controller: undefined, message: fail(e) });
    }
  }

  function paste() {
    const { prepared, pasted } = session;
    if (!prepared || !pasted?.trim()) return;
    try {
      move({
        phase: "done",
        result: prepared.check(parseJSON(pasted)),
        prepared: undefined,
        pasted: "",
        message: "",
      });
    } catch (e) {
      move({ message: fail(e) });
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
      const { name, local } = target(service);
      confirmed = name;
      // A "local" service can be given an address elsewhere: say what it is.
      const here =
        !!local && /^(localhost|127\.|\[::1\])/.test(new URL(local).host);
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
        el(
          "p",
          "zest-ai-note",
          getString(here ? "ai-confirm-local" : "ai-confirm-remote"),
        ),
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
    const cancel = button(getString("ai-cancel"), "", () =>
      move({
        phase: session.result ? "done" : "idle",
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
      const use = button(getString("ai-paste-use"), "zest-btn-primary", paste);
      use.disabled = !reply.value.trim();
      reply.addEventListener("input", () => {
        session.pasted = reply.value;
        use.disabled = !reply.value.trim();
      });
      const copy = button(getString("ai-paste-copy"), "", () => {
        Zotero.Utilities.Internal.copyTextToClipboard(full);
        copy.textContent = getString("ai-paste-copied");
      });
      actions.append(cancel, use);
      panel.append(copy, reply, actions);
    } else {
      actions.append(
        cancel,
        button(getString("ai-send"), "zest-btn-primary", () => void send()),
      );
      panel.append(actions);
    }
    return panel;
  }

  function paint() {
    box.textContent = "";
    const { phase } = session;
    if (phase === "idle" || phase === "done" || phase === "preparing") {
      const run = button(
        getString(
          phase === "preparing"
            ? "ai-preparing"
            : phase === "done"
              ? "ai-again"
              : "ai-label",
          { args: { action: options.button } },
        ),
        "zest-ai-run",
        () => void start(),
      );
      if (options.tip) run.title = options.tip;
      run.disabled = !!options.disabled || phase === "preparing";
      if (phase === "done" && session.result !== undefined) {
        const result = el("div", "zest-ai-result");
        options.show(session.result, result);
        box.append(result);
      }
      box.append(run);
    } else if (phase === "confirm") box.append(confirm());
    else {
      const wait = el("div", "zest-ai-actions");
      wait.append(
        el("span", "zest-ai-note", getString("ai-busy")),
        button(getString("ai-cancel"), "", () => {
          session.controller?.abort();
          move({ phase: "confirm", controller: undefined, message: "" });
        }),
      );
      box.append(wait);
    }
    const status = el("p", "zest-ai-status", session.message || "");
    status.setAttribute("role", "status");
    box.append(status);
  }
  (session.cards ??= new Map()).set(box, paint);
  paint();
  return box;
}

import { lasting } from "../kit/lasting";
import { openZestPreferences } from "../settings/open";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { setPref } from "../utils/prefs";
import { clearInterval, setInterval } from "../utils/timers";
import { barText, drawBar, type BarVerbs } from "./bar";
import {
  AIError,
  ask,
  withSchema,
  firstModel,
  inOllamaCloud,
  lacksKey,
  parseJSON,
  type AIErrorKind,
  type Prompt,
} from "./client";
import {
  aiEnabled,
  currentService,
  isHere,
  localURL,
  modelOf,
  SERVICE_LABELS,
  type Choice,
  type RemoteService,
  type Service,
} from "./service";

/**
 * One AI action, from click to checked result. Nothing leaves the computer
 * before the reader has seen where it goes and what it contains, and nothing
 * comes back into the library by itself.
 */

/** One question with one answer. */
export interface Question<T> {
  prompt: Prompt;
  /** what is sent, in the reader's terms: "question and 12 pages of text" */
  what: string;
  /** what the model does, for as long as it takes: "Finding evidence" */
  doing: string;
  check(reply: unknown): T;
}

/** One request of several. */
export interface Batch {
  prompt: Prompt;
  /** of how many things it asks */
  size: number;
  /**
   * how many of them so much of the answer covers, or where they can't be
   * counted, how many characters it has
   */
  count?(text: string): number;
  /**
   * Keep what the answer says: all of it, or as much as came of one that was
   * stopped or cut off. Answers how many things are done with.
   */
  take(text: string, whole: boolean): number;
  /**
   * The same when its turn comes: what it asks may have changed while others
   * were answered. Nothing when none of it is to be asked any more.
   */
  renew?(): Batch | undefined;
}

/** Something that takes several requests, and goes on where it stopped. */
export interface Work<T> {
  doing: string;
  /** how many things there are, where they can be counted */
  total?: number;
  /** what is sent now: all that has no answer yet, or only this much of it */
  what(batch?: Batch): string;
  /** what there is in it, where `what` only counts it */
  holds?: string;
  /** the requests for what has no answer yet, as large as this service bears */
  batches(service: Service): Batch[];
  result(): T;
}

function asWork<T>(asked: Question<T> | Work<T>): Work<T> {
  if (!("prompt" in asked)) return asked;
  let result: T;
  return {
    doing: asked.doing,
    what: () => asked.what,
    batches: () => [
      {
        prompt: asked.prompt,
        size: 1,
        take(text, whole) {
          if (!whole) return 0;
          const reply = parseJSON(text) as object;
          // some other object, perhaps the question itself: no answer, and not
          // one that found nothing
          if (
            Object.keys(asked.prompt.schema.properties ?? {}).some(
              (key) => !(key in reply),
            )
          )
            throw new AIError("format");
          result = asked.check(reply);
          return 0;
        },
      },
    ],
    result: () => result,
  };
}

export interface Progress {
  since: number;
  /** when the last words came */
  moved: number;
  /** words have come at all */
  heard: boolean;
  count: number;
  total?: number;
}

/** Outlives repaints of the pane it is shown in. */
export interface AISession<T> {
  phase: "idle" | "preparing" | "confirm" | "busy" | "ended" | "done";
  work?: Work<T>;
  /** what the confirmation says about it */
  target?: Target;
  progress?: Progress;
  result?: T;
  message?: string;
  /** what the message is about is put right in the settings */
  setting?: boolean;
  /** it says what went wrong, not only what to do */
  wrong?: boolean;
  /** the reader stopped it */
  stopped?: boolean;
  /** when the service takes requests again */
  until?: number;
  /**
   * the request whose prompt is on the clipboard: the answer that is pasted is
   * for this one, whatever the reader has done meanwhile
   */
  copied?: Batch;
  /** the answer that was pasted last, which is none for the next request */
  pasted?: string;
  controller?: AbortController;
  /** the asking whose material is being collected */
  asking?: object;
  /** moves the seconds on */
  clock?: number;
  /** every card showing this session: the library pane and a reader's pane */
  cards?: Map<HTMLElement, { paint(): void; live?(): void }>;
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
  prepare(): Promise<Question<T> | Work<T>>;
  show(result: T, box: HTMLElement): void;
}

/** Where it would go, as it is said before it is sent. */
export interface Target extends Choice {
  where:
    | "here"
    /** LM Studio here, which may have it done by another computer of the reader */
    | "local"
    | "cloud"
    | "host"
    /** the Ollama there hands it on to its cloud */
    | "relay"
    | "out"
    | "chat";
  host: string;
  /** why no model is known */
  failed?: unknown;
  /** the settings that led here */
  key: string;
}

/** the address of a service that is not reached over the internet */
const nearURL = (service: Service) =>
  service === "ollama" || service === "lmstudio"
    ? localURL(service)
    : undefined;

const keyOf = (service: Service) =>
  [service, service !== "paste" && modelOf(service), nearURL(service)].join(
    " ",
  );

async function findTarget(): Promise<Target> {
  const service = currentService();
  const key = keyOf(service);
  const at = (where: Target["where"], model = "", host = "") => ({
    service,
    key,
    where,
    model,
    host,
  });
  if (service === "paste") return at("chat");
  const url = nearURL(service);
  // What is named here is what is asked, also where the settings name none.
  let model = modelOf(service);
  let failed: unknown;
  if (!model)
    try {
      model = await firstModel(service);
    } catch (e) {
      failed = e;
    }
  const to = (where: Target["where"], host?: string) => ({
    ...at(where, model, host),
    failed,
  });
  if (!url) return to("out");
  const away = service === "ollama" && !!model && (await inOllamaCloud(model));
  // A "local" service can be given an address elsewhere: say what it is.
  if (!isHere(url)) return to(away ? "relay" : "host", new URL(url).host);
  if (away) return to("cloud");
  if (!model || away === undefined) return to("out");
  return to(service === "lmstudio" ? "local" : "here");
}

export const newSession = <T>(): AISession<T> => ({ phase: "idle" });

/** The page or pane is going away: end the request, keep nothing painting. */
export function stopSession(session: AISession<any>) {
  session.controller?.abort();
  session.cards?.clear();
  session.until = 0;
  keepTime(session);
}

/** One window shows it no longer. The last one to go ends the request. */
export function leaveSession(session: AISession<any>, ...cards: HTMLElement[]) {
  for (const card of cards) session.cards?.delete(card);
  if (!session.cards?.size) stopSession(session);
}

/** The seconds go on while something waits, and no longer. */
function keepTime(session: AISession<any>) {
  const { phase, until = 0 } = session;
  const needed = phase === "busy" || until > Date.now();
  if (needed === !!session.clock) return;
  clearInterval(session.clock);
  session.clock = needed
    ? setInterval(
        guard("ai clock", () => {
          keepTime(session);
          for (const { live } of session.cards?.values() ?? []) live?.();
        }),
        1_000,
      )
    : undefined;
}

/**
 * A reason the reader can read as it is: nothing to send, or an answer that
 * can't be shown.
 */
export class AIStop extends Error {}

function move<T>(session: AISession<T>, next: Partial<AISession<T>>) {
  Object.assign(
    session,
    "message" in next ? { setting: false, wrong: false } : {},
    next,
  );
  keepTime(session);
  for (const [card, { paint }] of [...(session.cards ?? [])])
    if (card.isConnected) paint();
    else session.cards!.delete(card);
}

const IN_SETTINGS = new Set<AIErrorKind>([
  "address",
  "key",
  "model",
  "nofit",
  "toolong",
]);
/** the same again may do; for the rest another model has to be chosen first */
const PASSING = new Set<AIErrorKind>([
  "cut",
  "format",
  "network",
  "rate",
  "server",
  "truncated",
]);

interface Said {
  message: string;
  wrong?: boolean;
  setting?: boolean;
}

function explain(e: unknown): Said {
  if (e instanceof AIError && e.kind === "cancelled") return { message: "" };
  if (e instanceof AIStop) return { message: e.message };
  // Kinds only: a reply or prompt never goes into the log.
  ztoolkit.log("[ai] failed", e instanceof AIError ? e.kind : "unexpected");
  if (!(e instanceof AIError))
    return { message: getString("ai-error-prepare"), wrong: true };
  const said = getString(`ai-error-${e.kind}`);
  return {
    message: e.detail ? `${said} ${e.detail}` : said,
    setting: IN_SETTINGS.has(e.kind),
    wrong: true,
  };
}

/** What belongs to one asking. */
const NOTHING = {
  work: undefined,
  target: undefined,
  progress: undefined,
  message: "",
  stopped: false,
  until: 0,
  copied: undefined,
  pasted: undefined,
};

/** The result is no longer wanted, nor one that is still to come. */
export function dropResult(session: AISession<any>) {
  session.controller?.abort();
  move(session, {
    phase: "idle",
    asking: undefined,
    controller: undefined,
    ...NOTHING,
    result: undefined,
  });
}

/** What would be sent may have changed, before the reader has said yes. */
export function recountWork(session: AISession<any>) {
  const { phase, work, copied } = session;
  if (phase !== "confirm" || copied) return;
  if (work?.batches("paste").length) move(session, {});
  else dropResult(session);
}

/** Collect the material, then ask before any of it is sent. */
export async function askAI<T>(
  session: AISession<T>,
  prepare: AICardOptions<T>["prepare"],
) {
  if (!aiEnabled()) return;
  if (!["idle", "done", "ended"].includes(session.phase)) return;
  const before = session.result === undefined ? "idle" : "done";
  const asking = {};
  const wanted = () => session.asking === asking;
  move(session, { phase: "preparing", asking, ...NOTHING });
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
    const work = asWork(await prepare());
    const target = await findTarget();
    if (wanted())
      move(session, {
        phase: "confirm",
        work,
        target,
        ...(target.failed ? explain(target.failed) : {}),
      });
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

const outdated = ({ target }: AISession<any>) =>
  target?.key !== keyOf(currentService());

/**
 * Say where it would go now, and why it can't go anywhere. Nothing is sent
 * before the reader confirms.
 */
async function aim(session: AISession<any>, message: string) {
  const { work } = session;
  const target = await findTarget();
  if (session.work !== work || session.phase === "busy") return;
  move(session, {
    phase: "confirm",
    target,
    ...(target.failed ? explain(target.failed) : { message }),
    stopped: false,
    copied: undefined,
    until: 0,
  });
}

/** Ask for all that has no answer yet, one request after the other. */
async function send(session: AISession<any>) {
  const { work, target, phase } = session;
  if (phase !== "confirm" && phase !== "ended") return;
  if (!work || !target || target.service === "paste") return;
  if (!aiEnabled()) return dropResult(session);
  // Settings changed since, or no model was there to be named: show where it
  // would go now, and ask again.
  const changed = () => aim(session, getString("ai-changed"));
  const { service, model } = target;
  if (outdated(session) || !model) return changed();
  const controller = new (lasting().AbortController)();
  const now = Date.now();
  const progress: Progress = {
    since: now,
    moved: now,
    heard: false,
    // without a total it is how much was written, and that begins anew
    count: (work.total && session.progress?.count) || 0,
    total: work.total,
  };
  move(session, {
    phase: "busy",
    controller,
    progress,
    message: "",
    stopped: false,
    until: 0,
  });
  const mine = () => session.controller === controller;
  try {
    for (const planned of work.batches(service)) {
      const batch = planned.renew ? planned.renew() : planned;
      if (!batch) continue;
      if (!aiEnabled()) return dropResult(session);
      if (outdated(session)) {
        move(session, { phase: "preparing", controller: undefined });
        return changed();
      }
      await sendBatch(batch);
      if (!mine()) return;
    }
    move(session, {
      phase: "done",
      controller: undefined,
      result: work.result(),
      ...NOTHING,
    });
  } catch (e) {
    if (!mine()) return;
    const kind = e instanceof AIError ? e.kind : "request";
    const stopped = kind === "cancelled";
    move(session, {
      phase:
        stopped || e instanceof AIStop || PASSING.has(kind)
          ? "ended"
          : "confirm",
      controller: undefined,
      ...explain(e),
      stopped,
      until: e instanceof AIError && e.wait ? Date.now() + e.wait : 0,
    });
  }

  async function sendBatch({ prompt, count, take: keep }: Batch) {
    const before = progress.count;
    let text = "";
    // this one has said nothing yet
    progress.moved = Date.now();
    progress.heard = false;
    try {
      await ask(service as RemoteService, prompt, {
        model,
        signal: controller.signal,
        onText(piece, anew) {
          if (!mine()) return;
          text = anew ? piece : text + piece;
          progress.moved = Date.now();
          progress.heard = true;
          if (count) progress.count = before + count(text);
        },
      });
    } catch (e) {
      // What came whole is as good as the rest; only the others go again.
      if (mine()) progress.count = before + keep(text, false);
      throw e;
    }
    if (mine()) progress.count = before + keep(text, true);
  }
}

/** What goes on the clipboard, and what is shown of it before. */
export const promptText = ({ prompt }: Batch) =>
  `${withSchema(prompt)}\n\n${prompt.input}`;

/** The answer of a chat, which the reader has copied. */
function take(session: AISession<any>) {
  const { work } = session;
  const batch = session.copied ?? work?.batches("paste")[0];
  if (!work || !batch || !aiEnabled()) return;
  const text = String(
    Zotero.Utilities.Internal.getClipboard("text/plain") || "",
  );
  try {
    // the prompt has an example in it that reads like an answer
    if (text === session.pasted || text.includes(batch.prompt.input))
      throw new AIError("format");
    batch.take(text, true);
    const left = work.total ? work.batches("paste").length : 0;
    move(
      session,
      left
        ? { copied: undefined, pasted: text, message: "" }
        : { phase: "done", result: work.result(), ...NOTHING },
    );
  } catch (e) {
    move(session, {
      message: e instanceof AIStop ? e.message : getString("ai-paste-none"),
    });
  }
}

export function aiCard<T>(
  doc: Document,
  session: AISession<T>,
  options: AICardOptions<T>,
): HTMLElement {
  const box = doc.createElement("div");
  box.className = "zest-ai";
  box.tabIndex = -1;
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

  const drawn = el("div", "zest-ai-drawn");
  const said = el("span", "zest-visually-hidden");
  said.setAttribute("role", "status");
  box.append(drawn, said);

  const verbs: BarVerbs = {
    send: () => send(session),
    stop: () => session.controller?.abort(),
    cancel: () =>
      move(session, {
        phase: session.result === undefined ? "idle" : "done",
        ...NOTHING,
      }),
    choose({ service, model }) {
      if (service !== "paste") setPref(`ai.model.${service}`, model);
      setPref("ai.service", service);
      return aim(session, "");
    },
    settings: () => openZestPreferences("ai"),
    copy(batch) {
      Zotero.Utilities.Internal.copyTextToClipboard(promptText(batch));
      move(session, { copied: batch, message: "" });
    },
    take: () => take(session),
  };
  const shown = {};

  const view = { paint, live: undefined as (() => void) | undefined };

  function paint() {
    const { phase, message } = session;
    const held = doc.activeElement as HTMLElement | null;
    const had = held && held !== box && box.contains(held);
    view.live = undefined;
    drawn.textContent = "";
    const bar = ["confirm", "busy", "ended"].includes(phase);
    if (bar) {
      view.live = drawBar(drawn, session, verbs, shown);
      // the settings were changed elsewhere, and this was drawn again for it
      if (phase === "confirm" && outdated(session)) void aim(session, "");
    } else {
      const done = phase === "done" && session.result !== undefined;
      if (done) {
        const result = el("div", "zest-ai-result");
        options.show(session.result!, result);
        drawn.append(result);
      }
      if (options.headless && phase === "preparing")
        drawn.append(el("span", "zest-ai-note", getString("ai-preparing")));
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
          "zest-ai-run zest-btn",
          () => void askAI(session, options.prepare),
        );
        if (options.tip) run.title = options.tip;
        run.disabled = !!options.disabled || phase === "preparing";
        drawn.append(run);
      }
      if (message) {
        const status = el("p", "zest-ai-status", message);
        if (session.setting)
          status.append(
            " ",
            button(getString("ai-open-settings"), "zest-link", verbs.settings),
          );
        drawn.append(status);
      }
    }
    // read out when it changes, not with every second
    const news =
      phase === "busy"
        ? (session.work?.doing ?? "")
        : bar
          ? barText(session)
          : message;
    if (said.textContent !== (news || "")) said.textContent = news || "";
    box.hidden = !!options.headless && phase === "idle" && !message;
    if (!had || box.hidden) return;
    // back to what had the keyboard; where that is gone, to what took its place
    const [name] = held.classList;
    const next =
      (name && drawn.querySelector<HTMLElement>(`.${name}:enabled`)) ||
      drawn.querySelector<HTMLElement>(".zest-ai-bar") ||
      box;
    next.focus({ preventScroll: true });
  }
  (session.cards ??= new Map()).set(box, view);
  paint();
  return box;
}

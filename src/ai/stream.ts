/**
 * What a service sends while it answers, one line at a time: server-sent
 * events from four of them, lines of JSON from Ollama. Every reader hands back
 * words of the answer and says when it has ended, and throws when it ended
 * badly.
 */

export type AIErrorKind =
  | "address"
  | "cancelled"
  /** the connection broke off in the middle of the answer */
  | "cut"
  | "format"
  | "key"
  | "model"
  | "network"
  /** it would not have been read as a whole, so it was not sent */
  | "nofit"
  | "quota"
  | "rate"
  | "refused"
  | "request"
  | "server"
  | "toolong"
  | "truncated";

export class AIError extends Error {
  constructor(
    readonly kind: AIErrorKind,
    /** the service's own words, for a request it rejected */
    readonly detail = "",
    /** ms the service asks to wait */
    readonly wait = 0,
  ) {
    super(kind);
  }
}

export type Reader = (
  data: any,
) => { text?: string; end?: boolean; anew?: boolean } | undefined;

/** What the code in an error says, where it says something. */
export function coded(error: any, otherwise: AIErrorKind, wait = 0): AIError {
  const name = [error?.details?.error_code, error?.code, error?.type].join(" ");
  if (/insufficient_quota|billing|spend_limit/.test(name))
    return new AIError("quota");
  if (/rate_limit/.test(name)) return new AIError("rate", "", wait);
  if (/context_length/.test(name)) return new AIError("toolong");
  return new AIError(otherwise);
}

/** A service says in words only that it can't read so much. */
export const saysTooLong = (words: string) =>
  /context|too long|maximum.*tokens/i.test(words);

const STOPS: Record<string, AIErrorKind> = {
  refusal: "refused",
  max_tokens: "truncated",
  model_context_window_exceeded: "toolong",
  content_filter: "refused",
  length: "truncated",
  insufficient_system_resource: "server",
};
const stop = (why: string) => new AIError(STOPS[why] ?? "format");

export const READERS = {
  /** OpenAI and DeepSeek */
  responses({ type, delta, response, ...rest }) {
    switch (type) {
      case "response.output_text.delta":
        return { text: delta };
      case "response.refusal.delta":
        throw new AIError("refused");
      case "response.completed":
        return { end: true };
      case "response.incomplete":
        throw new AIError(
          response?.incomplete_details?.reason === "content_filter"
            ? "refused"
            : "truncated",
        );
      case "response.failed":
        throw coded(response?.error, "server");
      case "error":
        throw coded(rest.error ?? rest, "server");
    }
    if (rest.error) throw coded(rest.error, "server");
  },

  /** Claude */
  messages({ type, delta, error, content_block }) {
    if (type === "error") throw coded(error, "server");
    // another model goes on, and it begins its answer anew
    if (content_block?.type === "fallback") return { anew: true };
    if (type === "content_block_delta" && delta?.type === "text_delta")
      return { text: delta.text };
    const why = type === "message_delta" && delta?.stop_reason;
    if (!why) return;
    if (why !== "end_turn") throw stop(why);
    return { end: true };
  },

  /** LM Studio */
  chat({ error, choices }) {
    if (error) throw coded(error, "server");
    const [choice] = choices || [];
    if (choice?.delta?.refusal) throw new AIError("refused");
    const why = choice?.finish_reason;
    if (why && why !== "stop") throw stop(why);
    return { text: choice?.delta?.content, end: !!why };
  },

  ollama({ error, done, done_reason, message }) {
    if (error)
      throw new AIError(saysTooLong(String(error)) ? "toolong" : "server");
    if (done && done_reason === "length") throw new AIError("truncated");
    return { text: message?.content, end: !!done };
  },
} satisfies Record<string, Reader>;

/** Takes text as it arrives, cut anywhere, and keeps what was said so far. */
export class Answer {
  text = "";
  ended = false;
  private rest = "";

  constructor(
    private readonly read: Reader,
    /** `anew`: what was said before counts no longer */
    private readonly onText?: (piece: string, anew?: boolean) => void,
  ) {}

  add(piece: string) {
    const lines = (this.rest + piece).split("\n");
    this.rest = lines.pop()!;
    for (const line of lines) this.line(line);
  }

  /** Nothing more comes: the last line may have no end of its own. */
  close() {
    try {
      this.line(this.rest);
    } catch (e) {
      // half a line: it was cut off, and that is said anyway
      if (e instanceof AIError) throw e;
    }
  }

  private line(line: string) {
    const data = line.replace(/^data:/, "").trim();
    // names of events, comments that keep the line open, [DONE]
    if (this.ended || !data.startsWith("{")) return;
    const said = this.read(JSON.parse(data));
    if (said?.anew) {
      this.text = "";
      this.onText?.("", true);
    }
    if (said?.text) {
      this.text += said.text;
      this.onText?.(said.text);
    }
    this.ended = !!said?.end;
  }
}

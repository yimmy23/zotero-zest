import { sendPrivately } from "../core/http";
import { getSecret } from "../core/secrets";
import { clearTimeout, setTimeout } from "../utils/timers";
import { chatgptToken } from "./chatgpt";
import {
  isLocal,
  KEYED,
  localURL,
  modelOf,
  type RemoteService,
} from "./service";

/**
 * One question, one JSON answer. The model gets no tools and no way back into
 * Zotero; whatever it returns is checked by the task that asked.
 */

export type AIErrorKind =
  | "address"
  | "cancelled"
  | "eligible"
  | "format"
  | "key"
  | "model"
  | "network"
  | "quota"
  | "rate"
  | "refused"
  | "request"
  | "server"
  | "signin"
  | "toolong"
  | "truncated";

export class AIError extends Error {
  constructor(
    readonly kind: AIErrorKind,
    /** the service's own words, for a request it rejected */
    readonly detail = "",
  ) {
    super(kind);
  }
}

export interface Prompt {
  /** names the schema for services that want a name */
  name: string;
  system: string;
  input: string;
  schema: Record<string, unknown>;
}

const TIMEOUT = 5 * 60_000;
const MAX_OUTPUT = 16_000;

/** Rough on purpose: a CJK character is about one token, other text a quarter. */
export function estimateTokens(text: string): number {
  const wide = text.match(/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/g);
  const count = wide?.length ?? 0;
  return Math.ceil(count + (text.length - count) / 3.5);
}

export async function ask(
  service: RemoteService,
  prompt: Prompt,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new (
    (Zotero.getMainWindow() as any).AbortController as typeof AbortController
  )();
  const abort = () => controller.abort();
  if (signal?.aborted) throw new AIError("cancelled");
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, TIMEOUT);
  try {
    const model = modelOf(service) || (await firstModel(service));
    const request = await REQUESTS[service](model, prompt, controller.signal);
    const reply = await sendPrivately("POST", request.url, {
      headers: { "Content-Type": "application/json", ...request.headers },
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
    if (signal?.aborted) throw new AIError("cancelled");
    if (reply.status !== 200) throw failure(reply.status, reply.text);
    return parseJSON(request.read(reply.text));
  } catch (e) {
    if (signal?.aborted) throw new AIError("cancelled");
    throw e instanceof AIError ? e : new AIError("format");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

/** Chat replies often wrap the object in prose or a code fence. */
export function parseJSON(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new AIError("format");
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AIError("format");
  }
}

interface Request {
  url: string;
  headers?: Record<string, string>;
  body: Record<string, unknown>;
  /** the answer's text, or an AIError when the reply is not a finished one */
  read(text: string): string;
}

const REQUESTS: Record<
  RemoteService,
  (model: string, prompt: Prompt, signal: AbortSignal) => Promise<Request>
> = {
  openai: async (model, prompt) => ({
    url: "https://api.openai.com/v1/responses",
    headers: await headersFor("openai"),
    body: {
      ...responsesBody(model, prompt),
      store: false,
      max_output_tokens: MAX_OUTPUT,
    },
    read: (text) => readResponse(JSON.parse(text)),
  }),

  chatgpt: async (model, prompt) => ({
    url: "https://api.openai.com/v1/responses",
    headers: await headersFor("chatgpt"),
    // Plan usage accepts only streamed, unstored requests without a limit.
    body: { ...responsesBody(model, prompt), store: false, stream: true },
    read: readStream,
  }),

  claude: async (model, prompt) => {
    // Settings that models before the 5 family reject.
    const recent = /^claude-(opus|sonnet|haiku|fable)-5(-|$)/.test(model);
    const fallback = /^claude-(fable-5|opus-5|sonnet-5-[56])/.test(model);
    return {
      url: "https://api.anthropic.com/v1/messages",
      headers: {
        ...(await headersFor("claude")),
        ...(fallback && {
          "anthropic-beta": "server-side-fallback-2026-07-01",
        }),
      },
      body: {
        model,
        max_tokens: MAX_OUTPUT,
        system: prompt.system,
        messages: [{ role: "user", content: prompt.input }],
        output_config: {
          ...(recent && { effort: "medium" }),
          format: { type: "json_schema", schema: prompt.schema },
        },
        ...(fallback && { fallbacks: "default" }),
      },
      read: (text) => {
        const data = JSON.parse(text);
        if (data.stop_reason === "refusal") throw new AIError("refused");
        if (data.stop_reason === "max_tokens") throw new AIError("truncated");
        if (data.stop_reason === "model_context_window_exceeded")
          throw new AIError("toolong");
        if (data.stop_reason !== "end_turn") throw new AIError("format");
        return joined(data.content, "text");
      },
    };
  },

  deepseek: async (model, prompt) => ({
    url: "https://api.deepseek.com/chat/completions",
    headers: await headersFor("deepseek"),
    body: {
      model,
      messages: [
        // It only promises JSON, not this shape, so the shape is spelled out.
        { role: "system", content: withSchema(prompt) },
        { role: "user", content: prompt.input },
      ],
      response_format: { type: "json_object" },
      stream: false,
    },
    read: readChat,
  }),

  lmstudio: async (model, prompt) => ({
    url: `${address("lmstudio")}/v1/chat/completions`,
    body: {
      model,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.input },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: prompt.name, strict: true, schema: prompt.schema },
      },
      stream: false,
    },
    read: readChat,
  }),

  ollama: async (model, prompt, signal) => {
    const base = address("ollama");
    // Ollama drops what does not fit without saying so. Ask for enough room,
    // and refuse when the model itself has less.
    const needed =
      Math.ceil(estimateTokens(prompt.system + prompt.input) * 1.2) + 4096;
    const limit = await contextLimit(base, model, signal);
    if (limit && needed > limit) throw new AIError("toolong");
    return {
      url: `${base}/api/chat`,
      body: {
        model,
        messages: [
          { role: "system", content: withSchema(prompt) },
          { role: "user", content: prompt.input },
        ],
        format: prompt.schema,
        options: { num_ctx: Math.ceil(needed / 1024) * 1024 },
        stream: false,
      },
      read: (text) => {
        const data = JSON.parse(text);
        if (data.done_reason === "length") throw new AIError("truncated");
        if (!data.done) throw new AIError("format");
        return String(data.message?.content || "");
      },
    };
  },
};

export const withSchema = (prompt: Prompt) =>
  `${prompt.system}\n\nReply with one JSON object and nothing else. It must follow this JSON schema:\n${JSON.stringify(prompt.schema)}`;

function responsesBody(model: string, prompt: Prompt) {
  return {
    model,
    instructions: prompt.system,
    input: [{ role: "user", content: prompt.input }],
    text: {
      format: {
        type: "json_schema",
        name: prompt.name,
        strict: true,
        schema: prompt.schema,
      },
    },
  };
}

function readResponse(data: any): string {
  if (data?.status === "incomplete")
    throw new AIError(
      data.incomplete_details?.reason === "content_filter"
        ? "refused"
        : "truncated",
    );
  if (data?.status !== "completed") throw coded(data?.error?.code, "server");
  const parts = (data.output || []).flatMap((entry: any) =>
    entry?.type === "message" ? entry.content || [] : [],
  );
  if (parts.some((part: any) => part?.type === "refusal"))
    throw new AIError("refused");
  return joined(parts, "output_text");
}

/** Only `response.completed` means the answer is whole. */
export function readStream(text: string): string {
  let written = "";
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data || data === "[DONE]") continue;
    const event = JSON.parse(data);
    if (event.type === "response.output_text.delta") written += event.delta;
    else if (event.type === "error")
      throw coded(event.code ?? event.error?.code, "server");
    else if (/^response\.(failed|incomplete)$/.test(event.type))
      return readResponse(event.response);
    else if (event.type === "response.completed") {
      // The final event may leave the output list out.
      return event.response?.output?.length
        ? readResponse({ ...event.response, status: "completed" })
        : written;
    }
  }
  throw new AIError("network");
}

function readChat(text: string): string {
  const [choice] = JSON.parse(text).choices || [];
  if (choice?.message?.refusal || choice?.finish_reason === "content_filter")
    throw new AIError("refused");
  if (choice?.finish_reason === "length") throw new AIError("truncated");
  if (choice?.finish_reason === "insufficient_system_resource")
    throw new AIError("server");
  if (choice?.finish_reason !== "stop") throw new AIError("format");
  return String(choice.message?.content || "");
}

const joined = (parts: any[], type: string) =>
  (parts || [])
    .filter((part) => part?.type === type)
    .map((part) => String(part.text || ""))
    .join("");

function coded(code: unknown, otherwise: AIErrorKind): AIError {
  const name = String(code || "");
  if (name === "subscription_sharing_user_not_eligible")
    return new AIError("eligible");
  if (/usage_limit_exceeded|insufficient_quota/.test(name))
    return new AIError("quota");
  if (/rate_limit/.test(name)) return new AIError("rate");
  if (/context_length/.test(name)) return new AIError("toolong");
  return new AIError(otherwise);
}

/** What went wrong, in terms the reader can act on. */
function failure(status: number, text: string): AIError {
  let error: any;
  try {
    const data = JSON.parse(text);
    error = data?.error ?? data;
  } catch {
    // not JSON; the status says enough
  }
  const known = coded(error?.code ?? error?.type, "server");
  if (known.kind !== "server") return known;
  if (status === 0) return new AIError("network");
  if (status === 401 || status === 403) return new AIError("key");
  if (status === 402) return new AIError("quota");
  if (status === 404) return new AIError("model");
  if (status === 429) return new AIError("rate");
  if (status === 413) return new AIError("toolong");
  if (status >= 500) return new AIError("server");
  const words =
    typeof error === "string" ? error : String(error?.message || "");
  return /context|too long|maximum.*tokens/i.test(words)
    ? new AIError("toolong")
    : new AIError("request", words.slice(0, 200));
}

async function headersFor(
  service: "openai" | "chatgpt" | "claude" | "deepseek",
): Promise<Record<string, string>> {
  if (service === "chatgpt")
    return { Authorization: `Bearer ${await chatgptToken()}` };
  const key = await getSecret(KEYED[service]!);
  if (!key || !/^[!-~]+$/.test(key)) throw new AIError("key");
  return service === "claude"
    ? {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      }
    : { Authorization: `Bearer ${key}` };
}

function address(service: "ollama" | "lmstudio"): string {
  const url = localURL(service);
  if (!url) throw new AIError("address");
  return url;
}

async function contextLimit(
  base: string,
  model: string,
  signal: AbortSignal,
): Promise<number> {
  const reply = await sendPrivately("POST", `${base}/api/show`, {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
    signal,
  });
  if (reply.status !== 200) throw failure(reply.status, reply.text);
  const info = JSON.parse(reply.text).model_info || {};
  const key = Object.keys(info).find((name) => /\.context_length$/.test(name));
  return key ? Number(info[key]) || 0 : 0;
}

async function firstModel(service: RemoteService): Promise<string> {
  const [first] =
    isLocal(service) || service === "chatgpt" ? await listModels(service) : [];
  if (!first) throw new AIError("model");
  return first;
}

/** The models this account or computer offers. Costs nothing on any service. */
export async function listModels(service: RemoteService): Promise<string[]> {
  const url =
    service === "ollama"
      ? `${address("ollama")}/api/tags`
      : service === "lmstudio"
        ? `${address("lmstudio")}/v1/models`
        : service === "claude"
          ? "https://api.anthropic.com/v1/models?limit=100"
          : service === "deepseek"
            ? "https://api.deepseek.com/models"
            : "https://api.openai.com/v1/models";
  const reply = await sendPrivately("GET", url, {
    headers:
      service === "ollama" || service === "lmstudio"
        ? undefined
        : await headersFor(service),
  });
  if (reply.status !== 200) throw failure(reply.status, reply.text);
  try {
    const data = JSON.parse(reply.text);
    const entries: any[] = data.models ?? data.data ?? [];
    return entries
      .filter((entry) => !entry.visibility || entry.visibility === "list")
      .map((entry) => String(entry.slug ?? entry.id ?? entry.name ?? ""))
      .filter((id) => id && !/embed/i.test(id));
  } catch {
    throw new AIError("format");
  }
}

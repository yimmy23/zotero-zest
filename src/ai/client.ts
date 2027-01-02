import { sendPrivately, type PrivateReply } from "../core/http";
import { getSecret } from "../core/secrets";
import {
  isLocal,
  KEYED,
  localURL,
  type RemoteService,
  type Service,
} from "./service";
import {
  AIError,
  Answer,
  coded,
  READERS,
  saysTooLong,
  type Reader,
} from "./stream";

export { AIError, type AIErrorKind } from "./stream";

/**
 * One question, one JSON answer. The model gets no tools and no way back into
 * Zotero; whatever it returns is checked by the task that asked.
 */

export interface Prompt {
  /** names the schema for services that want a name */
  name: string;
  system: string;
  input: string;
  schema: { properties?: object; [key: string]: unknown };
}

const MAX_OUTPUT = 16_000;
/** a small model has less room, and without a limit it may never end */
const MAX_LOCAL_OUTPUT = 4096;
/** with less room than that an answer is likely to be cut off */
const LEAST_ANSWER = 1024;
/** a list of models comes at once or not at all */
const LIST_SILENCE = 5_000;

/**
 * Rough on purpose: a digit is about one token, and so is a character that is
 * neither Latin nor ASCII; of other text it takes about four.
 */
export function estimateTokens(text: string): number {
  const rest = text.replace(/\d|[^\p{Script=Latin}\p{ASCII}]/gu, "");
  return Math.ceil(text.length - rest.length + rest.length / 3.5);
}

export interface AskOptions {
  /** the one that the reader was told */
  model: string;
  signal?: AbortSignal;
  /**
   * new words of the answer, unchecked until it has ended well; `anew`: it
   * begins again with them
   */
  onText?: (piece: string, anew?: boolean) => void;
}

/**
 * The whole answer as text. Ends badly with an AIError, whatever arrived. It
 * chooses no model: what nobody has named to the reader is not asked.
 */
export async function ask(
  service: RemoteService,
  prompt: Prompt,
  { signal, model, onText }: AskOptions,
): Promise<string> {
  const stopped = () => {
    if (signal?.aborted) throw new AIError("cancelled");
  };
  try {
    stopped();
    if (!model) throw new AIError("model");
    const request = await REQUESTS[service](model, prompt, signal);
    stopped();
    const answer = new Answer(request.reader, onText);
    let heard = false;
    let wrong: unknown;
    const reply = await sendPrivately("POST", request.url, {
      headers: { "Content-Type": "application/json", ...request.headers },
      body: JSON.stringify({ ...request.body, stream: true }),
      signal,
      onText: (piece) => {
        heard = true;
        try {
          answer.add(piece);
        } catch (e) {
          wrong = e;
        }
        return !!wrong || answer.ended;
      },
    });
    stopped();
    if (wrong) throw wrong;
    if (reply.status === 200) answer.close();
    if (answer.ended) return answer.text;
    if (heard || reply.status === 200) throw new AIError("cut");
    throw failure(reply);
  } catch (e) {
    if (signal?.aborted) throw new AIError("cancelled");
    throw e instanceof AIError ? e : new AIError("format");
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
  reader: Reader;
}

/** What OpenAI and DeepSeek, which has a copy of that interface, both take. */
const responsesBody = (model: string, prompt: Prompt, more = {}) => ({
  model,
  instructions: prompt.system,
  input: [{ role: "user", content: prompt.input }],
  text: {
    format: {
      type: "json_schema",
      name: prompt.name,
      schema: prompt.schema,
      ...more,
    },
  },
  max_output_tokens: MAX_OUTPUT,
});

const REQUESTS: Record<
  RemoteService,
  (model: string, prompt: Prompt, signal?: AbortSignal) => Promise<Request>
> = {
  openai: async (model, prompt) => ({
    url: "https://api.openai.com/v1/responses",
    headers: await headersFor("openai"),
    body: {
      ...responsesBody(model, prompt, { strict: true }),
      store: false,
    },
    reader: READERS.responses,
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
      reader: READERS.messages,
    };
  },

  deepseek: async (model, prompt) => ({
    url: "https://api.deepseek.com/responses",
    headers: await headersFor("deepseek"),
    body: responsesBody(model, prompt),
    reader: READERS.responses,
  }),

  lmstudio: async (model, prompt, signal) => {
    const base = address("lmstudio");
    const size = sizeOf(prompt);
    const limit = await loadedContext(base, model, signal);
    if (limit && size + LEAST_ANSWER > limit) throw new AIError("nofit");
    return {
      url: `${base}/v1/chat/completions`,
      body: {
        model,
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.input },
        ],
        max_tokens: limit
          ? Math.min(MAX_LOCAL_OUTPUT, limit - size)
          : MAX_LOCAL_OUTPUT,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: prompt.name,
            strict: true,
            schema: prompt.schema,
          },
        },
      },
      reader: READERS.chat,
    };
  },

  ollama: async (model, prompt, signal) => {
    const base = address("ollama");
    // Ask for enough room, and refuse when the model itself has less.
    const needed = sizeOf(prompt) + MAX_LOCAL_OUTPUT;
    const limit = await contextLimit(base, model, signal);
    if (limit && needed > limit) throw new AIError("nofit");
    return {
      url: `${base}/api/chat`,
      body: {
        model,
        messages: [
          { role: "system", content: withSchema(prompt) },
          { role: "user", content: prompt.input },
        ],
        format: prompt.schema,
        // Thinking took a small model ten times as long for the same answer.
        think: false,
        // Left to itself it drops what does not fit without saying so.
        truncate: false,
        shift: false,
        options: {
          num_ctx: Math.ceil(needed / 1024) * 1024,
          num_predict: MAX_LOCAL_OUTPUT,
        },
      },
      reader: READERS.ollama,
    };
  },
};

/** what a model on this computer has to read, and some room for the guess */
const sizeOf = (prompt: Prompt) =>
  Math.ceil(estimateTokens(withSchema(prompt) + prompt.input) * 1.2);

export const withSchema = (prompt: Prompt) =>
  `${prompt.system}\n\nReply with one JSON object and nothing else. It must follow this JSON schema:\n${JSON.stringify(prompt.schema)}`;

/** What went wrong, in terms the reader can act on. */
function failure({ status, text, wait }: PrivateReply): AIError {
  let error: any;
  try {
    const data = JSON.parse(text);
    error = data?.error ?? data;
  } catch {
    // not JSON; the status says enough
  }
  const words =
    typeof error === "string" ? error : String(error?.message || "");
  const known = coded(error, "server", wait);
  if (known.kind !== "server") return known;
  if (status === 0) return new AIError("network");
  if (status === 401 || status === 403) return new AIError("key");
  if (status === 402 || /reached your specified/.test(words))
    return new AIError("quota");
  if (status === 404) return new AIError("model");
  if (status === 429) return new AIError("rate", "", wait);
  if (status === 413) return new AIError("toolong");
  // Ollama says it with a 500
  if (saysTooLong(words)) return new AIError("toolong");
  return status >= 500
    ? new AIError("server")
    : new AIError("request", words.slice(0, 200));
}

/** It goes by a key and has none yet: there is nothing to ask it with. */
export async function lacksKey(service: Service): Promise<boolean> {
  const secret = KEYED[service];
  return !!secret && !(await getSecret(secret));
}

async function headersFor(
  service: "openai" | "claude" | "deepseek",
): Promise<Record<string, string>> {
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
  signal?: AbortSignal,
): Promise<number> {
  const reply = await sendPrivately("POST", `${base}/api/show`, {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
    signal,
  });
  if (reply.status !== 200) throw failure(reply);
  const info = JSON.parse(reply.text).model_info || {};
  const key = Object.keys(info).find((name) => /\.context_length$/.test(name));
  return key ? Number(info[key]) || 0 : 0;
}

/**
 * How much the model reads as it is loaded now, or at most when it isn't; 0
 * where LM Studio doesn't say, as versions before 0.4.
 */
async function loadedContext(
  base: string,
  model: string,
  signal?: AbortSignal,
): Promise<number> {
  const reply = await sendPrivately("GET", `${base}/api/v1/models`, {
    silence: LIST_SILENCE,
    signal,
  });
  try {
    for (const one of JSON.parse(reply.text).models) {
      const loaded: any[] = one.loaded_instances ?? [];
      const mine = loaded.find(({ id }) => id === model);
      if (!mine && one.key !== model) continue;
      const { context_length } = (mine ?? loaded[0])?.config ?? {};
      return Number(context_length ?? one.max_context_length) || 0;
    }
  } catch {
    // another version: LM Studio itself says when it is too much
  }
  return 0;
}

/** What is offered when the settings name no model. */
export async function firstModel(service: RemoteService): Promise<string> {
  const [first] = isLocal(service) ? await listModels(service) : [];
  if (!first) throw new AIError("model");
  return first;
}

const isCloudName = (name: string) => /[:-]cloud$/i.test(name);

/**
 * Whether Ollama hands this model's questions on to its cloud: that one has
 * the same local address as all others. `undefined` when it doesn't say.
 */
export async function inOllamaCloud(
  model: string,
): Promise<boolean | undefined> {
  if (isCloudName(model)) return true;
  try {
    return (await modelsOf("ollama")).find(
      ({ id }) => id === model || id === `${model}:latest`,
    )?.away;
  } catch {
    return undefined;
  }
}

/** The models this account or computer offers. Costs nothing on any service. */
export const listModels = async (service: RemoteService) =>
  (await modelsOf(service)).map(({ id }) => id);

export interface Model {
  id: string;
  /** Ollama hands its questions on to its cloud */
  away: boolean;
}

/** The newest first where the service says how old they are. */
export async function modelsOf(service: RemoteService): Promise<Model[]> {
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
    silence: LIST_SILENCE,
    headers:
      service === "ollama" || service === "lmstudio"
        ? undefined
        : await headersFor(service),
  });
  if (reply.status !== 200) throw failure(reply);
  try {
    const data = JSON.parse(reply.text);
    const entries: any[] = data.models ?? data.data ?? [];
    return entries
      .sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0))
      .map((entry) => ({
        id: String(entry.id ?? entry.name ?? ""),
        away:
          service === "ollama" &&
          (!!entry.remote_host || isCloudName(String(entry.name))),
      }))
      .filter(({ id }) => id && !/embed/i.test(id));
  } catch {
    throw new AIError("format");
  }
}

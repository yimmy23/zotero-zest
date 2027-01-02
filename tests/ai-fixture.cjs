/** What each service sends while it answers, as its documentation shows it. */
const sse = (events) =>
  events
    .map((data) =>
      typeof data === "string"
        ? `${data}\n\n`
        : `event: ${data.type ?? "message"}\ndata: ${JSON.stringify(data)}\n\n`,
    )
    .join("");
const unnamed = (events) =>
  events.map((data) => `data: ${JSON.stringify(data)}\n\n`).join("");
const lines = (events) =>
  events.map((data) => `${JSON.stringify(data)}\n`).join("");
const halves = (text) => {
  const at = Math.ceil(text.length / 2);
  return [text.slice(0, at), text.slice(at)];
};

const SERVICES = {
  openai: {
    start: sse([
      { type: "response.created", response: { status: "in_progress" } },
      { type: "response.output_item.added", item: { type: "reasoning" } },
    ]),
    words: (text) =>
      sse(
        halves(text).map((delta) => ({
          type: "response.output_text.delta",
          delta,
        })),
      ),
    end: sse([
      { type: "response.output_text.done", text: "said already" },
      {
        type: "response.completed",
        response: { status: "completed", usage: { total_tokens: 9 } },
      },
    ]),
    bad: {
      truncated: sse([
        {
          type: "response.incomplete",
          response: { incomplete_details: { reason: "max_output_tokens" } },
        },
      ]),
      refused: sse([{ type: "response.refusal.delta", delta: "I can't" }]),
      server: sse([
        {
          type: "response.failed",
          response: { error: { code: "server_error", message: "x" } },
        },
      ]),
      rate: sse([{ type: "error", code: "rate_limit_exceeded", message: "x" }]),
    },
  },
  claude: {
    start: sse([
      { type: "message_start", message: { content: [], stop_reason: null } },
      { type: "content_block_start", index: 0, content_block: {} },
      { type: "ping" },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "thinking_delta", thinking: "{hm" },
      },
      { type: "something_new", delta: { text: "no" } },
    ]),
    words: (text) =>
      sse(
        halves(text).map((part) => ({
          type: "content_block_delta",
          index: 1,
          delta: { type: "text_delta", text: part },
        })),
      ),
    end: sse([
      { type: "message_delta", delta: { stop_reason: "end_turn" } },
      { type: "message_stop" },
    ]),
    bad: {
      truncated: sse([
        { type: "message_delta", delta: { stop_reason: "max_tokens" } },
      ]),
      refused: sse([
        { type: "message_delta", delta: { stop_reason: "refusal" } },
      ]),
      toolong: sse([
        {
          type: "message_delta",
          delta: { stop_reason: "model_context_window_exceeded" },
        },
      ]),
      server: sse([
        { type: "error", error: { type: "overloaded_error", message: "x" } },
      ]),
    },
  },
  lmstudio: {
    start: unnamed([{ choices: [{ delta: { role: "assistant" } }] }]),
    words: (text) =>
      unnamed(
        halves(text).map((content) => ({
          choices: [{ delta: { content }, finish_reason: null }],
        })),
      ),
    end: `${unnamed([{ choices: [{ delta: {}, finish_reason: "stop" }] }])}data: [DONE]\n\n`,
    bad: {
      truncated: unnamed([
        { choices: [{ delta: {}, finish_reason: "length" }] },
      ]),
      server: unnamed([{ error: { message: "The model has crashed" } }]),
    },
  },
  ollama: {
    start: lines([
      {
        message: { role: "assistant", content: "", thinking: "{" },
        done: false,
      },
    ]),
    words: (text) =>
      lines(
        halves(text).map((content) => ({ message: { content }, done: false })),
      ),
    // the last line has no end of its own
    end: '{"message":{"content":""},"done":true,"done_reason":"stop"}',
    bad: {
      truncated:
        '{"message":{"content":""},"done":true,"done_reason":"length"}\n',
      server: '{"error":"an error was encountered while running the model"}\n',
    },
  },
};
SERVICES.deepseek = {
  ...SERVICES.openai,
  start: `: keep-alive\n\n: keep-alive\n\n${SERVICES.openai.start}`,
};

const serviceAt = (url) =>
  /openai\.com/.test(url)
    ? "openai"
    : /anthropic/.test(url)
      ? "claude"
      : /deepseek/.test(url)
        ? "deepseek"
        : /\/api\/chat$/.test(url)
          ? "ollama"
          : "lmstudio";

/** A whole answer of the service at this address. */
function answers(url, text) {
  const { start, words, end } = SERVICES[serviceAt(url)];
  return { body: start + words(text) + end };
}

module.exports = { SERVICES, answers };

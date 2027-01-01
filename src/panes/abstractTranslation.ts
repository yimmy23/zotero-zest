import { config } from "../../package.json";
import { http } from "../core/http";
import { clearTimeout, setTimeout } from "../utils/timers";

export interface AbstractTranslationResult {
  kind: "ok" | "error" | "throttled" | "unreachable" | "cancelled";
  text?: string;
  provider?: string;
}

interface Provider {
  id: string;
  label: string;
  api?: object;
  translate?: (...args: any[]) => Promise<unknown>;
}

interface Direction {
  from: string;
  to: string;
}

const bingURL = ({ from, to }: Direction) =>
  `https://edge.microsoft.com/translate/translatetext?from=${from}&to=${to}` +
  "&isEnterpriseClient=false";
const MAX_SOURCE = 40_000;
const MAX_RESULT = 80_000;
const MAX_CACHE = 32;
const MAX_PENDING = 4;
const TIMEOUT = 30_000;
const CACHE_TTL = 60 * 60 * 1000;
let generation = 0;
const completed = new Map<
  string,
  { text: string; at: number; translate: Provider["translate"] }
>();
const pending = new Map<
  string,
  {
    consumers: Set<() => boolean>;
    promise: Promise<AbstractTranslationResult>;
  }
>();
const cooldown = new Map<
  string,
  { until: number; kind: "error" | "throttled" | "unreachable" }
>();
const cancellations = new Set<() => void>();

function provider(): Provider {
  try {
    const api = (Zotero as any).PDFTranslate?.api;
    if (typeof api?.translate === "function")
      return {
        id: "pdftranslate",
        label: "Translate for Zotero",
        api,
        translate: api.translate,
      };
  } catch {
    // A missing/disabled plugin is not a configured provider failure.
  }
  return { id: "bing", label: "Microsoft Translator" };
}

const base = (language: string) => language.split("-")[0].toLowerCase();
const LATIN: Readonly<Record<string, string>> = {
  de: "de-DE",
  es: "es-ES",
  fr: "fr-FR",
  it: "it-IT",
  nl: "nl-NL",
  pl: "pl-PL",
  pt: "pt-PT",
};

/** The text's own language: its script decides, the item's field only hints. */
function sourceLanguage(text: string, hint = ""): string {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const letters = count(/\p{L}/gu) || 1;
  if (count(/[\u3040-\u30ff]/g) / letters > 0.1) return "ja-JP";
  if (count(/[\uac00-\ud7af]/g) / letters > 0.3) return "ko-KR";
  if (count(/[\u3400-\u9fff]/g) / letters > 0.3) return "zh-CN";
  if (count(/[\u0400-\u04ff]/g) / letters > 0.3) return "ru-RU";
  // Databases often store an English abstract for a paper in another language.
  if (count(/\b(?:the|of|and|with|were|was)\b/gi) >= 3) return "en-US";
  return LATIN[base(hint)] ?? "en-US";
}

/**
 * Into the language the reader uses: the one chosen in Translate for Zotero,
 * else Zotero's own. A text already in that language goes the other way.
 */
export function translationDirection(text: string, hint?: string): Direction {
  const from = sourceLanguage(text, hint);
  const wanted: unknown[] = [];
  try {
    if (provider().api)
      wanted.push(
        Zotero.Prefs.get(
          "extensions.zotero.ZoteroPDFTranslate.targetLanguage",
          true,
        ),
      );
    wanted.push(Zotero.locale);
  } catch {
    // The defaults below still give a usable direction.
  }
  wanted.push("zh-CN", "en-US");
  const to = wanted.find(
    (language): language is string =>
      typeof language === "string" &&
      /^[a-z]{2,3}(-[\w-]+)?$/i.test(language) &&
      base(language) !== base(from),
  )!;
  return { from, to };
}

/** Discovery is read-only. No translation runs until translateAbstract is called. */
export function translationProvider(): { id: string; label: string } {
  const { id, label } = provider();
  return { id, label };
}

function plainText(raw: unknown, max: number): string | undefined {
  if (typeof raw !== "string" || raw.length > max) return undefined;
  // Treat all markup-looking content literally; never parse a translation as HTML.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(raw))
    return undefined;
  const text = raw.replace(/\r\n?/g, "\n").trim();
  return text || undefined;
}

const BING_HEADINGS: Readonly<Record<string, string>> = {
  background: "背景",
  methods: "方法",
  results: "结果",
  conclusions: "结论",
  objective: "目的",
  objectives: "目的",
};

function bingSource(text: string, { from, to }: Direction): string {
  if (base(from) !== "en" || base(to) !== "zh") return text;
  // A standalone "Results" was observed to become "election results". Keep
  // known section labels unambiguous while sending the full body once, in
  // context. Same-line prose, drug names and statistical expressions stay exact.
  return text.replace(
    /^([\t ]*)(Background|Methods|Results|Conclusions|Objectives?)([\t ]*[:：]?[\t ]*)$/gim,
    (_, before: string, heading: string, after: string) =>
      before + BING_HEADINGS[heading.toLowerCase()] + after,
  );
}

/** Bound uncancellable third-party tasks and discard results after cancellation. */
function bounded(
  task: Promise<AbstractTranslationResult>,
  valid: () => boolean,
): Promise<AbstractTranslationResult> {
  return new Promise((resolve) => {
    const deadline = Date.now() + TIMEOUT;
    let timer: number | undefined;
    let settled = false;
    const finish = (result: AbstractTranslationResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cancellations.delete(cancel);
      resolve(valid() ? result : { kind: "cancelled" });
    };
    const cancel = () => finish({ kind: "cancelled" });
    const check = () => {
      if (!valid()) return cancel();
      if (Date.now() >= deadline) return finish({ kind: "unreachable" });
      timer = setTimeout(check, 200);
    };
    cancellations.add(cancel);
    task.then(finish, () => finish({ kind: "error" }));
    check();
  });
}

async function requestTranslation(
  selected: Provider,
  text: string,
  direction: Direction,
  valid: () => boolean,
): Promise<AbstractTranslationResult> {
  if (!valid()) return { kind: "cancelled" };
  try {
    let translated: unknown;
    if (selected.translate) {
      // Official custom API: no itemID and explicit languages avoid item-field
      // inference/writes. Never inspect/log the secret-bearing task on failure.
      const task = (await selected.translate.call(selected.api, text, {
        pluginID: config.addonID,
        langfrom: direction.from,
        langto: direction.to,
      })) as { status?: unknown; result?: unknown } | null;
      if (task?.status !== "success") return { kind: "error" };
      translated = task.result;
    } else {
      const response = await http.requestResult("POST", bingURL(direction), {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([bingSource(text, direction)]),
        responseType: "json",
        secret: true,
        noCache: true,
        retries: 0,
        timeout: 20_000,
        shouldContinue: valid,
      });
      if (response.kind !== "ok")
        return {
          kind: response.kind === "not-found" ? "error" : response.kind,
        };
      const rows = response.value;
      if (!Array.isArray(rows) || rows.length !== 1) return { kind: "error" };
      if (!Array.isArray(rows[0]?.translations)) return { kind: "error" };
      translated = rows[0]?.translations?.[0]?.text;
    }
    const result = plainText(translated, MAX_RESULT);
    return result
      ? { kind: "ok", text: result, provider: selected.label }
      : { kind: "error" };
  } catch {
    // Provider errors may contain request bodies, task secrets or credentials.
    return { kind: valid() ? "error" : "cancelled" };
  }
}

/** Explicit user action only. Memory cache, never Zotero fields or disk storage. */
export async function translateAbstract(
  source: string,
  options: { shouldContinue?: () => boolean; language?: string } = {},
): Promise<AbstractTranslationResult> {
  const selected = provider();
  const epoch = generation;
  const valid = () => {
    try {
      const current = provider();
      return (
        epoch === generation &&
        addon.data.alive &&
        options.shouldContinue?.() !== false &&
        current.id === selected.id &&
        current.translate === selected.translate
      );
    } catch {
      return false;
    }
  };
  if (!valid()) return { kind: "cancelled" };
  const text = plainText(source, MAX_SOURCE);
  if (!text) return { kind: "error" };
  // Keep the entire source in the key: equal prefixes are not equal abstracts.
  const direction = translationDirection(text, options.language);
  const key = `${selected.id}\0${direction.from}\0${direction.to}\0${source}`;
  const hit = completed.get(key);
  if (
    hit &&
    hit.translate === selected.translate &&
    Date.now() - hit.at < CACHE_TTL
  ) {
    completed.delete(key);
    completed.set(key, hit);
    return { kind: "ok", text: hit.text, provider: selected.label };
  }
  completed.delete(key);
  const backoff = cooldown.get(selected.id);
  if (backoff && backoff.until > Date.now()) return { kind: backoff.kind };
  let job = pending.get(key);
  if (!job || ![...job.consumers].some((consumer) => consumer())) {
    if (!job && pending.size >= MAX_PENDING) return { kind: "throttled" };
    const consumers = new Set([valid]);
    const wanted = () => [...consumers].some((consumer) => consumer());
    job = {
      consumers,
      promise: Promise.resolve().then(async () => {
        const result = await bounded(
          requestTranslation(selected, text, direction, wanted),
          wanted,
        );
        if (!wanted()) return { kind: "cancelled" };
        if (result.kind === "ok" && result.text) {
          completed.set(key, {
            text: result.text,
            at: Date.now(),
            translate: selected.translate,
          });
          while (completed.size > MAX_CACHE)
            completed.delete(completed.keys().next().value!);
        } else if (
          result.kind === "error" ||
          result.kind === "unreachable" ||
          result.kind === "throttled"
        ) {
          cooldown.set(selected.id, {
            kind: result.kind,
            until: Date.now() + (result.kind === "throttled" ? 30_000 : 5_000),
          });
        }
        return result;
      }),
    };
    pending.set(key, job);
  } else job.consumers.add(valid);
  try {
    const result = await job.promise;
    return valid() ? { ...result } : { kind: "cancelled" };
  } catch {
    return { kind: valid() ? "error" : "cancelled" };
  } finally {
    job.consumers.delete(valid);
    if (!job.consumers.size && pending.get(key) === job) pending.delete(key);
  }
}

/** Release sensitive source/result memory and invalidate all pending consumers. */
export function stopAbstractTranslations(): void {
  generation++;
  completed.clear();
  pending.clear();
  for (const cancel of [...cancellations]) cancel();
}

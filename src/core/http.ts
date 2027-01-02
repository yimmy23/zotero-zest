import { getNumPref, getPref } from "../utils/prefs";
import { lasting } from "../kit/lasting";
import { setTimeout, clearTimeout } from "../utils/timers";
import { enter, keepQuiet, limitOf, type Limit } from "../kit/limits";

/**
 * HTTP layer shared by all metadata sources.
 *
 * - de-duplicates identical in-flight requests
 * - memory cache with TTL (bounded, LRU eviction)
 * - limits per service that are kept together with Refs (kit/limits)
 * - host-wide backoff on 429, bounded retries for 5xx / transport failures
 * - body/null compatibility API plus explicit failure outcomes for batch callers
 */

export interface RequestOptions {
  headers?: Record<string, string>;
  body?: string;
  responseType?: "json" | "text";
  /** cache time-to-live in ms; 0 disables caching. Default: pref cacheTTLHours */
  ttl?: number;
  timeout?: number;
  retries?: number;
  noCache?: boolean;
  /**
   * Safe stand-in for the URL in OUR log lines. Set it whenever the real URL
   * carries a credential; requests that set it are never cached, because the
   * cache is keyed by URL and would hold the secret in memory.
   */
  displayURL?: string;
  /**
   * The request carries a credential. It is sent with a bare XMLHttpRequest
   * instead of `Zotero.HTTP.request`, because Zotero logs every request URL to
   * the debug console and its redaction only covers `key=`. "header": it is in
   * a header and nowhere else, so the answer may be cached under the URL.
   */
  secret?: boolean | "header";
  /** Rechecked when a queued request is about to run and after every await. */
  shouldContinue?: () => boolean;
  /** Record service-wide signals even when this consumer was cancelled. */
  observeResponse?: (status: number, value: any) => void;
}

export interface HttpResult<T = any> {
  kind:
    "ok" | "not-found" | "throttled" | "unreachable" | "error" | "cancelled";
  value: T | null;
  status: number;
}

interface TransportResult {
  status: number;
  value: any;
  retryAfter?: string | null;
}

function permitted(options: RequestOptions): boolean {
  try {
    return options.shouldContinue?.() !== false;
  } catch {
    return false;
  }
}

function retryAfterMs(raw: string | null | undefined): number {
  if (!raw) return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

interface CacheEntry {
  t: number;
  ttl: number;
  v: any;
  bytes: number;
}

const MAX_CACHE_ENTRIES = 500;
const MAX_ENTRY_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_BYTES = 50 * 1024 * 1024;
const DEFAULT_TIMEOUT = 15000;
/** never sleep longer than this on a Retry-After, however big it says */
const MAX_RETRY_WAIT = 60000;
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/** longer than this a request doesn't stand in line */
const MAX_WAIT = 60_000;

const NULL_TTL = 10 * 60 * 1000;

/** hide credentials in anything we log or use as a cache key */
export function redactURL(url: string): string {
  // compound names too: access_token, client_secret, x_api_key, …
  return url.replace(
    /([?&])([a-z0-9_-]*(?:secret|api_?key|apikey|token|password|passwd|mailto)[a-z0-9_-]*)=[^&#]*/gi,
    "$1$2=***",
  );
}

class Http {
  private cache = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<any>>();

  private defaultTTL() {
    return getNumPref("network.cacheTTLHours", 168) * 3600 * 1000;
  }

  /** requests that wait, by what they wait for: the first one goes first */
  private lines = new Map<string, Promise<unknown>>();

  /**
   * Wait for a place. Refs asks the same services from the same address, so
   * the places are counted for both (kit/limits). Undefined: not any more.
   */
  private async place(
    limit: Limit,
    wanted: () => boolean,
  ): Promise<(() => void) | undefined> {
    const line = `${limit.host || "default"} ${limit.kind}`;
    const before = this.lines.get(line);
    const turn = (async () => {
      await before;
      const since = Date.now();
      while (wanted() && Date.now() - since < MAX_WAIT) {
        const entered = enter(limit);
        if (entered.wait === undefined) return entered.leave;
        await Zotero.Promise.delay(entered.wait);
      }
      return undefined;
    })();
    this.lines.set(line, turn);
    try {
      return await turn;
    } finally {
      if (this.lines.get(line) === turn) this.lines.delete(line);
    }
  }

  private cacheGet(key: string) {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.t > entry.ttl) {
      this.cache.delete(key);
      this.cacheBytes -= entry.bytes;
      return undefined;
    }
    // LRU: refresh position
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.v;
  }

  private cacheBytes = 0;

  private cacheSet(key: string, v: any, ttl: number) {
    if (ttl <= 0) return;
    let bytes: number;
    try {
      bytes = typeof v === "string" ? v.length : JSON.stringify(v)?.length || 0;
    } catch {
      bytes = 0;
    }
    if (bytes > MAX_ENTRY_BYTES) return;
    const previous = this.cache.get(key);
    if (previous) {
      this.cacheBytes -= previous.bytes;
      this.cache.delete(key);
    }
    while (
      this.cache.size >= MAX_CACHE_ENTRIES ||
      this.cacheBytes + bytes > MAX_CACHE_BYTES
    ) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cacheBytes -= this.cache.get(oldest)?.bytes || 0;
      this.cache.delete(oldest);
    }
    this.cache.set(key, { t: Date.now(), ttl, v, bytes });
    this.cacheBytes += bytes;
  }

  /**
   * Hosts that told us to back off (429 / 5xx with retries exhausted, or a
   * Retry-After we refused to honour) and when the back-off ends; plus the
   * moment of the last transport failure (offline, timeout). Batch callers
   * read these to stop instead of burning the rest of a batch on refusals.
   */
  private throttledUntil = new Map<string, number>();
  private lastTransportFailure = 0;
  private transportFailures = new Map<string, number>();

  /** hosts where every try of a request failed to connect, and until when
   * a request to them gets one try instead of three */
  private unreachableUntil = new Map<string, number>();

  private lastTry(url: string, attempt: number, maxRetries: number): boolean {
    const host = hostOf(url);
    if (
      attempt < maxRetries &&
      (this.unreachableUntil.get(host) || 0) <= Date.now()
    )
      return false;
    this.unreachableUntil.set(host, Date.now() + 60_000);
    return true;
  }

  private noteTransportFailure(url: string) {
    this.lastTransportFailure = Date.now();
    this.transportFailures.set(hostOf(url), this.lastTransportFailure);
  }

  /** ms until `url`'s host may be asked again; 0 when it is fine */
  throttledFor(url: string, { host } = limitOf(url)): number {
    const until = this.throttledUntil.get(host) || 0;
    return Math.max(0, until - Date.now());
  }

  /** true when a request, its retries included, got through to nobody in the
   * last minute and nothing has since */
  recentlyUnreachable(url?: string): boolean {
    const last = url
      ? this.transportFailures.get(hostOf(url))
      : this.lastTransportFailure;
    return last !== undefined && Date.now() - last < 60_000;
  }

  /**
   * One request, answered with the HTTP status only (0 = could not connect).
   * For "is this key valid?" checks in Settings: nothing is cached, nothing is
   * logged, the headers may carry a key.
   */
  probe(
    url: string,
    headers: Record<string, string> = {},
    timeout = 10000,
  ): Promise<number> {
    return new Promise((resolve) => {
      try {
        const xhr = new (lasting().XMLHttpRequest)();
        xhr.open("GET", url, true);
        xhr.timeout = timeout;
        for (const [k, v] of Object.entries(headers))
          xhr.setRequestHeader(k, v);
        xhr.onload = () => resolve(xhr.status);
        xhr.onerror = () => resolve(0);
        xhr.ontimeout = () => resolve(0);
        xhr.send();
      } catch {
        resolve(0);
      }
    });
  }

  async request<T = any>(
    method: "GET" | "POST",
    url: string,
    options: RequestOptions = {},
  ): Promise<T | null> {
    const result = await this.requestResult<T>(method, url, options);
    return result.kind === "ok" ? result.value : null;
  }

  /** Keep transport failures distinct from a source's genuine missing record. */
  async requestResult<T = any>(
    method: "GET" | "POST",
    url: string,
    options: RequestOptions = {},
  ): Promise<HttpResult<T>> {
    if (!permitted(options))
      return { kind: "cancelled", value: null, status: 0 };
    const key = `${method} ${redactURL(url)} ${options.body || ""}`;
    // a URL with a secret must never be a key of the shared cache — today's
    // call sites also pass noCache, but the flag alone has to be enough
    if (options.noCache || options.displayURL || options.secret === true) {
      return this.doRequest(method, url, options);
    }
    const cached = this.cacheGet(key);
    if (cached !== undefined) return cached;
    // A caller-specific lifetime must not cancel another caller's request.
    // It can still reuse/cache completed public responses safely.
    const pending = !options.shouldContinue && this.inflight.get(key);
    if (pending) return pending;
    const promise = this.doRequest(method, url, options)
      .then((result) => {
        if (result.kind === "ok") {
          this.cacheSet(key, result, options.ttl ?? this.defaultTTL());
        } else if (result.kind === "not-found" && options.ttl !== 0) {
          // Only a genuine missing record is a negative-cache candidate.
          this.cacheSet(key, result, NULL_TTL);
        }
        return result;
      })
      .finally(() => {
        if (this.inflight.get(key) === promise) this.inflight.delete(key);
      });
    if (!options.shouldContinue) this.inflight.set(key, promise);
    return promise;
  }

  private async doRequest(
    method: "GET" | "POST",
    url: string,
    options: RequestOptions,
  ): Promise<HttpResult> {
    const limit = limitOf(url, !!options.secret);
    const maxRetries = options.retries ?? 2;
    for (let attempt = 0; ; attempt++) {
      if (!permitted(options))
        return { kind: "cancelled", value: null, status: 0 };
      if (this.throttledFor(url, limit))
        return { kind: "throttled", value: null, status: 429 };
      const leave = await this.place(
        limit,
        () => permitted(options) && !this.throttledFor(url, limit),
      );
      // every path that falls through to the delay assigns retryWait first
      let retryWait!: number;
      try {
        if (!permitted(options))
          return { kind: "cancelled", value: null, status: 0 };
        if (this.throttledFor(url, limit))
          return { kind: "throttled", value: null, status: 429 };
        const out = options.secret
          ? await rawRequest(method, url, options)
          : await publicRequest(method, url, options);
        const status = out.status;
        const asked = retryAfterMs(out.retryAfter) || 1000 * 2 ** attempt;
        const cancelled = !permitted(options);
        // Cancellation belongs to a consumer. Server back-off still applies
        // to every queued consumer and must survive discarding this body.
        if (
          status === 429 ||
          (status >= 500 &&
            (cancelled || attempt >= maxRetries || asked > MAX_RETRY_WAIT))
        ) {
          const until = Date.now() + Math.max(asked, 30_000);
          this.throttledUntil.set(limit.host, until);
          keepQuiet(limit.host, until);
        }
        if (status !== 0) {
          // it answers again: nobody has to wait for the minute to pass
          this.unreachableUntil.delete(hostOf(url));
          this.transportFailures.delete(hostOf(url));
        }
        try {
          options.observeResponse?.(status, out.value);
        } catch {
          // A source observer must not change transport classification.
        }
        if (cancelled) return { kind: "cancelled", value: null, status };
        if (status >= 200 && status < 300) {
          return {
            kind: out.value === null ? "error" : "ok",
            value: out.value,
            status,
          };
        }
        if (status === 429 || status >= 500 || status === 0) {
          // A rate limit applies to all that is counted together (kit/limits),
          // not just this DOI. Return immediately so the batch stops and queued
          // requests see the block.
          if (
            status !== 429 &&
            (status === 0
              ? !this.lastTry(url, attempt, maxRetries)
              : attempt < maxRetries) &&
            asked <= MAX_RETRY_WAIT
          ) {
            retryWait = asked;
            ztoolkit.log(
              `[http] ${status} ${options.displayURL ?? redactURL(url)}, retry in ${retryWait}ms`,
            );
          } else {
            // retries exhausted, or a server asking us to wait an hour: back
            // off from this host and tell callers so a batch can stop
            if (status === 0) this.noteTransportFailure(url);
            ztoolkit.log(
              `[http] ${status} ${options.displayURL ?? redactURL(url)} — backing off`,
            );
            return {
              kind: status === 0 ? "unreachable" : "throttled",
              value: null,
              status,
            };
          }
        } else {
          ztoolkit.log(
            `[http] ${method} ${options.displayURL ?? redactURL(url)} -> ${status}`,
          );
          return {
            kind: status === 404 || status === 410 ? "not-found" : "error",
            value: null,
            status,
          };
        }
      } catch {
        if (!permitted(options))
          return { kind: "cancelled", value: null, status: 0 };
        if (!this.lastTry(url, attempt, maxRetries)) {
          retryWait = 1000 * 2 ** attempt;
        } else {
          this.noteTransportFailure(url);
          ztoolkit.log(
            `[http] ${method} ${options.displayURL ?? redactURL(url)} failed`,
          );
          return { kind: "unreachable", value: null, status: 0 };
        }
      } finally {
        leave?.();
      }
      await Zotero.Promise.delay(retryWait);
    }
  }
}

/**
 * Both transports return status and body so credentials never change error
 * classification. Only the non-secret transport uses Zotero's logging helper.
 */
async function publicRequest(
  method: "GET" | "POST",
  url: string,
  options: RequestOptions,
): Promise<TransportResult> {
  const xhr = await Zotero.HTTP.request(method, url, {
    headers: options.headers,
    body: options.body,
    responseType: options.responseType ?? "json",
    timeout: options.timeout ?? DEFAULT_TIMEOUT,
    successCodes: false,
  });
  return {
    status: xhr.status,
    retryAfter: xhr.getResponseHeader?.("Retry-After"),
    // responseText throws once responseType is "json".
    value:
      (options.responseType ?? "json") === "json"
        ? (xhr.response ?? null)
        : (xhr.response ?? xhr.responseText ?? null),
  };
}

async function rawRequest(
  method: "GET" | "POST",
  url: string,
  options: RequestOptions,
): Promise<TransportResult> {
  const parse = (text: string) => {
    if ((options.responseType ?? "json") !== "json") return text;
    try {
      return JSON.parse(text || "null");
    } catch {
      return null;
    }
  };

  return new Promise((resolve) => {
    try {
      const xhr = new (lasting().XMLHttpRequest)();
      xhr.open(method, url, true);
      xhr.timeout = options.timeout ?? DEFAULT_TIMEOUT;
      for (const [k, v] of Object.entries(options.headers || {})) {
        xhr.setRequestHeader(k, v);
      }
      xhr.onload = () => {
        resolve({
          status: xhr.status,
          value: parse(xhr.responseText ?? ""),
          retryAfter: xhr.getResponseHeader?.("Retry-After"),
        });
      };
      xhr.onerror =
        xhr.ontimeout =
        xhr.onabort =
          () => resolve({ status: 0, value: null });
      xhr.send(options.body ?? undefined);
    } catch {
      resolve({ status: 0, value: null });
    }
  });
}

const MAX_REPLY_BYTES = 4 * 1024 * 1024;
/** so long without one byte, and the connection is taken for dead */
const SILENCE = 5 * 60_000;

export interface PrivateReply {
  /** 0: nobody answered, or the connection broke off */
  status: number;
  /** empty when the pieces were handed on as they came */
  text: string;
  /** ms the service asks to wait before the next request */
  wait: number;
}

/**
 * One request that carries a credential and may take minutes: no retry, no
 * cache, no log line, no redirect that could take the key elsewhere. The caller
 * reads the status and the body itself; a transport failure is status 0.
 *
 * With `onText` the body of a good answer is handed on while it arrives, cut
 * anywhere but inside a character. Answering true ends it there. Aborting the
 * signal closes the connection, so that the service stops as well.
 */
export async function sendPrivately(
  method: "GET" | "POST",
  url: string,
  options: {
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    silence?: number;
    onText?: (piece: string) => boolean;
  } = {},
): Promise<PrivateReply> {
  const { signal, onText, silence = SILENCE } = options;
  const controller = new (lasting().AbortController)();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  let timer: number | undefined;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(abort, silence);
  };
  let wait = 0;
  try {
    heard();
    const res = await fetch(url, {
      method,
      headers: options.headers,
      body: options.body,
      signal: controller.signal,
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    wait = retryAfterMs(res.headers.get("Retry-After"));
    const hand = res.status === 200 ? onText : undefined;
    const reader = res.body?.getReader() as
      ReadableStreamDefaultReader<Uint8Array> | undefined;
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    for (;;) {
      heard();
      const { done, value } = (await reader?.read()) ?? { done: true };
      size += value?.length ?? 0;
      if (size > MAX_REPLY_BYTES) throw new Error("too much");
      const piece = decoder.decode(value, { stream: !done });
      if (!hand) text += piece;
      else if (piece && hand(piece)) break;
      if (done) break;
    }
    return { status: res.status, text, wait };
  } catch {
    return { status: 0, text: "", wait };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    // whatever is still open is not wanted any more
    abort();
  }
}

export const http = new Http();

/**
 * Polite-pool email for Crossref — empty when the user has not given one.
 * Callers must then omit the parameter entirely: sending a constant fake
 * address is not what the polite pool asks for, and it would make every Zest
 * user look like one client.
 */
export function politeEmail(): string {
  return ((getPref("network.email") as string) || "").trim();
}

/** `?mailto=…` when the user set an address, otherwise nothing */
export function politeParam(prefix: "?" | "&" = "&"): string {
  const email = politeEmail();
  return email ? `${prefix}mailto=${encodeURIComponent(email)}` : "";
}

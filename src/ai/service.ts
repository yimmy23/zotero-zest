import type { FluentMessageId } from "../../typings/i10n";
import type { SecretName } from "../core/secrets";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";

/**
 * Which AI service the reader chose. Off by default. Zest connects through an
 * API: with the reader's own key, or to a model on their computer. "paste"
 * connects to nothing: the reader carries the prompt to a chat and the reply
 * back, and it goes through the same checks as an API reply.
 */

/** in the order they are offered; the first one is the default */
export const SERVICES = [
  "openai",
  "claude",
  "deepseek",
  "ollama",
  "lmstudio",
  "paste",
] as const;
export type Service = (typeof SERVICES)[number];
export type RemoteService = Exclude<Service, "paste">;

export const SERVICE_LABELS: Record<Service, FluentMessageId> = {
  openai: "ai-service-openai",
  claude: "ai-service-claude",
  deepseek: "ai-service-deepseek",
  ollama: "ai-service-ollama",
  lmstudio: "ai-service-lmstudio",
  paste: "ai-service-paste",
};

/** What is asked: no model where none is known. */
export interface Choice {
  service: Service;
  model: string;
}

/** As short as it can be where the model's name stands beside it. */
export const serviceName = (service: Service) =>
  getString(SERVICE_LABELS[service]).replace(/ API$/, "");

/** the services that take an API key, and the login each one is stored under */
export const KEYED: Partial<Record<Service, SecretName>> = {
  openai: "openai",
  claude: "claude",
  deepseek: "deepseek",
};

export const aiEnabled = () => getPref("ai.enable") === true;

export function currentService(): Service {
  const value = getPref("ai.service") as Service;
  return SERVICES.includes(value) ? value : SERVICES[0];
}

export const isLocal = (service: Service) =>
  service === "ollama" || service === "lmstudio";

export const modelOf = (service: RemoteService): string =>
  String(getPref(`ai.model.${service}`) || "").trim();

/**
 * The address of a model on this computer or the local network. Plain HTTP is
 * accepted only there: a paper sent over it must not cross the internet.
 */
export function localURL(service: "ollama" | "lmstudio"): string | undefined {
  try {
    const url = new URL(String(getPref(`ai.url.${service}`) || "").trim());
    if (url.username || url.password || url.search || url.hash) return;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const near =
      host === "localhost" ||
      host === "::1" ||
      host.endsWith(".local") ||
      /^(127|10)\.\d+\.\d+\.\d+$/.test(host) ||
      /^192\.168\.\d+\.\d+$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && near))
      return;
    return `${url.origin}${url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "")}`;
  } catch {
    return undefined;
  }
}

/** The address is this computer, not another one in the network. */
export const isHere = (url: string) =>
  /^(localhost|127\.|\[::1\])/.test(new URL(url).host);

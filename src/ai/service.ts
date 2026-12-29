import type { FluentMessageId } from "../../typings/i10n";
import type { SecretName } from "../core/secrets";
import { getPref } from "../utils/prefs";

/**
 * Which AI service the reader chose. Off by default; "paste" needs no key at
 * all: the prompt goes to any chat the reader already subscribes to, and the
 * reply comes back through the same checks as an API reply.
 */

export const SERVICES = [
  "paste",
  "chatgpt",
  "openai",
  "claude",
  "deepseek",
  "ollama",
  "lmstudio",
] as const;
export type Service = (typeof SERVICES)[number];
export type RemoteService = Exclude<Service, "paste">;

export const SERVICE_LABELS: Record<Service, FluentMessageId> = {
  paste: "ai-service-paste",
  chatgpt: "ai-service-chatgpt",
  openai: "ai-service-openai",
  claude: "ai-service-claude",
  deepseek: "ai-service-deepseek",
  ollama: "ai-service-ollama",
  lmstudio: "ai-service-lmstudio",
};

/** the services that take an API key, and the login each one is stored under */
export const KEYED: Partial<Record<Service, SecretName>> = {
  openai: "openai",
  claude: "claude",
  deepseek: "deepseek",
};

export const aiEnabled = () => getPref("ai.enable") === true;

export function currentService(): Service {
  const value = getPref("ai.service") as Service;
  return SERVICES.includes(value) ? value : "paste";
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

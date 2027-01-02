import { http, type HttpResult, type RequestOptions } from "./http";
import { getSecret } from "./secrets";

/** A key that OpenAlex doesn't know: as if there were none, until it changes. */
let refused = "";

/**
 * The one way to ask OpenAlex. A single record costs nothing, so it is asked
 * for without the key: a wrong one can't get in the way, and nobody has to
 * unlock the login manager. A list takes a little of the day's allowance, which
 * without a key is small and shared by everyone behind the same address.
 */
export async function askOpenAlex<T = any>(
  path: string,
  options: RequestOptions = {},
): Promise<HttpResult<T>> {
  const ask = (withKey?: RequestOptions) =>
    http.requestResult<T>("GET", `https://api.openalex.org/${path}`, {
      responseType: "json",
      ...options,
      ...withKey,
    });
  const isList = /^[a-z]+\?/.test(path);
  const key = isList ? await getSecret("openAlexApiKey") : "";
  if (!key || key === refused) return ask();
  const result = await ask({
    headers: { Authorization: `Bearer ${key}` },
    secret: "header",
  });
  if (result.status !== 401 && result.status !== 403) return result;
  // 403: not activated yet. That can change, so only a 401 is remembered.
  if (result.status === 401) refused = key;
  return ask();
}

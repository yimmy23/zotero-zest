import { http, type HttpResult, type RequestOptions } from "./http";
import { getSecret } from "./secrets";

/**
 * The one way to ask OpenAlex. A single record costs nothing. A list takes a
 * little of the day's allowance, which without a key is small and shared by
 * everyone behind the same address.
 */
export async function askOpenAlex<T = any>(
  path: string,
  options: RequestOptions = {},
): Promise<HttpResult<T>> {
  const key = await getSecret("openAlexApiKey");
  return http.requestResult<T>("GET", `https://api.openalex.org/${path}`, {
    responseType: "json",
    ...options,
    ...(key && {
      headers: { Authorization: `Bearer ${key}` },
      secret: "header" as const,
    }),
  });
}

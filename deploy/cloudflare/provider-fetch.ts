import { validateCustomProviderBaseUrl } from "../../src/server/ai/provider-url";
/** global_fetch_strictly_public enforces resolved-address filtering in the runtime.
 * No Node dispatcher/DNS shim: redirects are rejected and never followed. */
export async function fetchAiProvider(url: string, init: RequestInit = {}): Promise<Response> {
  const parsed = new URL(url);
  const suffix = ["/chat/completions", "/models"].find(path => parsed.pathname.endsWith(path));
  if (!suffix) throw new Error("AI_ENDPOINT_NOT_ALLOWED");
  validateCustomProviderBaseUrl(url.slice(0, -suffix.length), []);
  const response = await fetch(url, { ...init, redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel(); throw new Error("AI_REDIRECT_FORBIDDEN");
  }
  return response;
}

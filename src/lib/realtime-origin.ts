/** Exact origins only. No wildcard Supabase access in CSP. */
export function realtimeConnectSources(rawUrl: string | undefined): string[] {
  if (!rawUrl) return [];
  try {
    const url = new URL(rawUrl);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return [];
    return [url.origin, `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`];
  } catch { return []; }
}

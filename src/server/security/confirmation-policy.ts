/** Explicit API allowlist: ordinary entry, navigation, sign-out and MFA recovery stay accessible. */
export function requiresConfirmationPin(method: string, pathname: string): boolean {
  let path: string;
  try { path = decodeURIComponent(pathname).replace(/\/+$/, "").toLowerCase(); } catch { return true; }
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return false;
  if (path === "/api/v1/account" && method === "DELETE") return true;
  if (path === "/api/v1/auth/sign-out-all" && method === "POST") return true;
  if (path === "/api/v1/auth/mfa/unenroll" && method === "POST") return true;
  if (path === "/api/v1/auth/mfa/recovery-codes" && method === "POST") return true;
  if (/^\/api\/v1\/ownership-transfers\/[^/]+\/accept$/.test(path)) return true;
  if (/^\/api\/v1\/spaces\/[^/]+$/.test(path)) return method === "DELETE";
  if (/^\/api\/v1\/spaces\/[^/]+\/(?:archive|unarchive|restore|leave|ownership-transfers|invitations(?:\/[^/]+\/rotate)?|members\/[^/]+)$/.test(path)) return true;
  if (/^\/api\/v1\/spaces\/[^/]+\/ai\/(?:settings|providers|credential|auto-execute|quota)$/.test(path)) return true;
  if (/^\/api\/v1\/spaces\/[^/]+\/integrations\/google-sheets(?:\/(?:authorize|destination|settings|picker-token))?$/.test(path)) return true;
  if (/^\/api\/v1\/spaces\/[^/]+\/expenses\/[^/]+$/.test(path)) return method === "DELETE";
  return false;
}

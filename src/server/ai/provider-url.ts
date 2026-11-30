import net from "node:net";

export interface ApprovedProviderEntry {
  id: string;
  base_url: string;
  label?: string;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "metadata.google.internal"
  ) {
    return true;
  }
  // Reject any IPv4 or IPv6 literal per docs/07
  if (net.isIP(lower) !== 0) {
    return true;
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(lower) || lower.includes(":")) {
    return true;
  }
  return false;
}

/**
 * Validates and canonicalizes an OpenAI-compatible provider base URL against
 * the operator-approved registry. Rejects HTTP, non-443 ports, userinfo, query,
 * fragment, path traversal, IP literals, loopback/metadata hosts, and unapproved origins.
 */
export function validateApprovedProviderBaseUrl(
  rawUrl: string,
  registry: readonly ApprovedProviderEntry[]
): {
  canonicalBaseUrl: string;
  providerRegistryId: string;
  origin: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("INVALID_PROVIDER_URL");
  }
  // Reject raw path traversal before URL normalization swallows `..`
  if (/(?:^|\/)\.\.(?:\/|$)/.test(trimmed) || trimmed.includes("\\")) {
    throw new Error("INVALID_PROVIDER_URL");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("INVALID_PROVIDER_URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("INVALID_PROVIDER_URL: HTTPS required");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("INVALID_PROVIDER_URL: userinfo forbidden");
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    throw new Error("INVALID_PROVIDER_URL: query/fragment forbidden");
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    throw new Error("INVALID_PROVIDER_URL: port must be 443");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error("AI_ENDPOINT_NOT_ALLOWED");
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  const canonicalBaseUrl = `${parsed.origin}${cleanPath}`;

  const matched = registry.find((entry) => {
    const entryCanonical = entry.base_url.trim().replace(/\/+$/, "");
    return entryCanonical === canonicalBaseUrl;
  });

  if (!matched) {
    throw new Error("AI_ENDPOINT_NOT_ALLOWED");
  }

  return {
    canonicalBaseUrl,
    providerRegistryId: matched.id,
    origin: parsed.origin,
  };
}

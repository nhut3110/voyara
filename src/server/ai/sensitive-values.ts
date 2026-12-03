/** Defense in depth for common literal/encoded credential echoes. The upstream itself is a trust boundary. */
export function sensitiveVariants(values: readonly string[]) {
  return [
    ...new Set(
      values
        .filter((value) => value.length >= 6)
        .flatMap((value) => [
          value,
          encodeURIComponent(value),
          Buffer.from(value).toString("base64"),
          Buffer.from(value).toString("base64url"),
          Buffer.from(value).toString("hex"),
          Buffer.from(value).toString("hex").toUpperCase(),
        ]),
    ),
  ].sort((a, b) => b.length - a.length);
}

/** Origin is disclosed to authorized members for provider consent, but is never model output. */
export function providerPrivateValues(baseUrl: string) {
  const parsed = new URL(baseUrl);
  return [...new Set([baseUrl, parsed.origin, parsed.hostname])];
}
function compactProtectedText(text: string) {
  let value = text
    .normalize("NFKC")
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (_, hex: string, decimal: string) =>
      String.fromCodePoint(
        Math.min(0x10ffff, parseInt(hex || decimal, hex ? 16 : 10)),
      ),
    );
  for (let i = 0; i < 2; i++) {
    try {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    } catch {
      break;
    }
  }
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
/** Detect delimiter/zero-width/encoding obfuscation without forwarding any prefix first. */
export function containsProtectedAiValue(
  text: string,
  values: readonly string[],
) {
  const candidates = sensitiveVariants(values);
  if (candidates.some((v) => text.includes(v))) return true;
  const compact = compactProtectedText(text);
  return candidates.some((value) => {
    const needle = compactProtectedText(value);
    return needle.length >= 12 && compact.includes(needle);
  });
}

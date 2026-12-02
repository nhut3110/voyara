/** Defense in depth for common literal/encoded credential echoes. The upstream itself is a trust boundary. */
export function sensitiveVariants(values: readonly string[]) {
  return [...new Set(values.filter((value) => value.length >= 6).flatMap((value) => [
    value, encodeURIComponent(value), Buffer.from(value).toString("base64"), Buffer.from(value).toString("base64url"), Buffer.from(value).toString("hex"), Buffer.from(value).toString("hex").toUpperCase(),
  ]))].sort((a, b) => b.length - a.length);
}

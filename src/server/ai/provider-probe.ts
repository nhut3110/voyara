/** A 200 status alone is not proof of tool calling. Validate the forced probe result. */
export function isSuccessfulToolProbe(value: unknown): boolean {
  const completion = value as {
    choices?: Array<{
      message?: {
        tool_calls?: Array<{
          type?: unknown;
          function?: { name?: unknown; arguments?: unknown };
        }>;
      };
    }>;
  };
  const calls = completion?.choices?.[0]?.message?.tool_calls;
  if (!Array.isArray(calls) || calls.length !== 1) return false;
  const call = calls[0];
  if (
    call?.type !== "function" ||
    call.function?.name !== "get_space_context" ||
    typeof call.function.arguments !== "string"
  )
    return false;
  try {
    const args = JSON.parse(call.function.arguments);
    return (
      args !== null &&
      typeof args === "object" &&
      !Array.isArray(args) &&
      Object.keys(args).length === 0
    );
  } catch {
    return false;
  }
}

export async function readProbeJson(
  response: Response,
  maxBytes = 128 * 1024,
): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("EMPTY_PROBE_RESPONSE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("PROBE_RESPONSE_TOO_LARGE");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

import { sensitiveVariants, containsProtectedAiValue } from "./sensitive-values";
import { hasTechnicalAssistantPayload } from "@/lib/assistant-display";
import { sanitizeProviderTextOutput } from "./proposal-normalizer";

export type ProviderToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};
type Delta = {
  content?: unknown;
  reasoning?: unknown;
  reasoning_content?: unknown;
  tool_calls?: Array<{
    index?: number;
    id?: string;
    function?: { name?: string; arguments?: string };
  }>;
};

/** Bounded OpenAI-compatible SSE reader; handles arbitrary transport chunk boundaries. */
export async function readProviderStream(
  response: Response,
  secret: string,
  onText: (text: string) => void,
  onThinking: () => void,
  onReasoning?: (text: string) => void,
  privateValues: string[] = [],
  options: { deferText?: boolean } = {},
) {
  const protectedValues = [secret, ...privateValues];
  const holdLength = Math.max(96, ...sensitiveVariants(protectedValues).map((value) => value.length + 8));
  const reader = response.body?.getReader();
  if (!reader) throw new Error("AI_EMPTY_STREAM");
  const decoder = new TextDecoder();
  let buffer = "",
    bytes = 0,
    raw = "",
    sent = 0,
    usage = 0,
    thinking = false,
    finished = false;
  let reasoningRaw = "",
    reasoningSent = "";
  const emitReasoning = (flush: boolean) => {
    let end = flush
      ? reasoningRaw.length
      : Math.max(0, reasoningRaw.length - holdLength);
    if (!flush) while (end > 0 && !/\s/.test(reasoningRaw[end - 1]!)) end--;
    const safe = sanitizeProviderTextOutput(reasoningRaw.slice(0, end), protectedValues);
    if (safe.startsWith(reasoningSent))
      onReasoning?.(safe.slice(reasoningSent.length));
    reasoningSent = safe;
  };
  const calls = new Map<number, ProviderToolCall>();
  const emitSafe = (flush: boolean) => {
    if (options.deferText) return;
    if (hasTechnicalAssistantPayload(raw)) return;
    // Keep a suffix at least as long as the active key, and never emit part of a token.
    // This prevents a credential split across provider chunks from reaching the client.
    const hold = holdLength;
    const limit = flush ? raw.length : Math.max(0, raw.length - hold);
    let end = limit;
    if (!flush && end < raw.length) {
      while (end > sent && !/\s/.test(raw[end - 1]!)) end--;
    }
    if (end <= sent) return;
    // Sanitize the full prefix so token boundaries and credentials are handled consistently.
    const previous = sanitizeProviderTextOutput(raw.slice(0, sent), protectedValues);
    const next = sanitizeProviderTextOutput(raw.slice(0, end), protectedValues);
    if (next.startsWith(previous)) onText(next.slice(previous.length));
    sent = end;
  };
  const consume = (event: string) => {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    if (data === "[DONE]") {
      finished = true;
      return;
    }
    const frame = JSON.parse(data) as {
      error?: unknown;
      usage?: { total_tokens?: number };
      choices?: Array<{ delta?: Delta }>;
    };
    if (frame.error) throw new Error("AI_STREAM_PROVIDER_ERROR");
    if (frame.usage?.total_tokens !== undefined) {
      const reported = frame.usage.total_tokens;
      if (!Number.isSafeInteger(reported) || reported < 0 || reported > 1_000_000_000) throw new Error("AI_INVALID_USAGE");
      usage = reported;
    }
    const delta = frame.choices?.[0]?.delta;
    if (!delta) return;
    if ((delta.reasoning || delta.reasoning_content) && !thinking) {
      thinking = true;
      onThinking();
    }
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === "string" && onReasoning) {
      reasoningRaw += reasoning;
      if (reasoningRaw.length > 16000)
        throw new Error("AI_REASONING_TOO_LARGE");
      emitReasoning(false);
    }
    if (typeof delta.content === "string") {
      raw += delta.content;
      if (raw.length > 32000) throw new Error("AI_STREAM_TOO_LARGE");
      emitSafe(false);
    }
    for (const part of delta.tool_calls ?? []) {
      const index = part.index ?? 0;
      if (!Number.isInteger(index) || index < 0 || index >= 1024)
        throw new Error("AI_STREAM_INVALID_TOOL");
      const call = calls.get(index) ?? {
        id: "",
        type: "function" as const,
        function: { name: "", arguments: "" },
      };
      if (part.id) call.id += part.id;
      if (part.function?.name) call.function.name += part.function.name;
      if (part.function?.arguments)
        call.function.arguments += part.function.arguments;
      if (
        call.function.arguments.length > 65536 ||
        call.function.name.length > 200 ||
        call.id.length > 256
      )
        throw new Error("AI_STREAM_INVALID_TOOL");
      calls.set(index, call);
    }
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024 * 1024) throw new Error("AI_STREAM_TOO_LARGE");
      buffer += decoder.decode(value, { stream: true });
      let match: RegExpExecArray | null;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        consume(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
        if (finished) { buffer = ""; break; }
      }
      if (finished) break;
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
    if (!finished) throw new Error("AI_STREAM_INCOMPLETE");
    if (options.deferText && containsProtectedAiValue(raw, protectedValues)) throw new Error("AI_CREDENTIAL_ECHO_BLOCKED");
    emitSafe(true);
    emitReasoning(true);
    return {
      reasoning: sanitizeProviderTextOutput(reasoningRaw, protectedValues),
      content: sanitizeProviderTextOutput(raw, protectedValues),
      toolCalls: [...calls.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, call]) => call),
      usage,
    };
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

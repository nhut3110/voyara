import { sensitiveVariants } from "./sensitive-values";
import { ALLOWED_AI_TOOL_NAMES } from "./tool-validator";
import type { ProviderToolCall } from "./provider-stream";
/** Never forward unvalidated names or a credential echoed through tool arguments. */
export function assertSafeProviderToolCalls(
  calls: ProviderToolCall[],
  secret: string,
  privateValues: string[] = [],
) {
  for (const call of calls) {
    if (!ALLOWED_AI_TOOL_NAMES.has(call.function.name))
      throw new Error("AI_UNSAFE_TOOL_RESPONSE");
    let decoded = call.function.arguments;
    try {
      decoded = JSON.stringify(JSON.parse(decoded));
    } catch {
      /* Existing argument validator handles malformed JSON. */
    }
    if (
      sensitiveVariants([secret, ...privateValues]).some((value) =>
        decoded.includes(value) || call.function.arguments.includes(value) || call.id.includes(value))
    )
      throw new Error("AI_CREDENTIAL_ECHO_BLOCKED");
  }
}

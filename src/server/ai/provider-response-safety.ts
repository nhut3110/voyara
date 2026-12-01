import { ALLOWED_AI_TOOL_NAMES } from "./tool-validator";
import type { ProviderToolCall } from "./provider-stream";
/** Never forward unvalidated names or a credential echoed through tool arguments. */
export function assertSafeProviderToolCalls(
  calls: ProviderToolCall[],
  secret: string,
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
      secret &&
      (decoded.includes(secret) || call.function.arguments.includes(secret))
    )
      throw new Error("AI_CREDENTIAL_ECHO_BLOCKED");
  }
}

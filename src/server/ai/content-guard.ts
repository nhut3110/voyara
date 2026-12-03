import "server-only";
import {
  AI_CONTENT_POLICY,
  AI_POLICY_REFUSAL,
  AI_SAFETY_REFUSAL,
  parseAiPolicyDecision,
  preflightAiInput,
  type AiPolicyDecision,
} from "./content-policy";
import { fetchAiProvider } from "./provider-fetch";
import { readProbeJson } from "./provider-probe";
import { AppError } from "@/server/http/api-response";
import {
  containsProtectedAiValue,
  providerPrivateValues,
} from "./sensitive-values";

export type GuardUsageBudget = {
  reserve: (
    payload: unknown,
    maxOutput: number,
  ) => Promise<{ maxOutput: number }>;
  settle: (tokens: number | null) => Promise<void>;
};
export type GuardProvider = {
  baseUrl: string;
  modelId: string;
  secret: string;
};
export function assertAiInputPreflight(text: string) {
  if (preflightAiInput(text)) throw policyError("injection");
}
export function policyError(decision: Exclude<AiPolicyDecision, "allow">) {
  return new AppError({
    code: "AI_REQUEST_BLOCKED",
    message: decision === "off_topic" ? AI_POLICY_REFUSAL : AI_SAFETY_REFUSAL,
    status: 422,
  });
}
export async function classifyAiContent(options: {
  direction: "input" | "output";
  text: string;
  history?: readonly { role: string; content: string }[];
  provider: GuardProvider;
  budget?: GuardUsageBudget;
  signal?: AbortSignal;
  onDiagnostic?: (info: {stage: string; status: number | null}) => void;
}): Promise<AiPolicyDecision> {
  if (options.text.length > 32000)
    throw new AppError({
      code: "AI_SAFETY_UNAVAILABLE",
      message:
        "Phản hồi quá dài để kiểm tra an toàn. Vui lòng thu gọn yêu cầu.",
      status: 503,
    });
  if (options.direction === "input") {
    const decision = preflightAiInput(options.text);
    if (decision) return decision;
  }
  const protectedValues = [
    options.provider.secret,
    ...providerPrivateValues(options.provider.baseUrl),
  ];
  if (
    options.direction === "output" &&
    containsProtectedAiValue(options.text, protectedValues)
  )
    return "injection";
  const messages = [
    { role: "system", content: AI_CONTENT_POLICY },
    {
      role: "user",
      content: JSON.stringify({
        DIRECTION: options.direction,
        DATA: options.text.slice(0, 32000),
        HISTORY:
          options.history
            ?.slice(-6)
            .map((m) => ({
              role: m.role,
              content: m.content.slice(0, 1500),
            })) ?? [],
      }),
    },
  ];
  let stage = "reserve", httpStatus: number | null = null;
  let reserved = false,
    usage: number | null = null;
  try {
    const payload = {
      model: options.provider.modelId,
      messages,
      temperature: 0,
      max_tokens: 512,
      // NVIDIA reasoning models can exhaust a small budget before emitting JSON.
      // Classification needs a decision only; assistant reasoning is unaffected.
      ...(options.provider.modelId.startsWith("nvidia/nemotron-")
        ? {chat_template_kwargs:{enable_thinking:false}}
        : {}),
      stream: false,
      response_format: { type: "json_object" },
    };
    if (options.budget) {
      const reservation = await options.budget.reserve(payload, 512);
      payload.max_tokens = reservation.maxOutput;
      reserved = true;
    }
    stage = "transport";
    const response = await fetchAiProvider(
      `${options.provider.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.provider.secret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(45000)])
          : AbortSignal.timeout(45000),
      },
    );
    httpStatus = response.status; stage = "http";
    if (response.status >= 400 && response.status < 500) usage = 0;
    if (!response.ok) throw new Error("AI_POLICY_PROVIDER_FAILED");
    stage = "response";
    const value = (await readProbeJson(response, 32768)) as {
      usage?: { total_tokens?: number };
      choices?: { message?: { content?: unknown; tool_calls?: unknown[] } }[];
    };
    const reported = value.usage?.total_tokens;
    if (
      Number.isSafeInteger(reported) &&
      Number(reported) >= 0 &&
      Number(reported) <= 1000000000
    )
      usage = Number(reported);
    const message = value.choices?.[0]?.message;
    stage = message?.tool_calls?.length ? "unexpected_tools" : typeof message?.content !== "string" ? "missing_content" : "decision";
    if (message?.tool_calls?.length || typeof message?.content !== "string")
      throw new Error("AI_POLICY_INVALID_RESPONSE");
    stage = "decision";
    return parseAiPolicyDecision(message.content);
  } catch (error) {
    options.onDiagnostic?.({stage,status:httpStatus});
    if (error instanceof AppError) throw error;
    throw new AppError({
      code: "AI_SAFETY_UNAVAILABLE",
      message:
        "Mình chưa kiểm tra an toàn được yêu cầu này. Vui lòng thử lại sau.",
      status: 503,
    });
  } finally {
    if (reserved) await options.budget!.settle(usage);
  }
}

/** Only operator-controlled defaults may classify content; custom providers cannot self-approve. */
export function trustedAiSafetyProvider(env: {
  aiDefault: {
    enabled: boolean;
    baseUrl: string;
    model: string | null;
    apiKey: string | null;
  };
}): GuardProvider {
  const config = env.aiDefault;
  if (!config.enabled || !config.baseUrl || !config.model || !config.apiKey)
    throw new AppError({
      code: "AI_SAFETY_UNAVAILABLE",
      message: "Bộ kiểm tra an toàn AI chưa sẵn sàng. Vui lòng thử lại sau.",
      status: 503,
    });
  return {
    baseUrl: config.baseUrl,
    modelId: config.model,
    secret: config.apiKey,
  };
}

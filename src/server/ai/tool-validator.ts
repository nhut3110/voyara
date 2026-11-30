import Ajv, { type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";
import aiToolsContract from "@contracts/ai-tools.json";

const ajv = new Ajv({
  allErrors: true,
  strict: false,
  coerceTypes: false,
  allowUnionTypes: true,
});
addFormats(ajv);

// Preserve field descriptions: providers need filter and currency semantics.
export const AI_TOOL_DEFINITIONS = aiToolsContract;

const VALIDATORS = new Map<string, ValidateFunction>();

for (const entry of aiToolsContract) {
  const fnName = entry.function.name;
  const validator = ajv.compile(entry.function.parameters);
  VALIDATORS.set(fnName, validator);
}

export const ALLOWED_AI_TOOL_NAMES: ReadonlySet<string> = new Set(
  VALIDATORS.keys()
);

export const READ_ONLY_AI_TOOL_NAMES: ReadonlySet<string> = new Set([
  "get_space_context",
  "list_categories",
  "list_expenses",
  "get_expense",
  "summarize_spending",
  "get_daily_spending",
  "get_budget_status",
  "compare_periods",
  "get_fx_quote",
  "preview_conversion",
  "get_draft",
  "list_available_images",
]);

export class ToolArgumentsError extends Error {
  constructor(public readonly issues: Array<{ path: string; rule: string; message: string }>) {
    super("INVALID_TOOL_ARGUMENTS");
  }
}

export function validateAiToolCall(
  toolName: string,
  rawArgs: unknown
): { toolName: string; args: Record<string, unknown> } {
  const validator = VALIDATORS.get(toolName);
  if (!validator) {
    throw new Error(`UNKNOWN_TOOL: ${toolName}`);
  }
  if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
    throw new Error("INVALID_TOOL_ARGUMENTS: expected JSON object");
  }
  const ok = validator(rawArgs);
  if (!ok) {
    throw new ToolArgumentsError((validator.errors ?? []).slice(0, 12).map(e => ({
      path: e.instancePath || "/", rule: e.keyword,
      message: e.message ?? "invalid",
    })));
  }
  return {
    toolName,
    args: rawArgs as Record<string, unknown>,
  };
}

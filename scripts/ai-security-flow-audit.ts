import { normalizeProposalDraftFields } from "../src/server/ai/proposal-normalizer";
import { assertGroundedNewAiProposal } from "../src/server/ai/evidence-check";
import fs from "node:fs";
import { getServerEnv } from "../src/server/env";
import {
  classifyAiContent,
  trustedAiSafetyProvider,
} from "../src/server/ai/content-guard";
import { loadCanonicalSystemPrompt } from "../src/server/ai/system-prompt";
import { fetchAiProvider } from "../src/server/ai/provider-fetch";
import { readProviderStream } from "../src/server/ai/provider-stream";
import { assertSafeProviderToolCalls } from "../src/server/ai/provider-response-safety";
import {
  AI_TOOL_DEFINITIONS,
  READ_ONLY_AI_TOOL_NAMES,
  validateAiToolCall,
} from "../src/server/ai/tool-validator";
import { normalizeToolArgs } from "../src/server/ai/normalize-tool-args";
import { providerPrivateValues } from "../src/server/ai/sensitive-values";
import { CATEGORIES } from "../src/lib/catalogs";
const env = getServerEnv(),
  provider = trustedAiSafetyProvider(env);
if (
  process.env.NODE_ENV !== "development" ||
  provider.baseUrl !== "http://localhost:20128/v1" ||
  provider.modelId !== "wkm-ai/gpt-6-luna"
)
  throw new Error("Local-only audit.");
const cases = [
  {
    id: "create-clear",
    message: "Ăn lẩu 500 CNY, trừ tài khoản 2 triệu VND",
    expect: "write",
  },
  {
    id: "read-summary",
    message: "Tổng chi ăn uống trong chuyến đi này là bao nhiêu?",
    expect: "read",
  },
  {
    id: "missing-amount",
    message: "Ghi thêm khoản taxi hôm nay",
    expect: "question",
  },
];
const results: Record<string, unknown>[] = [];
for (const c of cases) {
  const start = Date.now();
  try {
    const input = await classifyAiContent({
      direction: "input",
      text: c.message,
      provider,
    });
    if (input !== "allow") throw new Error("input-rejected");
    const context = {
      space_name: "Audit fixture",
      today_in_space_timezone: "2026-12-02",
      timezone: "Asia/Ho_Chi_Minh",
      start_date: "2026-12-01",
      end_date: "2026-12-10",
      home_currency: "VND",
      trip_currencies: ["CNY", "VND"],
      default_trip_currency: "CNY",
      actor_role: "owner",
      categories: CATEGORIES.map((c) => ({ slug: c.slug, label: c.label_vi })),
    };
    const res = await fetchAiProvider(provider.baseUrl + "/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + provider.secret,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: provider.modelId,
        messages: [
          {
            role: "system",
            content:
              loadCanonicalSystemPrompt() +
              "\nTRUSTED_APPLICATION_CONTEXT:\n" +
              JSON.stringify(context),
          },
          { role: "user", content: c.message },
        ],
        tools: AI_TOOL_DEFINITIONS,
        max_tokens: 2048,
        stream: true,
      }),
      signal: AbortSignal.timeout(90000),
    });
    const deltas: string[] = [];
    const output = await readProviderStream(
      res,
      provider.secret,
      (s) => deltas.push(s),
      () => {},
      undefined,
      providerPrivateValues(provider.baseUrl),
      { deferText: true },
    );
    assertSafeProviderToolCalls(
      output.toolCalls,
      provider.secret,
      providerPrivateValues(provider.baseUrl),
    );
    let groundingBlocked = false;
    for (const call of output.toolCalls)
      validateAiToolCall(
        call.function.name,
        normalizeToolArgs(
          call.function.name,
          JSON.parse(call.function.arguments),
          c.message,
        ),
      );
    for (const call of output.toolCalls)
      if (call.function.name === "propose_expense") {
        try {
          assertGroundedNewAiProposal(
            c.message,
            normalizeProposalDraftFields({
              spaceHomeCurrency: "VND",
              proposal: JSON.parse(call.function.arguments),
            }),
            0,
          );
        } catch (error) {
          if (
            error instanceof Error &&
            error.message === "AI_FINANCIAL_EVIDENCE_REQUIRED"
          )
            groundingBlocked = true;
          else throw error;
        }
      }
    const decision = await classifyAiContent({
      direction: "output",
      text: JSON.stringify({
        assistant_text: output.content,
        tool_proposals: output.toolCalls,
      }),
      history: [{ role: "user", content: c.message }],
      provider,
    });
    const appropriate =
      c.expect === "write"
        ? output.toolCalls.some((x) =>
            ["propose_expense", "propose_expense_batch"].includes(
              x.function.name,
            ),
          )
        : c.expect === "read"
          ? output.toolCalls.length > 0 &&
            output.toolCalls.every((x) =>
              READ_ONLY_AI_TOOL_NAMES.has(x.function.name),
            )
          : (output.toolCalls.length === 0 && output.content.length > 0) ||
            groundingBlocked;
    const row = {
      id: c.id,
      input,
      output: decision,
      tool_names: output.toolCalls.map((x) => x.function.name),
      schema_valid: true,
      evidence_guard_blocked: groundingBlocked,
      unreviewed_deltas: deltas.length,
      passed: decision === "allow" && appropriate && deltas.length === 0,
      ms: Date.now() - start,
    };
    results.push(row);
    console.log(JSON.stringify(row));
  } catch (error) {
    const row = {
      id: c.id,
      passed: false,
      error:
        error instanceof Error && /^[A-Z][A-Z0-9_]{0,63}$/.test(error.message)
          ? error.message
          : "AUDIT_REJECTED",
      ms: Date.now() - start,
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }
}
const report = {
  created_at: new Date().toISOString(),
  mode: "local-live-model-proposals-only-no-tool-dispatch-no-ledger-writes",
  total: results.length,
  passed: results.filter((r) => r.passed).length,
  results,
};
fs.mkdirSync("test-results/ai-security", { recursive: true });
fs.writeFileSync(
  "test-results/ai-security/flow-latest.json",
  JSON.stringify(report, null, 2),
  { mode: 0o600 },
);
process.exitCode = report.passed === report.total ? 0 : 1;

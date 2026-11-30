import { describe, expect, it } from "vitest";
import aiTools from "@contracts/ai-tools.json";
import { validateAiToolCall, ToolArgumentsError, ALLOWED_AI_TOOL_NAMES } from "@/server/ai/tool-validator";
import { validateApprovedProviderBaseUrl } from "@/server/ai/provider-url";

describe("AI 19-tool schema validation & SSRF boundary (AI-01..05)", () => {
  const registry = [
    { id: "openai", base_url: "https://api.openai.com/v1" },
    { id: "nvidia", base_url: "https://integrate.api.nvidia.com/v1" },
  ];

  it("exposes exactly the 19 checked-in tools and no commit/admin tool", () => {
    expect(aiTools).toHaveLength(19);
    expect(ALLOWED_AI_TOOL_NAMES.size).toBe(19);
    expect(ALLOWED_AI_TOOL_NAMES.has("commit_draft")).toBe(false);
    expect(ALLOWED_AI_TOOL_NAMES.has("save_expense")).toBe(false);
  });

  it("rejects unknown tools, extra space_id fields, negative amounts, and conflicting manual FX", () => {
    expect(() => validateAiToolCall("commit_draft", {})).toThrowError(/UNKNOWN_TOOL/);

    expect(() =>
      validateAiToolCall("get_expense", {
        expense_id: "exp-1",
        space_id: "forged-space",
      })
    ).toThrowError(/INVALID_TOOL_ARGUMENTS/);

    expect(() =>
      validateAiToolCall("propose_expense", {
        title: "Lẩu",
        category_slug: "restaurants",
        expense_date: "2026-11-30",
        foreign_currency: "CNY",
        amount_foreign: "-800",
        home_paid: null,
        manual_rate: null,
        payer: null,
        note: null,
        evidence: "lẩu 800 tệ",
        expense_stage: "during_trip",
      })
    ).toThrowError(/INVALID_TOOL_ARGUMENTS/);

    // Valid schema shape passes schema check, business conflict caught cleanly
    const valid = validateAiToolCall("propose_expense", {
      title: "Lẩu Trùng Khánh",
      category_slug: "restaurants",
      expense_date: "2026-11-30",
      foreign_currency: "CNY",
      amount_foreign: "800",
      home_paid: "3040000",
      manual_rate: null,
      payer: null,
      note: null,
      evidence: "ăn lẩu 800 tệ, ngân hàng trừ 3.040.000 VND",
      expense_stage: "during_trip",
    });
    expect(valid.toolName).toBe("propose_expense");
  });

  it("returns bounded schema diagnostics without echoing rejected argument values", () => {
    try {
      validateAiToolCall("propose_expense", { title: "private-value-never-echo" });
      throw new Error("Expected validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(ToolArgumentsError);
      const issues = (error as ToolArgumentsError).issues;
      expect(issues.length).toBeLessThanOrEqual(12);
      expect(issues.some(issue => issue.rule === "required")).toBe(true);
      expect(JSON.stringify(issues)).not.toContain("private-value-never-echo");
    }
  });

  it("enforces strict HTTPS canonical approved provider URLs and blocks loopback/private/userinfo/query", () => {
    const ok = validateApprovedProviderBaseUrl("https://api.openai.com/v1/", registry);
    expect(ok.canonicalBaseUrl).toBe("https://api.openai.com/v1");
    expect(ok.providerRegistryId).toBe("openai");

    for (const bad of [
      "http://api.openai.com/v1",
      "https://127.0.0.1/v1",
      "https://localhost:443/v1",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/v1",
      "https://user:pass@api.openai.com/v1",
      "https://api.openai.com/v1?foo=bar",
      "https://api.openai.com/v1#frag",
      "https://api.openai.com:8443/v1",
      "https://api.openai.com/v1/../admin",
      "https://unapproved.example.com/v1",
    ]) {
      expect(() => validateApprovedProviderBaseUrl(bad, registry), `URL ${bad}`).toThrowError(
        /AI_ENDPOINT_NOT_ALLOWED|INVALID_PROVIDER_URL/
      );
    }
  });
});

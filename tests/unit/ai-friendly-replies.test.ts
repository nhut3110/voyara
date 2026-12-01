import { describe, it, expect } from "vitest";
import { userFacingAssistantText } from "@/lib/assistant-display";
import { assertSafeProviderToolCalls } from "@/server/ai/provider-response-safety";
describe("user-facing AI output boundary", () => {
  it("keeps ordinary replies while replacing JSON or internal execution output", () => {
    const fallback = "Mình chưa hoàn tất yêu cầu này.";
    expect(userFacingAssistantText("Đã lưu cà phê: 38 CNY.", fallback)).toBe(
      "Đã lưu cà phê: 38 CNY.",
    );
    for (const text of [
      '{"amount_foreign_minor":"3800"}',
      '```json\n{"ok":true}\n```',
      "Calling propose_expense with your data",
    ])
      expect(userFacingAssistantText(text, fallback)).toBe(fallback);
  });
  it("rejects unknown tool names and keys echoed through encoded tool arguments before events/drafts", () => {
    const call = {
      id: "one",
      type: "function" as const,
      function: { name: "get_space_context", arguments: "{}" },
    };
    expect(() =>
      assertSafeProviderToolCalls([call], "fixture-secret"),
    ).not.toThrow();
    expect(() =>
      assertSafeProviderToolCalls(
        [{ ...call, function: { name: "fixture-secret", arguments: "{}" } }],
        "fixture-secret",
      ),
    ).toThrow();
    expect(() =>
      assertSafeProviderToolCalls(
        [
          {
            ...call,
            function: {
              name: "get_space_context",
              arguments: '{"note":"\\u0066ixture-secret"}',
            },
          },
        ],
        "fixture-secret",
      ),
    ).toThrow(/CREDENTIAL_ECHO/);
  });
});

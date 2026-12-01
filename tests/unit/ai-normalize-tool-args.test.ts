import { describe, expect, it } from "vitest";
import { normalizeToolArgs } from "@/server/ai/normalize-tool-args";
import { validateAiToolCall } from "@/server/ai/tool-validator";

describe("nullable provider fields", () => {
  it("normalizes literal None for absent optional fields and validates the full tool schema", () => {
    const input = { title: "Cà phê", category_slug: "cafes", expense_date: "2026-12-01", foreign_currency: "CNY", amount_foreign: "38", home_paid: "None", manual_rate: "3550", payer: "None", note: "None", evidence: "Cà phê 38 tệ, rate 3550", expense_stage: "during_trip" };
    const args = normalizeToolArgs("propose_expense", input, input.evidence) as typeof input;
    expect(args).toMatchObject({ home_paid: null, payer: null, note: null, manual_rate: "3550" });
    expect(() => validateAiToolCall("propose_expense", args)).not.toThrow();
  });
  it("does not rewrite a literal note provided by the user or unrelated tools", () => {
    expect(normalizeToolArgs("propose_expense", { note: "None" }, "ghi chú None")).toEqual({ note: "None" });
    expect(normalizeToolArgs("summarize_spending", { note: "None" }, "hello")).toEqual({ note: "None" });
  });
});

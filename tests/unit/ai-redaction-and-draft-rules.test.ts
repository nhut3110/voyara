import { describe, expect, it } from "vitest";
import {
  normalizeProposalDraftFields,
  sanitizeProviderTextOutput,
} from "@/server/ai/proposal-normalizer";

describe("AI proposal normalization & credential leak redaction (AI-03, AI-06, PREP-06)", () => {
  it("redacts literal API keys and Authorization headers from assistant text and model IDs", () => {
    const raw =
      "Key của bạn là nvapi-SECRET1234567890 và Authorization: Bearer sk-proj-999999.";
    const safe = sanitizeProviderTextOutput(raw, ["nvapi-SECRET1234567890"]);
    expect(safe).not.toContain("nvapi-SECRET1234567890");
    expect(safe).not.toContain("sk-proj-999999");
    expect(safe).toContain("[REDACTED]");
  });

  it("flags conflicting home_paid + manual_rate and unresolved null stage for human review", () => {
    // Both home_paid and manual_rate supplied -> missing_fields includes fx_conflict!
    const conflict = normalizeProposalDraftFields({
      spaceHomeCurrency: "VND",
      proposal: {
        title: "Lẩu",
        category_slug: "restaurants",
        expense_date: "2026-11-30",
        foreign_currency: "CNY",
        amount_foreign: "800",
        home_paid: "3040000",
        manual_rate: "3900",
        payer: null,
        note: null,
        evidence: "800 tệ VND 3040000 rate 3900",
        expense_stage: null,
      },
    });
    expect(conflict.missingFields).toContain("fx_source_conflict");
    expect(conflict.missingFields).toContain("expense_stage");

    // Clean VND home-only visa preparation -> identity, 0 missing fields!
    const visa = normalizeProposalDraftFields({
      spaceHomeCurrency: "VND",
      proposal: {
        title: "Visa Trung Quốc",
        category_slug: "visa-documents",
        expense_date: "2026-11-20",
        foreign_currency: "VND",
        amount_foreign: "1500000",
        home_paid: null,
        manual_rate: null,
        payer: null,
        note: null,
        evidence: "Đã trả visa 1 triệu 5 VND hôm nay",
        expense_stage: "preparation",
      },
    });
    expect(visa.missingFields).toEqual([]);
    expect(visa.fxMode).toBe("identity");
    expect(visa.amountForeignMinor).toBe("1500000");
    expect(visa.amountHomeMinorPreview).toBe("1500000");
  });
});

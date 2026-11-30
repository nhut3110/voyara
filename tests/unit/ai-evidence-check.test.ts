import { describe, expect, it } from "vitest";
import { proposalMatchesUserEvidence } from "@/server/ai/evidence-check";

describe("automatic expense evidence", () => {
  it("accepts amounts actually supplied including Vietnamese abbreviations", () => {
    expect(proposalMatchesUserEvidence("ăn lẩu 500 tệ, trừ 2tr vnd", { evidence: "ăn lẩu 500 tệ, trừ 2tr vnd", amountForeignMajor: "500", homePaidMinor: "2000000", manualRate: null }, 0)).toBe(true);
  });
  it("refuses invented amounts or fabricated quotations", () => {
    expect(proposalMatchesUserEvidence("ăn lẩu 500 tệ", { evidence: "ăn lẩu 500 tệ", amountForeignMajor: "800" }, 0)).toBe(false);
    expect(proposalMatchesUserEvidence("ăn lẩu 500 tệ", { evidence: "ăn lẩu 800 tệ", amountForeignMajor: "500" }, 0)).toBe(false);
  });
});

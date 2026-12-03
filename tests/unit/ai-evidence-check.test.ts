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

describe("draft creation grounding",()=>{
 it("rejects missing prices, prices borrowed from another evidence snippet and dates used as prices",()=>{
  expect(proposalMatchesUserEvidence('Ghi khoản taxi hôm nay',{evidence:'Ghi khoản taxi hôm nay',amountForeignMajor:'50'},0)).toBe(false);
  expect(proposalMatchesUserEvidence('Taxi 50 CNY, cafe 30 CNY',{evidence:'cafe 30 CNY',amountForeignMajor:'50'},0)).toBe(false);
  expect(proposalMatchesUserEvidence('Ghi taxi ngày 2026-12-02',{evidence:'Ghi taxi ngày 2026-12-02',amountForeignMajor:'2'},0)).toBe(false);
  expect(proposalMatchesUserEvidence('Đi taxi 2 người hôm nay',{evidence:'Đi taxi 2 người hôm nay',amountForeignMajor:'2'},0)).toBe(false);
 });
});
